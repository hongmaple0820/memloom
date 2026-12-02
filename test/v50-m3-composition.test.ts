import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { buildCompositionSnapshot, MemloomEngine } from "../src/index.js";
import { createMemloomDispatcher } from "../src/mcp/dispatcher.js";

describe("Memloom v5.0 M3: Composable Memory Board & Custom Extensions", () => {
  it("reflects strategy switches, detects unmet requirements for misconfigured LLM/Embeddings, and persists custom extensions", async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "memloom-v50-m3-"));
    try {
      const vault = path.join(tmp, "vault");
      const engine = new MemloomEngine(vault);

      // 1. Default snapshot starts on three-tier with zero unmet config issues
      const initial = buildCompositionSnapshot(engine);
      assert.equal(initial.mainStrategy, "three-tier");
      assert.equal(initial.unmetCount, 0);
      assert.ok(initial.sources.some((s) => s.id === "runtime" && s.configurable));

      // 2. Switching to general & enabling openai-compatible LLM without model/key triggers unmet requirement
      engine.settings.update({
        mainStrategy: "general",
        llmWorker: { provider: "openai-compatible", endpoint: "https://api.example.com/v1", model: "" },
      });
      const flagged = buildCompositionSnapshot(engine);
      assert.equal(flagged.mainStrategy, "general");
      const llmEnh = flagged.enhancements.find((e) => e.id === "backgroundLlm");
      assert.equal(llmEnh?.enabled, true);
      assert.equal(llmEnh?.unmetRequirements.length, 1);
      assert.equal(llmEnh?.unmetRequirements[0]?.targetDrawer, "llm");

      // 3. Configuring Ollama + local model clears unmet requirement
      engine.settings.update({
        llmWorker: { provider: "ollama", endpoint: "http://127.0.0.1:11434/v1", model: "qwen2.5:7b" },
      });
      const resolved = buildCompositionSnapshot(engine);
      assert.equal(resolved.enhancements.find((e) => e.id === "backgroundLlm")?.unmetRequirements.length, 0);

      // 4. Custom extensions CRUD via memloom_app_extension_action
      const disp = createMemloomDispatcher({ vaultHome: vault });
      const addRes = (await disp.callTool("memloom_app_extension_action", {
        op: "upsert",
        name: "My Team Registry",
        kind: "market",
        endpointOrPath: "https://skills.internal.example/catalog.json",
      })) as { structuredContent?: { extensions?: Array<{ id: string; enabled: boolean }> } };
      assert.equal(addRes.structuredContent?.extensions?.length, 1);
      const extId = addRes.structuredContent!.extensions![0]!.id;

      await disp.callTool("memloom_app_extension_action", { op: "toggle", id: extId, enabled: false });
      const afterToggle = buildCompositionSnapshot(engine);
      assert.equal(afterToggle.extensions.find((x) => x.id === extId)?.enabled, false);

      await disp.callTool("memloom_app_extension_action", { op: "remove", id: extId });
      assert.equal(buildCompositionSnapshot(engine).extensions.length, 0);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
});
