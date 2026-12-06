import { useEffect, useRef, useState } from "preact/hooks";
import { callServer, type TranslatorFn } from "../api/client.js";
import { Drawer } from "../components/Drawer.js";
import { Icon } from "../components/Icon.js";
import { Switch } from "../components/Switch.js";
import { fmtBytes, type DashboardPayload } from "../../ui-helpers.js";

interface MarketItem {
  slug: string;
  title: string;
  titleZh?: string;
  description: string;
  descriptionZh?: string;
  category?: string;
  version?: string;
  author?: string;
  sourceId: string;
  sourceKind?: string;
  repoOrUrl: string;
  repoFolder?: string;
  repoRef?: string;
  skillsShId?: string;
  origin?: string;
  installs?: number;
  sha256?: string;
  audits?: Array<{ auditor: string; verdict: "pass" | "warn" | "fail"; summary?: string }>;
  installState?: "available" | "installed" | "update" | "modified" | "conflict";
}

interface PreviewData {
  item: MarketItem;
  skillMarkdown: string;
  verifiedSha256: string;
  sizeBytes: number;
  extraFiles: Array<{ relPath: string; content: string; sizeBytes: number }>;
  staticAudit: { passed: boolean; warnings: string[] };
  installState: string;
}

const CAT_LIST = [
  ["all", "catAll"],
  ["development", "catDevelopment"],
  ["debugging", "catDebugging"],
  ["design-ui", "catDesignUi"],
  ["docs-writing", "catDocsWriting"],
  ["content-creation", "catContentCreation"],
  ["devops", "catDevops"],
  ["research-analysis", "catResearchAnalysis"],
  ["productivity", "catProductivity"],
  ["marketing", "catMarketing"],
  ["security", "catSecurity"],
  ["mcp", "catMcp"],
] as const;

function fmtInstalls(count?: number): string {
  if (typeof count !== "number" || !Number.isFinite(count) || count <= 0) return "";
  if (count >= 1_000_000) return `${(count / 1_000_000).toFixed(1)}M`;
  if (count >= 1_000) return `${(count / 1_000).toFixed(1)}K`;
  return String(count);
}

