export interface ParsedFrontmatter {
  data: Record<string, string | string[] | number | boolean>;
  body: string;
}

function unquote(raw: string): string {
  const s = raw.trim();
  if ((s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'"))) {
    try {
      if (s.startsWith('"')) return JSON.parse(s) as string;
      return s.slice(1, -1).replace(/''/g, "'");
    } catch {
      return s.slice(1, -1);
    }
  }
  return s;
}

export function parseFrontmatter(markdown: string): ParsedFrontmatter {
  const normalized = markdown.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n");
  if (!normalized.startsWith("---\n")) {
    return { data: {}, body: normalized };
  }
  const endIdx = normalized.indexOf("\n---\n", 4);
  const endAlt = endIdx === -1 && normalized.endsWith("\n---") ? normalized.length - 4 : endIdx;
  if (endAlt === -1) {
    return { data: {}, body: normalized };
  }

  const header = normalized.slice(4, endAlt);
  const body = normalized.slice(endAlt + (endIdx === -1 ? 4 : 5)).replace(/^\n+/, "");
  const data: Record<string, string | string[] | number | boolean> = {};

  const lines = header.split("\n");
  let currentListKey: string | null = null;

  for (const rawLine of lines) {
    const line = rawLine.trimEnd();
    if (!line.trim() || line.trim().startsWith("#")) continue;

    if (currentListKey && /^\s*-\s+/.test(line)) {
      const item = unquote(line.replace(/^\s*-\s+/, ""));
      const arr = data[currentListKey];
      if (Array.isArray(arr)) {
        arr.push(item);
      }
      continue;
    }

    currentListKey = null;
    const colonIdx = line.indexOf(":");
    if (colonIdx <= 0) continue;

    const key = line.slice(0, colonIdx).trim();
    const rest = line.slice(colonIdx + 1).trim();

    if (rest === "" || rest === "[]") {
      data[key] = [];
      if (rest === "") {
        currentListKey = key;
      }
      continue;
    }

    if (rest.startsWith("[") && rest.endsWith("]")) {
      try {
        const parsed = JSON.parse(rest);
        if (Array.isArray(parsed)) {
          data[key] = parsed.map(String);
          continue;
        }
      } catch {
        const inner = rest.slice(1, -1).trim();
        data[key] = inner ? inner.split(",").map((p) => unquote(p)) : [];
        continue;
      }
    }

    if (rest === "true" || rest === "false") {
      data[key] = rest === "true";
      continue;
    }

    if (/^-?\d+(\.\d+)?$/.test(rest)) {
      data[key] = Number(rest);
      continue;
    }

    data[key] = unquote(rest);
  }

  return { data, body };
}

export function serializeFrontmatter(
  fields: Record<string, string | string[] | number | boolean | undefined>,
  body: string,
): string {
  const lines: string[] = ["---"];
  for (const [key, value] of Object.entries(fields)) {
    if (value === undefined) continue;
    if (Array.isArray(value)) {
      if (value.length === 0) {
        lines.push(`${key}: []`);
      } else {
        lines.push(`${key}:`);
        for (const item of value) {
          lines.push(`  - ${JSON.stringify(String(item))}`);
        }
      }
    } else if (typeof value === "number" || typeof value === "boolean") {
      lines.push(`${key}: ${String(value)}`);
    } else {
      lines.push(`${key}: ${JSON.stringify(value)}`);
    }
  }
  lines.push("---", "");
  const cleanBody = body.replace(/^\n+/, "");
  return `${lines.join("\n")}${cleanBody.endsWith("\n") ? cleanBody : `${cleanBody}\n`}`;
}
