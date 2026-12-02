import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { normalizeProjectKey, nowIso, sha256 } from "../config.js";
import { parseFrontmatter } from "../store/frontmatter.js";
import { mnemonImportanceToNumber, RuntimeMemoryStore } from "../store/runtime.js";
import { MemorySpaceStore } from "../store/spaces.js";
import { TurnAuditStore } from "../store/turn-audit.js";
import { DocumentVault } from "../store/vault.js";
import type { VaultPaths } from "../types.js";

export type MnemonPackComponent = "runtime" | "documents" | "memory-spaces";
export type MnemonPackScope = "full" | MnemonPackComponent;

export interface MnemonPackManifest {
  format: "mnemonpack";
  version: 1;
  scope: MnemonPackScope;
  exportedAt: string;
  source: {
    plugin: "dsh-mnemon";
    pluginVersion: string;
  };
  components: MnemonPackComponent[];
  summary: Array<{
    component: MnemonPackComponent;
    files: number;
    bytes: number;
    items: number;
  }>;
}

export interface MnemonPackPreview {
  manifest: MnemonPackManifest;
  fileCount: number;
  expandedBytes: number;
  verifiedChecksums: boolean;
}

export interface MnemonPackImportReport {
  manifest: MnemonPackManifest;
  runtimeMerged: number;
  runtimeSkipped: number;
  docsMerged: number;
  docsConflictCopies: number;
  spacesMerged: number;
}

const MAX_EXPANDED_BYTES = 256 * 1024 * 1024;
const MAX_FILES = 4096;

// Precompute IEEE 802.3 CRC-32 lookup table
const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(buf: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc = CRC32_TABLE[(crc ^ buf[i]!) & 0xff]! ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function assertSafeArchivePath(entryPath: string): void {
  if (
    !entryPath ||
    entryPath.length > 512 ||
    entryPath.includes("\0") ||
    entryPath.includes("\\") ||
    entryPath.startsWith("/") ||
    /^[a-zA-Z]:/.test(entryPath)
  ) {
    throw new Error(`Unsafe Mnemon Pack entry path: ${entryPath}`);
  }
  const parts = entryPath.split("/");
  if (parts.some((p) => p === "" || p === "." || p === "..")) {
    throw new Error(`Unsafe path traversal segment in Mnemon Pack: ${entryPath}`);
  }
}

/**
 * Pure TypeScript, zero-dependency standard PKZIP encoder (`zlib.deflateRawSync`).
 * Produces standard ZIP files readable by dsh-mnemon (`fflate`), macOS, Windows Explorer, and `unzip`.
 */
export function encodeZipArchive(files: Record<string, Buffer>): Buffer {
  const names = Object.keys(files).sort();
  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let localOffset = 0;

  for (const name of names) {
    assertSafeArchivePath(name);
    const nameBytes = Buffer.from(name, "utf8");
    const rawData = files[name]!;
    const compressed = zlib.deflateRawSync(rawData);
    const useStore = compressed.length >= rawData.length;
    const payload = useStore ? rawData : compressed;
    const method = useStore ? 0 : 8;
    const checksum = crc32(rawData);

    // Local File Header (30 bytes + filename)
    const lfh = Buffer.alloc(30 + nameBytes.length);
    lfh.writeUInt32LE(0x04034b50, 0);
    lfh.writeUInt16LE(20, 4); // version needed
    lfh.writeUInt16LE(0x0800, 6); // UTF-8 flag
    lfh.writeUInt16LE(method, 8);
    lfh.writeUInt16LE(0, 10); // mod time
    lfh.writeUInt16LE(0x21, 12); // mod date
    lfh.writeUInt32LE(checksum, 14);
    lfh.writeUInt32LE(payload.length, 18);
    lfh.writeUInt32LE(rawData.length, 22);
    lfh.writeUInt16LE(nameBytes.length, 26);
    lfh.writeUInt16LE(0, 28);
    nameBytes.copy(lfh, 30);

    localParts.push(lfh, payload);

    // Central Directory Header (46 bytes + filename)
    const cdh = Buffer.alloc(46 + nameBytes.length);
    cdh.writeUInt32LE(0x02014b50, 0);
    cdh.writeUInt16LE(20, 4); // version made by
    cdh.writeUInt16LE(20, 6); // version needed
    cdh.writeUInt16LE(0x0800, 8); // UTF-8 flag
    cdh.writeUInt16LE(method, 10);
    cdh.writeUInt16LE(0, 12);
    cdh.writeUInt16LE(0x21, 14);
    cdh.writeUInt32LE(checksum, 16);
    cdh.writeUInt32LE(payload.length, 20);
    cdh.writeUInt32LE(rawData.length, 24);
    cdh.writeUInt16LE(nameBytes.length, 28);
    cdh.writeUInt16LE(0, 30);
    cdh.writeUInt16LE(0, 32);
    cdh.writeUInt16LE(0, 34);
    cdh.writeUInt16LE(0, 36);
    cdh.writeUInt32LE(0, 38);
    cdh.writeUInt32LE(localOffset, 42);
    nameBytes.copy(cdh, 46);

    centralParts.push(cdh);
    localOffset += lfh.length + payload.length;
  }

  const centralBuf = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(names.length, 8);
  eocd.writeUInt16LE(names.length, 10);
  eocd.writeUInt32LE(centralBuf.length, 12);
  eocd.writeUInt32LE(localOffset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, centralBuf, eocd]);
}

