> For local switches, the browser rehearsal and rollback, follow the [livestock pilot guide](livestock-pilot.md).

> Current M3 update (2026-11-15): Firebase identity/session paths and opt-in `/identity` client screens are implemented. M3 software now includes staff invitation/approval, MFA/recovery, verified contact changes, revocation and native configuration; live-provider/device acceptance remains separate. Read [identity checkpoint](identity.md) for exact endpoints, setup, actual tests and provider/device release gates and completed staff/recovery implementation. Earlier milestone descriptions below remain historical or proposed unless superseded there.

## Check an upgraded database before opening access

1. Restore a copy in isolation. Keep notification delivery, payments, incoming traffic and the worker stopped. Record the source backup and counts for verified users, unlinked farmers, farms, animals, ownership and clinical history. Preserve the original backup. Apply the reviewed migrations to the copy with the migrator role.
2. Set the runtime environment for the copy, including its `palito_runtime` connection in `DATABASE_URL`. Keep admin credentials out of the checking process. From the repository root run `npm run preflight:deploy --workspace @palito/backend -- --check-release-data`. Check the exit code and the `releaseDataChecked` field. The default preflight without this flag checks configuration and migration files only.
3. Treat a failed check as a stop. Identify the affected source batch in the isolated copy. Rebuild a clean candidate from reviewed records with their original IDs and complete dependent histories. Keep excluded samples and disputed links in a separate restricted archive. Never reassign a linked UID, delete ledger history, or convert a sandbox event to a receipt. Repeat the reconciliation and check.
4. Match every retained Firebase UID to the intended project and owner. Verify farmer phone ownership and current staff memberships with the responsible organization. Check official contact records against the candidate. Leave unlinked farmers pending until the two-person approval, private code and verified phone flow succeeds. Test new login, old history, access denial from a different account and restored private file contents.

The production API and worker run the same read-only query during startup before serving requests or handling jobs. It returns only category flags for known local seed IDs and UID prefixes, invalid active unlinked accounts, sandbox-only finance and commerce data, and simulated devices, AI or calls. Through migration 22 the financial and commerce tables checked have only sandbox writers. Review the predicates when adding live providers. A successful check cannot detect arbitrary copied test data with new IDs or prove that a Firebase account belongs to its recorded owner.

# Baseline and future operations

M2 is implemented for review. Follow [backend setup](../../backend/README.md) for the executable local workflow and [current progress](progress.md) for actual results. Core Prisma migrations and database roles now exist. No provider credentials or deployment exist. Historical M0 results are in [M0 report](milestone-0-report.md).

## Reproduce current checks

Use repository-pinned Node 24.22.3 where available (M0 environment used compatible 24.22.1), then from repo root:

```bash
npm ci --ignore-scripts --no-audit --no-fund
npm run typecheck
npm run lint
npm run lint:web
npm test
npm run build:web
npm run export:web
```

`lint:web` now runs genuine Next.js ESLint with zero warnings allowed; web typecheck generates route types before tsc. Tests are demo/domain and component tests. Static Expo export and Next.js build do not verify native hardware, real SMS, calls, payments, API authorization or database constraints. M1 removed 495 tracked `.next` outputs and ignores regenerated files. Do not commit generated output or local `.env` credentials.

The original SRS can be extracted with `pdftotext -layout docs/srs.pdf <scratch-path>` and rendered with Poppler. Use physical PDF pages, since contents numbering differs. Do not commit extracted personal/title-page data or page images as application assets.

## Baseline check plan

| Stage | Commands/evidence | Interpretation |
|---|---|---|
| M0 source | Clean git status, source SHA, original SRS + PAL/command set equality, diff/links | Documentary baseline, not API implementation |
| M0 automated | Commands above; Node/web/shared/component counts; actual exit status | Record in progress; never replace failure with historical report |
| M1 clean setup | Backend config invalid/missing checks, real lint/types/unit/build, health/readiness/shutdown; fresh CI install | New API foundation only after approval |
| M2 database | Clean and upgrade migrations on real PostgreSQL; FK/check/unique/runtime-role tests | No SQLite/memory substitute for concurrency/constraints |
| M3 identity | Emulator tokens plus live operator/native SDK checks separately | Emulator pass never proves SMS/cost/delivery or secure device persistence |
| M4–8 features | Scoped API/database tests, separate-process races, web journeys and physical devices | Include policy versions, fault injection and pending provider states |
| M9–10 operations | Approved workload/load shape, secret/scanner triage, restore/rollout rehearsal | Report exact environment and residual risks; no production activation by implication |

