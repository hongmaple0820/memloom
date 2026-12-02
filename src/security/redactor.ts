export interface SecretFinding {
  kind:
    | "api_key"
    | "github_token"
    | "aws_key"
    | "private_key"
    | "bearer_token"
    | "db_password"
    | "private_ip";
  count: number;
  label: string;
}

export interface RedactOptions {
  redactSecrets?: boolean;
  redactPrivateIps?: boolean;
}

export interface RedactResult {
  text: string;
  findings: SecretFinding[];
  redactedCount: number;
}

interface RuleDef {
  kind: SecretFinding["kind"];
  label: string;
  placeholder: string;
  isPrivateIp?: boolean;
  regex: RegExp;
  replacer?: (match: string, ...groups: string[]) => string;
}

const RULES: RuleDef[] = [
  {
    kind: "private_key",
    label: "PEM Private Key",
    placeholder: "[REDACTED:PRIVATE_KEY]",
    regex: /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z0-9 ]*PRIVATE KEY-----/g,
  },
  {
    kind: "github_token",
    label: "GitHub Token",
    placeholder: "[REDACTED:GITHUB_TOKEN]",
    regex: /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{20,}\b|\bgithub_pat_[A-Za-z0-9_]{20,}\b/g,
  },
  {
    kind: "aws_key",
    label: "AWS Access Key",
    placeholder: "[REDACTED:AWS_KEY]",
    regex: /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/g,
  },
  {
    kind: "api_key",
    label: "API Key",
    placeholder: "[REDACTED:API_KEY]",
    regex: /\b(?:sk-(?:proj-|ant-|live-|test-)?[A-Za-z0-9_-]{20,}|AIza[0-9A-Za-z_-]{30,}|xox[baprs]-[0-9A-Za-z-]{16,})\b/g,
  },
  {
    kind: "bearer_token",
    label: "Bearer Token",
    placeholder: "Bearer [REDACTED:TOKEN]",
    regex: /\bBearer\s+[A-Za-z0-9._~+/=-]{24,}\b/g,
  },
  {
    kind: "db_password",
    label: "Connection String Secret",
    placeholder: "$1[REDACTED:PASSWORD]@",
    regex: /\b((?:postgres|postgresql|mysql|mariadb|mongodb(?:\+srv)?|redis|amqp)s?:\/\/[^:\s/@]+:)([^@\s/]{4,})@/gi,
    replacer: (_m, prefix: string) => `${prefix}[REDACTED:PASSWORD]@`,
  },
  {
    kind: "private_ip",
    label: "Private Network IPv4",
    placeholder: "[REDACTED:PRIVATE_IP]",
    isPrivateIp: true,
    regex: /\b(?:10\.(?:\d{1,3}\.){2}\d{1,3}|172\.(?:1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3}|192\.168\.\d{1,3}\.\d{1,3})\b/g,
  },
];

/**
 * Scans text for leaked credentials, tokens, PEM keys, or private network IPv4 addresses.
 * Never returns the raw secret values.
 */
export function scanSecrets(text: string): SecretFinding[] {
  const findings: SecretFinding[] = [];
  for (const rule of RULES) {
    const matches = text.match(rule.regex);
    if (matches && matches.length > 0) {
      findings.push({
        kind: rule.kind,
        label: rule.label,
        count: matches.length,
      });
    }
  }
  return findings;
}

/**
 * Redacts matched secrets (and optionally private IPv4 addresses) prior to storage or cloud sync.
 */
export function redactText(text: string, options: RedactOptions = {}): RedactResult {
  const redactSecrets = options.redactSecrets !== false;
  const redactPrivateIps = Boolean(options.redactPrivateIps);

  let out = text;
  const findings: SecretFinding[] = [];
  let redactedCount = 0;

  for (const rule of RULES) {
    const matches = out.match(rule.regex);
    if (!matches || matches.length === 0) continue;

    findings.push({
      kind: rule.kind,
      label: rule.label,
      count: matches.length,
    });

    const shouldRedact = rule.isPrivateIp ? redactPrivateIps : redactSecrets;
    if (!shouldRedact) continue;

    redactedCount += matches.length;
    if (rule.replacer) {
      out = out.replace(rule.regex, rule.replacer);
    } else {
      out = out.replace(rule.regex, rule.placeholder);
    }
  }

  return { text: out, findings, redactedCount };
}