function detectPastedSource(
  raw: string,
  existingSources: Array<{ location: string }>,
): { label: string; location: string } | null {
  const clean = raw.trim().replace(/\/+$/, "");
  if (!clean) return null;
  const ghMatch = clean.match(/^(?:https?:\/\/github\.com\/)?([A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+)(?:\/.*)?$/);
  let location: string | null = null;
  let label = clean;
  if (ghMatch && clean.includes("/")) {
    location = ghMatch[1]!;
    label = ghMatch[1]!;
  } else if (/^https?:\/\/.+/i.test(clean)) {
    location = clean;
    label = clean.replace(/^https?:\/\//i, "");
  }
  if (!location) return null;
  const normLoc = location.toLowerCase();
  if (existingSources.some((s) => s.location.toLowerCase().replace(/\/+$/, "") === normLoc)) {
    return null;
  }
  return { label, location };
}

export function SkillMarketTab(props: {
  data: DashboardPayload;
  locale: "zh-CN" | "en";
  t: TranslatorFn;
  deployTargets: Record<string, boolean>;
  onToggleDeployTarget: (tg: string, checked: boolean) => void;
  onRefresh: () => Promise<void>;
  onToast: (msg: string, isError?: boolean) => void;
}) {
  const { t, locale } = props;
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("all");
  const [items, setItems] = useState<MarketItem[]>([]);
  const [sources, setSources] = useState(props.data.marketSources ?? []);
  const [searching, setSearching] = useState(false);
  const [page, setPage] = useState(1);
  const [pageSize] = useState(20);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(0);

  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [preview, setPreview] = useState<PreviewData | null>(null);
  const [installing, setInstalling] = useState(false);

  const [sourcesDrawer, setSourcesDrawer] = useState(false);
  const [newSourceLoc, setNewSourceLoc] = useState("");
  const [addingSource, setAddingSource] = useState(false);

  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const runSearch = async (qVal: string, catVal: string, pageNum = 1) => {
    setSearching(true);
    try {
      const res = await callServer("memloom_app_skill_action", {
        op: "market_search",
        query: qVal,
        category: catVal === "all" ? undefined : catVal,
        page: pageNum,
        pageSize,
      });
      if (!mountedRef.current) return;
      setItems((res.items as MarketItem[]) || []);
      setTotal(typeof res.total === "number" ? res.total : 0);
      setPage(typeof res.page === "number" ? res.page : 1);
      setTotalPages(typeof res.totalPages === "number" ? res.totalPages : 0);
      if (Array.isArray(res.sources)) setSources(res.sources as typeof sources);
    } catch (err) {
      if (mountedRef.current) props.onToast(String(err), true);
    } finally {
      if (mountedRef.current) setSearching(false);
    }
  };

  useEffect(() => {
    setPage(1); // Reset to page 1 when search changes
    const timer = window.setTimeout(() => {
      void runSearch(query, category, 1);
    }, 280);
    return () => window.clearTimeout(timer);
  }, [query, category, props.data.skills.length]);

  const openPreview = async (item: MarketItem) => {
    setPreviewOpen(true);
    setPreviewLoading(true);
    setPreview(null);
    try {
      const res = await callServer("memloom_app_skill_action", { op: "market_preview", item });
      if (mountedRef.current && res.preview) {
        setPreview(res.preview as PreviewData);
      }
    } catch (err) {
      props.onToast(String(err), true);
      setPreviewOpen(false);
    } finally {
      if (mountedRef.current) setPreviewLoading(false);
    }
  };

  const installFromPreview = async () => {
    if (!preview) return;
    setInstalling(true);
    try {
      const targets = Object.entries(props.deployTargets)
        .filter(([, v]) => v)
        .map(([k]) => k);
      const res = await callServer("memloom_app_skill_action", {
        op: "market_install",
        item: preview.item,
        targets,
      });
      const sk = res.skill as { slug?: string } | undefined;
      props.onToast(t("toastMarketInstalled", { slug: String(sk?.slug || preview.item.slug) }));
      setPreviewOpen(false);
      await props.onRefresh();
      await runSearch(query, category);
    } catch (err) {
      props.onToast(String(err), true);
    } finally {
      setInstalling(false);
    }
  };

  const stateBadge = (st?: MarketItem["installState"]) => {
    if (st === "installed") return <span class="chip chip-ok">{t("stateInstalled")}</span>;
    if (st === "update") return <span class="chip chip-brand">{t("stateUpdate")}</span>;
    if (st === "modified") return <span class="chip chip-warn">{t("stateModified")}</span>;
    if (st === "conflict") return <span class="chip chip-danger">{t("stateConflict")}</span>;
    return <span class="chip">{t("stateAvailable")}</span>;
  };

  const refreshCatalog = async () => {
    setSearching(true);
    try {
      const ref = await callServer("memloom_app_skill_action", { op: "market_refresh" });
      if (!mountedRef.current) return;
      if (Array.isArray(ref.sources)) setSources(ref.sources as typeof sources);
      const count = typeof ref.officialCount === "number" ? ref.officialCount : 0;
      if (count > 0) {
        props.onToast(t("toastMarketRefreshed", { count }));
      }
      await runSearch(query, category);
    } catch (err) {
      if (mountedRef.current) {
        props.onToast(String(err), true);
        setSearching(false);
      }
    }
  };

  const detectedSource = detectPastedSource(query, sources);
  const listedItems = items.filter((it) => it.sourceId !== "skills-sh");
  const skillsShItems = items.filter((it) => it.sourceId === "skills-sh");

  const renderCard = (it: MarketItem) => {
    const displayTitle = locale === "zh-CN" && it.titleZh ? it.titleZh : it.title || it.slug;
    const displayDesc = locale === "zh-CN" && it.descriptionZh ? it.descriptionZh : it.description;
    const installsBadge = fmtInstalls(it.installs);
    return (
      <div key={`${it.sourceId}:${it.origin || ""}:${it.slug}`} class="market-card">
        <div class="row" style={{ justifyContent: "space-between", alignItems: "flex-start" }}>
          <div style={{ minWidth: 0 }}>
            <div class="domain-name">{displayTitle}</div>
            <div class="mono" style={{ marginTop: "2px" }}>
              {it.origin ? it.origin : it.author ? `${it.author} · ${it.slug}` : it.slug}
              {it.version ? ` · v${it.version}` : ""}
            </div>
          </div>
          <div class="row" style={{ flexShrink: 0, flexWrap: "wrap", justifyContent: "flex-end" }}>
            {stateBadge(it.installState)}
            <span class="chip chip-brand">{it.sourceId}</span>
          </div>
        </div>

        <div style={{ fontSize: "12px", color: "var(--ink-2)", lineHeight: 1.5, flex: 1 }}>
          {displayDesc}
        </div>

        <div class="row" style={{ justifyContent: "space-between", marginTop: "4px" }}>
          <span class="mono">
            {installsBadge
              ? t("marketInstalls", { count: installsBadge })
              : it.sha256
                ? `SHA256:${it.sha256.slice(0, 10)}`
                : t("verifiedOnInstall")}
          </span>
          <button
            type="button"
            class={`btn btn-sm ${it.installState === "update" ? "btn-primary" : it.installState === "installed" ? "btn-soft" : "btn-primary"}`}
            onClick={() => void openPreview(it)}
          >
            <Icon name={it.installState === "update" ? "refresh" : "download"} size={12} />
            <span>{it.installState === "update" ? t("btnUpdateSkill") : t("btnPreviewInstall")}</span>
          </button>
        </div>
      </div>
    );
  };

  return (
    <div class="panel">
      <div class="row" style={{ gap: "8px", marginBottom: "10px", flexWrap: "wrap" }}>
        <input
          class="input"
          style={{ flex: 1, minWidth: "220px" }}
          value={query}
          placeholder={t("phMarketSearch")}
          onInput={(e) => setQuery((e.currentTarget as HTMLInputElement).value)}
        />
        <button type="button" class={`btn btn-sm ${searching ? "is-loading" : ""}`} onClick={() => void refreshCatalog()}>
          <Icon name="refresh" size={13} />
          <span>{t("btnRefreshMarket")}</span>
        </button>
        <button type="button" class="btn btn-soft btn-sm" onClick={() => setSourcesDrawer(true)}>
          <Icon name="sliders" size={13} />
          <span>{t("btnManageSources", { count: sources.filter((s) => s.enabled).length })}</span>
        </button>
      </div>

      {detectedSource && (
        <div
          class="inset-box row"
          style={{ justifyContent: "space-between", marginBottom: "10px", padding: "8px 12px", gap: "8px" }}
        >
          <span class="mono" style={{ fontSize: "12px" }}>
            {t("marketDetectSource", { label: detectedSource.label })}
          </span>
          <button
            type="button"
            class={`btn btn-primary btn-sm ${addingSource ? "is-loading" : ""}`}
            disabled={addingSource}
            onClick={async () => {
              setAddingSource(true);
              try {
                const res = await callServer("memloom_app_skill_action", {
                  op: "market_add_source",
                  location: detectedSource.location,
                });
                if (Array.isArray(res.sources)) setSources(res.sources as typeof sources);
                setQuery("");
                props.onToast(t("toastMarketSourceAdded"));
              } catch (err) {
                props.onToast(String(err), true);
              } finally {
                setAddingSource(false);
              }
            }}
          >
            {t("btnAddDetectedSource")}
          </button>
        </div>
      )}

      <div class="cat-pills">
        {CAT_LIST.map(([catId, lblKey]) => (
          <button
            type="button"
            key={catId}
            class={`cat-pill ${category === catId ? "active" : ""}`}
            onClick={() => setCategory(catId)}
          >
            {t(lblKey)}
          </button>
        ))}
      </div>

      {items.length === 0 ? (
        <div class="empty-box">{searching ? t("loading") : t("marketEmpty")}</div>
      ) : skillsShItems.length > 0 ? (
        <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
          {listedItems.length > 0 && (
            <div>
              <div class="mono" style={{ fontSize: "11px", color: "var(--ink-3)", marginBottom: "8px" }}>
                {t("marketSectionListed", { count: listedItems.length })}
              </div>
              <div class="domain-grid">{listedItems.map(renderCard)}</div>
            </div>
          )}
          <div>
            <div class="mono" style={{ fontSize: "11px", color: "var(--ink-3)", marginBottom: "8px" }}>
              {t("marketSectionSkillsSh", { count: skillsShItems.length })}
            </div>
            <div class="domain-grid">{skillsShItems.map(renderCard)}</div>
          </div>
        </div>
      ) : (
        <div class="domain-grid">{listedItems.map(renderCard)}</div>
      )}

      {totalPages > 1 && (
        <div class="row" style={{ marginTop: "16px", alignItems: "center", justifyContent: "center", gap: "12px" }}>
          <button
            type="button"
            class="btn btn-sm"
            disabled={page <= 1 || searching}
            onClick={() => void runSearch(query, category, page - 1)}
          >
            <Icon name="chevronLeft" size={12} />
            <span>{t("btnPrevPage")}</span>
          </button>
          <span class="mono" style={{ fontSize: "13px", color: "var(--fg-muted)" }}>
            {page} / {totalPages} ({total})
          </span>
          <button
            type="button"
            class="btn btn-sm"
            disabled={page >= totalPages || searching}
            onClick={() => void runSearch(query, category, page + 1)}
          >
            <span>{t("btnNextPage")}</span>
            <Icon name="chevronRight" size={12} />
          </button>
        </div>
      )}

      <Drawer
        open={previewOpen}
        title={t("marketPreviewTitle", { slug: preview?.item.slug || "" })}
        onClose={() => setPreviewOpen(false)}
      >
        {previewLoading || !preview ? (
          <div class="empty-box">{t("loading")}</div>
        ) : (
          <div>
            <div class={`audit-box ${preview.staticAudit.passed ? "pass" : "warn"}`}>
              <div class="row" style={{ marginBottom: preview.staticAudit.warnings.length ? "6px" : 0 }}>
                <Icon name={preview.staticAudit.passed ? "check" : "alert"} size={14} />
                <strong>{preview.staticAudit.passed ? t("marketAuditPass") : t("marketAuditWarn")}</strong>
              </div>
              {preview.staticAudit.warnings.map((w) => (
                <div key={w} class="mono" style={{ fontSize: "11px" }}>• {w}</div>
              ))}
            </div>

            <div class="row" style={{ marginBottom: "10px", flexWrap: "wrap", gap: "8px" }}>
              {stateBadge(preview.item.installState)}
              <span class="mono num">{fmtBytes(preview.sizeBytes)} · SHA256:{preview.verifiedSha256.slice(0, 12)}</span>
              {preview.item.origin && <span class="chip mono">{preview.item.origin}</span>}
              {fmtInstalls(preview.item.installs) && (
                <span class="chip mono">{t("marketInstalls", { count: fmtInstalls(preview.item.installs) })}</span>
              )}
            </div>

            {preview.item.audits && preview.item.audits.length > 0 && (
              <div class="inset-box" style={{ marginBottom: "12px" }}>
                <div class="mono" style={{ marginBottom: "6px" }}>{t("marketRemoteAudits")}</div>
                <div class="row" style={{ flexWrap: "wrap", gap: "6px" }}>
                  {preview.item.audits.map((a) => (
                    <span
                      key={a.auditor}
                      class={`chip ${a.verdict === "pass" ? "chip-ok" : a.verdict === "warn" ? "chip-warn" : "chip-danger"}`}
                    >
                      {a.auditor}: {a.verdict}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {preview.extraFiles.length > 0 && (
              <div class="inset-box" style={{ marginBottom: "12px" }}>
                <div class="mono" style={{ marginBottom: "6px" }}>{t("marketFilesCount", { count: preview.extraFiles.length })}</div>
                <div class="row" style={{ flexWrap: "wrap" }}>
                  {preview.extraFiles.map((f) => (
                    <span key={f.relPath} class="chip mono">{f.relPath} ({fmtBytes(f.sizeBytes)})</span>
                  ))}
                </div>
              </div>
            )}

            <div class="inset-box" style={{ marginBottom: "12px" }}>
              <div style={{ fontSize: "12px", fontWeight: 600, marginBottom: "6px" }}>{t("marketTargetPlatforms")}</div>
              <div class="row" style={{ flexWrap: "wrap", gap: "10px" }}>
                {(["antigravity", "agents", "codex", "claude", "dsh"] as const).map((tg) => (
                  <label key={tg} class="row" style={{ fontSize: "12px", cursor: "pointer" }}>
                    <input
                      type="checkbox"
                      checked={Boolean(props.deployTargets[tg])}
                      onChange={(e) => props.onToggleDeployTarget(tg, (e.currentTarget as HTMLInputElement).checked)}
                    />
                    <span>{tg}</span>
                  </label>
                ))}
              </div>
            </div>

            <pre class="prompt-box" style={{ maxHeight: "340px" }}>{preview.skillMarkdown}</pre>

            <div class="row" style={{ justifyContent: "flex-end", marginTop: "14px" }}>
              <button type="button" class="btn" onClick={() => setPreviewOpen(false)}>{t("btnCancel")}</button>
              <button
                type="button"
                class={`btn btn-primary ${installing ? "is-loading" : ""}`}
                disabled={installing}
                onClick={() => void installFromPreview()}
              >
                <Icon name="download" size={13} />
                <span>{preview.item.installState === "update" ? t("btnUpdateSkill") : t("btnInstallSkill")}</span>
              </button>
            </div>
          </div>
        )}
      </Drawer>

      <Drawer open={sourcesDrawer} title={t("marketSourcesTitle")} onClose={() => setSourcesDrawer(false)}>
        <div class="row" style={{ gap: "6px", marginBottom: "12px" }}>
          <input
            class="input"
            style={{ flex: 1 }}
            value={newSourceLoc}
            placeholder={t("phMarketAddSource")}
            onInput={(e) => setNewSourceLoc((e.currentTarget as HTMLInputElement).value)}
          />
          <button
            type="button"
            class={`btn btn-primary btn-sm ${addingSource ? "is-loading" : ""}`}
            disabled={addingSource}
            onClick={async () => {
              if (!newSourceLoc.trim()) return;
              setAddingSource(true);
              try {
                const res = await callServer("memloom_app_skill_action", {
                  op: "market_add_source",
                  location: newSourceLoc.trim(),
                });
                if (Array.isArray(res.sources)) setSources(res.sources as typeof sources);
                setNewSourceLoc("");
                props.onToast(t("toastMarketSourceAdded"));
                await runSearch(query, category);
              } catch (err) {
                props.onToast(String(err), true);
              } finally {
                setAddingSource(false);
              }
            }}
          >
            {t("btnAddSource")}
          </button>
        </div>

        <div class="list-group">
          {sources.map((src) => (
            <div key={src.id} class="list-row">
              <div class="row" style={{ justifyContent: "space-between" }}>
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div class="row">
                    <strong>{src.label}</strong>
                    <span class="chip">{src.kind}</span>
                  </div>
                  <div class="mono" style={{ marginTop: "3px", wordBreak: "break-all" }}>{src.location}</div>
                </div>
                <div class="row" style={{ flexShrink: 0 }}>
                  <Switch
                    checked={src.enabled}
                    onChange={async () => {
                      const res = await callServer("memloom_app_skill_action", {
                        op: "market_toggle_source",
                        id: src.id,
                        enabled: !src.enabled,
                      });
                      if (Array.isArray(res.sources)) setSources(res.sources as typeof sources);
                      await runSearch(query, category);
                    }}
                  />
                  {!src.builtin && (
                    <button
                      type="button"
                      class="btn btn-sm"
                      onClick={async () => {
                        const res = await callServer("memloom_app_skill_action", {
                          op: "market_remove_source",
                          id: src.id,
                        });
                        if (Array.isArray(res.sources)) setSources(res.sources as typeof sources);
                        await runSearch(query, category);
                      }}
                    >
                      {t("btnRemoveSource")}
                    </button>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      </Drawer>
    </div>
  );
}