## Implemented foundation operations

- `npm run setup:backend` creates random ignored development configuration. Existing files are preserved. `backend/.env.example` lists supported configuration keys.
- From backend, `npm run db:up` starts the current PostgreSQL development image; `npm run db:bootstrap` prepares local roles/schema/extension, `npm run migrate:deploy` applies reviewed migrations, and `npm run dev` compiles/serves the API on loopback. After editing TS, rebuild to trigger the compiled-output watcher. `npm run db:down` stops without dropping the named volume.
- Monitor `/api/v1/health/live` separately from `/api/v1/health/ready`. Database unavailability gives safe 503; process remains alive. SIGTERM/SIGINT trigger graceful listener/pool closure. No real business jobs exist yet.
- M1 defaults: max JSON 256KiB, rate 120/minute/IP excluding probes, pool size 5, DB timeout 2s, server request/header timeout 15s/10s, exact-origin CORS, proxy trust disabled. Tune only with tests and measured workload.
- Domain mutations remain unavailable. All protected controllers are denied until M3 integrates a real verifier and server-owned account/membership checks. Do not enable fixture auth or expose provider secrets to clients.
- CI has real install/lint/type/test/build/PostgreSQL/audit steps. Security workflow adds CodeQL and full-history Gitleaks; report its actual status. It neither deploys nor sends PR comments.

## Later operational controls

Configuration: separate dev/staging/production projects, database roles, buckets, callback keys and secrets. Production rejects emulators, fixture users/OTP, demo flags and test providers. Secrets stay outside Git and frontend bundles. Document exact required variables when M1/M3 introduces them.

Migrations: reviewed Prisma history plus explicit SQL for unsupported constraints; expand/backfill/contract; test old app compatibility and upgrade path. Database runtime cannot migrate. Review irreversible changes and use forward repair instead of promising destructive rollback.

Outages: return explicit dependency failure/pending state, preserve financial intent ID, show actual stale reads, avoid silent demo fallback. Worker jobs have owner, attempt bounds/backoff, deduplication and failed-job triage. Ambiguous external success goes to reconciliation before retrying transfer.

Backups/restore: owner and hosting budget unresolved. Candidate RPO <=1h/RTO <=4h requires encrypted backups, access controls, retention policy and timed restore into an isolated database with ledger/outbox reconciliation before release. No backup has been created or restored in M0.

Incident handling: identify on-call owner, freeze affected capability where needed, preserve redacted audit/evidence, rotate relevant secrets, reconcile provider states, repair through audited amendments/reversals and document recovery. Define escalation contacts before pilot.

Deployment: M10 prepares staging rollout/rollback and feature gates for user review. Enabling paid services, production migrations, SMS campaigns, real finance or live deployment needs explicit authorization. Current M0 review does not authorize M1.

## M2 migration/role procedure

Keep admin, migration and runtime URLs separate. Existing M1 environments must retain the current Docker volume administrator password while moving the API URL to the restricted runtime role; see backend README. Bootstrap refuses nonlocal/non-development targets. New database objects are not automatically granted to runtime. Do not grant access to `_prisma_migrations`, use runtime for DDL, or seed during install/startup/migrate.

Before applying a future migration, review its SQL and locking/data effect, run clean and prior-version upgrade tests on disposable PostgreSQL, verify runtime denial and model drift, and retain the immutable published history. If a migration fails, inspect status and affected state with the migration/administrator owner; do not automatically reset or delete real data. Production migration rollout/restore rehearsal remains M10.

## M4–M10 review, worker, sandbox and deployment preflight setup

