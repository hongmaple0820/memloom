import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import { createMemloomDispatcher, loadWorkbenchHtml } from "../mcp/dispatcher.js";
import { inspectStorageScope } from "../store/storage-scope.js";
import { runAutoUpdateCycle } from "../system/versions.js";
import { clearStudioSession, writeStudioSession } from "./studio-launcher.js";

export interface StudioServerOptions {
  port?: number;
  vaultHome?: string;
  workspacePath?: string;
  token?: string;
  idleTimeoutMs?: number;
  registerSession?: boolean;
  allowLocalhostOrigins?: boolean;
  onIdleShutdown?: () => void;
}

export interface RunningStudioServer {
  port: number;
  url: string;
  authenticatedUrl: string;
  token: string;
  close(): Promise<void>;
}

const MAX_BODY_BYTES = 4 * 1024 * 1024;
const COOKIE_NAME = "memloom_studio_token";

function parseCookies(header?: string): Record<string, string> {
  const out: Record<string, string> = {};
  if (!header) return out;
  for (const part of header.split(";")) {
    const idx = part.indexOf("=");
    if (idx <= 0) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    if (k) out[k] = decodeURIComponent(v);
  }
  return out;
}

function isAllowedOrigin(origin: string | undefined, port: number, allowLocalhostOrigins = false): boolean {
  if (!origin) return true;
  const clean = origin.trim().toLowerCase();
  if (clean === `http://127.0.0.1:${port}` || clean === `http://localhost:${port}`) {
    return true;
  }
  if (!allowLocalhostOrigins) return false;
  if (clean === "null") return true;
  return /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/i.test(clean) || /^(wails|https?):\/\/wails\.localhost(:\d+)?$/i.test(clean);
}

function buildCorsHeaders(origin: string | undefined, allowLocalhostOrigins: boolean): Record<string, string> {
  if (!allowLocalhostOrigins || !origin) return {};
  const clean = origin.trim();
  return {
    "Access-Control-Allow-Origin": clean.toLowerCase() === "null" ? "*" : clean,
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, X-Memloom-Token",
    "Access-Control-Max-Age": "600",
    Vary: "Origin",
  };
}

function constantTimeEquals(a: string, b: string): boolean {
  const ba = Buffer.from(a, "utf8");
  const bb = Buffer.from(b, "utf8");
  if (ba.length !== bb.length) return false;
  return crypto.timingSafeEqual(ba, bb);
}

/**
 * Starts the Standalone Web Studio HTTP + SSE Server (`127.0.0.1` loopback-only):
 * - Reuses the self-contained single-file `workbench.html` + `createMemloomDispatcher()`
 * - Guards all routes with per-session CSPRNG token + strict loopback Origin check
 * - Broadcasts real-time SSE `update` events when Turn Audit / Runtime / Docs change across any terminal Agent
 */
