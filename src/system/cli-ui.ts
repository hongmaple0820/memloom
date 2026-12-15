/**
 * 交互式 CLI 的统一品牌与终端输出组件。
 * 目标：任何 npx / 全局命令的交互流程都有一致的署名、步骤感与总结，
 * 同时保证非 TTY 场景不输出任何装饰性文本（CI 仍可 JSON.parse）。
 */
import readline from "node:readline";
import { getCurrentPackageVersion } from "./versions.js";

export const MEMLOOM_BRAND = {
  name: "Memloom",
  taglineZh: "本地优先 · 零 SQLite · 分层认知与程序性记忆 OS",
  taglineEn: "Local-first · Zero-SQLite · Tiered cognitive & procedural memory OS",
  author: "鸿枫 (hongmaple)",
  authorUrl: "https://scale-os.hongmaple.top/",
  siteUrl: "https://hongmaple0820.github.io/memloom/",
  repoUrl: "https://github.com/hongmaple0820/memloom",
  docsUrl: "https://hongmaple0820.github.io/memloom/#install",
  changelogUrl: "https://hongmaple0820.github.io/memloom/#changelog",
  roadmapUrl: "https://hongmaple0820.github.io/memloom/#roadmap",
  email: "2496155694@qq.com",
  license: "Memloom Community License v2.0",
} as const;

export type CliLang = "zh" | "en";

export interface Styler {
  enabled: boolean;
  bold: (s: string) => string;
  dim: (s: string) => string;
  red: (s: string) => string;
  green: (s: string) => string;
  yellow: (s: string) => string;
  cyan: (s: string) => string;
  orange: (s: string) => string;
}

export function isInteractiveTerminal(
  input: NodeJS.ReadableStream = process.stdin,
  output: NodeJS.WritableStream = process.stdout,
): boolean {
  return Boolean(
    (input as NodeJS.ReadStream).isTTY &&
      (output as NodeJS.WriteStream).isTTY &&
      !process.env.CI &&
      process.env.MEMLOOM_NON_INTERACTIVE !== "1",
  );
}

export function createStyler(output: NodeJS.WritableStream = process.stdout): Styler {
  const enabled = Boolean((output as NodeJS.WriteStream).isTTY) && !process.env.NO_COLOR;
  const wrap = (code: number, reset = 39) => (s: string) =>
    enabled ? `\x1b[${code}m${s}\x1b[${reset}m` : s;
  return {
    enabled,
    bold: wrap(1, 22),
    dim: wrap(2, 22),
    red: wrap(31),
    green: wrap(32),
    yellow: wrap(33),
    cyan: wrap(36),
    orange: (s: string) => (enabled ? `\x1b[38;5;166m${s}\x1b[0m` : s),
  };
}

export function cliVersion(): string {
  return getCurrentPackageVersion();
}

export interface BrandBannerOptions {
  lang: CliLang;
  subtitle?: string;
  version?: string;
  styler?: Styler;
}

/**
 * 品牌横幅：产品名 + 版本 + 一句话价值 + 作者/官网/协议署名。
 * 所有交互式入口（hub、setup、update、uninstall、install 脚本）共用同一版式。
 */
export function renderBrandBanner(options: BrandBannerOptions): string[] {
  const zh = options.lang === "zh";
  const s = options.styler ?? createStyler();
  const version = options.version ?? cliVersion();
  const tagline = options.subtitle ?? (zh ? MEMLOOM_BRAND.taglineZh : MEMLOOM_BRAND.taglineEn);
  const rule = s.dim("  " + "─".repeat(64));
  const lines: string[] = [
    "",
    rule,
    `  ${s.bold(s.cyan(`${MEMLOOM_BRAND.name} v${version}`))}  ${s.dim("·")}  ${tagline}`,
    `  ${s.dim(zh ? "作者" : "Author")}  ${MEMLOOM_BRAND.author}  ${s.dim("·")}  ${MEMLOOM_BRAND.authorUrl}`,
    `  ${s.dim(zh ? "官网" : "Site")}  ${MEMLOOM_BRAND.siteUrl}  ${s.dim("·")}  ${s.dim("GitHub")}  ${MEMLOOM_BRAND.repoUrl}`,
    `  ${s.dim(zh ? "协议" : "License")}  ${MEMLOOM_BRAND.license}  ${s.dim(zh ? "(制品免费含商用，源码商用需授权)" : "(artifacts free incl. commercial; commercial source use needs a license)")}`,
    rule,
  ];
  return lines;
}