/**
 * Pure TypeScript standard PKZIP reader (`zlib.inflateRawSync`) with Zip-Slip & Zip-Bomb defenses.
 */
export function decodeZipArchive(zipBuf: Buffer): Record<string, Buffer> {
  // Locate End of Central Directory (EOCD) scanning backwards up to 65 KiB comment max
  let eocdPos = -1;
  const minPos = Math.max(0, zipBuf.length - 65557);
  for (let i = zipBuf.length - 22; i >= minPos; i--) {
    if (zipBuf.readUInt32LE(i) === 0x06054b50) {
      eocdPos = i;
      break;
    }
  }
  if (eocdPos < 0) {
    throw new Error("Invalid ZIP archive: missing End of Central Directory header");
  }

  const totalEntries = zipBuf.readUInt16LE(eocdPos + 10);
  if (totalEntries > MAX_FILES) {
    throw new Error(`Mnemon Pack exceeds maximum file count (${totalEntries} > ${MAX_FILES})`);
  }
  const cdSize = zipBuf.readUInt32LE(eocdPos + 12);
  const cdOffset = zipBuf.readUInt32LE(eocdPos + 16);
  if (cdOffset + cdSize > zipBuf.length) {
    throw new Error("Invalid ZIP archive: truncated Central Directory");
  }

  const out: Record<string, Buffer> = {};
  let expandedTotal = 0;
  let ptr = cdOffset;

  for (let i = 0; i < totalEntries; i++) {
    if (zipBuf.readUInt32LE(ptr) !== 0x02014b50) {
      throw new Error("Invalid ZIP Central Directory entry signature");
    }
    const method = zipBuf.readUInt16LE(ptr + 10);
    const expectedCrc = zipBuf.readUInt32LE(ptr + 16);
    const compSize = zipBuf.readUInt32LE(ptr + 20);
    const uncompSize = zipBuf.readUInt32LE(ptr + 24);
    const nameLen = zipBuf.readUInt16LE(ptr + 28);
    const extraLen = zipBuf.readUInt16LE(ptr + 30);
    const commentLen = zipBuf.readUInt16LE(ptr + 32);
    const lfhOffset = zipBuf.readUInt32LE(ptr + 42);

    const entryName = zipBuf.subarray(ptr + 46, ptr + 46 + nameLen).toString("utf8");
    ptr += 46 + nameLen + extraLen + commentLen;

    // Skip directory pseudo-entries
    if (entryName.endsWith("/")) continue;
    assertSafeArchivePath(entryName);

    expandedTotal += uncompSize;
    if (expandedTotal > MAX_EXPANDED_BYTES) {
      throw new Error(`Mnemon Pack expanded size exceeds 256 MiB limit`);
    }

    if (zipBuf.readUInt32LE(lfhOffset) !== 0x04034b50) {
      throw new Error(`Corrupt Local File Header for ${entryName}`);
    }
    const lfhNameLen = zipBuf.readUInt16LE(lfhOffset + 26);
    const lfhExtraLen = zipBuf.readUInt16LE(lfhOffset + 28);
    const dataStart = lfhOffset + 30 + lfhNameLen + lfhExtraLen;
    const compSlice = zipBuf.subarray(dataStart, dataStart + compSize);

    let data: Buffer;
    if (method === 0) {
      data = Buffer.from(compSlice);
    } else if (method === 8) {
      data = zlib.inflateRawSync(compSlice, { maxOutputLength: MAX_EXPANDED_BYTES });
    } else {
      throw new Error(`Unsupported ZIP compression method ${method} on ${entryName}`);
    }

    if (data.length !== uncompSize || crc32(data) !== expectedCrc) {
      throw new Error(`CRC-32 or length integrity failure on ${entryName}`);
    }
    out[entryName] = data;
  }

  return out;
}

