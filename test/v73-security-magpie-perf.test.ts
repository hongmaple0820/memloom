import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import zlib from "node:zlib";
import {
  buildMagpieLiveSnapshot,
  startMagpieHostLoop,
  writeMagpieLiveFile,
} from "../src/opencode-magpie/magpie-hooks.js";
import { buildDashboardPayload, createDashboardCache, createMemloomDispatcher, loadWorkbenchHtml } from "../src/mcp/dispatcher.js";
import { resolveCurrentVersion } from "../src/system/version-info.js";
import { probeStudioSession } from "../src/web/studio-launcher.js";
import {
  isAllowedHost,
  isAllowedOrigin,
  sanitizeArguments,
  startStudioServer,
} from "../src/web/studio-server.js";

function httpRequest(options: {
  port: number;
  method?: string;
  path: string;
  headers?: Record<string, string>;
  body?: string;
}): Promise<{ status: number; headers: http.IncomingHttpHeaders; raw: Buffer; text: string }> {
  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        hostname: "127.0.0.1",
        port: options.port,
        method: options.method || "GET",
        path: options.path,
        headers: options.headers || {},
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on("data", (chunk) => chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)));
        res.on("end", () => {
          const raw = Buffer.concat(chunks);
          const enc = String(res.headers["content-encoding"] || "");
          const decoded = enc === "gzip" ? zlib.gunzipSync(raw) : raw;
          resolve({
            status: res.statusCode || 0,
            headers: res.headers,
            raw,
            text: decoded.toString("utf8"),
          });
        });
      },
    );
    req.on("error", reject);
    if (options.body) req.write(options.body);
    req.end();
  });
}

