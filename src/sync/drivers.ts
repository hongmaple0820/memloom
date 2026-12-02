import { execFileSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { atomicWriteFileSync } from "../config.js";
import type { SyncRemoteConfig } from "../types.js";
import type { LocalCredentials } from "./credentials.js";

export interface SyncRemoteDriver {
  readonly provider: SyncRemoteConfig["provider"];
  testConnection(): Promise<{ ok: boolean; detail: string }>;
  getObject(key: string): Promise<string | null>;
  putObject(key: string, content: string): Promise<void>;
  finalizePush?(message: string): Promise<void>;
}

/**
 * 1. Local Sync Folder Driver (OneDrive / iCloud / Dropbox / Jianguoyun / Baidu Sync Disk)
 */
export class FolderSyncDriver implements SyncRemoteDriver {
  readonly provider = "folder" as const;
  private readonly rootDir: string;

  constructor(folderPath: string) {
    if (!folderPath?.trim()) {
      throw new Error("Sync folder path is required for folder provider.");
    }
    this.rootDir = path.join(path.resolve(folderPath.trim()), "memloom-vault-v2");
  }

  async testConnection(): Promise<{ ok: boolean; detail: string }> {
    fs.mkdirSync(this.rootDir, { recursive: true });
    return { ok: true, detail: `Sync folder ready: ${this.rootDir}` };
  }

  async getObject(key: string): Promise<string | null> {
    const full = path.join(this.rootDir, ...key.split("/"));
    if (!fs.existsSync(full)) return null;
    return fs.readFileSync(full, "utf8");
  }

  async putObject(key: string, content: string): Promise<void> {
    const full = path.join(this.rootDir, ...key.split("/"));
    atomicWriteFileSync(full, content);
  }
}

/**
 * 2. Native WebDAV Driver (Jianguoyun / Nextcloud / Synology NAS / Alist -> AliyunDrive, Baidu, Quark, 115)
 */
export class WebDavSyncDriver implements SyncRemoteDriver {
  readonly provider = "webdav" as const;
  private readonly baseUrl: string;
  private readonly authHeader?: string;
  private readonly ensuredDirs = new Set<string>();

  constructor(endpointUrl: string, username?: string, password?: string) {
    if (!endpointUrl?.trim()) {
      throw new Error("WebDAV endpoint URL is required.");
    }
    this.baseUrl = `${endpointUrl.trim().replace(/\/+$/, "")}/memloom-v2`;
    if (username && password) {
      const token = Buffer.from(`${username}:${password}`, "utf8").toString("base64");
      this.authHeader = `Basic ${token}`;
    }
  }

  private headers(extra?: Record<string, string>): Record<string, string> {
    const h: Record<string, string> = { ...(extra ?? {}) };
    if (this.authHeader) h.Authorization = this.authHeader;
    return h;
  }

  private async ensureCollection(dirRel: string): Promise<void> {
    const parts = dirRel.split("/").filter(Boolean);
    let cur = this.baseUrl;
    const ensureUrl = async (u: string) => {
      if (this.ensuredDirs.has(u)) return;
      const res = await fetch(u, { method: "MKCOL", headers: this.headers() });
      // 201 Created, 405 Method Not Allowed (already exists), or 301/200 are all acceptable
      if (res.status === 201 || res.status === 405 || res.ok) {
        this.ensuredDirs.add(u);
        return;
      }
      if (res.status === 401 || res.status === 403) {
        throw new Error(`WebDAV authentication failed (${res.status})`);
      }
    };

    await ensureUrl(`${cur}/`);
    for (const part of parts) {
      cur = `${cur}/${encodeURIComponent(part)}`;
      await ensureUrl(`${cur}/`);
    }
  }

  async testConnection(): Promise<{ ok: boolean; detail: string }> {
    const res = await fetch(`${this.baseUrl}/`, {
      method: "PROPFIND",
      headers: this.headers({ Depth: "0" }),
    });
    if (res.status === 404) {
      await this.ensureCollection("");
      return { ok: true, detail: `WebDAV connected & initialized collection at ${this.baseUrl}` };
    }
    if (res.ok || res.status === 207) {
      return { ok: true, detail: `WebDAV connected (${res.status}) at ${this.baseUrl}` };
    }
    return { ok: false, detail: `WebDAV HTTP ${res.status}: ${res.statusText}` };
  }

  async getObject(key: string): Promise<string | null> {
    const encoded = key.split("/").map(encodeURIComponent).join("/");
    const res = await fetch(`${this.baseUrl}/${encoded}`, {
      method: "GET",
      headers: this.headers(),
    });
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`WebDAV GET ${key} failed: HTTP ${res.status}`);
    return await res.text();
  }

  async putObject(key: string, content: string): Promise<void> {
    const segs = key.split("/").filter(Boolean);
    const dirRel = segs.slice(0, -1).join("/");
    await this.ensureCollection(dirRel);
    const encoded = segs.map(encodeURIComponent).join("/");
    const res = await fetch(`${this.baseUrl}/${encoded}`, {
      method: "PUT",
      headers: this.headers({ "Content-Type": "application/json; charset=utf-8" }),
      body: content,
    });
    if (!res.ok && res.status !== 201 && res.status !== 204) {
      throw new Error(`WebDAV PUT ${key} failed: HTTP ${res.status}`);
    }
  }
}

