import type { CareTransport } from "./care.ts";

export const WORKSPACE_SYNC_MS = 3_000;
export const WORKSPACE_SYNC_IDLE_MS = 12_000;
export const SYNC_PAUSED = "সংযোগ যাচাই হচ্ছে · Sync paused. Editing will resume when Palito reconnects.";
const FULL_REFRESH_MS = 30_000;
type Workspace = "care" | "finance" | "operations";

interface Revision {
  userId: string;
  access: string;
  revision: string;
}

interface PollOptions {
  workspace: Workspace;
  userId: string;
  refresh: () => Promise<boolean>;
  clear: (reload: boolean) => void;
  connection?: (paused: boolean) => void;
  force?: boolean;
}

/** Keep revisions and retry state in memory, scoped to the current workspace. */
export class WorkspaceSync {
  private pending: AbortController | undefined;
  private access: string | undefined;
  private revision: string | undefined;
  private lastRefresh = 0;
  private retryAt = 0;
  private failures = 0;
  private unchangedPolls = 0;

  private readonly transport: CareTransport;

  constructor(transport: CareTransport) {
    this.transport = transport;
  }

  /** Adaptive delay: fast 3s polling while changes are active, 12s when idle. */
  pollIntervalMs(activeTask = false): number {
    if (activeTask || this.failures > 0 || this.unchangedPolls < 2) {
      return WORKSPACE_SYNC_MS;
    }
    return WORKSPACE_SYNC_IDLE_MS;
  }

  disconnect() {
    this.pending?.abort();
    this.pending = undefined;
    this.revision = undefined;
    this.unchangedPolls = 0;
  }

  reset() {
    this.disconnect();
    this.access = undefined;
    this.lastRefresh = 0;
    this.retryAt = 0;
    this.failures = 0;
    this.unchangedPolls = 0;
  }

  async poll({ workspace, userId, refresh, clear, connection, force }: PollOptions) {
    if (this.pending || (!force && Date.now() < this.retryAt)) return;
    const pending = new AbortController();
    this.pending = pending;
    const timeout = setTimeout(() => pending.abort(), 6_000);
    try {
      const result = await this.transport<Revision>("/sync/revisions?workspace=" + workspace, { signal: pending.signal });
      if (this.pending !== pending) return;
      if (pending.signal.aborted) throw new Error("Connection check timed out");
      if (typeof result.userId !== "string" || typeof result.revision !== "string" || typeof result.access !== "string") {
        throw new Error("Invalid workspace revision");
      }
      if (result.userId !== userId || (this.access !== undefined && this.access !== result.access)) {
        clear(result.userId === userId);
        return;
      }
      this.access = result.access;
      connection?.(false);
      this.failures = 0;
      this.retryAt = 0;
      // Read the revision before reloading. A commit while loading must still
      // be seen by the next poll. The first poll always establishes a baseline.
      const revisionChanged = result.revision !== this.revision;
      if (force || revisionChanged || Date.now() - this.lastRefresh >= FULL_REFRESH_MS) {
        this.unchangedPolls = 0;
        clearTimeout(timeout);
        const refreshed = await refresh();
        if (refreshed && this.pending === pending) {
          this.revision = result.revision;
          this.lastRefresh = Date.now();
        }
      } else {
        this.unchangedPolls = Math.min(10, this.unchangedPolls + 1);
      }
    } catch (error) {
      if (this.pending !== pending) return;
      const status = (error as { status?: number } | null)?.status;
      if (status === 401 || status === 403) {
        clear(false);
        return;
      }
      this.revision = undefined;
      this.unchangedPolls = 0;
      connection?.(true);
      this.failures++;
      const delay = status === 429 ? 30_000 : Math.min(15_000, WORKSPACE_SYNC_MS * 2 ** (this.failures - 1));
      this.retryAt = Date.now() + delay;
    } finally {
      clearTimeout(timeout);
      if (this.pending === pending) this.pending = undefined;
    }
  }
}
