#!/usr/bin/env node
/**
 * Closed-Loop Universal Lifecycle Hook Runner for Memloom v4.0
 * Supports Antigravity, Claude Code, Cursor, and Gemini CLI (`--agent <id>`).
 */
import { MemloomEngine } from "../index.js";
import {
  normalizeHookAgentId,
  runSessionStart,
  runSessionStop,
  type UniversalHookInput,
} from "./runtime.js";

async function readStdin(): Promise<string> {
  if (process.stdin.isTTY) return "";
  const chunks: Buffer[] = [];
  for await (const chunk of process.stdin) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
  }
  return Buffer.concat(chunks).toString("utf8");
}

export function handleSessionStart(payload: UniversalHookInput, engine = new MemloomEngine()): Record<string, unknown> {
  return runSessionStart("antigravity", payload, engine);
}

export function handleStop(payload: UniversalHookInput, engine = new MemloomEngine()): Record<string, unknown> {
  return runSessionStop("antigravity", payload, engine);
}

function parseCliArgs(argv: string[]): { eventArg: string; agentArg: string } {
  let eventArg = "";
  let agentArg = "antigravity";
  for (let i = 0; i < argv.length; i++) {
    const tok = argv[i];
    if (tok === "--agent" && argv[i + 1]) {
      agentArg = argv[++i];
    } else if (tok.startsWith("--agent=")) {
      agentArg = tok.slice(8);
    } else if (!tok.startsWith("--") && !eventArg) {
      eventArg = tok;
    }
  }
  return { eventArg: eventArg.toLowerCase(), agentArg };
}

async function main(): Promise<void> {
  const { eventArg, agentArg } = parseCliArgs(process.argv.slice(2));
  const agent = normalizeHookAgentId(agentArg);
  const raw = await readStdin();
  let payload: UniversalHookInput = {};
  if (raw.trim()) {
    try {
      payload = JSON.parse(raw) as UniversalHookInput;
    } catch {
      process.stdout.write("{}\n");
      return;
    }
  }

  const event = (eventArg || payload.hookEventName || payload.hook_event_name || "").toLowerCase();
  let output: Record<string, unknown> = {};

  try {
    if (event === "sessionstart" || event === "session-start") {
      output = runSessionStart(agent, payload, new MemloomEngine());
    } else if (event === "stop" || event === "afteragent" || event === "sessionend") {
      output = runSessionStop(agent, payload, new MemloomEngine());
    }
  } catch (err) {
    try {
      new MemloomEngine().diagnostics.error("hook", `${agent}:${event || "unknown"} failed`, String(err));
    } catch {
      // ignore fallback diagnostic write error
    }
    output = {};
  }

  process.stdout.write(`${JSON.stringify(output)}\n`);
}

const entryArg = process.argv[1]?.replace(/\\/g, "/") ?? "";
const isMain = entryArg.endsWith("/hooks/antigravity.js") || entryArg.endsWith("/memloom-hook.mjs");
if (isMain) {
  main().catch(() => {
    process.stdout.write("{}\n");
  });
}
