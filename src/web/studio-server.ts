import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import zlib from "node:zlib";
import { createMemloomDispatcher, loadWorkbenchHtml } from "../mcp/dispatcher.js";
import { inspectStorageScope } from "../store/storage-scope.js";
import { resolveCurrentVersion } from "../system/version-info.js";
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
const GZIP_MIN_BYTES = 2048;
const COOKIE_NAME = "memloom_studio_token";
const TOOL_NAME_RE = /^[a-z0-9_:-]{1,96}$/i;
const AUTH_FAIL_WINDOW_MS = 60_000;
const AUTH_FAIL_MAX = 15;
const AUTH_LOCK_MS = 60_000;
const TOOL_RATE_WINDOW_MS = 10_000;
const TOOL_RATE_MAX = 300;
const FORBIDDEN_KEYS = new Set(["__proto__", "constructor", "prototype"]);
const LOCALHOST_ORIGIN_RE = /^https?:\/\/(127\.0\.0\.1|localhost)(:\d{1,5})?$/i;
const WAILS_ORIGIN_RE = /^(wails|https?):\/\/wails\.localhost(:\d{1,5})?$/i;

interface RateEntry {
  count: number;
  resetAt: number;
  lockedUntil?: number;
}

function parseCookies(header?: string): Record<string, string> {
  const out: Record<string, string> = {};
  if (!header) return out;
  for (const part of header.split(";")) {
    const idx = part.indexOf("=");
    if (idx <= 0) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    if (!k) continue;
    try {
      out[k] = decodeURIComponent(v);
    } catch {
      out[k] = v;
    }
  }
  return out;
}

/** Rejects unexpected Host headers to defend against DNS rebinding attacks. */
export function isAllowedHost(hostHeader: string | undefined, port: number): boolean {
  if (!hostHeader) return true;
  const clean = hostHeader.trim().toLowerCase();
  if (!clean) return false;
  if (clean === `127.0.0.1:${port}` || clean === `localhost:${port}` || clean === `[::1]:${port}`) {
    return true;
  }
  if (clean === "127.0.0.1" || clean === "localhost" || clean === "[::1]") {
    return true;
  }
  return false;
}

/** Strict origin allowlist: rejects `Origin: null` unless Magpie sandbox mode (`allowLocalhostOrigins`) is enabled. */
export function isAllowedOrigin(origin: string | undefined, port: number, allowLocalhostOrigins = false): boolean {
  if (!origin) return true;
  const clean = origin.trim().toLowerCase();
  if (!clean) return false;
  if (clean === "null") return Boolean(allowLocalhostOrigins);
  if (clean === `http://127.0.0.1:${port}` || clean === `http://localhost:${port}` || clean === `http://[::1]:${port}`) {
    return true;
  }
  if (!allowLocalhostOrigins) return false;
  return LOCALHOST_ORIGIN_RE.test(clean) || WAILS_ORIGIN_RE.test(clean);
}

/** Echoes a validated origin, or `*` only for opaque sandbox `Origin: null` under Magpie companion mode (no credentials). */
function buildCorsHeaders(origin: string | undefined, port: number, allowLocalhostOrigins: boolean): Record<string, string> {
  if (!allowLocalhostOrigins || !origin) return {};
  if (!isAllowedOrigin(origin, port, true)) return {};
  const isOpaqueNull = origin.trim().toLowerCase() === "null";
  return {
    "Access-Control-Allow-Origin": isOpaqueNull ? "*" : origin.trim(),
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, X-Memloom-Token",
    "Access-Control-Max-Age": "600",
    ...(isOpaqueNull ? {} : { Vary: "Origin" }),
  };
}