function hmacSha256(key: Buffer | string, data: string): Buffer {
  return crypto.createHmac("sha256", key).update(data, "utf8").digest();
}

function sha256Hex(data: string): string {
  return crypto.createHash("sha256").update(data, "utf8").digest("hex");
}

function encodeRfc3986Path(pathStr: string): string {
  return pathStr
    .split("/")
    .map((seg) =>
      encodeURIComponent(seg).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`),
    )
    .join("/");
}

/**
 * 3. Zero-SDK Native S3 Signature V4 Driver
 * Compatible with AWS S3, Cloudflare R2, MinIO, Aliyun OSS, Tencent COS.
 */
export class S3SigV4SyncDriver implements SyncRemoteDriver {
  readonly provider = "s3" as const;
  private readonly endpointOrigin: string;
  private readonly basePathPrefix: string;
  private readonly bucket: string;
  private readonly region: string;
  private readonly accessKeyId: string;
  private readonly secretAccessKey: string;

  constructor(opts: {
    endpoint: string;
    bucket: string;
    region?: string;
    accessKeyId: string;
    secretAccessKey: string;
  }) {
    if (!opts.endpoint?.trim() || !opts.bucket?.trim()) {
      throw new Error("S3 endpoint and bucket are required.");
    }
    if (!opts.accessKeyId || !opts.secretAccessKey) {
      throw new Error("S3 AccessKeyId and SecretAccessKey are required.");
    }
    const parsed = new URL(opts.endpoint.trim());
    this.endpointOrigin = parsed.origin;
    this.basePathPrefix = parsed.pathname.replace(/\/+$/, "");
    this.bucket = opts.bucket.trim();
    this.region = opts.region?.trim() || "auto";
    this.accessKeyId = opts.accessKeyId.trim();
    this.secretAccessKey = opts.secretAccessKey.trim();
  }

  private signRequest(method: string, objectKey: string, payload: string) {
    const now = new Date();
    const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, "");
    const dateStamp = amzDate.slice(0, 8);
    const canonicalUri = encodeRfc3986Path(
      `${this.basePathPrefix}/${this.bucket}/memloom-v2/${objectKey.replace(/^\/+/, "")}`,
    );
    const url = new URL(`${this.endpointOrigin}${canonicalUri}`);
    const host = url.host;
    const payloadHash = sha256Hex(payload);

    const canonicalHeaders = `host:${host}\nx-amz-content-sha256:${payloadHash}\nx-amz-date:${amzDate}\n`;
    const signedHeaders = "host;x-amz-content-sha256;x-amz-date";
    const canonicalRequest = [method, canonicalUri, "", canonicalHeaders, signedHeaders, payloadHash].join("\n");

    const credentialScope = `${dateStamp}/${this.region}/s3/aws4_request`;
    const stringToSign = ["AWS4-HMAC-SHA256", amzDate, credentialScope, sha256Hex(canonicalRequest)].join("\n");

    const kDate = hmacSha256(`AWS4${this.secretAccessKey}`, dateStamp);
    const kRegion = hmacSha256(kDate, this.region);
    const kService = hmacSha256(kRegion, "s3");
    const kSigning = hmacSha256(kService, "aws4_request");
    const signature = crypto.createHmac("sha256", kSigning).update(stringToSign, "utf8").digest("hex");

    const auth = `AWS4-HMAC-SHA256 Credential=${this.accessKeyId}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;
    return {
      url: url.toString(),
      headers: {
        Authorization: auth,
        "x-amz-date": amzDate,
        "x-amz-content-sha256": payloadHash,
      } as Record<string, string>,
    };
  }

  async testConnection(): Promise<{ ok: boolean; detail: string }> {
    const signed = this.signRequest("GET", "remote-manifest.json", "");
    const res = await fetch(signed.url, { method: "GET", headers: signed.headers });
    if (res.ok || res.status === 404) {
      return { ok: true, detail: `S3 SigV4 verified (${res.status}) on bucket '${this.bucket}'` };
    }
    const text = await res.text().catch(() => "");
    return { ok: false, detail: `S3 HTTP ${res.status}: ${text.slice(0, 140) || res.statusText}` };
  }

  async getObject(key: string): Promise<string | null> {
    const signed = this.signRequest("GET", key, "");
    const res = await fetch(signed.url, { method: "GET", headers: signed.headers });
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`S3 GET ${key} failed: HTTP ${res.status}`);
    return await res.text();
  }

  async putObject(key: string, content: string): Promise<void> {
    const signed = this.signRequest("PUT", key, content);
    const res = await fetch(signed.url, {
      method: "PUT",
      headers: {
        ...signed.headers,
        "Content-Type": "application/json; charset=utf-8",
      },
      body: content,
    });
    if (!res.ok) throw new Error(`S3 PUT ${key} failed: HTTP ${res.status}`);
  }
}

