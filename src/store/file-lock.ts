import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export interface FileLockOptions {
  timeoutMs?: number;
  staleMs?: number;
  retryMs?: number;
}

interface LockPayload {
  token: string;
  pid: number;
  host: string;
  createdAt: number;
}

const DEFAULT_LOCK_TIMEOUT_MS = 5_000;
const DEFAULT_LOCK_STALE_MS = 30_000;
const DEFAULT_LOCK_RETRY_MS = 20;

export class RevisionConflictError extends Error {
  readonly code = "revision-conflict" as const;
  constructor(
    message = "Storage file changed concurrently since it was read; reload and retry.",
    readonly expectedRevision?: string,
    readonly actualRevision?: string,
  ) {
    super(message);
    this.name = "RevisionConflictError";
  }
}

function sleepSync(ms: number): void {
  const sab = new SharedArrayBuffer(4);
  Atomics.wait(new Int32Array(sab), 0, 0, Math.max(1, ms));
}

function isLocalPidAlive(pid: number): boolean {
  if (!Number.isSafeInteger(pid) || pid <= 0) return false;
  if (pid === process.pid) return true;
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    const code = (err as NodeJS.ErrnoException)?.code;
    // EPERM means the process exists under another user
    return code === "EPERM";
  }
}

function isLockStale(lockPath: string, staleMs: number): boolean {
  try {
    const raw = fs.readFileSync(lockPath, "utf8");
    const parsed = JSON.parse(raw) as Partial<LockPayload>;
    const now = Date.now();
    if (
      typeof parsed.host === "string" &&
      parsed.host === os.hostname() &&
      typeof parsed.pid === "number" &&
      !isLocalPidAlive(parsed.pid)
    ) {
      return true;
    }
    if (typeof parsed.createdAt === "number" && now - parsed.createdAt > staleMs) {
      return true;
    }
  } catch {
    // Unparseable or half-written lock: fall back to mtime check
  }
  try {
    const stat = fs.statSync(lockPath);
    return Date.now() - stat.mtimeMs > staleMs;
  } catch {
    return true;
  }
}

function acquireLockSync(lockPath: string, options?: FileLockOptions): string {
  const timeoutMs = options?.timeoutMs ?? DEFAULT_LOCK_TIMEOUT_MS;
  const staleMs = options?.staleMs ?? DEFAULT_LOCK_STALE_MS;
  const retryMs = options?.retryMs ?? DEFAULT_LOCK_RETRY_MS;
  const deadline = Date.now() + timeoutMs;
  const token = `${process.pid}-${Date.now()}-${crypto.randomBytes(6).toString("hex")}`;

  fs.mkdirSync(path.dirname(lockPath), { recursive: true });

  for (;;) {
    try {
      const fd = fs.openSync(lockPath, "wx", 0o600);
      try {
        const payload: LockPayload = {
          token,
          pid: process.pid,
          host: os.hostname(),
          createdAt: Date.now(),
        };
        fs.writeFileSync(fd, `${JSON.stringify(payload)}\n`, "utf8");
      } finally {
        fs.closeSync(fd);
      }
      return token;
    } catch (err) {
      const code = (err as NodeJS.ErrnoException)?.code;
      if (code !== "EEXIST") throw err;

      if (isLockStale(lockPath, staleMs)) {
        try {
          fs.rmSync(lockPath, { force: true });
          continue;
        } catch {
          // Another contender may have cleaned it up first
        }
      }

      if (Date.now() >= deadline) {
        throw new Error(`Timed out after ${timeoutMs}ms waiting for storage lock: ${lockPath}`);
      }
      sleepSync(retryMs);
    }
  }
}

function releaseLockSync(lockPath: string, token: string): void {
  try {
    if (!fs.existsSync(lockPath)) return;
    const raw = fs.readFileSync(lockPath, "utf8");
    const parsed = JSON.parse(raw) as Partial<LockPayload>;
    if (parsed.token && parsed.token !== token) {
      // Lock was reclaimed after exceeding stale threshold; never delete another owner's lock
      return;
    }
    fs.rmSync(lockPath, { force: true });
  } catch {
    // Ignore cleanup race if already removed
  }
}

/**
 * Executes a synchronous critical section protected by an exclusive, stale-recovering `.lock` file
 * compatible with dsh-mnemon's `.memories.lock` and `.index.lock` discipline.
 */
export function withFileLockSync<T>(lockPath: string, fn: () => T, options?: FileLockOptions): T {
  const token = acquireLockSync(lockPath, options);
  try {
    return fn();
  } finally {
    releaseLockSync(lockPath, token);
  }
}

/**
 * Async wrapper for exclusive file-locked operations without blocking the event loop while waiting.
 */
export async function withFileLock<T>(lockPath: string, fn: () => Promise<T> | T, options?: FileLockOptions): Promise<T> {
  const timeoutMs = options?.timeoutMs ?? DEFAULT_LOCK_TIMEOUT_MS;
  const staleMs = options?.staleMs ?? DEFAULT_LOCK_STALE_MS;
  const retryMs = options?.retryMs ?? DEFAULT_LOCK_RETRY_MS;
  const deadline = Date.now() + timeoutMs;
  const token = `${process.pid}-${Date.now()}-${crypto.randomBytes(6).toString("hex")}`;

  fs.mkdirSync(path.dirname(lockPath), { recursive: true });

  for (;;) {
    try {
      const fd = fs.openSync(lockPath, "wx", 0o600);
      try {
        const payload: LockPayload = {
          token,
          pid: process.pid,
          host: os.hostname(),
          createdAt: Date.now(),
        };
        fs.writeFileSync(fd, `${JSON.stringify(payload)}\n`, "utf8");
      } finally {
        fs.closeSync(fd);
      }
      break;
    } catch (err) {
      const code = (err as NodeJS.ErrnoException)?.code;
      if (code !== "EEXIST") throw err;
      if (isLockStale(lockPath, staleMs)) {
        try {
          fs.rmSync(lockPath, { force: true });
          continue;
        } catch {
          // retry
        }
      }
      if (Date.now() >= deadline) {
        throw new Error(`Timed out after ${timeoutMs}ms waiting for storage lock: ${lockPath}`);
      }
      await new Promise((resolve) => setTimeout(resolve, retryMs));
    }
  }

  try {
    return await fn();
  } finally {
    releaseLockSync(lockPath, token);
  }
}