export async function startStudioServer(options: StudioServerOptions = {}): Promise<RunningStudioServer> {
  const token = options.token || crypto.randomBytes(24).toString("hex");
  const dispatcher = createMemloomDispatcher({
    vaultHome: options.vaultHome,
    workspacePath: options.workspacePath,
    defaultSourceAgent: "studio",
    defaultChannel: "studio",
    exposeAppOnlyTools: true,
  });
  dispatcher.getEngine().queue.startAutoSync();
  if (process.env.NODE_ENV !== "test") {
    dispatcher.getEngine().queue.startAutoUpdate(() => runAutoUpdateCycle(dispatcher.getEngine()));
  }

  const sseClients = new Set<http.ServerResponse>();
  let port = options.port ?? 0;
  let lastDigest = "";
  let lastActivityMs = Date.now();
  let debounceTimer: ReturnType<typeof setTimeout> | null = null;
  let idleTimer: ReturnType<typeof setInterval> | null = null;
  let closed = false;
  const watchers: fs.FSWatcher[] = [];

  const computeStateDigest = (): string => {
    const paths = dispatcher.getEngine().paths;
    const files = [paths.turnAuditPath, paths.runtimeJsonPath, paths.documentsIndexPath, paths.settingsPath];
    return files
      .map((f) => {
        try {
          const st = fs.statSync(f);
          return `${st.mtimeMs}:${st.size}`;
        } catch {
          return "0";
        }
      })
      .join("|");
  };

  lastDigest = computeStateDigest();

  const broadcastUpdate = (reason: string) => {
    const data = JSON.stringify({ reason, ts: Date.now() });
    for (const res of sseClients) {
      try {
        res.write(`event: update\ndata: ${data}\n\n`);
      } catch {
        sseClients.delete(res);
      }
    }
  };

  const checkAndNotify = (reason: string) => {
    const next = computeStateDigest();
    if (next !== lastDigest) {
      lastDigest = next;
      broadcastUpdate(reason);
    }
  };

  const scheduleCheck = (reason: string) => {
    if (debounceTimer) clearTimeout(debounceTimer);
    debounceTimer = setTimeout(() => {
      debounceTimer = null;
      checkAndNotify(reason);
    }, 200);
    debounceTimer.unref?.();
  };

  try {
    const paths = dispatcher.getEngine().paths;
    for (const dir of [paths.memloomStateDir, paths.runtimeDir, paths.documentsDir]) {
      if (fs.existsSync(dir)) {
        const w = fs.watch(dir, () => scheduleCheck("fs-watch"));
        watchers.push(w);
      }
    }
  } catch {
    // fallback cleanly to mtime poll below
  }

  const pollTimer = setInterval(() => {
    checkAndNotify("poll");
  }, 1500);
  pollTimer.unref?.();

  const allowLocalhostOrigins = Boolean(options.allowLocalhostOrigins);

  const server = http.createServer(async (req, res) => {
    const corsHeaders = buildCorsHeaders(req.headers.origin, allowLocalhostOrigins);
    try {
      const urlObj = new URL(req.url || "/", `http://127.0.0.1:${port || 80}`);
      const pathname = urlObj.pathname;

      if (!isAllowedOrigin(req.headers.origin, port, allowLocalhostOrigins)) {
        res.writeHead(403, { "Content-Type": "application/json; charset=utf-8", ...corsHeaders });
        res.end(JSON.stringify({ error: "Forbidden cross-origin request" }));
        return;
      }

      if (req.method === "OPTIONS" && allowLocalhostOrigins) {
        res.writeHead(204, corsHeaders);
        res.end();
        return;
      }

      const headerToken = typeof req.headers["x-memloom-token"] === "string" ? req.headers["x-memloom-token"] : "";
      const queryToken = urlObj.searchParams.get("token") || "";
      const cookieToken = parseCookies(req.headers.cookie)[COOKIE_NAME] || "";
      const presented = headerToken || queryToken || cookieToken;
      const authorized = Boolean(presented && constantTimeEquals(presented, token));

      if (!authorized) {
        res.writeHead(401, { "Content-Type": "application/json; charset=utf-8", ...corsHeaders });
        res.end(JSON.stringify({ error: "Unauthorized: valid Memloom Studio token required" }));
        return;
      }

      lastActivityMs = Date.now();

      if (req.method === "GET" && pathname === "/api/health") {
        const eng = dispatcher.getEngine();
        res.writeHead(200, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...corsHeaders });
        res.end(
          JSON.stringify({
            ok: true,
            version: "5.0.0",
            pid: process.pid,
            vaultHome: eng.paths.home,
            storageScope: inspectStorageScope({ workspacePath: options.workspacePath }),
            queue: eng.queue.getStatus(),
          }),
        );
        return;
      }

      if (req.method === "GET" && (pathname === "/" || pathname === "/index.html")) {
        const baseHtml = loadWorkbenchHtml();
        const metaTags = `<meta name="memloom-web-studio" content="1" /><meta name="memloom-studio-token" content="${token}" />`;
        const html = baseHtml.includes("</head>")
          ? baseHtml.replace("</head>", `${metaTags}\n</head>`)
          : `${metaTags}\n${baseHtml}`;
        const headers: Record<string, string> = {
          "Content-Type": "text/html; charset=utf-8",
          "Cache-Control": "no-store",
          ...corsHeaders,
        };
        if (queryToken) {
          headers["Set-Cookie"] = `${COOKIE_NAME}=${encodeURIComponent(token)}; HttpOnly; SameSite=Strict; Path=/`;
        }
        res.writeHead(200, headers);
        res.end(html);
        return;
      }

      if (req.method === "GET" && pathname === "/api/events") {
        res.writeHead(200, {
          "Content-Type": "text/event-stream; charset=utf-8",
          "Cache-Control": "no-cache, no-transform",
          Connection: "keep-alive",
          ...corsHeaders,
        });
        res.write(`: connected\n\n`);
        sseClients.add(res);
        req.on("close", () => {
          sseClients.delete(res);
        });
        return;
      }

      if (req.method === "POST" && pathname === "/api/tool") {
        const chunks: Buffer[] = [];
        let total = 0;
        for await (const chunk of req) {
          const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk));
          total += buf.length;
          if (total > MAX_BODY_BYTES) {
            res.writeHead(413, { "Content-Type": "application/json; charset=utf-8", ...corsHeaders });
            res.end(JSON.stringify({ error: "Payload too large" }));
            return;
          }
          chunks.push(buf);
        }
        const parsed = JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}") as {
          name?: string;
          arguments?: Record<string, unknown>;
        };
        if (!parsed.name) {
          res.writeHead(400, { "Content-Type": "application/json; charset=utf-8", ...corsHeaders });
          res.end(JSON.stringify({ error: "Missing tool name" }));
          return;
        }
        const result = await dispatcher.callTool(parsed.name, parsed.arguments ?? {});
        scheduleCheck("tool-call");
        res.writeHead(200, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...corsHeaders });
        res.end(
          JSON.stringify({
            ok: !result.isError,
            structuredContent: result.structuredContent,
            content: result.content,
          }),
        );
        return;
      }

      res.writeHead(404, { "Content-Type": "application/json; charset=utf-8", ...corsHeaders });
      res.end(JSON.stringify({ error: "Not found" }));
    } catch (err) {
      res.writeHead(500, { "Content-Type": "application/json; charset=utf-8", ...corsHeaders });
      res.end(JSON.stringify({ error: String(err) }));
    }
  });

  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(options.port ?? 0, "127.0.0.1", () => {
      server.off("error", reject);
      const addr = server.address() as AddressInfo | null;
      if (addr) port = addr.port;
      resolve();
    });
  });

  const url = `http://127.0.0.1:${port}`;
  const authenticatedUrl = `${url}/?token=${encodeURIComponent(token)}`;
  const effectiveVaultHome = dispatcher.getEngine().paths.home;

  if (options.registerSession) {
    writeStudioSession(effectiveVaultHome, {
      pid: process.pid,
      port,
      url,
      authenticatedUrl,
      token,
      vaultHome: effectiveVaultHome,
      startedAt: new Date().toISOString(),
    });
  }

  const closeServer = async (): Promise<void> => {
    if (closed) return;
    closed = true;
    clearInterval(pollTimer);
    if (idleTimer) {
      clearInterval(idleTimer);
      idleTimer = null;
    }
    if (debounceTimer) {
      clearTimeout(debounceTimer);
      debounceTimer = null;
    }
    for (const w of watchers) {
      try {
        w.close();
      } catch {
        // ignore
      }
    }
    for (const client of sseClients) {
      try {
        client.end();
      } catch {
        // ignore
      }
    }
    sseClients.clear();
    dispatcher.getEngine().queue.stop();
    if (options.registerSession) {
      clearStudioSession(effectiveVaultHome, process.pid);
    }
    await new Promise<void>((resolve) => {
      server.close(() => resolve());
    });
  };

  const idleTimeoutMs = options.idleTimeoutMs ?? 0;
  if (idleTimeoutMs > 0) {
    const checkEvery = Math.min(30_000, Math.max(250, Math.floor(idleTimeoutMs / 4)));
    idleTimer = setInterval(() => {
      if (sseClients.size > 0) {
        lastActivityMs = Date.now();
        return;
      }
      if (Date.now() - lastActivityMs >= idleTimeoutMs) {
        void closeServer().then(() => {
          options.onIdleShutdown?.();
        });
      }
    }, checkEvery);
    idleTimer.unref?.();
  }

  return {
    port,
    url,
    authenticatedUrl,
    token,
    close: closeServer,
  };
}
