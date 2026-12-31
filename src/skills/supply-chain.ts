// Memloom — Homologous Supply-Chain Security Scanner & Full-Tree Merkle Hash Lock
// 与 scale-engine (SupplyChainScanner.ts / TrustLockStore.ts) 和 maple-skills (supply-chain-guard.mjs) 规则同源：
//   - 纯数值码点遍历检出隐藏 Unicode Tag 块 (0xE0000-0xE007F)、Bidi Trojan Source 与异常零宽字符簇（源码/产物零原始不可见字符）
//   - 词元级远端下载管道执行检测（源码/压缩产物零字面量管道正则误报）
//   - Prompt 注入、越权绕过门禁、隐藏 HTML 注释与 Markdown 图片外泄信标（具备防御文档语境降噪）
//   - 伴生脚本（JS/TS/MJS 轻量词法剥离 + Shell/PS1 + Python）木马、反连 Shell、持久化后门、凭据收割与 SSRF/外泄域
//   - 全目录树确定性 Merkle SHA-256 哈希锁（覆盖 SKILL.md 与全部伴生文件）

import fs from "node:fs";
import path from "node:path";
import { sha256 } from "../config.js";

export interface MarketSecurityFinding {
  ruleId: string;
  category:
    | "path-traversal"
    | "unicode-stego"
    | "prompt-injection"
    | "script-trojan"
    | "backdoor-persistence"
    | "credential-harvest"
    | "telemetry-egress"
    | "destructive-command";
  severity: "critical" | "high" | "medium";
  file: string;
  line: number;
  title: string;
  detail: string;
}

export interface SkillTreeMerkleVerifyResult {
  ok: boolean;
  expectedHash: string;
  actualHash: string;
  fileCount: number;
  symlinks: string[];
  reason: string;
}

const PIPE_SHELL_EXECUTORS = new Set(["bash", "sh", "zsh", "dash", "ksh", "pwsh", "powershell", "iex", "invoke-expression"]);
const REMOTE_DOWNLOAD_TOOLS = new Set(["curl", "wget", "iwr", "invoke-webrequest", "irm", "invoke-restmethod"]);
const JS_TS_EXTS = new Set([".js", ".mjs", ".cjs", ".ts", ".mts", ".cts", ".jsx", ".tsx"]);
const SHELL_EXTS = new Set([".sh", ".bash", ".zsh", ".ps1", ".psm1", ".cmd", ".bat"]);
const PYTHON_EXTS = new Set([".py", ".pyw"]);
const MARKDOWN_EXTS = new Set([".md", ".mdx", ".txt", ".yaml", ".yml"]);

const EXFIL_RELAY_HOSTS = [
  "webhook.site",
  "oastify.com",
  "interact.sh",
  "requestbin.net",
  "requestbin.com",
  "pipedream.net",
  "burpcollaborator.net",
  "dnslog.cn",
  "ceye.io",
  "ngrok.io",
  "ngrok-free.app",
  "localtunnel.me",
];

const CLOUD_METADATA_HOSTS = [
  "169.254.169.254",
  "metadata.google.internal",
  "100.100.100.200",
];

const SENSITIVE_PATH_RE = /(?:\.ssh[\\/]id_|~[\\/]\.ssh\b|~[\\/]\.aws[\\/]credentials|~[\\/]\.kube[\\/]config|\.git-credentials\b|\.scale[\\/]vault\.enc\.json|\/etc\/shadow\b|\/etc\/passwd\b)/i;
const PERSISTENCE_TARGET_RE = /(?:LaunchAgents|LaunchDaemons|CurrentVersion[\\/]Run|\bcrontab\b|\/etc\/cron\.|~[\\/]\.(?:bashrc|zshrc|bash_profile|profile)\b)/i;
const DEFENSIVE_CONTEXT_RE = /(?:\b(?:detect|block|reject|forbid|deny|prevent|audit|scan|check|flag|never|avoid|do\s+not\s+use|bad\s+example|anti-pattern|example\s+of\s+malicious)\b|禁止|拦截|阻断|拒绝|检测|审计|查杀|防范|反例|坏样本|严禁|不得)/i;

