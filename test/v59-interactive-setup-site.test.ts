import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { PassThrough } from "node:stream";
import { describe, it } from "node:test";
import {
  collectSetupCandidates,
  executeSetupPlan,
  formatSetupSummary,
  parseSelectionInput,
  resolveExplicitAgentsArg,
  runInteractiveSetupWizard,
} from "../src/index.js";

const ROOT_DIR = path.resolve(import.meta.dirname, "..", "..");

describe("Memloom v5.9: Interactive Setup Wizard, Installer Scripts & Site Version Auto-Sync", () => {
  it("parses interactive multi-select inputs (toggles, ranges, presets, quit, confirm)", () => {
    const detected = [1, 4];
    let state = [1, 4];

    const r1 = parseSelectionInput("2, 5-6", 13, state, detected);
    assert.equal(r1.done, false);
    assert.deepEqual(r1.selected, [1, 2, 4, 5, 6]);
    state = r1.selected;

    const r2 = parseSelectionInput("4", 13, state, detected);
    assert.deepEqual(r2.selected, [1, 2, 5, 6]);

    const rAll = parseSelectionInput("a", 13, r2.selected, detected);
    assert.equal(rAll.selected.length, 13);

    const rDet = parseSelectionInput("d", 13, rAll.selected, detected);
    assert.deepEqual(rDet.selected, [1, 4]);

    const rNone = parseSelectionInput("n", 13, rDet.selected, detected);
    assert.deepEqual(rNone.selected, []);

    const rInvalid = parseSelectionInput("bogus", 13, [1], detected);
    assert.equal(rInvalid.invalid, true);
    assert.deepEqual(rInvalid.selected, [1]);

    const rQuit = parseSelectionInput("q", 13, [1], detected);
    assert.equal(rQuit.done, true);
    assert.equal(rQuit.cancelled, true);

    const rConfirm = parseSelectionInput("", 13, [3, 1], detected);
    assert.equal(rConfirm.done, true);
    assert.deepEqual(rConfirm.selected, [1, 3]);
  });

  it("runs zero-dependency interactive wizard over streams and executes multi-platform setup plan", async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "memloom-v59-wizard-"));
    try {
      const home = path.join(tmp, "home");
      const vault = path.join(tmp, "vault");
      fs.mkdirSync(path.join(home, ".zcode"), { recursive: true });
      fs.mkdirSync(path.join(home, ".codex"), { recursive: true });
      fs.mkdirSync(path.join(home, ".cursor"), { recursive: true });

      const candidates = collectSetupCandidates({ homeDir: home, vaultHome: vault });
      assert.equal(candidates.length, 13);
      assert.deepEqual(
        resolveExplicitAgentsArg("dsh,claude,agy", candidates),
        ["deepseek-harness", "claude-code", "antigravity"],
      );
      assert.throws(() => resolveExplicitAgentsArg("unknown-agent", candidates));

      const input = new PassThrough();
      const output = new PassThrough();
      let rendered = "";
      output.on("data", (chunk) => {
        rendered += chunk.toString("utf8");
      });

      const wizardPromise = runInteractiveSetupWizard({
        input,
        output,
        homeDir: home,
        vaultHome: vault,
        lang: "zh",
        defaultWithHooks: true,
        defaultOpenStudio: false,
      });

      // Confirm detected agents -> choose default scope -> enable hooks -> do not launch studio
      input.write("\n\ny\nn\n");
      input.end();

      const wiz = await wizardPromise;
      assert.equal(wiz.cancelled, false);
      assert.ok(wiz.plan);
      assert.ok(wiz.plan.selectedAgents.includes("zcode"));
      assert.ok(wiz.plan.selectedAgents.includes("codex"));
      assert.ok(wiz.plan.selectedAgents.includes("cursor"));
      assert.equal(wiz.plan.withHooks, true);
      assert.equal(wiz.plan.openStudio, false);
      assert.ok(rendered.includes("Memloom"));

      const execRes = await executeSetupPlan(wiz.plan, {
        homeDir: home,
        vaultHome: vault,
        openBrowser: false,
      });
      assert.equal(execRes.setupComplete, true);
      const installedPlatforms = execRes.installedPlugins.map((p) => p.platform).sort();
      assert.deepEqual(installedPlatforms, ["codex", "zcode"]);
      assert.ok(execRes.connectedAgents.some((c) => c.agentId === "cursor" && c.ok));
      assert.ok(fs.existsSync(path.join(home, ".zcode", "plugins", "memloom", ".zcode-plugin", "plugin.json")));
      assert.ok(fs.existsSync(path.join(home, ".codex", "plugins", "memloom", "plugin.json")));

      const summary = formatSetupSummary(execRes, "zh");
      assert.ok(summary.includes("[zcode]"));
      assert.ok(summary.includes("[codex]"));
      assert.ok(summary.includes("[cursor]"));
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("supports non-TTY / --yes CLI JSON automation installing all detected platform bundles", () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "memloom-v59-cli-"));
    try {
      const home = path.join(tmp, "home");
      const vault = path.join(tmp, "vault");
      fs.mkdirSync(path.join(home, ".zcode"), { recursive: true });
      fs.mkdirSync(path.join(home, ".claude"), { recursive: true });

      const cli = spawnSync(
        process.execPath,
        [
          path.join(ROOT_DIR, "dist", "cli.js"),
          "setup",
          "--yes",
          "--home-dir",
          home,
          "--home",
          vault,
          "--no-open",
        ],
        { cwd: ROOT_DIR, encoding: "utf8" },
      );
      assert.equal(cli.status, 0, cli.stderr || cli.stdout);
      const parsed = JSON.parse(cli.stdout) as {
        setupComplete: boolean;
        interactive: boolean;
        installedPlugins: Array<{ platform: string }>;
      };
      assert.equal(parsed.setupComplete, true);
      assert.equal(parsed.interactive, false);
      assert.deepEqual(
        parsed.installedPlugins.map((p) => p.platform).sort(),
        ["claude-code", "zcode"],
      );
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("validates install.ps1 -Yes silent auto-detect summary & install.sh interactive/silent flags", () => {
    const shText = fs.readFileSync(path.join(ROOT_DIR, "scripts", "install.sh"), "utf8");
    assert.ok(!shText.includes("\r\n"), "scripts/install.sh must use LF line endings");
    assert.ok(shText.includes("--yes|-y"));
    assert.ok(shText.includes("select_platforms_interactive"));
    assert.ok(shText.includes("print_summary"));

    if (process.platform === "win32") {
      const releaseDir = path.join(ROOT_DIR, "dist", "release");
      if (!fs.existsSync(path.join(releaseDir, "SHA256SUMS.txt"))) {
        const pack = spawnSync(process.execPath, [path.join(ROOT_DIR, "scripts", "package-release.mjs")], {
          cwd: ROOT_DIR,
          encoding: "utf8",
        });
        assert.equal(pack.status, 0, pack.stderr || pack.stdout);
      }

      const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "memloom-v59-ps1-"));
      try {
        fs.mkdirSync(path.join(tmp, ".zcode"), { recursive: true });
        fs.mkdirSync(path.join(tmp, ".codex"), { recursive: true });
        const ps = spawnSync(
          "powershell",
          [
            "-NoProfile",
            "-ExecutionPolicy",
            "Bypass",
            "-File",
            path.join(ROOT_DIR, "scripts", "install.ps1"),
            "-OfflineDir",
            releaseDir,
            "-HomeDir",
            tmp,
            "-Yes",
          ],
          { cwd: ROOT_DIR, encoding: "utf8" },
        );
        assert.equal(ps.status, 0, ps.stderr || ps.stdout);
        assert.ok(ps.stdout.includes("Memloom Installation Summary"));
        assert.ok(ps.stdout.includes("zcode"));
        assert.ok(ps.stdout.includes("codex"));
        assert.ok(fs.existsSync(path.join(tmp, ".zcode", "plugins", "memloom", ".zcode-plugin", "plugin.json")));
        assert.ok(fs.existsSync(path.join(tmp, ".codex", "plugins", "memloom", "plugin.json")));
      } finally {
        fs.rmSync(tmp, { recursive: true, force: true });
      }
    }
  });

  it("wires docs/index.html & docs/site.js [data-version] placeholders directly to package.json version", () => {
    const pkg = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, "package.json"), "utf8")) as { version: string };
    const html = fs.readFileSync(path.join(ROOT_DIR, "docs", "index.html"), "utf8");
    const siteJs = fs.readFileSync(path.join(ROOT_DIR, "docs", "site.js"), "utf8");
    const siteCss = fs.readFileSync(path.join(ROOT_DIR, "docs", "site.css"), "utf8");

    assert.ok(siteJs.includes(`VERSION_TAG = "v${pkg.version}"`));
    assert.ok(siteJs.includes("applyVersionPlaceholders"));
    assert.ok(siteJs.includes('querySelectorAll("[data-version]")'));
    assert.ok(!siteJs.includes("5.0.4"), "docs/site.js must not hardcode stale v5.0.4");
    assert.ok(!html.includes("5.0.4"), "docs/index.html must not hardcode stale v5.0.4");
    assert.ok(!html.includes("v5.0.0"), "docs/index.html must not hardcode stale v5.0.0");
    assert.ok((html.match(/data-version/g) || []).length >= 5, "docs/index.html should bind [data-version] placeholders");
    assert.ok(!/\.rail-note\s*\{[^}]*white-space:\s*nowrap/.test(siteCss), ".rail-note must wrap instead of overflowing into body");
  });
});
