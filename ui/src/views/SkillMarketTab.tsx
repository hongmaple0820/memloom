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
  repoOrUrl: string;
  sha256?: string;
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
  ["security", "catSecurity"],
  ["mcp", "catMcp"],
] as const;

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

  const runSearch = async (qVal: string, catVal: string) => {
    setSearching(true);
    try {
      const res = await callServer("memloom_app_skill_action", {
        op: "market_search",
        query: qVal,
        category: catVal === "all" ? undefined : catVal,
      });
      if (!mountedRef.current) return;
      setItems((res.items as MarketItem[]) || []);
      if (Array.isArray(res.sources)) setSources(res.sources as typeof sources);
    } catch (err) {
      if (mountedRef.current) props.onToast(String(err), true);
    } finally {
      if (mountedRef.current) setSearching(false);
    }
  };

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void runSearch(query, category);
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
        <button type="button" class={`btn btn-sm ${searching ? "is-loading" : ""}`} onClick={() => void runSearch(query, category)}>
          <Icon name="refresh" size={13} />
          <span>{t("btnRefreshMarket")}</span>
        </button>
        <button type="button" class="btn btn-soft btn-sm" onClick={() => setSourcesDrawer(true)}>
          <Icon name="sliders" size={13} />
          <span>{t("btnManageSources", { count: sources.filter((s) => s.enabled).length })}</span>
        </button>
      </div>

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
      ) : (
        <div class="domain-grid">
          {items.map((it) => {
            const displayTitle = locale === "zh-CN" && it.titleZh ? it.titleZh : it.title || it.slug;
            const displayDesc = locale === "zh-CN" && it.descriptionZh ? it.descriptionZh : it.description;
            return (
              <div key={`${it.sourceId}:${it.slug}`} class="market-card">
                <div class="row" style={{ justifyContent: "space-between", alignItems: "flex-start" }}>
                  <div style={{ minWidth: 0 }}>
                    <div class="domain-name">{displayTitle}</div>
                    <div class="mono" style={{ marginTop: "2px" }}>{it.slug}{it.version ? ` · v${it.version}` : ""}</div>
                  </div>
                  <div class="row" style={{ flexShrink: 0 }}>
                    {stateBadge(it.installState)}
                    <span class="chip chip-brand">{it.sourceId}</span>
                  </div>
                </div>

                <div style={{ fontSize: "12px", color: "var(--ink-2)", lineHeight: 1.5, flex: 1 }}>
                  {displayDesc}
                </div>

                <div class="row" style={{ justifyContent: "space-between", marginTop: "4px" }}>
                  <span class="mono">
                    {it.sha256 ? `SHA256:${it.sha256.slice(0, 10)}` : t("verifiedOnInstall")}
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
          })}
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

            <div class="row" style={{ marginBottom: "10px", flexWrap: "wrap" }}>
              {stateBadge(preview.item.installState)}
              <span class="mono num">{fmtBytes(preview.sizeBytes)} · SHA256:{preview.verifiedSha256.slice(0, 12)}</span>
            </div>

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