/**
 * 100% dsh-mnemon-Interoperable `Mnemon Pack (.zip)` Export, Preview & Non-Destructive Merge Engine.
 */
export class MnemonPackManager {
  constructor(
    private readonly paths: VaultPaths,
    private readonly runtime: RuntimeMemoryStore,
    private readonly docs: DocumentVault,
    private readonly spaces: MemorySpaceStore,
    private readonly audit?: TurnAuditStore,
  ) {}

  flushAllCompatFiles(): void {
    this.runtime.flushCompatFiles();
    this.docs.flushCompatFiles();
    this.spaces.flushCompatRegistry();
  }

  collectPackFiles(scope: MnemonPackScope = "full"): {
    files: Record<string, Buffer>;
    manifest: MnemonPackManifest;
  } {
    this.flushAllCompatFiles();

    const components: MnemonPackComponent[] =
      scope === "full" ? ["runtime", "documents", "memory-spaces"] : [scope];

    const payloadFiles: Record<string, Buffer> = {};
    const summary: MnemonPackManifest["summary"] = [];

    if (components.includes("runtime")) {
      let count = 0;
      let bytes = 0;
      const rtItems = this.runtime.list({ validity: "active" }).filter((f) => f.tier === "L0" || f.tier === "L1").length;
      for (const name of ["memories.json", "USER.md", "MEMORY.md"]) {
        const p = path.join(this.paths.runtimeDir, name);
        if (fs.existsSync(p)) {
          const buf = fs.readFileSync(p);
          payloadFiles[`payload/runtime/${name}`] = buf;
          count++;
          bytes += buf.length;
        }
      }
      summary.push({ component: "runtime", files: count, bytes, items: rtItems });
    }

    if (components.includes("documents")) {
      let count = 0;
      let bytes = 0;
      const docCount = this.docs.readIndex().documents.length;
      if (fs.existsSync(this.paths.documentsIndexPath)) {
        const buf = fs.readFileSync(this.paths.documentsIndexPath);
        payloadFiles["payload/documents/index.json"] = buf;
        count++;
        bytes += buf.length;
      }
      for (const sub of ["active", "archived"] as const) {
        const dir = path.join(this.paths.documentsDir, sub);
        if (!fs.existsSync(dir)) continue;
        for (const f of fs.readdirSync(dir)) {
          if (!f.endsWith(".md")) continue;
          const buf = fs.readFileSync(path.join(dir, f));
          payloadFiles[`payload/documents/${sub}/${f}`] = buf;
          count++;
          bytes += buf.length;
        }
      }
      summary.push({ component: "documents", files: count, bytes, items: docCount });
    }

    if (components.includes("memory-spaces")) {
      let count = 0;
      let bytes = 0;
      const spList = this.spaces.listWithStats();
      if (fs.existsSync(this.paths.spacesRegistryPath)) {
        const buf = fs.readFileSync(this.paths.spacesRegistryPath);
        payloadFiles["payload/data/.dsh-memory-bodies.json"] = buf;
        count++;
        bytes += buf.length;
      }
      if (fs.existsSync(this.paths.dataDir)) {
        for (const entry of fs.readdirSync(this.paths.dataDir, { withFileTypes: true })) {
          if (!entry.isDirectory()) continue;
          const spDir = path.join(this.paths.dataDir, entry.name);
          for (const fname of ["insights.jsonl", "edges.json", "mnemon.db"]) {
            const fp = path.join(spDir, fname);
            if (fs.existsSync(fp)) {
              const buf = fs.readFileSync(fp);
              payloadFiles[`payload/data/${entry.name}/${fname}`] = buf;
              count++;
              bytes += buf.length;
            }
          }
        }
      }
      summary.push({ component: "memory-spaces", files: count, bytes, items: spList.length });
    }

    const checksumMap: Record<string, string> = {};
    for (const [rel, buf] of Object.entries(payloadFiles)) {
      checksumMap[rel] = sha256(buf);
    }

    const manifest: MnemonPackManifest = {
      format: "mnemonpack",
      version: 1,
      scope,
      exportedAt: nowIso(),
      source: {
        plugin: "dsh-mnemon",
        pluginVersion: "3.0.0-memloom",
      },
      components,
      summary,
    };

    const manifestBuf = Buffer.from(`${JSON.stringify(manifest, null, 2)}\n`, "utf8");
    checksumMap["manifest.json"] = sha256(manifestBuf);
    const checksumsBuf = Buffer.from(
      `${JSON.stringify({ algorithm: "sha256", files: checksumMap }, null, 2)}\n`,
      "utf8",
    );

    return {
      manifest,
      files: {
        "manifest.json": manifestBuf,
        "checksums.json": checksumsBuf,
        ...payloadFiles,
      },
    };
  }