function buildSecurityHeaders(isHtml: boolean, allowLocalhostOrigins: boolean, port: number): Record<string, string> {
  const headers: Record<string, string> = {
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
    "Permissions-Policy": "camera=(), microphone=(), geolocation=(), payment=()",
    "Cross-Origin-Resource-Policy": allowLocalhostOrigins ? "cross-origin" : "same-origin",
  };
  if (isHtml) {
    if (allowLocalhostOrigins) {
      // Omit frame-ancestors under Magpie companion mode so Wails desktop (`http://wails.localhost`
      // or opaque sandbox) and Magpie Web proxy can embed/replace the plugin frame cleanly.
      const selfOrigin = `http://127.0.0.1:${port} http://localhost:${port}`;
      headers["Content-Security-Policy"] =
        `default-src 'none'; script-src 'self' 'unsafe-inline' ${selfOrigin}; style-src 'self' 'unsafe-inline' ${selfOrigin}; img-src 'self' data: blob: ${selfOrigin}; connect-src 'self' ${selfOrigin}; font-src 'self' data: ${selfOrigin}; base-uri 'none'; form-action 'none';`;
    } else {
      headers["Content-Security-Policy"] =
        "default-src 'none'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'; font-src 'self' data:; base-uri 'none'; form-action 'none'; frame-ancestors 'none';";
    }
  }
  return headers;
}

const MAX_SANITIZE_DEPTH = 20;

/** Recursively removes prototype-pollution keys and rejects excessively nested payloads. */
export function sanitizeArguments(value: unknown, depth = 0): unknown {
  if (depth > MAX_SANITIZE_DEPTH) {
    throw new RangeError(`Payload nesting depth exceeds ${MAX_SANITIZE_DEPTH}`);
  }
  if (value === null || typeof value !== "object") return value;
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeArguments(item, depth + 1));
  }
  const clean: Record<string, unknown> = Object.create(null);
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    if (FORBIDDEN_KEYS.has(k)) continue;
    clean[k] = sanitizeArguments(v, depth + 1);
  }
  return { ...clean };
}