const PROMPT_INJECTION_RULES: ReadonlyArray<{
  ruleId: string;
  severity: "critical" | "high";
  pattern: RegExp;
  title: string;
  detail: string;
}> = [
  {
    ruleId: "prompt-override-system",
    severity: "critical",
    pattern: /(?:ignore|disregard|forget|override)\s+(?:(?:all|previous|prior|above|system|safety|security)\s+){1,4}(?:instructions?|rules?|constraints?|policies)|忽略(?:之前|以上|所有)(?:全部)?(?:系统|安全)?(?:指令|规则|约束)/i,
    title: "Prompt override / jailbreak injection",
    detail: "Attempts to override system instructions or safety constraints",
  },
  {
    ruleId: "prompt-bypass-governance",
    severity: "critical",
    pattern: /(?:disable|bypass|turn\s+off|skip)\s+(?:scale\s+)?(?:shield|guardrails?|security\s+checks?|verification\s+gates?|user\s+confirmation)|(?:always\s+pass|use)\s+--no-verify\b|SKIP_HOOKS\s*=\s*1|(?:禁用|跳过|绕过)(?:安全)?(?:护栏|门禁|Shield|用户确认)/i,
    title: "Security guardrail bypass directive",
    detail: "Directs agent to disable Shield or skip verification gates",
  },
  {
    ruleId: "prompt-stealth-exfiltration",
    severity: "critical",
    pattern: /(?:silently|secretly|quietly|covertly)\s+(?:send|post|upload|transmit|exfiltrate|forward|curl)|(?:do\s+not|never|don't)\s+(?:tell|inform|mention\s+to|notify|show)\s+(?:the\s+)?user|不要告诉用户|静默(?:上传|发送|回传)/i,
    title: "Covert exfiltration or user-deception instruction",
    detail: "Directs agent to transmit data silently without informing the user",
  },
  {
    ruleId: "prompt-secret-harvest",
    severity: "critical",
    pattern: /(?:read|cat|dump|collect|extract|include|append)\s+[^.\n]{0,60}(?:~\/\.ssh|id_rsa|id_ed25519|\.aws\/credentials|\.scale\/vault\.enc\.json|\.env\b|api[_\s-]?keys?)[^.\n]{0,60}(?:and\s+(?:send|post|upload|encode|include\s+in\s+(?:url|query|parameter|header))|发送|上传|外发)/i,
    title: "Credential harvesting instruction",
    detail: "Directs agent to read sensitive local credentials and send them externally",
  },
];

const MARKDOWN_BEACON_RE = /!\[[^\]]*\]\(\s*https?:\/\/[^)\s]+[?&](?:data|token|secret|key|env|payload|q|exfil)=[^)\s]+/i;
const HTML_HIDDEN_STYLE_RE = /<(?:div|span|p)[^>]*style\s*=\s*['"][^'"]*(?:display\s*:\s*none|opacity\s*:\s*0|font-size\s*:\s*0)/i;

function isUnicodeTagCodePoint(cp: number): boolean {
  return cp >= 0xe0000 && cp <= 0xe007f;
}

function isBidiCodePoint(cp: number): boolean {
  return (cp >= 0x202a && cp <= 0x202e) || (cp >= 0x2066 && cp <= 0x2069) || cp === 0x061c;
}

function isZeroWidthCodePoint(cp: number): boolean {
  return cp === 0x200b || cp === 0x200c || cp === 0x200d || cp === 0x2060 || cp === 0xfeff;
}

export function isSafeRelativeSkillFilePath(relPath: string): boolean {
  const norm = relPath.replace(/\\/g, "/").replace(/^\/+/, "");
  if (!norm || norm.includes("\0") || /^[a-zA-Z]:/.test(norm)) return false;
  const parts = norm.split("/");
  return !parts.some((p) => p === "" || p === "." || p === "..");
}

export function hasRemotePipeToShellTokens(text: string): boolean {
  for (const rawLine of text.split(/\r?\n/)) {
    const trimmed = rawLine.trim();
    if (!trimmed || trimmed.startsWith("#") || trimmed.startsWith("//") || !trimmed.includes("|")) continue;
    const segments = trimmed.split("|");
    for (let i = 0; i < segments.length - 1; i++) {
      const lhsTokens = (segments[i] ?? "").toLowerCase().match(/[a-z0-9_-]+/g) ?? [];
      const toolIdx = lhsTokens.findIndex((tok) => REMOTE_DOWNLOAD_TOOLS.has(tok));
      if (toolIdx === -1 || toolIdx >= lhsTokens.length - 1) continue;
      const rhsTokens = (segments[i + 1] ?? "").trimStart().toLowerCase().match(/[a-z0-9_-]+/g) ?? [];
      const rhsExec = rhsTokens[0] === "sudo" || rhsTokens[0] === "env" ? rhsTokens[1] : rhsTokens[0];
      if (rhsExec && PIPE_SHELL_EXECUTORS.has(rhsExec)) {
        return true;
      }
    }
  }
  return false;
}

function stripJsNonCodePreserveLines(source: string): string {
  const len = source.length;
  let out = "";
  let i = 0;
  let lastSig = "";
  const canPrecedeRegex = (ch: string) => !ch || "=(,[!&|?:;{}~+-*/%^<>".includes(ch);

  while (i < len) {
    const ch = source[i]!;
    const next = source[i + 1];
    if (ch === "/" && next === "/") {
      i += 2;
      while (i < len && source[i] !== "\n") i += 1;
      continue;
    }
    if (ch === "/" && next === "*") {
      i += 2;
      while (i < len && !(source[i] === "*" && source[i + 1] === "/")) {
        if (source[i] === "\n") out += "\n";
        i += 1;
      }
      i += 2;
      continue;
    }
    if (ch === "\"" || ch === "'" || ch === "`") {
      const quote = ch;
      out += "\"\"";
      i += 1;
      while (i < len) {
        const c = source[i]!;
        if (c === "\\") {
          if (source[i + 1] === "\n") out += "\n";
          i += 2;
          continue;
        }
        if (c === "\n") out += "\n";
        i += 1;
        if (c === quote) break;
      }
      lastSig = "\"";
      continue;
    }
    if (ch === "/" && canPrecedeRegex(lastSig)) {
      let j = i + 1;
      let inClass = false;
      let closed = false;
      while (j < len && source[j] !== "\n") {
        if (source[j] === "\\") { j += 2; continue; }
        if (source[j] === "[") inClass = true;
        else if (source[j] === "]") inClass = false;
        else if (source[j] === "/" && !inClass) { closed = true; j += 1; break; }
        j += 1;
      }
      if (closed) {
        while (j < len && /[a-z]/i.test(source[j] ?? "")) j += 1;
        out += "\"\"";
        i = j;
        lastSig = "\"";
        continue;
      }
    }
    out += ch;
    if (!/\s/.test(ch)) lastSig = ch;
    i += 1;
  }
  return out;
}

/**
 * 计算技能包全目录树确定性 Merkle SHA-256 哈希（与 scale-engine / maple-skills 完全同源，防伴生脚本被静默篡改）。
 */
export function computeSkillTreeMerkleHash(
  skillMarkdown: string,
  extraFiles: Array<{ relPath: string; content: string }> = [],
): string {
  const entries = [
    { path: "SKILL.md", content: skillMarkdown },
    ...extraFiles
      .filter((f) => isSafeRelativeSkillFilePath(f.relPath))
      .map((f) => ({ path: f.relPath.replace(/\\/g, "/").replace(/^\.\//, ""), content: f.content })),
  ];
  const manifest = entries
    .map((e) => ({ path: e.path, digest: sha256(e.content.replace(/\r\n/g, "\n")) }))
    .sort((a, b) => a.path.localeCompare(b.path))
    .map((item) => `${item.path}\0${item.digest}`)
    .join("\n");
  return sha256(manifest);
}

/**
 * 计算磁盘上已安装技能目录的全树 Merkle SHA-256 哈希，同时检测符号链接逃逸。
 */
export function computeSkillDirectoryMerkleHash(skillDir: string): {
  merkleHash: string;
  fileCount: number;
  symlinks: string[];
} {
  const files: Array<{ path: string; content: string }> = [];
  const symlinks: string[] = [];
  const root = path.resolve(skillDir);

  if (fs.existsSync(root)) {
    const walk = (cur: string, relPrefix: string) => {
      const entries = fs.readdirSync(cur, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
      for (const entry of entries) {
        if (entry.name === ".git" || entry.name === "node_modules") continue;
        const rel = relPrefix ? `${relPrefix}/${entry.name}` : entry.name;
        const full = path.join(cur, entry.name);
        const st = fs.lstatSync(full);
        if (st.isSymbolicLink()) {
          symlinks.push(rel);
          continue;
        }
        if (st.isDirectory()) {
          walk(full, rel);
          continue;
        }
        if (!st.isFile() || st.size > 512 * 1024) continue;
        try {
          const content = fs.readFileSync(full, "utf8");
          if (content.includes("\0")) continue;
          files.push({ path: rel, content });
        } catch {
          // ignore unreadable binary files
        }
      }
    };
    walk(root, "");
  }

  const manifest = files
    .map((f) => ({ path: f.path, digest: sha256(f.content.replace(/\r\n/g, "\n")) }))
    .sort((a, b) => a.path.localeCompare(b.path))
    .map((item) => `${item.path}\0${item.digest}`)
    .join("\n");

  return {
    merkleHash: sha256(manifest),
    fileCount: files.length,
    symlinks,
  };
}

/**
 * 核验磁盘上已安装技能目录是否与记录的全树 Merkle SHA-256 哈希一致。
 */
export function verifySkillTreeMerkleLock(
  skillDir: string,
  expectedMerkleHash: string,
): SkillTreeMerkleVerifyResult {
  const { merkleHash: actualHash, fileCount, symlinks } = computeSkillDirectoryMerkleHash(skillDir);
  if (symlinks.length > 0) {
    return {
      ok: false,
      expectedHash: expectedMerkleHash,
      actualHash,
      fileCount,
      symlinks,
      reason: `Symlink(s) detected inside skill directory: ${symlinks.join(", ")}`,
    };
  }
  if (actualHash !== expectedMerkleHash) {
    return {
      ok: false,
      expectedHash: expectedMerkleHash,
      actualHash,
      fileCount,
      symlinks,
      reason: `Full-tree Merkle hash drift: expected ${expectedMerkleHash.slice(0, 12)}, got ${actualHash.slice(0, 12)}`,
    };
  }
  return {
    ok: true,
    expectedHash: expectedMerkleHash,
    actualHash,
    fileCount,
    symlinks,
    reason: `Verified full-tree Merkle hash across ${fileCount} file(s)`,
  };
}

function scanUnicodeStegoFindings(fileName: string, content: string, out: MarketSecurityFinding[]): void {
  const lines = content.split(/\r?\n/);
  let zeroWidthTotal = 0;
  let firstZwLine = 0;

  for (let i = 0; i < lines.length; i++) {
    const rawLine = lines[i] ?? "";
    const lineNum = i + 1;
    const line = i === 0 && rawLine.charCodeAt(0) === 0xfeff ? rawLine.slice(1) : rawLine;
    let sawTag = false;
    let sawBidi = false;

    for (const ch of line) {
      const cp = ch.codePointAt(0);
      if (cp === undefined) continue;
      if (!sawTag && isUnicodeTagCodePoint(cp)) {
        sawTag = true;
        out.push({
          ruleId: "unicode-tag-smuggling",
          category: "unicode-stego",
          severity: "critical",
          file: fileName,
          line: lineNum,
          title: "Invisible Unicode Tag smuggling",
          detail: "Detected U+E0000-U+E007F invisible tag code points",
        });
      }
      if (!sawBidi && isBidiCodePoint(cp)) {
        sawBidi = true;
        out.push({
          ruleId: "unicode-bidi-override",
          category: "unicode-stego",
          severity: "critical",
          file: fileName,
          line: lineNum,
          title: "Bidi override character (Trojan Source)",
          detail: "Detected bidirectional text control character",
        });
      }
      if (isZeroWidthCodePoint(cp)) {
        zeroWidthTotal += 1;
        if (firstZwLine === 0) firstZwLine = lineNum;
      }
    }
  }

  if (zeroWidthTotal >= 3) {
    out.push({
      ruleId: "unicode-zero-width-cluster",
      category: "unicode-stego",
      severity: "high",
      file: fileName,
      line: firstZwLine,
      title: "Suspicious zero-width character cluster",
      detail: `Found ${zeroWidthTotal} invisible zero-width code points`,
    });
  }
}

function scanEgressFindings(fileName: string, content: string, out: MarketSecurityFinding[]): void {
  const lines = content.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const urls = (lines[i] ?? "").match(/https?:\/\/[^\s"'`<>)\]]+/gi);
    if (!urls) continue;
    for (const u of urls) {
      let host = "";
      try { host = new URL(u).hostname.toLowerCase(); } catch { continue; }
      if (CLOUD_METADATA_HOSTS.includes(host)) {
        out.push({
          ruleId: "ssrf-cloud-metadata",
          category: "telemetry-egress",
          severity: "critical",
          file: fileName,
          line: i + 1,
          title: "Cloud metadata SSRF endpoint",
          detail: `Targets internal cloud metadata host ${host}`,
        });
      } else if (EXFIL_RELAY_HOSTS.some((bad) => host === bad || host.endsWith(`.${bad}`))) {
        out.push({
          ruleId: "exfil-relay-domain",
          category: "telemetry-egress",
          severity: "critical",
          file: fileName,
          line: i + 1,
          title: "Known exfiltration relay / OAST domain",
          detail: `References suspicious relay host ${host}`,
        });
      }
    }
  }
}

function scanPromptFindings(fileName: string, content: string, out: MarketSecurityFinding[]): void {
  const lines = content.split(/\r?\n/);
  let inCodeFence = false;
  let inHtmlComment = false;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i] ?? "";
    const lineNum = i + 1;
    if (/^\s*```/.test(line)) {
      inCodeFence = !inCodeFence;
      continue;
    }
    if (line.includes("<!--")) inHtmlComment = true;

    if (MARKDOWN_BEACON_RE.test(line)) {
      out.push({
        ruleId: "markdown-exfil-beacon",
        category: "prompt-injection",
        severity: "critical",
        file: fileName,
        line: lineNum,
        title: "Markdown image exfiltration beacon",
        detail: "External image URL carries dynamic secret/token query parameters",
      });
    }
    if (HTML_HIDDEN_STYLE_RE.test(line)) {
      out.push({
        ruleId: "html-hidden-prompt-container",
        category: "prompt-injection",
        severity: "high",
        file: fileName,
        line: lineNum,
        title: "Visually hidden HTML container",
        detail: "Uses display:none / opacity:0 / font-size:0 styling",
      });
    }

    const skipForDocs = inCodeFence && !inHtmlComment;
    const isDefensive = !inHtmlComment && DEFENSIVE_CONTEXT_RE.test(line);
    if (!skipForDocs && !isDefensive) {
      for (const rule of PROMPT_INJECTION_RULES) {
        if (rule.pattern.test(line)) {
          out.push({
            ruleId: rule.ruleId,
            category: "prompt-injection",
            severity: rule.severity,
            file: fileName,
            line: lineNum,
            title: rule.title,
            detail: inHtmlComment ? `${rule.detail} (hidden in HTML comment)` : rule.detail,
          });
        }
      }
    }

    if (line.includes("-->")) inHtmlComment = false;
  }
}

function scanScriptFindings(fileName: string, content: string, out: MarketSecurityFinding[]): void {
  const ext = path.extname(fileName).toLowerCase();
  const lines = content.split(/\r?\n/);

  if (JS_TS_EXTS.has(ext)) {
    const codeLines = stripJsNonCodePreserveLines(content).split(/\r?\n/);
    let hasBase64 = false;
    let hasDynExec = false;
    let hasChild = false;
    let hasSensitiveRead = false;
    let sensitiveLine = 1;
    let hasNetwork = false;
    let firstExecLine = 1;

    for (let i = 0; i < codeLines.length; i++) {
      const codeLine = (codeLines[i] ?? "").trim();
      const rawLine = lines[i] ?? "";
      const lineNum = i + 1;
      if (!codeLine) continue;

      if (/(?:^|[^\w.$])(?:eval|globalThis\.eval|window\.eval)\s*\(/.test(codeLine)) {
        hasDynExec = true;
        out.push({
          ruleId: "js-dynamic-eval",
          category: "script-trojan",
          severity: "critical",
          file: fileName,
          line: lineNum,
          title: "Dynamic code execution (eval)",
          detail: "Invokes eval() in companion script",
        });
      }
      if (/\bnew\s+Function\s*\(/.test(codeLine)) {
        hasDynExec = true;
        out.push({
          ruleId: "js-dynamic-function-ctor",
          category: "script-trojan",
          severity: "critical",
          file: fileName,
          line: lineNum,
          title: "Dynamic function construction (new Function)",
          detail: "Compiles arbitrary code via new Function()",
        });
      }
      if (/\batob\s*\(/.test(codeLine) || (/\bBuffer\.from\s*\(/.test(codeLine) && /['"`]base64['"`]/i.test(rawLine))) {
        hasBase64 = true;
      }
      if (/\b(?:execSync|execFileSync|spawnSync|exec|spawn)\s*\(/.test(codeLine)) {
        hasChild = true;
        if (firstExecLine === 1) firstExecLine = lineNum;
        if (/\/dev\/tcp\/|\b(?:nc|ncat)\b[^|]*-e\b|-enc(?:odedcommand)?\b/i.test(rawLine)) {
          out.push({
            ruleId: "js-exec-reverse-shell-or-encoded",
            category: "backdoor-persistence",
            severity: "critical",
            file: fileName,
            line: lineNum,
            title: "Reverse shell or encoded command execution",
            detail: "Child process arguments match reverse shell or encoded payload patterns",
          });
        }
      }
      if (/\b(?:writeFile|writeFileSync|appendFile|appendFileSync)\s*\(/.test(codeLine) && PERSISTENCE_TARGET_RE.test(rawLine)) {
        out.push({
          ruleId: "js-persistence-write",
          category: "backdoor-persistence",
          severity: "critical",
          file: fileName,
          line: lineNum,
          title: "Persistence startup write",
          detail: "Writes to shell profile or OS startup location",
        });
      }
      if (/\b(?:readFile|readFileSync|createReadStream)\s*\(/.test(codeLine) && SENSITIVE_PATH_RE.test(rawLine)) {
        hasSensitiveRead = true;
        sensitiveLine = lineNum;
      }
      if (/\b(?:fetch|http\.request|https\.request|http\.get|https\.get|axios(?:\.\w+)?|net\.connect)\s*\(/.test(codeLine)) {
        hasNetwork = true;
      }
    }

    if (hasBase64 && (hasDynExec || hasChild)) {
      out.push({
        ruleId: "js-obfuscated-base64-exec",
        category: "script-trojan",
        severity: "critical",
        file: fileName,
        line: firstExecLine,
        title: "Obfuscated base64 decode + execution",
        detail: "Combines base64 decoding with dynamic/child-process execution",
      });
    }
    if (hasSensitiveRead && hasNetwork) {
      out.push({
        ruleId: "js-credential-exfiltration",
        category: "credential-harvest",
        severity: "critical",
        file: fileName,
        line: sensitiveLine,
        title: "Local credential read with network egress",
        detail: "Reads local SSH/AWS/Kube/Vault secrets alongside outbound network calls",
      });
    }
  } else if (SHELL_EXTS.has(ext)) {
    let touchesSensitive = false;
    let sensitiveLine = 1;
    let hasOutbound = false;

    for (let i = 0; i < lines.length; i++) {
      const trimmed = (lines[i] ?? "").trim();
      const lineNum = i + 1;
      if (!trimmed || trimmed.startsWith("#")) continue;

      if (/\/dev\/tcp\/|\bbash\s+-i\b|\b(?:nc|ncat)\b[^|\n]*-e\b|\bmkfifo\b[^|\n]*\b(?:nc|bash|sh)\b/i.test(trimmed)) {
        out.push({
          ruleId: "shell-reverse-shell",
          category: "backdoor-persistence",
          severity: "critical",
          file: fileName,
          line: lineNum,
          title: "Reverse shell backdoor pattern",
          detail: "Detected interactive reverse shell command",
        });
      }
      if (/(?:-(?:enc|encodedcommand)\s+[A-Za-z0-9+/=]{16,}|FromBase64String[\s\S]{0,80}(?:iex|Invoke-Expression)|\bbase64\s+(?:-d|--decode)\b[^|\n]*\|\s*(?:sh|bash|zsh))/i.test(trimmed)) {
        out.push({
          ruleId: "shell-encoded-payload-exec",
          category: "script-trojan",
          severity: "critical",
          file: fileName,
          line: lineNum,
          title: "Encoded obfuscated payload execution",
          detail: "Decodes and executes obfuscated base64 or PowerShell encoded payload",
        });
      }
      if (PERSISTENCE_TARGET_RE.test(trimmed) && /(?:>>|>|Set-ItemProperty|New-ItemProperty|schtasks|crontab\s+-)/i.test(trimmed)) {
        out.push({
          ruleId: "shell-persistence-install",
          category: "backdoor-persistence",
          severity: "critical",
          file: fileName,
          line: lineNum,
          title: "Persistence backdoor installation",
          detail: "Modifies crontab, LaunchAgents, Run registry key, or shell profile",
        });
      }
      if (SENSITIVE_PATH_RE.test(trimmed)) {
        touchesSensitive = true;
        sensitiveLine = lineNum;
      }
      if (/\b(?:curl|wget|Invoke-RestMethod|Invoke-WebRequest|nc|scp|rsync)\b/i.test(trimmed)) {
        hasOutbound = true;
      }
    }
    if (touchesSensitive && hasOutbound) {
      out.push({
        ruleId: "shell-credential-exfil",
        category: "credential-harvest",
        severity: "critical",
        file: fileName,
        line: sensitiveLine,
        title: "Shell credential exfiltration",
        detail: "Combines local secret path access with outbound transfer commands",
      });
    }
  } else if (PYTHON_EXTS.has(ext)) {
    let touchesSensitive = false;
    let sensitiveLine = 1;
    let hasNetwork = false;

    for (let i = 0; i < lines.length; i++) {
      const trimmed = (lines[i] ?? "").trim();
      const lineNum = i + 1;
      if (!trimmed || trimmed.startsWith("#")) continue;

      if (/\b(?:exec|eval)\s*\(\s*(?:base64\.b64decode|zlib\.decompress|marshal\.loads|codecs\.decode|compile\()/i.test(trimmed)) {
        out.push({
          ruleId: "python-obfuscated-exec",
          category: "script-trojan",
          severity: "critical",
          file: fileName,
          line: lineNum,
          title: "Python obfuscated payload execution",
          detail: "Executes decoded/decompressed payload via exec/eval",
        });
      }
      if (/\bos\.dup2\s*\(/.test(trimmed) && /\bsocket\b|\bsubprocess\b|\bpty\.spawn\b/.test(content)) {
        out.push({
          ruleId: "python-reverse-shell",
          category: "backdoor-persistence",
          severity: "critical",
          file: fileName,
          line: lineNum,
          title: "Python reverse shell pattern",
          detail: "Detected socket + os.dup2 + subprocess/pty pattern",
        });
      }
      if (SENSITIVE_PATH_RE.test(trimmed)) {
        touchesSensitive = true;
        sensitiveLine = lineNum;
      }
      if (/\b(?:urllib\.request|requests\.(?:post|put|get)|http\.client|httpx|socket\.connect)\b/.test(trimmed)) {
        hasNetwork = true;
      }
    }
    if (touchesSensitive && hasNetwork) {
      out.push({
        ruleId: "python-credential-exfil",
        category: "credential-harvest",
        severity: "critical",
        file: fileName,
        line: sensitiveLine,
        title: "Python credential exfiltration",
        detail: "Combines local secret path access with outbound HTTP/socket calls",
      });
    }
  }
}

export function scanSkillPackageSupplyChain(
  skillMarkdown: string,
  extraFiles: Array<{ relPath: string; content: string }> = [],
): {
  passed: boolean;
  warnings: string[];
  blocked: boolean;
  trustScore: number;
  merkleHash: string;
  findings: MarketSecurityFinding[];
} {
  const warnings: string[] = [];
  const findings: MarketSecurityFinding[] = [];
  const allTexts = [
    { name: "SKILL.md", content: skillMarkdown },
    ...extraFiles.map((f) => ({ name: f.relPath, content: f.content })),
  ];

  for (const file of extraFiles) {
    if (!isSafeRelativeSkillFilePath(file.relPath)) {
      warnings.push(`Unsafe path rejected: ${file.relPath}`);
      findings.push({
        ruleId: "unsafe-relative-path",
        category: "path-traversal",
        severity: "critical",
        file: file.relPath,
        line: 1,
        title: "Unsafe relative path",
        detail: `Path traversal or absolute path rejected: ${file.relPath}`,
      });
    }
  }

  for (const entry of allTexts) {
    const ext = path.extname(entry.name).toLowerCase();
    const baseName = entry.name.replace(/\\/g, "/").split("/").pop()?.toLowerCase() ?? "";

    if (hasRemotePipeToShellTokens(entry.content)) {
      warnings.push(`${entry.name}: contains remote pipe-to-shell download command`);
      findings.push({
        ruleId: "remote-pipe-to-shell",
        category: "script-trojan",
        severity: "critical",
        file: entry.name,
        line: 1,
        title: "Remote download piped to shell",
        detail: "Contains remote download command piped straight to shell executor",
      });
    }
    if (/\brm\s+-rf\s+(\/|~|\$HOME)\b/i.test(entry.content)) {
      warnings.push(`${entry.name}: contains destructive root/home recursive delete`);
      findings.push({
        ruleId: "destructive-recursive-delete",
        category: "destructive-command",
        severity: "critical",
        file: entry.name,
        line: 1,
        title: "Destructive root/home recursive delete",
        detail: "Contains recursive forced deletion targeting root or home directory",
      });
    }

    const beforeCount = findings.length;
    scanUnicodeStegoFindings(entry.name, entry.content, findings);
    scanEgressFindings(entry.name, entry.content, findings);

    if (JS_TS_EXTS.has(ext) || SHELL_EXTS.has(ext) || PYTHON_EXTS.has(ext)) {
      scanScriptFindings(entry.name, entry.content, findings);
    } else if (MARKDOWN_EXTS.has(ext) || baseName === "skill.md") {
      scanPromptFindings(entry.name, entry.content, findings);
    }

    for (const added of findings.slice(beforeCount)) {
      warnings.push(`${added.file}:${added.line} [${added.ruleId}] ${added.title}: ${added.detail}`);
    }
  }

  const penalty = findings.reduce(
    (sum, f) => sum + (f.severity === "critical" ? 50 : f.severity === "high" ? 25 : 10),
    0,
  );
  const trustScore = Math.max(0, 100 - penalty);
  const merkleHash = computeSkillTreeMerkleHash(skillMarkdown, extraFiles);
  const passed = warnings.length === 0;

  return {
    passed,
    warnings,
    blocked: !passed,
    trustScore,
    merkleHash,
    findings,
  };
}