describe("Memloom v7.3: Security Hardening, Magpie CSP Fallback, Integrity & Dashboard Cache Perf", () => {
  it("enforces strict Host, Origin, and prototype-pollution sanitization helpers", () => {
    assert.equal(isAllowedHost("127.0.0.1:19621", 19621), true);
    assert.equal(isAllowedHost("localhost:19621", 19621), true);
    assert.equal(isAllowedHost("[::1]:19621", 19621), true);
    assert.equal(isAllowedHost("evil.example:19621", 19621), false);
    assert.equal(isAllowedHost("127.0.0.1.evil.example", 19621), false);

    assert.equal(isAllowedOrigin("null", 19621, false), false, "Standalone Studio must reject Origin: null");
    assert.equal(isAllowedOrigin("null", 19621, true), true, "Magpie sandbox companion allows opaque Origin: null with token");
    assert.equal(isAllowedOrigin("https://evil.example", 19621, true), false);
    assert.equal(isAllowedOrigin("http://127.0.0.1:1420", 19621, true), true);
    assert.equal(isAllowedOrigin("http://127.0.0.1:1420", 19621, false), false);
    assert.equal(isAllowedOrigin("wails://wails.localhost:34115", 19621, true), true);
    assert.equal(isAllowedOrigin("http://wails.localhost", 19621, true), true);

    const poisoned = JSON.parse('{"ok":1,"__proto__":{"polluted":true},"nested":{"constructor":{"bad":1},"keep":"yes"}}');
    const clean = sanitizeArguments(poisoned) as Record<string, unknown>;
    assert.equal(clean.ok, 1);
    assert.equal(Object.prototype.hasOwnProperty.call(clean, "__proto__"), false);
    assert.equal(Object.prototype.hasOwnProperty.call(clean.nested as object, "constructor"), false);
    assert.equal((clean.nested as Record<string, unknown>).keep, "yes");
    assert.equal(({} as Record<string, unknown>).polluted, undefined);

    // Excessively nested objects must be rejected instead of bypassing sanitization
    let deep: Record<string, unknown> = { leaf: 1 };
    for (let i = 0; i < 25; i++) deep = { nested: deep };
    assert.throws(() => sanitizeArguments(deep), /nesting depth/i);
  });

  it("hardens Studio HTTP server against Host spoofing, CORS wildcard, brute force, bad JSON & emits security headers + gzip", async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "memloom-v73-sec-"));
    const prevAuto = process.env.MEMLOOM_DISABLE_AUTO_SYNC;
    process.env.MEMLOOM_DISABLE_AUTO_SYNC = "1";
    const server = await startStudioServer({
      vaultHome: tmp,
      port: 0,
      allowLocalhostOrigins: true,
    });
    try {
      const expectedVersion = resolveCurrentVersion();

      // Invalid Host header -> 403
      const badHost = await httpRequest({
        port: server.port,
        path: "/api/health",
        headers: { Host: "attacker.invalid", "X-Memloom-Token": server.token },
      });
      assert.equal(badHost.status, 403);

      // Origin: null with valid token is allowed in Magpie companion mode (emits ACAO: * for opaque sandbox)
      const nullOrigin = await httpRequest({
        port: server.port,
        path: "/api/health",
        headers: { Origin: "null", "X-Memloom-Token": server.token },
      });
      assert.equal(nullOrigin.status, 200);
      assert.equal(nullOrigin.headers["access-control-allow-origin"], "*");

      // OPTIONS preflight with Origin: null -> 204
      const nullPreflight = await httpRequest({
        port: server.port,
        method: "OPTIONS",
        path: "/api/tool",
        headers: { Origin: "null" },
      });
      assert.equal(nullPreflight.status, 204);
      assert.equal(nullPreflight.headers["access-control-allow-origin"], "*");

      // Origin: null with wrong token -> 401
      const nullBadToken = await httpRequest({
        port: server.port,
        path: "/api/health",
        headers: { Origin: "null", "X-Memloom-Token": "wrong-token" },
      });
      assert.equal(nullBadToken.status, 401);

      // External origin -> 403 without ACAO
      const evilOrigin = await httpRequest({
        port: server.port,
        path: "/api/health",
        headers: { Origin: "https://evil.example", "X-Memloom-Token": server.token },
      });
      assert.equal(evilOrigin.status, 403);
      assert.equal(evilOrigin.headers["access-control-allow-origin"], undefined);

      // Valid localhost Origin echoes exact origin (never *)
      const okOrigin = await httpRequest({
        port: server.port,
        path: "/api/health",
        headers: { Origin: "http://127.0.0.1:1420", "X-Memloom-Token": server.token },
      });
      assert.equal(okOrigin.status, 200);
      assert.equal(okOrigin.headers["access-control-allow-origin"], "http://127.0.0.1:1420");
      assert.equal(okOrigin.headers["x-content-type-options"], "nosniff");
      assert.equal(okOrigin.headers["referrer-policy"], "no-referrer");
      assert.ok(String(okOrigin.headers["permissions-policy"] || "").includes("camera=()"));
      const health = JSON.parse(okOrigin.text) as { ok: boolean; version: string; allowLocalhostOrigins: boolean };
      assert.equal(health.ok, true);
      assert.equal(health.version, expectedVersion);
      assert.equal(health.allowLocalhostOrigins, true);

      // Magpie companion HTML omits frame-ancestors and explicitly names loopback origin in CSP + gzip
      const htmlRes = await httpRequest({
        port: server.port,
        path: `/?token=${encodeURIComponent(server.token)}`,
        headers: { "Accept-Encoding": "gzip" },
      });
      assert.equal(htmlRes.status, 200);
      assert.equal(htmlRes.headers["content-encoding"], "gzip");
      const csp = String(htmlRes.headers["content-security-policy"] || "");
      assert.ok(csp.includes("default-src 'none'"));
      assert.ok(!csp.includes("frame-ancestors"), "Magpie companion HTML must omit frame-ancestors");
      assert.ok(csp.includes(`http://127.0.0.1:${server.port}`));

      // Malformed JSON and invalid tool name -> 400 (never 500)
      const badJson = await httpRequest({
        port: server.port,
        method: "POST",
        path: "/api/tool",
        headers: { "Content-Type": "application/json", "X-Memloom-Token": server.token },
        body: "{bad",
      });
      assert.equal(badJson.status, 400);

      const badName = await httpRequest({
        port: server.port,
        method: "POST",
        path: "/api/tool",
        headers: { "Content-Type": "application/json", "X-Memloom-Token": server.token },
        body: JSON.stringify({ name: "../evil/tool" }),
      });
      assert.equal(badName.status, 400);

      const arrArgs = await httpRequest({
        port: server.port,
        method: "POST",
        path: "/api/tool",
        headers: { "Content-Type": "application/json", "X-Memloom-Token": server.token },
        body: JSON.stringify({ name: "memloom_status", arguments: [1, 2] }),
      });
      assert.equal(arrArgs.status, 400);

      let deepPayload: Record<string, unknown> = { ok: 1 };
      for (let i = 0; i < 25; i++) deepPayload = { nested: deepPayload };
      const deepRes = await httpRequest({
        port: server.port,
        method: "POST",
        path: "/api/tool",
        headers: { "Content-Type": "application/json", "X-Memloom-Token": server.token },
        body: JSON.stringify({ name: "memloom_status", arguments: deepPayload }),
      });
      assert.equal(deepRes.status, 400);

      // Auth brute-force lockout -> 429 with Retry-After after 15 invalid attempts
      let lockedRes: { status: number; headers: http.IncomingHttpHeaders } | null = null;
      for (let i = 0; i < 18; i++) {
        const res = await httpRequest({
          port: server.port,
          path: "/api/health",
          headers: { "X-Memloom-Token": "wrong-token" },
        });
        if (res.status === 429) {
          lockedRes = res;
          break;
        }
      }
      assert.ok(lockedRes, "Expected brute-force lockout (429) after repeated invalid tokens");
      assert.ok(Number(lockedRes.headers["retry-after"]) >= 1);
    } finally {
      await server.close();
      if (prevAuto === undefined) delete process.env.MEMLOOM_DISABLE_AUTO_SYNC;
      else process.env.MEMLOOM_DISABLE_AUTO_SYNC = prevAuto;
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("writes Magpie live.js authenticatedUrl and bundles CSP embed fallback for Issue #2", () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "memloom-v73-magpie-"));
    try {
      const snap = buildMagpieLiveSnapshot(tmp);
      const target = writeMagpieLiveFile(path.join(tmp, "page"), snap, {
        dashboard: null,
        studio: {
          apiBase: "http://127.0.0.1:19621",
          authenticatedUrl: "http://127.0.0.1:19621/?token=abc&embed=magpie",
          token: "abc",
          port: 19621,
          version: resolveCurrentVersion(),
          vaultHome: tmp,
          generatedAt: new Date().toISOString(),
        },
      });
      const liveJs = fs.readFileSync(target, "utf8");
      assert.ok(liveJs.includes("authenticatedUrl"));
      assert.ok(liveJs.includes("embed=magpie"));

      const magpieAppJs = path.resolve("dist/magpie-plugin/page/app.js");
      assert.ok(fs.existsSync(magpieAppJs), "dist/magpie-plugin/page/app.js must exist");
      const code = fs.readFileSync(magpieAppJs, "utf8");
      assert.ok(code.includes("securitypolicyviolation"));
      assert.ok(code.includes("location.replace"), "Magpie fallback must navigate top frame via location.replace");
      assert.ok(!code.includes("magpie-embed-frame"), "Magpie fallback must not nest a blocked child iframe");
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("keeps standalone Studio strict (rejects Origin: null, emits frame-ancestors 'none') and prevents Magpie from adopting it", async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "memloom-v73-standalone-"));
    const prevAuto = process.env.MEMLOOM_DISABLE_AUTO_SYNC;
    process.env.MEMLOOM_DISABLE_AUTO_SYNC = "1";
    const standalone = await startStudioServer({ vaultHome: tmp, port: 0, allowLocalhostOrigins: false });
    const companion = await startStudioServer({ vaultHome: tmp, port: 0, allowLocalhostOrigins: true });
    try {
      const nullRes = await httpRequest({
        port: standalone.port,
        path: "/api/health",
        headers: { Origin: "null", "X-Memloom-Token": standalone.token },
      });
      assert.equal(nullRes.status, 403);

      const htmlRes = await httpRequest({
        port: standalone.port,
        path: `/?token=${encodeURIComponent(standalone.token)}`,
      });
      assert.equal(htmlRes.status, 200);
      assert.ok(String(htmlRes.headers["content-security-policy"] || "").includes("frame-ancestors 'none'"));

      const standaloneRec = {
        pid: process.pid,
        port: standalone.port,
        url: standalone.url,
        authenticatedUrl: standalone.authenticatedUrl,
        token: standalone.token,
        vaultHome: tmp,
        startedAt: new Date().toISOString(),
      };
      const companionRec = {
        pid: process.pid,
        port: companion.port,
        url: companion.url,
        authenticatedUrl: companion.authenticatedUrl,
        token: companion.token,
        vaultHome: tmp,
        startedAt: new Date().toISOString(),
      };
      assert.equal(await probeStudioSession(standaloneRec, 1000), true);
      assert.equal(await probeStudioSession(standaloneRec, 1000, { requireLocalhostOrigins: true }), false);
      assert.equal(await probeStudioSession(companionRec, 1000, { requireLocalhostOrigins: true }), true);
    } finally {
      await standalone.close();
      await companion.close();
      if (prevAuto === undefined) delete process.env.MEMLOOM_DISABLE_AUTO_SYNC;
      else process.env.MEMLOOM_DISABLE_AUTO_SYNC = prevAuto;
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("skips rewriting Magpie live.js on idle ticks when vault state is unchanged", async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "memloom-v73-idle-"));
    const pageDir = path.join(tmp, "page");
    const livePath = path.join(pageDir, "live.js");
    const prevAuto = process.env.MEMLOOM_DISABLE_AUTO_SYNC;
    process.env.MEMLOOM_DISABLE_AUTO_SYNC = "1";
    const loop = startMagpieHostLoop({
      vaultHome: tmp,
      pageDir,
      intervalMs: 80,
      startCompanionServer: false,
    });
    try {
      for (let i = 0; i < 30 && !fs.existsSync(livePath); i++) {
        await new Promise((r) => setTimeout(r, 50));
      }
      assert.ok(fs.existsSync(livePath), "initial tick must write live.js");
      const firstMtime = fs.statSync(livePath).mtimeMs;
      await new Promise((r) => setTimeout(r, 280));
      const secondMtime = fs.statSync(livePath).mtimeMs;
      assert.equal(secondMtime, firstMtime, "idle ticks must not rewrite live.js when vault files are unchanged");
    } finally {
      loop.stop();
      if (prevAuto === undefined) delete process.env.MEMLOOM_DISABLE_AUTO_SYNC;
      else process.env.MEMLOOM_DISABLE_AUTO_SYNC = prevAuto;
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("emits SHA-256 integrity.json matching dist/ui artifacts with zero sourcemaps", () => {
    const uiDir = path.resolve("dist/ui");
    const integrityPath = path.join(uiDir, "integrity.json");
    assert.ok(fs.existsSync(integrityPath), "dist/ui/integrity.json must exist after build:ui");

    const mapFiles = fs.readdirSync(uiDir).filter((f) => f.endsWith(".map"));
    assert.deepEqual(mapFiles, [], "dist/ui must not contain any .map files");

    const integrity = JSON.parse(fs.readFileSync(integrityPath, "utf8")) as {
      algorithm: string;
      files: Record<string, { bytes: number; sha256: string }>;
    };
    assert.equal(integrity.algorithm, "sha256");
    for (const fileName of ["workbench.html", "workbench.css", "workbench.js"]) {
      const entry = integrity.files[fileName];
      assert.ok(entry, `integrity.json must list ${fileName}`);
      const buf = fs.readFileSync(path.join(uiDir, fileName));
      const hash = crypto.createHash("sha256").update(buf).digest("hex");
      assert.equal(entry.bytes, buf.byteLength);
      assert.equal(entry.sha256, hash);
    }

    // Runtime integrity self-check accepts matching html and rejects 1-byte tampering
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "memloom-v73-int-"));
    const prevOverride = process.env.MEMLOOM_APP_HTML;
    try {
      const htmlFile = path.join(tmp, "workbench.html");
      const validHtml = "<html><body>Memloom Integrity Test</body></html>";
      fs.writeFileSync(htmlFile, validHtml, "utf8");
      const validHash = crypto.createHash("sha256").update(Buffer.from(validHtml, "utf8")).digest("hex");
      fs.writeFileSync(
        path.join(tmp, "integrity.json"),
        JSON.stringify({ algorithm: "sha256", files: { "workbench.html": { sha256: validHash } } }),
        "utf8",
      );
      process.env.MEMLOOM_APP_HTML = htmlFile;
      assert.equal(loadWorkbenchHtml(), validHtml);

      fs.writeFileSync(htmlFile, `${validHtml}!`, "utf8");
      assert.throws(() => loadWorkbenchHtml(), /integrity verification failed/i);
    } finally {
      if (prevOverride === undefined) delete process.env.MEMLOOM_APP_HTML;
      else process.env.MEMLOOM_APP_HTML = prevOverride;
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("caches tierStats, spaces, and projectionPreview across warm dashboard calls and invalidates on write", async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "memloom-v73-cache-"));
    const prevAuto = process.env.MEMLOOM_DISABLE_AUTO_SYNC;
    process.env.MEMLOOM_DISABLE_AUTO_SYNC = "1";
    try {
      const dispatcher = createMemloomDispatcher({ vaultHome: tmp });
      const engine = dispatcher.getEngine();
      await dispatcher.callTool("memloom_remember", {
        content: "Cache reuse test guardrail decision for v7.3.",
        project: "perf-proj",
        tier: "L1",
        kind: "decision",
      });

      const cache = createDashboardCache();
      const first = buildDashboardPayload(engine, { cache });
      const second = buildDashboardPayload(engine, { cache });
      assert.equal(first.tierStats, second.tierStats);
      assert.equal(first.spaces, second.spaces);
      assert.equal(first.projectionPreview, second.projectionPreview);

      cache.invalidate(["consolidate"]);
      const third = buildDashboardPayload(engine, { cache });
      assert.notEqual(first.tierStats, third.tierStats);
      assert.notEqual(first.projectionPreview, third.projectionPreview);
    } finally {
      if (prevAuto === undefined) delete process.env.MEMLOOM_DISABLE_AUTO_SYNC;
      else process.env.MEMLOOM_DISABLE_AUTO_SYNC = prevAuto;
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
});