  exportPackZip(scope: MnemonPackScope = "full", outputPath?: string): { zipBuffer: Buffer; manifest: MnemonPackManifest } {
    const { files, manifest } = this.collectPackFiles(scope);
    const zipBuffer = encodeZipArchive(files);
    if (outputPath) {
      fs.mkdirSync(path.dirname(outputPath), { recursive: true });
      fs.writeFileSync(outputPath, zipBuffer);
    }
    return { zipBuffer, manifest };
  }

  previewPackZip(zipInput: Buffer | string): MnemonPackPreview & { files: Record<string, Buffer> } {
    const zipBuf = typeof zipInput === "string" ? fs.readFileSync(zipInput) : zipInput;
    const files = decodeZipArchive(zipBuf);

    const mfBuf = files["manifest.json"];
    const csBuf = files["checksums.json"];
    if (!mfBuf || !csBuf) {
      throw new Error("Invalid Mnemon Pack: missing manifest.json or checksums.json");
    }

    const manifest = JSON.parse(mfBuf.toString("utf8")) as MnemonPackManifest;
    if (manifest.format !== "mnemonpack" || manifest.version !== 1) {
      throw new Error(`Unsupported Pack format/version: ${String(manifest.format)}@${String(manifest.version)}`);
    }

    const checksums = JSON.parse(csBuf.toString("utf8")) as {
      algorithm?: string;
      files?: Record<string, string>;
    };
    if (checksums.algorithm !== "sha256" || !checksums.files) {
      throw new Error("Invalid Mnemon Pack checksums.json");
    }

    for (const [relPath, expectedHash] of Object.entries(checksums.files)) {
      const target = files[relPath];
      if (!target) {
        throw new Error(`Mnemon Pack missing declared file: ${relPath}`);
      }
      const actualHash = sha256(target);
      if (actualHash !== expectedHash) {
        throw new Error(`Mnemon Pack SHA-256 mismatch on ${relPath}`);
      }
    }

    const expandedBytes = Object.values(files).reduce((s, b) => s + b.length, 0);
    return {
      manifest,
      fileCount: Object.keys(files).length,
      expandedBytes,
      verifiedChecksums: true,
      files,
    };
  }