/** 结果总结底部的统一署名与出口。 */
export function renderBrandFooter(lang: CliLang, styler?: Styler): string[] {
  const zh = lang === "zh";
  const s = styler ?? createStyler();
  return [
    "",
    s.dim("  " + "─".repeat(64)),
    `  ${s.dim(zh ? "作者" : "Author")} ${MEMLOOM_BRAND.author} ${s.dim("·")} ${MEMLOOM_BRAND.authorUrl}`,
    `  ${s.dim(zh ? "更新日志" : "Changelog")} ${MEMLOOM_BRAND.changelogUrl}`,
    `  ${s.dim(zh ? "路线图" : "Roadmap")} ${MEMLOOM_BRAND.roadmapUrl}`,
    `  ${s.dim(zh ? "问题反馈" : "Issues")} ${MEMLOOM_BRAND.repoUrl}/issues ${s.dim("·")} ${MEMLOOM_BRAND.email}`,
    `  ${s.dim(zh ? "如果 Memloom 对你有帮助，欢迎到 GitHub 点个 Star。" : "If Memloom helps you, a GitHub star goes a long way.")}`,
    s.dim("  " + "─".repeat(64)),
  ];
}

/** 步骤标题：`[1/4] 选择 AI Agent 宿主` */
export function renderStepHeading(step: number, total: number, title: string, styler?: Styler): string {
  const s = styler ?? createStyler();
  return `  ${s.cyan(s.bold(`[${step}/${total}]`))} ${s.bold(title)}`;
}

/** 执行进度行：`  ✓ [1/3] zcode 插件已安装` */
export function renderProgressLine(
  step: number,
  total: number,
  label: string,
  status: "start" | "done" | "warn" | "skip",
  detail?: string,
  styler?: Styler,
): string {
  const s = styler ?? createStyler();
  const mark =
    status === "done"
      ? s.green("✓")
      : status === "warn"
        ? s.yellow("!")
        : status === "skip"
          ? s.dim("-")
          : s.cyan("›");
  const tail = detail ? ` ${s.dim("·")} ${detail}` : "";
  return `  ${mark} ${s.dim(`[${step}/${total}]`)} ${label}${tail}`;
}

export interface LineReader {
  ask: (prompt: string) => Promise<string | null>;
  close: () => void;
}

/** 零依赖行读取器：保持与 readline 的 TTY 体验，同时兼容测试中的 PassThrough 流。 */
export function createLineReader(input: NodeJS.ReadableStream, output: NodeJS.WritableStream): LineReader {
  const rl = readline.createInterface({ input, output, terminal: Boolean((input as NodeJS.ReadStream).isTTY) });
  const queue: string[] = [];
  const waiters: Array<(val: string | null) => void> = [];
  let closed = false;

  rl.on("line", (line) => {
    const waiter = waiters.shift();
    if (waiter) waiter(line);
    else queue.push(line);
  });
  rl.on("close", () => {
    closed = true;
    while (waiters.length > 0) {
      waiters.shift()?.(null);
    }
  });

  return {
    ask(prompt: string): Promise<string | null> {
      output.write(prompt);
      if (queue.length > 0) return Promise.resolve(queue.shift()!);
      if (closed) return Promise.resolve(null);
      return new Promise<string | null>((resolve) => {
        waiters.push(resolve);
      });
    },
    close() {
      if (!closed) {
        closed = true;
        rl.close();
      }
    },
  };
}

export function parseYesNo(raw: string | null, fallback: boolean): boolean {
  if (!raw || !raw.trim()) return fallback;
  const v = raw.trim().toLowerCase();
  if (v === "y" || v === "yes" || v === "1" || v === "true" || v === "是") return true;
  if (v === "n" || v === "no" || v === "0" || v === "false" || v === "否") return false;
  return fallback;
}
