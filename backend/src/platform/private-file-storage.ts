import { createHash } from "node:crypto";
import { Readable } from "node:stream";
import type { AppConfig } from "./config.js";

export const PRIVATE_FILE_STORE_TOPIC = "PRIVATE_FILE_STORE";
const MAX_BYTES = 4_194_304;
const OBJECT_TIMEOUT_MS = 8_000;

export interface PrivateFileContent {
  id: string;
  sha256: string | null;
  bytes: Uint8Array | null;
  objectKey: string | null;
  objectStore: string | null;
}

type StoreConfig = Pick<AppConfig, "PRIVATE_FILE_S3_BUCKET" | "PRIVATE_FILE_S3_REGION" | "PRIVATE_FILE_S3_ENDPOINT">;
type S3Sdk = typeof import("@aws-sdk/client-s3");

function digest(bytes: Uint8Array) {
  return createHash("sha256").update(bytes).digest("hex");
}

export class PrivateFileStorage {
  private connection?: Promise<{ sdk: S3Sdk; client: InstanceType<S3Sdk["S3Client"]> }>;
  private readonly storeId: string;

  constructor(private readonly config: StoreConfig) {
    this.storeId = digest(Buffer.from(JSON.stringify([
      config.PRIVATE_FILE_S3_ENDPOINT ?? "aws-s3", config.PRIVATE_FILE_S3_BUCKET,
    ])));
  }

  private async target() {
    const { PRIVATE_FILE_S3_BUCKET: bucket, PRIVATE_FILE_S3_REGION: region, PRIVATE_FILE_S3_ENDPOINT: endpoint } = this.config;
    if (!bucket || !region) throw new Error("PRIVATE_STORAGE_CONFIGURATION_REQUIRED");
    this.connection ??= import("@aws-sdk/client-s3").then(sdk => ({
      sdk,
      client: new sdk.S3Client({
        region, endpoint, forcePathStyle: Boolean(endpoint), ignoreConfiguredEndpointUrls: true,
        maxAttempts: 1, requestChecksumCalculation: "WHEN_REQUIRED",
      }),
    }));
    return { ...await this.connection, bucket };
  }

  private key(fileId: string) {
    return `palito/private/v1/${fileId}.png`;
  }

  async read(file: PrivateFileContent): Promise<Buffer> {
    if (!file.objectKey && file.bytes) return Buffer.from(file.bytes);
    if (file.objectKey !== this.key(file.id) || file.objectStore !== this.storeId || !file.sha256) {
      throw new Error("PRIVATE_STORAGE_LOCATION_MISMATCH");
    }
    return this.fetchVerified(file.objectKey, file.sha256);
  }

  async store(file: PrivateFileContent) {
    if (!file.bytes?.byteLength || file.bytes.byteLength > MAX_BYTES || !file.sha256 ||
      digest(file.bytes) !== file.sha256) throw new Error("PRIVATE_STORAGE_CONTENT_MISMATCH");
    const { client, bucket, sdk } = await this.target();
    const key = this.key(file.id);
    try {
      await client.send(new sdk.PutObjectCommand({
        Bucket: bucket, Key: key, Body: file.bytes, ContentLength: file.bytes.byteLength,
        ContentType: "image/png", IfNoneMatch: "*",
      }), { abortSignal: AbortSignal.timeout(OBJECT_TIMEOUT_MS) });
    } catch (error) {
      // A retry can find the same object from a previous worker whose database transaction did not finish.
      if (!(error instanceof sdk.S3ServiceException && error.$metadata.httpStatusCode === 412)) {
        throw new Error("PRIVATE_STORAGE_PUT_FAILED");
      }
    }
    await this.fetchVerified(key, file.sha256);
    return { objectKey: key, objectStore: this.storeId };
  }

  private async fetchVerified(key: string, sha256: string) {
    const { client, bucket, sdk } = await this.target();
    const signal = AbortSignal.timeout(OBJECT_TIMEOUT_MS);
    let body: Readable;
    try {
      const result = await client.send(new sdk.GetObjectCommand({ Bucket: bucket, Key: key }), { abortSignal: signal });
      if (!(result.Body instanceof Readable)) throw new Error();
      body = result.Body;
      if (result.ContentLength !== undefined && (result.ContentLength < 1 || result.ContentLength > MAX_BYTES)) {
        body.destroy();
        throw new Error();
      }
    } catch {
      throw new Error("PRIVATE_STORAGE_READ_FAILED");
    }
    const abort = () => { body.destroy(new Error("PRIVATE_STORAGE_READ_TIMEOUT")); };
    signal.addEventListener("abort", abort, { once: true });
    if (signal.aborted) abort();
    const chunks: Buffer[] = [];
    let length = 0;
    try {
      for await (const chunk of body) {
        const bytes = Buffer.from(chunk);
        length += bytes.length;
        if (length > MAX_BYTES) throw new Error();
        chunks.push(bytes);
      }
    } catch {
      body.destroy();
      throw new Error("PRIVATE_STORAGE_READ_FAILED");
    } finally {
      signal.removeEventListener("abort", abort);
    }
    const bytes = Buffer.concat(chunks, length);
    if (!length || digest(bytes) !== sha256) throw new Error("PRIVATE_STORAGE_CONTENT_MISMATCH");
    return bytes;
  }
}