See [healthcare](healthcare.md), [ops M5](ops-m5.md), [lending M6](lending-m6.md), [insurance M7](insurance-m7.md), [extensions M8](extensions-m8.md), [QA & security M9](qa-security-m9.md), and [deployment & pilot M10](deployment-pilot-m10.md) for implemented DTOs, worker operations, ledger & extension invariants, security matrix verification, deployment preflight checks, and client lifecycles; [progress](progress.md) records actual checks.
- Enable `HEALTHCARE_NO_CHARGE_PILOT=true` only for an explicit no-charge development/staging pilot.
- Configure `NOTIFICATION_CHANNEL_MODE=in-app-only` (default) or `sandbox`; run the M5/M8 worker with `npm run worker --workspace @palito/backend` or `WORKER_ENABLED=true`.
- Enable `FINANCE_SANDBOX_ENABLED=true`, `PAYMENT_PROVIDER=sandbox`, and a >=16-char `SANDBOX_WEBHOOK_SECRET` **only** in `development` or `DEPLOYMENT_TIER=staging` to exercise `/finance` lending and insurance sandbox workflows.
- Enable `EXTENSIONS_SANDBOX_ENABLED=true` **only** in `development` or `DEPLOYMENT_TIER=staging` to exercise M8 telemetry, AI, call tokens, commerce, and admin content/export routes; `DEPLOYMENT_TIER=production` fails closed if any sandbox, emulator, or Swagger option is set.
- Run `npm run preflight:deploy --workspace @palito/backend` (optionally with `-- --require-migration-url`) to validate `DEPLOYMENT_TIER`, `palito_runtime`/`palito_migrator` credential separation, `sslmode=verify-full`, and the immutable `SHA-256` manifest across all 18 migrations. Complete the provider and device acceptance in the [production development plan](implementation-plan.md#m17m25-production-development) before release.

## Local backup and restore rehearsal

Put the PostgreSQL 18 client utilities `pg_dump` and `pg_restore` on `PATH`. In a development or test environment, point `DATABASE_URL` at a migrated loopback `palito_dev*` or `palito_test*` database and set `DATABASE_ADMIN_URL` for the same instance. Run `npm run rehearse:backup-restore --workspace @palito/backend` with local representative data.

The rehearsal dumps a consistent snapshot and restores it into a disposable database. It compares the contents of migration, identity, ownership, healthcare, private file, sync, job and ledger tables. It also checks the runtime role's access to private files and denial of migration-history reads and ledger deletes. The command prints row counts, checks debit and credit balances, and cleans up the archive and the temporary database.

The hosted recovery exercise still needs encrypted backups, retention, an isolated recovery target, reconciliation with providers and a timed recovery test under representative load.

## OpenAI veterinary advisory

The advisory defaults to `AI_ADVISORY_PROVIDER=disabled`. An authorized staging exercise uses `AI_ADVISORY_PROVIDER=openai`, `OPENAI_API_KEY` and `OPENAI_ADVISORY_MODEL` in the API and worker environments. Choose a model that supports Structured Outputs and image input. Run the worker alongside the API using `WORKER_ENABLED=true` or the dedicated worker command. Keep credentials in the runtime secret store. Confirm the approved model, project budget, region and retention policy before enabling the feature with real data. [OpenAI Structured Outputs](https://developers.openai.com/api/docs/guides/structured-outputs), [OpenAI data controls](https://developers.openai.com/api/docs/guides/your-data)

A farmer consents per request. The worker sends the symptom text and an optional sanitized animal photo after checking ownership and account status. Common email and Bangladesh phone formats are stripped from the text. Use animal-only notes and imagery. The request uses `store: false`, and provider abuse-monitoring retention still follows the project's data controls.

The worker attempts each queued request once with a ten-second provider deadline. If the provider declines, times out, or responds outside the allowed schema, Palito offers the veterinarian contact path. The worker also clears expired requests and reconciles abandoned leases. Terminal records retain the consent version, submission metadata and final guidance. The symptom text is cleared from the application row.

With an approved account on the test website and a physical phone, verify consent, text, reviewed dictation, owned photo, automatic status refresh, receipt of guidance and the veterinarian contact action. Rehearse a provider failure in isolation and correlate the `vet_advisory_unavailable` worker event with the outbox ID. Record provider evidence and obtain veterinary review of the Bangla and English guidance before release.

If advisory access must be withdrawn, set `AI_ADVISORY_PROVIDER=disabled` on the API and all workers, then restart them. Running workers close pending advisory requests and clear their inputs. Retain completed records and migration history for reconciliation.

## LiveKit video consultations

The provider defaults to `CONSULTATION_VIDEO_PROVIDER=disabled`. For authorized staging acceptance, set `CONSULTATION_VIDEO_PROVIDER=livekit`, the project's `wss://<project>.livekit.cloud` URL as `LIVEKIT_URL`, and the project's `LIVEKIT_API_KEY` and `LIVEKIT_API_SECRET` on the API and worker. Keep the worker running. Disable project-level recording for this workflow. The browser and native app receive room-specific join tokens in memory.

The assigned farmer and veterinarian can open an accepted or in-progress video appointment from five minutes before its scheduled start to five minutes after its end, within current care consent. Admission also requires verified veterinary status, current ownership and active accounts. Palito creates a two-person room with an opaque name and grants camera, microphone and subscription access. Each participant turns on their own devices.

Withdrawal, cancellation, rescheduling and completion close access in PostgreSQL and queue removal of both participants. The worker also closes expired or otherwise ineligible rooms. The clients check access during the call and close the session when authorization ends. LiveKit Cloud removal uses an explicit revocation cutoff. Verify provider-side eviction and rejection of old tokens against the approved Cloud project. [LiveKit token lifecycle](https://docs.livekit.io/frontends/reference/tokens-grants/#token-revocation)

The local browser rehearsal can use a development LiveKit process confined to loopback. Run the built-site smoke script with `PALITO_LOCAL_LIVEKIT_URL=ws://127.0.0.1:17880` pointing to that process. It uses the local development credentials and synthetic media. Verify camera and microphone prompts, leave and rejoin, a temporary connectivity loss, and consent withdrawal on the website and physical Android and iOS devices in approved staging. Use a native development build with the LiveKit and WebRTC plugins for device verification. [LiveKit Expo setup](https://docs.livekit.io/transport/sdk-platforms/expo/)

To withdraw video service access, set `CONSULTATION_VIDEO_PROVIDER=disabled` on the API and worker, then restart them. Retain the provider credentials on the worker while it closes rooms and processes pending removal jobs. Review `CONSULTATION_VIDEO_CLOSED` dead letters before retiring credentials.

## Private object storage

Deploy migration 19 and upgrade all API and worker processes with `PRIVATE_FILE_STORAGE=postgresql` first. When an approved bucket is ready, set `PRIVATE_FILE_STORAGE=s3`, `PRIVATE_FILE_S3_BUCKET` and `PRIVATE_FILE_S3_REGION` on the API and worker. Supply `PRIVATE_FILE_S3_ENDPOINT` for a compatible gateway. Run the worker and use the SDK credential chain with deployment-managed identities. Grant the API `GetObject` and the worker `GetObject` and `PutObject` under `palito/private/v1/`. The runtime identities need no object delete, public ACL or bucket policy permissions. Enable public-access blocking, bucket versioning, encryption and retention under the data protection policy. For AWS S3, enforce conditional writes on this prefix. [S3 conditional writes](https://docs.aws.amazon.com/AmazonS3/latest/userguide/conditional-writes.html) · [S3 public access block](https://docs.aws.amazon.com/AmazonS3/latest/userguide/access-control-block-public-access.html)

The API verifies and normalizes an image, then saves the ready record and outbox job together. The worker creates the object with `If-None-Match: *`, downloads it, verifies its SHA-256 and commits its location before clearing the inline bytes. A failed transfer leaves the authorized inline copy readable. A retry after an interrupted promotion checks the object already at that key. Partnership photos, claim evidence and advisory attachments use the same storage path. Every public client download goes through Palito's authorization checks.

Set `PRIVATE_FILE_BACKFILL_ENABLED=true` only after new uploads, permission checks and recovery have passed. The worker schedules existing ready files in creation order. Monitor `PRIVATE_FILE_STORE` retries and dead letters. A persistent mismatch requires examining the object's checksum and backup history with the storage owner. Keep completed objects for at least the database backup retention period. Every database snapshot that references an object must be recoverable with its matching bytes.

To stop scheduling new promotions, set `PRIVATE_FILE_BACKFILL_ENABLED=false` and `PRIVATE_FILE_STORAGE=postgresql` on the API and worker. Keep the bucket settings and read access. Pending transfers can still drain while the worker has write access. Keep this release or a storage-aware forward fix after any file has been promoted. Historical binaries require inline bytes.

For loopback rehearsal, give the integration suite `TEST_PRIVATE_FILE_S3_ENDPOINT`, local credentials and a private `palito-test-private` bucket. Run `npm run build:backend` before `npm run rehearse:backup-restore --workspace @palito/backend` and provide the matching `PRIVATE_FILE_S3_*` settings to verify restored references against local objects. Before release, rehearse recovery using a recovered PostgreSQL snapshot and recovered bucket data, and confirm access denial, conditional-write replay, retention, encryption and restore time with the approved provider.

## Physical livestock sensors

Apply migration 20 before enabling `TELEMETRY_ENABLED=true` on the API and worker. Hosted environments use Firebase for people and a TLS endpoint for sensors. Keep the HTTP listener private behind the TLS ingress. The feature uses an HTTPS gateway or firmware capable of the contract below. Legacy sandbox devices stay isolated and `EXTENSIONS_SANDBOX_ENABLED` must be off for physical telemetry. [OWASP REST transport guidance](https://cheatsheetseries.owasp.org/cheatsheets/REST_Security_Cheat_Sheet.html#https)

1. An active platform administrator with verified email and current MFA uses `POST /api/v1/devices/provision` with an idempotency key. Supply `serialNumber`, `firmwareVersion`, `reportingIntervalSeconds` from 60 to 3600, `deviceSecret`, and `pairingCode`. Generate two independent 32-byte random values and encode each as 64 lowercase hexadecimal characters. Keep the device secret in the approved gateway's credential store and deliver the device ID and one-time pairing code securely to the farmer. Palito stores hashes and returns enrollment metadata. The code expires after 24 hours.
2. The signed-in owner opens the animal passport on the website or mobile app and enters the device ID and pairing code. The API consumes the code in the same transaction that binds the sensor. The gateway can query `GET /api/v1/devices/{id}/session` with `X-Palito-Device-Secret` to read `sessionEpoch`, `lastSequence`, `boundAt`, and `reportingIntervalSeconds`. After a reboot, resume above `lastSequence` for the current epoch. A valid unpaired sensor gets `409`; an invalid or revoked credential gets `401`.
3. Send JSON to `POST /api/v1/devices/{id}/telemetry` with the device secret header. Required fields are `sessionEpoch`, `sequenceNumber`, `observedAt` in UTC ISO 8601, `temperatureC` in Celsius, `heartRateBpm` in beats per minute, `activityIndex` on the documented device scale of 0–100, and `batteryPct` from 0–100. Both counters must fit a positive 32-bit signed integer. Temperature is accepted from 25 to 48 °C and heart rate from 10 to 300 bpm. Enroll hardware that supplies these measurements in the accepted units and ranges. Each new reading must advance the sequence and observed time and be observed after pairing, within the past 24 hours and no more than five minutes ahead of the server. The latest identical retry returns the existing reading ID with `duplicate: true`. Older, changed, or obsolete-session submissions return `409`.
4. The passport shows the current pairing, latest readings and the observed and missing reporting intervals in a window of up to seven days. After three elapsed reporting intervals without a current reading, it shows the disconnected state. A fresh battery reading at or below 15% creates one maintenance alert when entering that condition. The owner can acknowledge it. Sensor readings are available to the current owner for the current pairing. Clinical threshold alerts and sharing with veterinary or finance partners require their own approvals and consent.
5. Owners can unpair a device from the passport. An ownership transfer or animal inactivation ends its active physical binding in the database transaction. To issue a new pairing after unpairing, rotate with `PUT /api/v1/devices/{id}/credentials` and send a fresh `deviceSecret` and `pairingCode` with an idempotency key. Rotation ends the former binding and revokes the old gateway credential. Use `DELETE /api/v1/devices/{id}` with an idempotency key to retire the unit permanently. Keep the original measurements for their required retention period.

Exercise this sequence on the approved sensor and firmware over the intended HTTPS ingress, using the supported phones and browser. Check the units against a verified reference, observe disconnection and recovery, replay the last message, transfer the animal, rotate the secret and verify the former owner and gateway credential lose access. Confirm device fleet request limits, clock synchronization, credential installation, alert delivery, and retention before release. To suspend admissions and ingestion, set `TELEMETRY_ENABLED=false` on the API and worker. The records stay in PostgreSQL for authorized recovery.

For the local regression, set `TEST_DATABASE_URL` to the administrator URL of a disposable loopback PostgreSQL instance. From the repository root, compile with `npm run build:test --workspace @palito/backend` and run `node --test --test-concurrency=1 --test-name-pattern=telemetry backend/dist-test/test/integration/schema.test.js`. The checks use synthetic measurements and create and remove their own disposable databases.

## Mobile push notifications

1. Apply migration 21. Use distinct Expo and Firebase projects for approved staging and production. Configure APNs credentials and FCM v1 for the corresponding iOS and Android identifiers. Enable enhanced push security in Expo. Set `PUSH_PROVIDER=expo`, `EXPO_PUSH_PROJECT_ID`, and a server-side `EXPO_ACCESS_TOKEN` on the API and worker. Keep `PUSH_PILOT_ENABLED=false` in this configuration. [Expo credentials](https://docs.expo.dev/push-notifications/push-notifications-setup/) · [Expo push security](https://docs.expo.dev/push-notifications/sending-notifications/#additional-security)
2. Use signed native builds with matching Firebase files, `EXPO_PUBLIC_PUSH_ENABLED=true`, and the same Expo project ID as `PALITO_EXPO_PROJECT_ID` or the linked EAS project in app config. No provider access token belongs in a client build. Save the account's mobile push preference, then register each phone after granting OS permissions. Registrations need renewal within 30 days. Care renews a previously enrolled phone after seven days when it is in use and handles token rolls while active. Account opt-out clears the registered phones. A retired token needs manual registration if the phone returns.
3. Run the outbox worker. Palito keeps an authenticated inbox entry for each queued push and uses generic lock-screen text. The worker saves the accepted ticket and polls receipts after 15 minutes. Missing receipts are checked again within Expo's 24-hour window. The operations workspace reports rejected and expired receipts and handoffs to APNs or FCM. If a receipt revokes a device, Palito matches the original registration before removing it. Send retries use stable collapse and replacement identifiers. A lost provider response can still cause a repeated notification. [Expo tickets, receipts and retry behavior](https://docs.expo.dev/push-notifications/sending-notifications/)
4. In approved staging, use physical Android and iOS devices to test enabling, disabling, sign-out, foreground and locked-screen delivery, notification taps, token renewal, sound preferences and account isolation. Confirm generic lock-screen copy and the authenticated inbox. Verify APNs and FCM handoff in Operations and observe the notification on both devices.

To stop new sends, set `PUSH_PROVIDER=disabled` and `PUSH_PILOT_ENABLED=false` on the API and worker. Previously submitted messages can reach phones until their delivery window ends. To run the local regression, compile the backend tests and use `node --test --test-concurrency=1 --test-name-pattern="Expo push" backend/dist-test/test/integration/schema.test.js` with the administrator URL of a disposable loopback PostgreSQL instance in `TEST_DATABASE_URL`. The test intercepts Expo responses at the transport boundary. Telecom SMS still needs an approved provider, consent and live acceptance.