/**
 * 4. Git Repository Sync Driver (GitHub / Gitee / GitLab / Self-hosted / Local bare repo)
 */
export class GitSyncDriver implements SyncRemoteDriver {
  readonly provider = "git" as const;
  private readonly workDir: string;
  private readonly remoteUrl: string;
  private readonly branch: string;
  private prepared = false;

  constructor(vaultHome: string, remoteUrl: string, branch = "main", gitToken?: string) {
    if (!remoteUrl?.trim()) {
      throw new Error("Git remote URL or repository path is required.");
    }
    this.workDir = path.join(vaultHome, "sync-git-mirror");
    this.branch = branch.trim() || "main";
    const trimmed = remoteUrl.trim();
    if (gitToken && /^https:\/\//i.test(trimmed) && !trimmed.includes("@")) {
      this.remoteUrl = trimmed.replace(/^https:\/\//i, `https://oauth2:${encodeURIComponent(gitToken)}@`);
    } else {
      this.remoteUrl = trimmed;
    }
  }

  private runGit(args: string[], cwd = this.workDir): string {
    return execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
  }

  private ensureRepo(): void {
    if (this.prepared) return;
    fs.mkdirSync(this.workDir, { recursive: true });
    if (!fs.existsSync(path.join(this.workDir, ".git"))) {
      this.runGit(["init", "-b", this.branch]);
      this.runGit(["config", "user.name", "Memloom Sync"]);
      this.runGit(["config", "user.email", "memloom@local"]);
      this.runGit(["remote", "add", "origin", this.remoteUrl]);
    } else {
      try {
        this.runGit(["remote", "set-url", "origin", this.remoteUrl]);
      } catch {
        // ignore
      }
    }
    try {
      this.runGit(["fetch", "origin", this.branch]);
      this.runGit(["reset", "--hard", `origin/${this.branch}`]);
    } catch {
      // Remote branch may be empty on first push
    }
    this.prepared = true;
  }

  async testConnection(): Promise<{ ok: boolean; detail: string }> {
    try {
      const out = execFileSync("git", ["ls-remote", this.remoteUrl], {
        encoding: "utf8",
        stdio: ["ignore", "pipe", "pipe"],
      });
      return { ok: true, detail: `Git remote reachable (${out.split("\n").filter(Boolean).length} refs)` };
    } catch (err) {
      return { ok: false, detail: `Git error: ${String(err).slice(0, 180)}` };
    }
  }

  async getObject(key: string): Promise<string | null> {
    this.ensureRepo();
    const full = path.join(this.workDir, ...key.split("/"));
    if (!fs.existsSync(full)) return null;
    return fs.readFileSync(full, "utf8");
  }

  async putObject(key: string, content: string): Promise<void> {
    this.ensureRepo();
    const full = path.join(this.workDir, ...key.split("/"));
    atomicWriteFileSync(full, content);
  }

  async finalizePush(message: string): Promise<void> {
    this.ensureRepo();
    this.runGit(["add", "-A"]);
    const status = this.runGit(["status", "--porcelain"]);
    if (!status) return;
    this.runGit(["commit", "-m", message]);
    this.runGit(["push", "-u", "origin", `HEAD:${this.branch}`]);
  }
}

export function createSyncDriver(
  vaultHome: string,
  syncCfg: SyncRemoteConfig,
  creds: LocalCredentials,
): SyncRemoteDriver {
  switch (syncCfg.provider) {
    case "folder":
      return new FolderSyncDriver(syncCfg.folderPath || syncCfg.remoteUrl || "");
    case "webdav":
      return new WebDavSyncDriver(
        syncCfg.endpoint || syncCfg.remoteUrl || "",
        creds.webdavUsername,
        creds.webdavPassword,
      );
    case "s3":
      return new S3SigV4SyncDriver({
        endpoint: syncCfg.endpoint || syncCfg.remoteUrl || "",
        bucket: syncCfg.bucket || "",
        region: syncCfg.region || "auto",
        accessKeyId: creds.s3AccessKeyId || "",
        secretAccessKey: creds.s3SecretAccessKey || "",
      });
    case "git":
      return new GitSyncDriver(vaultHome, syncCfg.remoteUrl || "", syncCfg.branch || syncCfg.bucket || "main", creds.gitToken);
    default:
      throw new Error("Cloud sync provider is set to 'none'. Configure a provider first.");
  }
}