  /**
   * Safely merges a verified `Mnemon Pack (.zip)` without overwriting divergent local documents.
   */
  importPackZip(zipInput: Buffer | string): MnemonPackImportReport {
    const { manifest, files } = this.previewPackZip(zipInput);
    let runtimeMerged = 0;
    let runtimeSkipped = 0;
    let docsMerged = 0;
    let docsConflictCopies = 0;
    let spacesMerged = 0;

    // 1. Safe merge Runtime entries
    const rtBuf = files["payload/runtime/memories.json"];
    if (rtBuf) {
      const parsed = JSON.parse(rtBuf.toString("utf8")) as {
        entries?: Array<{
          content?: string;
          target?: "user" | "memory";
          importance?: string | number;
          pinned?: boolean;
          branches?: string[];
        }>;
      };
      for (const entry of parsed.entries ?? []) {
        if (!entry.content?.trim()) continue;
        const res = this.runtime.add({
          content: entry.content,
          target: entry.target === "user" ? "user" : "memory",
          importance: mnemonImportanceToNumber(entry.importance),
          pinned: entry.pinned,
          branches: entry.branches,
          sourceAgent: "mnemonpack",
        });
        if (res.created) runtimeMerged++;
        else runtimeSkipped++;
      }
    }

    // 2. Safe merge Documents (preserve divergent ID conflicts side-by-side!)
    const docIdxBuf = files["payload/documents/index.json"];
    if (docIdxBuf) {
      const parsedIdx = JSON.parse(docIdxBuf.toString("utf8")) as {
        documents?: Array<{
          id?: string;
          title?: string;
          description?: string;
          status?: "active" | "archived";
          relativePath?: string;
          sourcePaths?: string[];
          sessionIds?: string[];
          memoryBodyIds?: string[];
        }>;
      };
      for (const item of parsedIdx.documents ?? []) {
        if (!item.id || !item.relativePath) continue;
        const mdBuf = files[`payload/${item.relativePath}`];
        if (!mdBuf) continue;
        const parsedMd = parseFrontmatter(mdBuf.toString("utf8"));
        const body = parsedMd.body.trim() || item.description || item.title || "Note";
        const title = item.title || String(parsedMd.data.title || item.id);
        const incomingHash = sha256(`${title}\n${body}`);

        const existing = this.docs.get(item.id);
        if (existing) {
          if (existing.contentHash === incomingHash) continue;
          // Divergent content under same ID -> preserve incoming copy under a conflict ID without overwriting local!
          const conflictId = `${item.id}-import-${incomingHash.slice(0, 6)}`;
          if (!this.docs.get(conflictId)) {
            this.docs.upsert({
              id: conflictId,
              title: `${title} (import conflict)`,
              description: item.description,
              body,
              status: item.status,
              project: item.memoryBodyIds?.[0],
              sourcePaths: item.sourcePaths,
              sessionIds: item.sessionIds,
              sourceAgent: "mnemonpack",
            });
            docsConflictCopies++;
          }
          continue;
        }

        this.docs.upsert({
          id: item.id,
          title,
          description: item.description,
          body,
          status: item.status,
          project: item.memoryBodyIds?.[0],
          sourcePaths: item.sourcePaths,
          sessionIds: item.sessionIds,
          sourceAgent: "mnemonpack",
        });
        docsMerged++;
      }
    }

    // 3. Safe merge Memory Spaces (`data/.dsh-memory-bodies.json` + `<space>/insights.jsonl`)
    const spRegBuf = files["payload/data/.dsh-memory-bodies.json"];
    if (spRegBuf) {
      const reg = JSON.parse(spRegBuf.toString("utf8")) as {
        spaces?: Array<{ id?: string; name?: string; description?: string; active?: boolean }>;
        bodies?: Array<{ id?: string; name?: string; description?: string; active?: boolean }>;
      };
      const items = reg.spaces ?? reg.bodies ?? [];
      for (const sp of items) {
        if (!sp.id) continue;
        const normId = normalizeProjectKey(sp.id);
        if (!this.spaces.get(normId)) {
          this.spaces.upsert({
            id: normId,
            name: sp.name || normId,
            description: sp.description,
            recallEnabled: sp.active !== false,
          });
          spacesMerged++;
        }
      }
    }

    for (const [archivePath, buf] of Object.entries(files)) {
      const m = archivePath.match(/^payload\/data\/([^/]+)\/insights\.jsonl$/);
      if (!m?.[1]) continue;
      const spaceId = normalizeProjectKey(m[1]);
      const lines = buf.toString("utf8").split(/\r?\n/).filter(Boolean);
      for (const line of lines) {
        try {
          const row = JSON.parse(line) as { id?: string; content?: string; category?: string; importance?: number; deletedAt?: string };
          if (!row.content || row.deletedAt) continue;
          const res = this.runtime.add({
            id: row.id,
            content: row.content,
            domain: spaceId,
            spaceId,
            tier: "L2",
            importance: row.importance,
            sourceAgent: "mnemonpack",
          });
          if (res.created) runtimeMerged++;
        } catch {
          // ignore malformed line
        }
      }
    }

    this.audit?.record({
      operation: "pack_import",
      targetSpace: "global",
      summary: `Imported Mnemon Pack (${manifest.scope}): +${runtimeMerged} runtime, +${docsMerged} docs (${docsConflictCopies} conflict copies), +${spacesMerged} spaces`,
      sourceAgent: "memloom-pack",
    });

    return {
      manifest,
      runtimeMerged,
      runtimeSkipped,
      docsMerged,
      docsConflictCopies,
      spacesMerged,
    };
  }
}