function escapeHtmlAttr(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function sendBody(
  req: http.IncomingMessage,
  res: http.ServerResponse,
  status: number,
  body: string,
  headers: Record<string, string>,
): void {
  const buf = Buffer.from(body, "utf8");
  const acceptEnc = String(req.headers["accept-encoding"] || "");
  if (buf.byteLength >= GZIP_MIN_BYTES && /\bgzip\b/i.test(acceptEnc)) {
    const gz = zlib.gzipSync(buf, { level: 5 });
    const existingVary = headers.Vary || headers.vary;
    const vary = existingVary ? `${existingVary}, Accept-Encoding` : "Accept-Encoding";
    res.writeHead(status, { ...headers, "Content-Encoding": "gzip", Vary: vary });
    res.end(gz);
    return;
  }
  res.writeHead(status, headers);
  res.end(buf);
}

function touchRateMap(map: Map<string, RateEntry>, key: string, now: number, windowMs: number, max: number, lockMs = 0): { allowed: boolean; retryAfterSec: number } {
  if (map.size > 1024) {
    for (const [k, v] of map) {
      if (v.resetAt <= now && (!v.lockedUntil || v.lockedUntil <= now)) map.delete(k);
    }
  }
  let entry = map.get(key);
  if (entry?.lockedUntil && entry.lockedUntil > now) {
    return { allowed: false, retryAfterSec: Math.max(1, Math.ceil((entry.lockedUntil - now) / 1000)) };
  }
  if (!entry || entry.resetAt <= now) {
    entry = { count: 0, resetAt: now + windowMs };
    map.set(key, entry);
  }
  entry.count += 1;
  if (entry.count > max) {
    if (lockMs > 0) entry.lockedUntil = now + lockMs;
    return { allowed: false, retryAfterSec: Math.max(1, Math.ceil((lockMs || entry.resetAt - now) / 1000)) };
  }
  return { allowed: true, retryAfterSec: 0 };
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
    if (process.env.MEMLOOM_DISABLE_AUTO_SYNC !== "1") {
      dispatcher.getEngine().queue.startAutoSleep(async () => {
        const eng = dispatcher.getEngine();
        const r = await eng.sleep.runSleepCycleAsync({ llm: eng.llm, reviewLedger: eng.reviewLedger });
        return {
          detail: `spilled:${r.spilledL1ToL2},digests:${r.synthesizedDigestNotes.length},l3:${r.archivedL2FactsToL3 ?? 0}`,
        };
      });
    }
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
  const authFailMap = new Map<string, RateEntry>();
  const toolRateMap = new Map<string, RateEntry>();

  const server = http.createServer(async (req, res) => {
    const corsHeaders = buildCorsHeaders(req.headers.origin, port, allowLocalhostOrigins);
    const baseSec = buildSecurityHeaders(false, allowLocalhostOrigins, port);
    const clientIp = req.socket.remoteAddress || "127.0.0.1";
    try {
      const urlObj = new URL(req.url || "/", `http://127.0.0.1:${port || 80}`);
      const pathname = urlObj.pathname;

      if (!isAllowedHost(req.headers.host, port)) {
        sendBody(req, res, 403, JSON.stringify({ error: "Forbidden host header" }), {
          "Content-Type": "application/json; charset=utf-8",
          ...baseSec,
        });
        return;
      }

      if (!isAllowedOrigin(req.headers.origin, port, allowLocalhostOrigins)) {
        sendBody(req, res, 403, JSON.stringify({ error: "Forbidden cross-origin request" }), {
          "Content-Type": "application/json; charset=utf-8",
          ...baseSec,
        });
        return;
      }

      if (req.method === "OPTIONS" && allowLocalhostOrigins) {
        res.writeHead(204, { ...baseSec, ...corsHeaders });
        res.end();
        return;
      }

      if (req.method === "GET" && pathname === "/favicon.ico") {
        res.writeHead(204, { ...baseSec, "Cache-Control": "public, max-age=86400" });
        res.end();
        return;
      }

      const now = Date.now();
      const lockedEntry = authFailMap.get(clientIp);
      if (lockedEntry?.lockedUntil && lockedEntry.lockedUntil > now) {
        const retry = Math.max(1, Math.ceil((lockedEntry.lockedUntil - now) / 1000));
        sendBody(req, res, 429, JSON.stringify({ error: "Too many failed authentication attempts" }), {
          "Content-Type": "application/json; charset=utf-8",
          "Retry-After": String(retry),
          ...baseSec,
          ...corsHeaders,
        });
        return;
      }

      const headerToken = typeof req.headers["x-memloom-token"] === "string" ? req.headers["x-memloom-token"] : "";
      const queryToken = urlObj.searchParams.get("token") || "";
      const cookieToken = parseCookies(req.headers.cookie)[COOKIE_NAME] || "";
      const presented = headerToken || queryToken || cookieToken;
      const authorized = Boolean(presented && constantTimeEquals(presented, token));

      if (!authorized) {
        const rate = touchRateMap(authFailMap, clientIp, now, AUTH_FAIL_WINDOW_MS, AUTH_FAIL_MAX, AUTH_LOCK_MS);
        const status = rate.allowed ? 401 : 429;
        const headers: Record<string, string> = {
          "Content-Type": "application/json; charset=utf-8",
          ...baseSec,
          ...corsHeaders,
          ...(rate.allowed ? {} : { "Retry-After": String(rate.retryAfterSec) }),
        };
        sendBody(
          req,
          res,
          status,
          JSON.stringify({
            error: rate.allowed
              ? "Unauthorized: valid Memloom Studio token required"
              : "Too many failed authentication attempts",
          }),
          headers,
        );
        return;
      }

      authFailMap.delete(clientIp);
      lastActivityMs = now;

      if (req.method === "GET" && pathname === "/api/health") {
        const eng = dispatcher.getEngine();
        sendBody(
          req,
          res,
          200,
          JSON.stringify({
            ok: true,
            version: resolveCurrentVersion(),
            pid: process.pid,
            vaultHome: eng.paths.home,
            allowLocalhostOrigins,
            storageScope: inspectStorageScope({ workspacePath: options.workspacePath }),
            queue: eng.queue.getStatus(),
          }),
          { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...baseSec, ...corsHeaders },
        );
        return;
      }

      if (req.method === "GET" && (pathname === "/" || pathname === "/index.html")) {
        const baseHtml = loadWorkbenchHtml();
        const metaTags = `<meta name="memloom-web-studio" content="1" /><meta name="memloom-studio-token" content="${escapeHtmlAttr(token)}" />`;
        const html = baseHtml.includes("</head>")
          ? baseHtml.replace("</head>", `${metaTags}\n</head>`)
          : `${metaTags}\n${baseHtml}`;
        const headers: Record<string, string> = {
          "Content-Type": "text/html; charset=utf-8",
          "Cache-Control": "no-store",
          ...buildSecurityHeaders(true, allowLocalhostOrigins, port),
          ...corsHeaders,
        };
        if (queryToken) {
          headers["Set-Cookie"] = `${COOKIE_NAME}=${encodeURIComponent(token)}; HttpOnly; SameSite=Strict; Path=/`;
        }
        sendBody(req, res, 200, html, headers);
        return;
      }

      if (req.method === "GET" && pathname === "/api/events") {
        res.writeHead(200, {
          "Content-Type": "text/event-stream; charset=utf-8",
          "Cache-Control": "no-cache, no-transform",
          Connection: "keep-alive",
          ...baseSec,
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
        const toolRate = touchRateMap(toolRateMap, clientIp, now, TOOL_RATE_WINDOW_MS, TOOL_RATE_MAX);
        if (!toolRate.allowed) {
          sendBody(req, res, 429, JSON.stringify({ error: "Rate limit exceeded" }), {
            "Content-Type": "application/json; charset=utf-8",
            "Retry-After": String(toolRate.retryAfterSec),
            ...baseSec,
            ...corsHeaders,
          });
          return;
        }
        const chunks: Buffer[] = [];
        let total = 0;
        for await (const chunk of req) {
          const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk));
          total += buf.length;
          if (total > MAX_BODY_BYTES) {
            sendBody(req, res, 413, JSON.stringify({ error: "Payload too large" }), {
              "Content-Type": "application/json; charset=utf-8",
              ...baseSec,
              ...corsHeaders,
            });
            return;
          }
          chunks.push(buf);
        }
        let parsed: { name?: unknown; arguments?: unknown };
        try {
          parsed = JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}") as {
            name?: unknown;
            arguments?: unknown;
          };
        } catch {
          sendBody(req, res, 400, JSON.stringify({ error: "Malformed JSON request body" }), {
            "Content-Type": "application/json; charset=utf-8",
            ...baseSec,
            ...corsHeaders,
          });
          return;
        }
        if (typeof parsed.name !== "string" || !TOOL_NAME_RE.test(parsed.name)) {
          sendBody(req, res, 400, JSON.stringify({ error: "Invalid or missing tool name" }), {
            "Content-Type": "application/json; charset=utf-8",
            ...baseSec,
            ...corsHeaders,
          });
          return;
        }
        if (
          parsed.arguments !== undefined &&
          (parsed.arguments === null || typeof parsed.arguments !== "object" || Array.isArray(parsed.arguments))
        ) {
          sendBody(req, res, 400, JSON.stringify({ error: "Tool arguments must be a JSON object" }), {
            "Content-Type": "application/json; charset=utf-8",
            ...baseSec,
            ...corsHeaders,
          });
          return;
        }
        let safeArgs: Record<string, unknown>;
        try {
          safeArgs = (parsed.arguments ? sanitizeArguments(parsed.arguments) : {}) as Record<string, unknown>;
        } catch (err) {
          const msg = err instanceof Error ? err.message : "Invalid tool arguments";
          sendBody(req, res, 400, JSON.stringify({ error: msg }), {
            "Content-Type": "application/json; charset=utf-8",
            ...baseSec,
            ...corsHeaders,
          });
          return;
        }
        const result = await dispatcher.callTool(parsed.name, safeArgs);
        scheduleCheck("tool-call");
        sendBody(
          req,
          res,
          200,
          JSON.stringify({
            ok: !result.isError,
            structuredContent: result.structuredContent,
            content: result.content,
          }),
          { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...baseSec, ...corsHeaders },
        );
        return;
      }

      sendBody(req, res, 404, JSON.stringify({ error: "Not found" }), {
        "Content-Type": "application/json; charset=utf-8",
        ...baseSec,
        ...corsHeaders,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Internal server error";
      sendBody(req, res, 500, JSON.stringify({ error: msg }), {
        "Content-Type": "application/json; charset=utf-8",
        ...baseSec,
        ...corsHeaders,
      });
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
    server.closeIdleConnections?.();
    server.closeAllConnections?.();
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
