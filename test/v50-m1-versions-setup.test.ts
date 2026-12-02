import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { inspectVersionStatus, MemloomEngine, syncAllRuntimes } from "../src/index.js";
import { createMemloomDispatcher } from "../src/mcp/dispatcher.js";

describe("Memloom v5.0 M1: Version Center, Drift Detection & 1-Click Sync", () => {
  it("detects core/remote versions, shared runtime UI/binary drift, offline fallback, and restores via syncAllRuntimes", async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "memloom-v50-m1-"));
    try {
      const vault = path.join(tmp, "vault");
      const home = path.join(tmp, "home");
      fs.mkdirSync(path.join(home, ".claude"), { recursive: true });

      const engine = new MemloomEngine(vault);
      engine.configureAgent("claude-code", "connect", home);

      // 1. Offline check degrades gracefully without throwing
      const offlineRep = await inspectVersionStatus(engine, {
        checkRemote: true,
        homeDir: home,
        fetcher: (async () => {
          throw new Error("ENOTFOUND");
        }) as typeof fetch,
      });
      assert.equal(offlineRep.offline, true);
      assert.ok(offlineRep.components.some((c) => c.id === "core"));

      // 2. Newer remote version marks core as outdated
      const remoteRep = await inspectVersionStatus(engine, {
        checkRemote: true,
        homeDir: home,
        fetcher: (async () =>
          new Response(JSON.stringify({ version: "99.0.0" }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          })) as typeof fetch,
      });
      const coreComp = remoteRep.components.find((c) => c.id === "core");
      assert.equal(coreComp?.latest, "99.0.0");
      assert.equal(coreComp?.outdated, true);

      // 3. Tamper shared UI & detect drift -> syncAllRuntimes fixes drift
      const sharedUi = path.join(vault, "ui", "workbench.html");
      if (fs.existsSync(sharedUi)) {
        fs.writeFileSync(sharedUi, "<html>stale</html>", "utf8");
        const driftedRep = await inspectVersionStatus(engine, { checkRemote: false, homeDir: home });
        const rtComp = driftedRep.components.find((c) => c.id === "shared-runtime");
        assert.equal(rtComp?.outdated, true);

        const sync = syncAllRuntimes(engine, { homeDir: home });
        assert.ok(sync.syncedFiles.length >= 2);

        const cleanRep = await inspectVersionStatus(engine, { checkRemote: false, homeDir: home });
        const rtClean = cleanRep.components.find((c) => c.id === "shared-runtime");
        assert.equal(rtClean?.outdated, false);
      }

      // 4. MCP dispatcher memloom_app_version_action
      const disp = createMemloomDispatcher({ vaultHome: vault });
      const res = (await disp.callTool("memloom_app_version_action", { op: "status" })) as {
        structuredContent?: { report?: { currentVersion?: string; components?: unknown[] } };
      };
      assert.ok(res.structuredContent?.report?.currentVersion);
      assert.equal(res.structuredContent?.report?.components?.length, 4);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
});
