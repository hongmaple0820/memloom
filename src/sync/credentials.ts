import fs from "node:fs";
import path from "node:path";
import { readJsonSafe } from "../config.js";

export interface LocalCredentials {
  e2eePassphrase?: string;
  s3AccessKeyId?: string;
  s3SecretAccessKey?: string;
  webdavUsername?: string;
  webdavPassword?: string;
  gitToken?: string;
  llmApiKey?: string;
}

export interface CredentialsPresence {
  hasE2eePassphrase: boolean;
  hasS3Credentials: boolean;
  hasWebdavCredentials: boolean;
  hasGitToken: boolean;
  hasLlmApiKey: boolean;
}

/**
 * Stores sensitive credentials strictly locally in `<MEMLOOM_HOME>/credentials.local.json` (mode 0600).
 * Never synced to cloud remotes, never included in snapshots, and never echoed back to UI or LLM tools.
 */
export class CredentialsStore {
  readonly filePath: string;

  constructor(vaultHome: string) {
    const legacyPath = path.join(vaultHome, "credentials.local.json");
    this.filePath = path.join(vaultHome, "state", "memloom", "credentials.local.json");
    if (!fs.existsSync(this.filePath) && fs.existsSync(legacyPath)) {
      try {
        fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
        fs.copyFileSync(legacyPath, this.filePath);
      } catch {
        // non-blocking
      }
    }
  }

  get(): LocalCredentials {
    return readJsonSafe<LocalCredentials>(this.filePath, {});
  }

  getPresence(): CredentialsPresence {
    const c = this.get();
    return {
      hasE2eePassphrase: Boolean(c.e2eePassphrase),
      hasS3Credentials: Boolean(c.s3AccessKeyId && c.s3SecretAccessKey),
      hasWebdavCredentials: Boolean(c.webdavUsername && c.webdavPassword),
      hasGitToken: Boolean(c.gitToken),
      hasLlmApiKey: Boolean(c.llmApiKey),
    };
  }

  update(patch: Partial<LocalCredentials>): CredentialsPresence {
    const current = this.get();
    const next: LocalCredentials = { ...current };
    for (const [k, v] of Object.entries(patch) as Array<[keyof LocalCredentials, string | undefined]>) {
      if (v === undefined) continue;
      if (v === "") {
        delete next[k];
      } else {
        next[k] = v;
      }
    }
    fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
    fs.writeFileSync(this.filePath, `${JSON.stringify(next, null, 2)}\n`, { encoding: "utf8", mode: 0o600 });
    return this.getPresence();
  }
}
