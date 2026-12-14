import { createRequire } from "node:module";

let cachedAgent: unknown = null;
let proxyAgentChecked = false;

/**
 * 创建支持系统代理的 fetch 函数（自动读取 HTTP_PROXY/HTTPS_PROXY 环境变量）
 */
export function createProxyAwareFetch(): typeof fetch {
  const proxyUrl =
    process.env.HTTPS_PROXY?.trim() ||
    process.env.https_proxy?.trim() ||
    process.env.HTTP_PROXY?.trim() ||
    process.env.http_proxy?.trim();

  if (!proxyUrl) {
    return fetch;
  }

  if (!proxyAgentChecked) {
    proxyAgentChecked = true;
    try {
      const req = createRequire(import.meta.url);
      const mod = req("proxy-agent") as { ProxyAgent?: new () => unknown };
      if (mod?.ProxyAgent) {
        cachedAgent = new mod.ProxyAgent();
      }
    } catch {
      // Optional dependency: fall back to native fetch when proxy-agent is not installed
    }
  }

  if (!cachedAgent) {
    return fetch;
  }

  return (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const finalInit = {
      ...init,
      dispatcher: cachedAgent,
    } as RequestInit;
    return fetch(input, finalInit);
  };
}

/**
 * GitHub 国内镜像域名列表（按优先级排序）
 */
const GITHUB_MIRRORS = [
  "https://github.com", // 原始域名（优先尝试）
  "https://ghproxy.com/https://github.com", // ghproxy 镜像
  "https://gh.api.99988866.xyz/https://github.com", // 备用镜像
  "https://github.moeyy.xyz/https://github.com", // moeyy 镜像
];

/**
 * GitHub API 国内镜像域名列表
 */
const GITHUB_API_MIRRORS = [
  "https://api.github.com", // 原始 API
  "https://ghproxy.com/https://api.github.com", // ghproxy API 镜像
];

/**
 * 带镜像回退的 GitHub 资源获取（原始域名 → 镜像1 → 镜像2 → ...）
 */
export async function fetchGitHubWithMirrors(
  url: string,
  options: RequestInit & { timeout?: number } = {},
): Promise<Response> {
  const fetcher = createProxyAwareFetch();
  const timeoutMs = options.timeout ?? 8000;
  const isApi = url.includes("api.github.com");
  const mirrors = isApi ? GITHUB_API_MIRRORS : GITHUB_MIRRORS;

  for (let i = 0; i < mirrors.length; i++) {
    const mirror = mirrors[i];
    let targetUrl = url;

    if (i > 0) {
      // 镜像站点：替换原始域名为镜像前缀
      if (isApi) {
        targetUrl = url.replace("https://api.github.com", mirror);
      } else {
        targetUrl = url.replace("https://github.com", mirror);
      }
    }

    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);

      const resp = await fetcher(targetUrl, {
        ...options,
        signal: controller.signal,
      });

      clearTimeout(timer);

      if (resp.ok) {
        return resp;
      }

      // 4xx/5xx 错误，尝试下一个镜像
      if (i === mirrors.length - 1) {
        return resp; // 最后一个镜像也失败，返回错误响应
      }
    } catch (err) {
      // 超时或网络错误，尝试下一个镜像
      if (i === mirrors.length - 1) {
        throw err; // 所有镜像都失败，抛出错误
      }
    }
  }

  throw new Error("All GitHub mirrors failed");
}

/**
 * skills.sh 备用接口（官方 API → JSDelivr CDN 缓存）
 */
export async function fetchSkillsShWithFallback(options: RequestInit & { timeout?: number } = {}): Promise<Response> {
  const fetcher = createProxyAwareFetch();
  const timeoutMs = options.timeout ?? 8000;

  const endpoints = [
    "https://skills.sh/api/index", // 官方 API
    "https://cdn.jsdelivr.net/gh/skills-sh/registry@main/index.json", // JSDelivr CDN 备用
  ];

  for (let i = 0; i < endpoints.length; i++) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);

      const resp = await fetcher(endpoints[i], {
        ...options,
        signal: controller.signal,
      });

      clearTimeout(timer);

      if (resp.ok) {
        return resp;
      }

      if (i === endpoints.length - 1) {
        return resp;
      }
    } catch (err) {
      if (i === endpoints.length - 1) {
        throw err;
      }
    }
  }

  throw new Error("All skills.sh endpoints failed");
}
