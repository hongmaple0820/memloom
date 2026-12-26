import { useState } from "preact/hooks";
import { callServer, type TranslatorFn } from "../api/client.js";
import { ConfirmButton } from "../components/ConfirmButton.js";
import { Drawer } from "../components/Drawer.js";
import { Icon } from "../components/Icon.js";
import { Switch } from "../components/Switch.js";
import type { DashboardPayload, MainTab } from "../../ui-helpers.js";

interface CompEntryData {
  id: string;
  role: string;
  nameKey: string;
  descKey: string;
  customName?: string;
  customDesc?: string;
  enabled: boolean;
  active?: boolean;
  configurable: boolean;
  configDrawer?: string;
  stats?: Record<string, string | number>;
  unmetRequirements?: Array<{ code: string; messageKey: string; targetDrawer: string }>;
}

type DrawerKind = "strategy" | "embedding" | "llm" | "providers" | "extensions" | null;

export function CompositionView(props: {
  data: DashboardPayload;
  t: TranslatorFn;
  onNavigate: (tab: MainTab) => void;
  onRefresh: () => Promise<void>;
  onToast: (msg: string, isError?: boolean) => void;
}) {
  const { data: d, t } = props;
  const comp = d.composition;
  const settings = d.settings ?? {};
  const rq = (settings.recallQuality ?? {}) as Record<string, unknown>;
  const enh = (settings.enhancements ?? {}) as Record<string, unknown>;
  const emb = (settings.embedding ?? {}) as Record<string, unknown>;
  const llm = (settings.llmWorker ?? {}) as Record<string, unknown>;
  const llmFeat = (llm.features ?? {}) as Record<string, unknown>;

  const [drawer, setDrawer] = useState<DrawerKind>(null);
  const [busyId, setBusyId] = useState<string>("");
  const [benchReport, setBenchReport] = useState<Record<string, unknown> | null>(null);

  // Strategy Drawer form state
  const [recallPolicy, setRecallPolicy] = useState<string>(String(rq.policy || "strict-v1"));
  const [freeze, setFreeze] = useState(enh.snapshotFreeze !== false);
  const [branchVis, setBranchVis] = useState(enh.branchVisibility !== false);
  const [autoCapture, setAutoCapture] = useState(enh.autoCapture !== false);
  const [subagentIso, setSubagentIso] = useState(enh.subagentIsolation !== false);

  // Embedding Drawer state
  const [embProv, setEmbProv] = useState(String(emb.provider || "none"));
  const [embEndpoint, setEmbEndpoint] = useState(String(emb.endpoint || "http://127.0.0.1:11434"));
  const [embModel, setEmbModel] = useState(String(emb.model || "nomic-embed-text"));
  const [embApiKey, setEmbApiKey] = useState("");

  // LLM Drawer state
  const [llmProv, setLlmProv] = useState(String(llm.provider || "none"));
  const [llmEndpoint, setLlmEndpoint] = useState(String(llm.endpoint || "http://127.0.0.1:11434/v1"));
  const [llmModel, setLlmModel] = useState(String(llm.model || ""));
  const [llmApiKey, setLlmApiKey] = useState("");
  const [featDistill, setFeatDistill] = useState(llmFeat.semanticDistill !== false);
  const [featContradict, setFeatContradict] = useState(llmFeat.contradictionCheck !== false);
  const [featSleep, setFeatSleep] = useState(llmFeat.sleepSynthesis !== false);
  const [featEval, setFeatEval] = useState(llmFeat.skillBacktest !== false);

  // Provider Drawer state
  const [activeProvider, setActiveProvider] = useState<{ id: string; endpoint: string; enabled: boolean } | null>(null);

  // Extension form state
  const [extName, setExtName] = useState("");
  const [extKind, setExtKind] = useState<"provider" | "market" | "rule">("market");
  const [extEndpoint, setExtEndpoint] = useState("");
  const [extDesc, setExtDesc] = useState("");

  const openComponentDrawer = (entry: CompEntryData) => {
    const target = entry.configDrawer || "strategy";
    if (target === "tiers" || target === "spaces" || target === "vault" || target === "skills" || target === "sync") {
      props.onNavigate(target);
      return;
    }
    if (target === "strategy") {
      setRecallPolicy(String(rq.policy || "strict-v1"));
      setFreeze(enh.snapshotFreeze !== false);
      setBranchVis(enh.branchVisibility !== false);
      setAutoCapture(enh.autoCapture !== false);
      setSubagentIso(enh.subagentIsolation !== false);
      setDrawer("strategy");
    } else if (target === "embedding") {
      setEmbProv(String(emb.provider || "none"));
      setEmbEndpoint(String(emb.endpoint || "http://127.0.0.1:11434"));
      setEmbModel(String(emb.model || "nomic-embed-text"));
      setEmbApiKey("");
      setDrawer("embedding");
    } else if (target === "llm") {
      setLlmProv(String(llm.provider || "none"));
      setLlmEndpoint(String(llm.endpoint || "http://127.0.0.1:11434/v1"));
      setLlmModel(String(llm.model || ""));
      setLlmApiKey("");
      setFeatDistill(llmFeat.semanticDistill !== false);
      setFeatContradict(llmFeat.contradictionCheck !== false);
      setFeatSleep(llmFeat.sleepSynthesis !== false);
      setFeatEval(llmFeat.skillBacktest !== false);
      setDrawer("llm");
    } else if (target === "providers") {
      const pv = (d.providers ?? []).find((x) => x.providerId === entry.id);
      if (pv) {
        setActiveProvider({ id: pv.providerId, endpoint: pv.endpoint, enabled: pv.enabled });
        setDrawer("providers");
      }
    } else if (target === "extensions") {
      setDrawer("extensions");
    }
  };

  const handleSetMainStrategy = async (strategyId: string) => {
    setBusyId(strategyId);
    try {
      await callServer("memloom_app_settings_update", { mainStrategy: strategyId });
      props.onToast(t("toastStrategySaved"));
      await props.onRefresh();
    } catch (err) {
      props.onToast(String(err), true);
    } finally {
      setBusyId("");
    }
  };

  const handleToggleEnhancement = async (entry: CompEntryData) => {
    setBusyId(entry.id);
    try {
      if (entry.id === "snapshotFreeze" || entry.id === "branchVisibility" || entry.id === "autoCapture" || entry.id === "subagentIsolation") {
        await callServer("memloom_app_settings_update", {
          enhancements: { [entry.id]: !entry.enabled },
        });
      } else if (entry.id === "skillAutoEvolve") {
        await callServer("memloom_app_settings_update", {
          skillsEvolution: { enabled: !entry.enabled },
        });
      } else if (entry.id === "denseEmbedding" || entry.id === "backgroundLlm") {
        openComponentDrawer(entry);
        return;
      }
      await props.onRefresh();
    } catch (err) {
      props.onToast(String(err), true);
    } finally {
      setBusyId("");
    }
  };

  const handleSaveSettingsDrawer = async () => {
    setBusyId("drawer-save");
    try {
      await callServer("memloom_app_settings_update", {
        recallQuality: { policy: recallPolicy },
        enhancements: {
          snapshotFreeze: freeze,
          branchVisibility: branchVis,
          autoCapture,
          subagentIsolation: subagentIso,
        },
        embedding: {
          provider: embProv,
          endpoint: embEndpoint,
          model: embModel,
          ...(embApiKey ? { apiKey: embApiKey } : {}),
        },
        llmWorker: {
          provider: llmProv,
          endpoint: llmEndpoint,
          model: llmModel,
          features: {
            semanticDistill: featDistill,
            contradictionCheck: featContradict,
            sleepSynthesis: featSleep,
            skillBacktest: featEval,
          },
          ...(llmApiKey ? { apiKey: llmApiKey } : {}),
        },
      });
      props.onToast(t("toastStrategySaved"));
      setDrawer(null);
      await props.onRefresh();
    } catch (err) {
      props.onToast(String(err), true);
    } finally {
      setBusyId("");
    }
  };

  const strategies = (comp?.strategies ?? []) as unknown as CompEntryData[];
  const sources = (comp?.sources ?? []) as unknown as CompEntryData[];
  const enhancements = (comp?.enhancements ?? []) as unknown as CompEntryData[];
  const providers = (comp?.providers ?? []) as unknown as CompEntryData[];
  const extensions = comp?.extensions ?? [];

  const renderCard = (item: CompEntryData, kind: "strategy" | "source" | "enhancement" | "provider") => {
    const title = item.customName || t(item.nameKey);
    const desc = item.customDesc || t(item.descKey);
    const reqs = item.unmetRequirements ?? [];
    const statEntries = Object.entries(item.stats ?? {});

    return (
      <div key={item.id} class={`comp-card ${item.active || (kind === "source" && item.enabled) ? "is-active" : ""}`}>
        <div class="row" style={{ justifyContent: "space-between", alignItems: "flex-start" }}>
          <strong style={{ fontSize: "13.5px", lineHeight: 1.35 }}>{title}</strong>
          <div class="row" style={{ flexShrink: 0 }}>
            {kind === "strategy" ? (
              item.active ? (
                <span class="chip chip-ok">{t("compActive")}</span>
              ) : (
                <button
                  type="button"
                  class={`btn btn-primary btn-sm ${busyId === item.id ? "is-loading" : ""}`}
                  disabled={busyId === item.id}
                  onClick={() => void handleSetMainStrategy(item.id)}
                >
                  {t("compSelectStrategy")}
                </button>
              )
            ) : kind === "enhancement" ? (
              <Switch
                checked={item.enabled}
                disabled={busyId === item.id}
                onChange={() => void handleToggleEnhancement(item)}
              />
            ) : (
              <span class={`chip ${item.enabled ? "chip-ok" : ""}`}>
                {item.enabled ? t("badgeEnabled") : t("badgeOff")}
              </span>
            )}
          </div>
        </div>

        <div style={{ fontSize: "12px", color: "var(--ink-2)", lineHeight: 1.5, flex: 1 }}>{desc}</div>

        {reqs.map((r) => (
          <div key={r.code} class="comp-warn-strip">
            <span>{t(r.messageKey)}</span>
            <button
              type="button"
              class="btn btn-sm"
              onClick={() => openComponentDrawer({ ...item, configDrawer: r.targetDrawer })}
            >
              {t("compOpenFix")}
            </button>
          </div>
        ))}

        <div class="row" style={{ justifyContent: "space-between", marginTop: "2px" }}>
          <div class="row" style={{ flexWrap: "wrap" }}>
            {statEntries.map(([k, v]) => (
              <span key={k} class="chip mono num">
                {k}: {String(v)}
              </span>
            ))}
          </div>
          {item.configurable && (
            <button type="button" class="btn btn-sm" onClick={() => openComponentDrawer(item)}>
              <Icon name="settings" size={12} />
              <span>{t("compConfigure")}</span>
            </button>
          )}
        </div>
      </div>
    );
  };

  return (
    <div class="view-shell">
      <div class="view-header">
        <div class="page-head">
          <div>
            <h1>{t("compTitle")}</h1>
          </div>
          <div class="head-actions">
            <button type="button" class="btn btn-soft btn-sm" onClick={() => setDrawer("extensions")}>
              <Icon name="plus" size={13} />
              <span>{t("compAddExtension")}</span>
            </button>
          </div>
        </div>
      </div>

      <div class="view-scroll">
        <section class="comp-section">
          <h2 class="comp-section-title">{t("compMainStrategies")}</h2>
          <div class="comp-grid">{strategies.map((s) => renderCard(s, "strategy"))}</div>
        </section>

        <section class="comp-section">
          <h2 class="comp-section-title">{t("compSources")}</h2>
          <div class="comp-grid">{sources.map((s) => renderCard(s, "source"))}</div>
        </section>

        <section class="comp-section">
          <h2 class="comp-section-title">{t("compEnhancements")}</h2>
          <div class="comp-grid">{enhancements.map((e) => renderCard(e, "enhancement"))}</div>
        </section>

        <section class="comp-section">
          <h2 class="comp-section-title">{t("compProviders")}</h2>
          <div class="comp-grid">{providers.map((p) => renderCard(p, "provider"))}</div>
        </section>

        <section class="comp-section">
          <div class="row" style={{ justifyContent: "space-between", marginBottom: "8px" }}>
            <h2 class="comp-section-title" style={{ margin: 0 }}>{t("compExtensions")} ({extensions.length})</h2>
            <button type="button" class="btn btn-sm" onClick={() => setDrawer("extensions")}>
              <Icon name="plus" size={12} />
              <span>{t("compAddExtension")}</span>
            </button>
          </div>
          {extensions.length === 0 ? (
            <div class="empty-box">{t("compExtEmpty")}</div>
          ) : (
            <div class="list-group">
              {extensions.map((ex) => (
                <div key={ex.id} class="list-row">
                  <div class="row" style={{ justifyContent: "space-between" }}>
                    <div class="row">
                      <strong>{ex.name}</strong>
                      <span class="chip chip-indigo">{ex.kind}</span>
                      <span class="mono">{ex.endpointOrPath}</span>
                    </div>
                    <div class="row">
                      <Switch
                        checked={ex.enabled}
                        onChange={async () => {
                          try {
                            await callServer("memloom_app_extension_action", {
                              op: "toggle",
                              id: ex.id,
                              enabled: !ex.enabled,
                            });
                            await props.onRefresh();
                          } catch (err) {
                            props.onToast(String(err), true);
                          }
                        }}
                      />
                      <ConfirmButton
                        label={t("btnDelete")}
                        t={t}
                        onConfirm={async () => {
                          try {
                            await callServer("memloom_app_extension_action", { op: "remove", id: ex.id });
                            props.onToast(t("toastDeleted"));
                            await props.onRefresh();
                          } catch (err) {
                            props.onToast(String(err), true);
                          }
                        }}
                      />
                    </div>
                  </div>
                  {ex.description && (
                    <div style={{ fontSize: "12px", color: "var(--ink-2)", marginTop: "4px" }}>{ex.description}</div>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      <Drawer
        open={drawer === "strategy"}
        title={t("stratPanelTitle")}
        trail={[{ label: t("navComposition"), onClick: () => setDrawer(null) }, { label: t("stratPanelTitle") }]}
        onClose={() => setDrawer(null)}
      >
        <div class="field">
          <label>{t("lblRecallGate")}</label>
          <select class="select" value={recallPolicy} onChange={(e) => setRecallPolicy((e.currentTarget as HTMLSelectElement).value)}>
            <option value="strict-v1">{t("optGateStrict")}</option>
            <option value="relaxed">{t("optGateRelaxed")}</option>
          </select>
        </div>
        <label class="check-row"><input type="checkbox" checked={freeze} onChange={(e) => setFreeze((e.currentTarget as HTMLInputElement).checked)} /> <span>{t("chkSnapshotFreeze")}</span></label>
        <label class="check-row"><input type="checkbox" checked={branchVis} onChange={(e) => setBranchVis((e.currentTarget as HTMLInputElement).checked)} /> <span>{t("chkBranchVisibility")}</span></label>
        <label class="check-row"><input type="checkbox" checked={autoCapture} onChange={(e) => setAutoCapture((e.currentTarget as HTMLInputElement).checked)} /> <span>{t("chkAutoCapture")}</span></label>
        <label class="check-row"><input type="checkbox" checked={subagentIso} onChange={(e) => setSubagentIso((e.currentTarget as HTMLInputElement).checked)} /> <span>{t("chkSubagentIsolation")}</span></label>

        <div class="row" style={{ marginTop: "14px", flexWrap: "wrap" }}>
          <button
            type="button"
            class={`btn btn-primary btn-sm ${busyId === "drawer-save" ? "is-loading" : ""}`}
            disabled={busyId === "drawer-save"}
            onClick={() => void handleSaveSettingsDrawer()}
          >
            {t("btnSave")}
          </button>
          <button
            type="button"
            class={`btn btn-sm ${busyId === "bench" ? "is-loading" : ""}`}
            onClick={async () => {
              setBusyId("bench");
              try {
                const rep = await callServer("memloom_app_inspector", { op: "benchmark" });
                setBenchReport(rep);
              } catch (err) {
                props.onToast(String(err), true);
              } finally {
                setBusyId("");
              }
            }}
          >
            {t("btnRunBenchmark")}
          </button>
          <button
            type="button"
            class={`btn btn-soft btn-sm ${busyId === "contra" ? "is-loading" : ""}`}
            onClick={async () => {
              setBusyId("contra");
              try {
                const res = await callServer("memloom_app_inspector", { op: "scan_contradictions" });
                const cnt = Array.isArray(res.conflicts) ? res.conflicts.length : 0;
                props.onToast(t("toastContradictions", { count: cnt, queued: res.planId ? t("toastContradictionsQueued") : "" }));
                await props.onRefresh();
              } catch (err) {
                props.onToast(String(err), true);
              } finally {
                setBusyId("");
              }
            }}
          >
            {t("btnScanContradictions")}
          </button>
        </div>

        {busyId === "bench" && (
          <div class="inset-box mono" style={{ marginTop: "12px" }}>
            {t("benchRunningHint")}
          </div>
        )}

        {(() => {
          const m = (benchReport?.metrics as Record<string, Record<string, number>> | undefined)?.strictV1;
          if (!m) return null;
          return (
            <div class="inset-box mono num" style={{ marginTop: "12px" }}>
              {t("benchSummary", {
                p3: m.precisionAt3 ?? 0,
                r5: m.recallAt5 ?? 0,
                mrr: m.mrr ?? 0,
                noise: m.noiseSuppressionRate ?? 0,
                ms: String((benchReport?.metrics as Record<string, unknown> | undefined)?.durationMs ?? 0),
              })}
            </div>
          );
        })()}
      </Drawer>

      <Drawer
        open={drawer === "embedding"}
        title={t("embPanelTitle")}
        trail={[{ label: t("navComposition"), onClick: () => setDrawer(null) }, { label: t("embPanelTitle") }]}
        onClose={() => setDrawer(null)}
      >
        <p style={{ fontSize: "12px", color: "var(--ink-2)", marginTop: 0 }}>{t("embPanelDesc")}</p>
        <div class="field">
          <label>{t("lblProvider")}</label>
          <select class="select" value={embProv} onChange={(e) => setEmbProv((e.currentTarget as HTMLSelectElement).value)}>
            <option value="none">{t("optEmbNone")}</option>
            <option value="ollama">{t("optEmbOllama")}</option>
            <option value="openai-compatible">{t("optEmbOpenai")}</option>
          </select>
        </div>
        <div class="field"><label>{t("lblEndpoint")}</label><input class="input" value={embEndpoint} onInput={(e) => setEmbEndpoint((e.currentTarget as HTMLInputElement).value)} /></div>
        <div class="field"><label>{t("lblModel")}</label><input class="input" value={embModel} onInput={(e) => setEmbModel((e.currentTarget as HTMLInputElement).value)} /></div>
        <div class="field">
          <label>{t("lblApiKeyLocal")}</label>
          <input
            type="password"
            class="input"
            value={embApiKey}
            placeholder={d.embeddingApiKeyConfigured ? t("phKeySaved") : t("phKeyOptionalOllama")}
            onInput={(e) => setEmbApiKey((e.currentTarget as HTMLInputElement).value)}
          />
        </div>
        <div class="row" style={{ marginTop: "14px", flexWrap: "wrap" }}>
          <button type="button" class={`btn btn-primary btn-sm ${busyId === "drawer-save" ? "is-loading" : ""}`} onClick={() => void handleSaveSettingsDrawer()}>
            {t("btnSave")}
          </button>
          <button
            type="button"
            class={`btn btn-sm ${busyId === "detect-ollama" ? "is-loading" : ""}`}
            onClick={async () => {
              setBusyId("detect-ollama");
              try {
                const det = await callServer("memloom_app_inspector", { op: "detect_ollama", endpoint: embEndpoint });
                if (det.available && det.model) {
                  setEmbProv("ollama");
                  if (typeof det.endpoint === "string") setEmbEndpoint(det.endpoint);
                  setEmbModel(String(det.model));
                  props.onToast(t("toastOllamaDetected", { model: String(det.model) }));
                } else {
                  props.onToast(t("toastOllamaMissing", { reason: String(det.reason || "unavailable") }));
                }
              } catch (err) {
                props.onToast(String(err), true);
              } finally {
                setBusyId("");
              }
            }}
          >
            {t("btnDetectOllama")}
          </button>
          <button
            type="button"
            class={`btn btn-soft btn-sm ${busyId === "backfill" ? "is-loading" : ""}`}
            onClick={async () => {
              setBusyId("backfill");
              try {
                const bf = await callServer("memloom_pack_action", { op: "backfill_embeddings" });
                props.onToast(t("toastBackfilled", { embedded: String(bf.embedded ?? 0), skipped: String(bf.skipped ?? 0) }));
                await props.onRefresh();
              } catch (err) {
                props.onToast(String(err), true);
              } finally {
                setBusyId("");
              }
            }}
          >
            {t("btnBackfillEmb")}
          </button>
        </div>
      </Drawer>

      <Drawer
        open={drawer === "llm"}
        title={t("llmPanelTitle")}
        trail={[{ label: t("navComposition"), onClick: () => setDrawer(null) }, { label: t("llmPanelTitle") }]}
        onClose={() => setDrawer(null)}
      >
        <p style={{ fontSize: "12px", color: "var(--ink-2)", marginTop: 0 }}>{t("llmPanelDesc")}</p>
        <div class="field">
          <label>{t("lblLlmProvider")}</label>
          <select class="select" value={llmProv} onChange={(e) => setLlmProv((e.currentTarget as HTMLSelectElement).value)}>
            <option value="none">{t("optLlmNone")}</option>
            <option value="ollama">{t("optLlmOllama")}</option>
            <option value="openai-compatible">{t("optLlmOpenai")}</option>
          </select>
        </div>
        <div class="field"><label>{t("lblEndpoint")}</label><input class="input" value={llmEndpoint} onInput={(e) => setLlmEndpoint((e.currentTarget as HTMLInputElement).value)} /></div>
        <div class="field"><label>{t("lblModel")}</label><input class="input" value={llmModel} placeholder="qwen2.5:7b / gpt-4o-mini" onInput={(e) => setLlmModel((e.currentTarget as HTMLInputElement).value)} /></div>
        <div class="field">
          <label>{t("lblApiKeyLocal")}</label>
          <input
            type="password"
            class="input"
            value={llmApiKey}
            placeholder={d.llmStatus?.apiKeyConfigured ? t("phKeySaved") : t("phKeyOptionalOllama")}
            onInput={(e) => setLlmApiKey((e.currentTarget as HTMLInputElement).value)}
          />
        </div>
        <label class="check-row"><input type="checkbox" checked={featDistill} onChange={(e) => setFeatDistill((e.currentTarget as HTMLInputElement).checked)} /> <span>{t("featSemanticDistill")}</span></label>
        <label class="check-row"><input type="checkbox" checked={featContradict} onChange={(e) => setFeatContradict((e.currentTarget as HTMLInputElement).checked)} /> <span>{t("featContradictions")}</span></label>
        <label class="check-row"><input type="checkbox" checked={featSleep} onChange={(e) => setFeatSleep((e.currentTarget as HTMLInputElement).checked)} /> <span>{t("featSleepDigest")}</span></label>
        <label class="check-row"><input type="checkbox" checked={featEval} onChange={(e) => setFeatEval((e.currentTarget as HTMLInputElement).checked)} /> <span>{t("featSkillEval")}</span></label>

        <div class="row" style={{ marginTop: "14px" }}>
          <button type="button" class={`btn btn-primary btn-sm ${busyId === "drawer-save" ? "is-loading" : ""}`} onClick={() => void handleSaveSettingsDrawer()}>
            {t("btnSaveLlm")}
          </button>
          <button
            type="button"
            class={`btn btn-sm ${busyId === "test-llm" ? "is-loading" : ""}`}
            onClick={async () => {
              setBusyId("test-llm");
              try {
                const res = await callServer("memloom_app_inspector", { op: "test_llm" });
                props.onToast(String(res.detail || (res.ok ? "OK" : "Error")), !res.ok);
              } catch (err) {
                props.onToast(String(err), true);
              } finally {
                setBusyId("");
              }
            }}
          >
            {t("btnTestLlm")}
          </button>
        </div>
      </Drawer>

      <Drawer
        open={drawer === "providers" && Boolean(activeProvider)}
        title={t("modalProviderTitle", { id: activeProvider?.id || "" })}
        trail={[{ label: t("navComposition"), onClick: () => setDrawer(null) }, { label: activeProvider?.id || "" }]}
        onClose={() => setDrawer(null)}
      >
        {activeProvider && (
          <ProviderDrawerForm
            provider={activeProvider}
            t={t}
            onSaved={async () => {
              setDrawer(null);
              await props.onRefresh();
            }}
            onToast={props.onToast}
          />
        )}
      </Drawer>

      <Drawer
        open={drawer === "extensions"}
        title={t("compAddExtension")}
        trail={[{ label: t("navComposition"), onClick: () => setDrawer(null) }, { label: t("compAddExtension") }]}
        onClose={() => setDrawer(null)}
      >
        <div class="field"><label>{t("compExtName")}</label><input class="input" value={extName} onInput={(e) => setExtName((e.currentTarget as HTMLInputElement).value)} /></div>
        <div class="field">
          <label>{t("compExtKind")}</label>
          <select class="select" value={extKind} onChange={(e) => setExtKind((e.currentTarget as HTMLSelectElement).value as "provider" | "market" | "rule")}>
            <option value="market">market</option>
            <option value="provider">provider</option>
            <option value="rule">rule</option>
          </select>
        </div>
        <div class="field"><label>{t("compExtEndpoint")}</label><input class="input" value={extEndpoint} onInput={(e) => setExtEndpoint((e.currentTarget as HTMLInputElement).value)} /></div>
        <div class="field"><label>{t("compExtDesc")}</label><input class="input" value={extDesc} onInput={(e) => setExtDesc((e.currentTarget as HTMLInputElement).value)} /></div>
        <div class="row" style={{ justifyContent: "flex-end", marginTop: "14px" }}>
          <button
            type="button"
            class="btn btn-primary"
            onClick={async () => {
              if (!extName.trim()) return;
              try {
                await callServer("memloom_app_extension_action", {
                  op: "upsert",
                  name: extName.trim(),
                  kind: extKind,
                  endpointOrPath: extEndpoint.trim(),
                  description: extDesc.trim() || undefined,
                });
                setExtName("");
                setExtEndpoint("");
                setExtDesc("");
                setDrawer(null);
                await props.onRefresh();
              } catch (err) {
                props.onToast(String(err), true);
              }
            }}
          >
            {t("btnSave")}
          </button>
        </div>
      </Drawer>
    </div>
  );
}

function ProviderDrawerForm(props: {
  provider: { id: string; endpoint: string; enabled: boolean };
  t: TranslatorFn;
  onSaved: () => Promise<void>;
  onToast: (msg: string, isError?: boolean) => void;
}) {
  const { t } = props;
  const [enabled, setEnabled] = useState(props.provider.enabled);
  const [endpoint, setEndpoint] = useState(props.provider.endpoint);
  const [apiKey, setApiKey] = useState("");
  const [saving, setSaving] = useState(false);

  return (
    <div>
      <label class="check-row">
        <input type="checkbox" checked={enabled} onChange={(e) => setEnabled((e.currentTarget as HTMLInputElement).checked)} />
        <span>{t("chkEnableRemoteRecall", { id: props.provider.id })}</span>
      </label>
      <div class="field"><label>{t("lblEndpoint")}</label><input class="input" value={endpoint} onInput={(e) => setEndpoint((e.currentTarget as HTMLInputElement).value)} /></div>
      <div class="field"><label>{t("lblApiKeyLocal")}</label><input type="password" class="input" value={apiKey} placeholder={t("phKeepExistingKey")} onInput={(e) => setApiKey((e.currentTarget as HTMLInputElement).value)} /></div>
      <div class="row" style={{ justifyContent: "flex-end", marginTop: "14px" }}>
        <button
          type="button"
          class={`btn btn-primary ${saving ? "is-loading" : ""}`}
          disabled={saving}
          onClick={async () => {
            setSaving(true);
            try {
              await callServer("memloom_pack_action", {
                op: "update_provider",
                providerId: props.provider.id,
                enabled,
                endpoint,
                ...(apiKey ? { apiKey } : {}),
              });
              props.onToast(t("toastProviderUpdated", { id: props.provider.id }));
              await props.onSaved();
            } catch (err) {
              props.onToast(String(err), true);
            } finally {
              setSaving(false);
            }
          }}
        >
          {t("btnSave")}
        </button>
      </div>
    </div>
  );
}
