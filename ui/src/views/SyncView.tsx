import { useState } from "preact/hooks";
import { callServer, copyToClipboard, isWebStudio, tEnum, type TranslatorFn } from "../api/client.js";
import { ConfirmButton } from "../components/ConfirmButton.js";
import { Drawer } from "../components/Drawer.js";
import { Icon } from "../components/Icon.js";
import { fmtBytes, fmtDate, type DashboardPayload } from "../../ui-helpers.js";

export function SyncView(props: {
  data: DashboardPayload;
  t: TranslatorFn;
  onRefresh: () => Promise<void>;
  onToast: (msg: string, isError?: boolean) => void;
  onOpenVersions: () => void;
}) {
  const { data: d, t } = props;
  const syncCfg = (d.settings?.sync ?? {}) as Record<string, unknown>;

  const [subTab, setSubTab] = useState<"agents" | "storage" | "cloud">("agents");
  const [customScope, setCustomScope] = useState("");
  const [packScope, setPackScope] = useState("full");
  const [packZipPath, setPackZipPath] = useState("");
  const [busyKey, setBusyKey] = useState("");
  const [agentFilter, setAgentFilter] = useState<"all" | "verified_active" | "needs_repair" | "configured_idle" | "disconnected">("all");
  const [smokeResults, setSmokeResults] = useState<Record<string, { ok: boolean; detail: string }>>({});

  // Cloud Sync Form State
  const [syncProv, setSyncProv] = useState(String(syncCfg.provider || "none"));
  const [syncEndpoint, setSyncEndpoint] = useState(String(syncCfg.endpoint || syncCfg.remoteUrl || syncCfg.folderPath || ""));
  const [syncBucket, setSyncBucket] = useState(String(syncCfg.bucket || syncCfg.branch || ""));
  const [syncAk, setSyncAk] = useState("");
  const [syncSk, setSyncSk] = useState("");
  const [syncE2ee, setSyncE2ee] = useState(syncCfg.e2eeEnabled !== false);
  const [syncPass, setSyncPass] = useState("");
  const [diffPreview, setDiffPreview] = useState<Record<string, unknown> | null>(null);
  const [reviewChecks, setReviewChecks] = useState<Record<string, Record<number, boolean>>>({});

  // Provider Drawer
  const [provModal, setProvModal] = useState<{ id: string; endpoint: string; enabled: boolean } | null>(null);
  const [provKey, setProvKey] = useState("");

  const hasSavedCreds = Boolean(d.credentialsPresence?.hasS3Credentials || d.credentialsPresence?.hasWebdavCredentials);

  const runBusy = async (key: string, fn: () => Promise<void>) => {
    setBusyKey(key);
    try {
      await fn();
    } catch (err) {
      props.onToast(String(err), true);
    } finally {
      setBusyKey("");
    }
  };

  return (
    <div class="view-shell">
      <div class="view-header">
        <div class="page-head">
          <div>
            <h1>{t("syncTitle")}</h1>
          </div>
          <div class="head-actions">
            <button type="button" class="btn btn-sm" onClick={props.onOpenVersions}>
              <Icon name="zap" size={13} />
              <span>{t("verBtnManageCenter")}</span>
            </button>
            <button
              type="button"
              class={`btn btn-sm ${busyKey === "doctor" ? "is-loading" : ""}`}
              onClick={() =>
                void runBusy("doctor", async () => {
                  const res = await callServer("memloom_app_agent_action", { op: "doctor" });
                  props.onToast(String(res.message || t("toastAgentUpdated")));
                  await props.onRefresh();
                })
              }
            >
              <Icon name="shield" size={13} />
              <span>{t("btnDoctor")}</span>
            </button>
            <button
              type="button"
              class={`btn btn-soft btn-sm ${busyKey === "backup" ? "is-loading" : ""}`}
              onClick={() =>
                void runBusy("backup", async () => {
                  const res = await callServer("memloom_backup_create", { label: "studio-ui" });
                  props.onToast(t("toastBackupCreated", { count: String(res.fileCount ?? 0) }));
                  await props.onRefresh();
                })
              }
            >
              <Icon name="boxes" size={13} />
              <span>{t("btnCreateBackup")}</span>
            </button>
          </div>
        </div>

        <div class="sub-tabs" style={{ marginBottom: 0 }}>
          <button type="button" class={`sub-tab ${subTab === "agents" ? "active" : ""}`} onClick={() => setSubTab("agents")}>
            {t("syncSubAgents")} ({d.doctor.length})
          </button>
          <button type="button" class={`sub-tab ${subTab === "storage" ? "active" : ""}`} onClick={() => setSubTab("storage")}>
            {t("syncSubStorage")}
          </button>
          <button type="button" class={`sub-tab ${subTab === "cloud" ? "active" : ""}`} onClick={() => setSubTab("cloud")}>
            {t("syncSubCloud")}
          </button>
        </div>
      </div>

      <div class="view-scroll">
        {subTab === "storage" && (
        <div class="grid-2">
        <div class="panel">
          <div class="panel-head">
            <h3 class="panel-title">{t("scopePanelTitle")}</h3>
            <span class="chip chip-brand">{tEnum(t, "scope_", d.storageScope?.configuredScope || "auto")}</span>
          </div>
          <div class="mono" style={{ marginBottom: "10px", wordBreak: "break-all" }}>
            {t("lblActiveRoot", { path: d.storageScope?.effectiveRoot || "" })}
          </div>
          <div class="list-group" style={{ marginBottom: "10px" }}>
            {(d.storageScope?.candidates ?? []).map((c) => (
              <div key={c.scope} class="list-row">
                <div class="row" style={{ justifyContent: "space-between" }}>
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div class="row" style={{ marginBottom: "3px" }}>
                      <strong style={{ fontSize: "13px" }}>{tEnum(t, "scope_", c.scope)}</strong>
                      <span class={`chip ${c.exists ? "chip-ok" : ""}`}>{c.exists ? t("badgeExists") : t("badgeNew")}</span>
                    </div>
                    <div class="mono" style={{ wordBreak: "break-all" }}>{c.path}</div>
                  </div>
                  {c.active ? (
                    <span class="chip chip-brand">{t("badgeActive")}</span>
                  ) : (
                    <button
                      type="button"
                      class="btn btn-primary btn-sm"
                      onClick={() =>
                        void runBusy(`scope-${c.scope}`, async () => {
                          const res = await callServer("memloom_pack_action", { op: "switch_scope", scope: c.scope });
                          props.onToast(t("toastScopeSwitched", { root: String(res.effectiveRoot || "") }));
                          await props.onRefresh();
                        })
                      }
                    >
                      {t("btnSwitch")}
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
          <div class="row" style={{ gap: "6px" }}>
            <input
              class="input"
              style={{ flex: 1 }}
              value={customScope}
              placeholder={t("phCustomScope")}
              onInput={(e) => setCustomScope((e.currentTarget as HTMLInputElement).value)}
            />
            <button
              type="button"
              class="btn btn-sm"
              onClick={() => {
                if (!customScope.trim()) return;
                void runBusy("custom-scope", async () => {
                  const res = await callServer("memloom_pack_action", {
                    op: "switch_scope",
                    scope: "custom",
                    customPath: customScope.trim(),
                  });
                  props.onToast(t("toastScopeSwitched", { root: String(res.effectiveRoot || "") }));
                  await props.onRefresh();
                });
              }}
            >
              {t("btnUseCustom")}
            </button>
          </div>
        </div>

        <div class="panel">
          <h3 class="panel-title" style={{ marginBottom: "10px" }}>{t("packPanelTitle")}</h3>
          <div class="row" style={{ gap: "6px", marginBottom: "12px", flexWrap: "wrap" }}>
            <select class="rail-select" style={{ width: "auto" }} value={packScope} onChange={(e) => setPackScope((e.currentTarget as HTMLSelectElement).value)}>
              <option value="full">{t("optPackFull")}</option>
              <option value="runtime">{t("optPackRuntime")}</option>
              <option value="documents">{t("optPackDocs")}</option>
              <option value="memory-spaces">{t("optPackSpaces")}</option>
            </select>
            <input
              class="input"
              style={{ flex: 1, minWidth: "170px" }}
              value={packZipPath}
              placeholder={t("phPackPath")}
              onInput={(e) => setPackZipPath((e.currentTarget as HTMLInputElement).value)}
            />
            <button
              type="button"
              class={`btn btn-primary btn-sm ${busyKey === "export-pack" ? "is-loading" : ""}`}
              onClick={() =>
                void runBusy("export-pack", async () => {
                  const res = await callServer("memloom_pack_action", {
                    op: "export_pack",
                    packScope,
                    zipPath: packZipPath || undefined,
                  });
                  props.onToast(t("toastPackExported", { path: String(res.zipPath || "") }));
                })
              }
            >
              <Icon name="upload" size={12} />
              <span>{t("btnExportPack")}</span>
            </button>
            <button
              type="button"
              class={`btn btn-soft btn-sm ${busyKey === "import-pack" ? "is-loading" : ""}`}
              onClick={() => {
                if (!packZipPath.trim()) {
                  props.onToast(t("toastPackPathRequired"), true);
                  return;
                }
                void runBusy("import-pack", async () => {
                  const res = await callServer("memloom_pack_action", { op: "import_pack", zipPath: packZipPath.trim() });
                  props.onToast(t("toastPackImported", { facts: String(res.runtimeMerged ?? 0), docs: String(res.docsMerged ?? 0) }));
                  await props.onRefresh();
                });
              }}
            >
              <Icon name="download" size={12} />
              <span>{t("btnImportPack")}</span>
            </button>
          </div>

          <div class="list-group">
            {(d.providers ?? []).map((pv) => (
              <div key={pv.providerId} class="list-row">
                <div class="row" style={{ justifyContent: "space-between" }}>
                  <div class="row">
                    <strong style={{ fontSize: "13px" }}>{pv.label}</strong>
                    <span class={`chip ${pv.enabled ? "chip-ok" : ""}`}>{pv.enabled ? t("badgeEnabled") : t("badgeOff")}</span>
                    {pv.apiKeyConfigured && <span class="chip chip-indigo">{t("badgeKeySaved")}</span>}
                  </div>
                  {pv.providerId === "memloom-native" ? (
                    <span class="chip chip-ok">{t("badgeBuiltin")}</span>
                  ) : (
                    <button
                      type="button"
                      class="btn btn-sm"
                      onClick={() => {
                        setProvKey("");
                        setProvModal({ id: pv.providerId, endpoint: pv.endpoint, enabled: pv.enabled });
                      }}
                    >
                      {t("btnConfigure")}
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
      )}

      {subTab === "agents" && (
      <div class="panel">
        <div class="panel-head">
          <h3 class="panel-title">{t("agentsPanelTitle")}</h3>
          <div class="row" style={{ flexWrap: "wrap" }}>
            <button
              type="button"
              class={`btn btn-soft btn-sm ${busyKey === "open-browser" ? "is-loading" : ""}`}
              onClick={() =>
                void runBusy("open-browser", async () => {
                  if (isWebStudio) {
                    await copyToClipboard(window.location.href);
                    props.onToast(t("toastStudioUrlCopied"));
                    return;
                  }
                  const res = await callServer("memloom_open_workbench", {
                    mode: "browser",
                    tab: "sync",
                    openBrowser: true,
                  });
                  const studioObj = res.studio as { targetUrl?: string } | undefined;
                  const targetUrl = String(studioObj?.targetUrl || "");
                  if (targetUrl) {
                    try {
                      await copyToClipboard(targetUrl);
                    } catch {
                      // ignore clipboard unavailability inside sandboxed iframe
                    }
                    props.onToast(t("toastBrowserStudioReady", { url: targetUrl }));
                  }
                })
              }
            >
              <Icon name="monitor" size={12} />
              <span>{t("btnOpenBrowserStudio")}</span>
            </button>
            {(
              [
                ["import-mnemon", "btnImportMnemon"],
                ["import-claude", "btnImportClaude"],
                ["import-codex", "btnImportCodex"],
                ["import-dsh", "btnImportDsh"],
              ] as const
            ).map(([op, lbl]) => (
              <button
                type="button"
                key={op}
                class={`btn btn-sm ${busyKey === op ? "is-loading" : ""}`}
                onClick={() =>
                  void runBusy(op, async () => {
                    const res = await callServer("memloom_app_agent_action", { op });
                    props.onToast(`${op}: ${String(res.message || t("toastAgentUpdated"))}`);
                    await props.onRefresh();
                  })
                }
              >
                {t(lbl)}
              </button>
            ))}
          </div>
        </div>

        {(() => {
          const hostStatsMap = new Map(
            (d.auditStats?.byHost ?? []).map((h) => [String(h.sourceAgent || "").toLowerCase(), h]),
          );
          const enriched = d.doctor.map((doc) => {
            const agentId = String(doc.agentId || "");
            const detected = Boolean(doc.detected);
            const connected = Boolean(doc.connected);
            const issues = Array.isArray(doc.issues) ? (doc.issues as string[]) : [];
            const healthy = issues.length === 0 && doc.healthy !== false;
            const host = hostStatsMap.get(agentId.toLowerCase());
            const totalCalls = typeof doc.totalCalls === "number" ? doc.totalCalls : (host?.totalCalls ?? 0);
            const readCalls = typeof doc.readCalls === "number" ? doc.readCalls : (host?.readCalls ?? 0);
            const writeCalls = typeof doc.writeCalls === "number" ? doc.writeCalls : (host?.writeCalls ?? 0);
            const lastActiveAt = typeof doc.lastActiveAt === "string" ? doc.lastActiveAt : host?.lastActiveAt;
            const channels = Array.isArray(doc.channels)
              ? (doc.channels as string[])
              : (host?.channels ?? []);
            const effState = String(
              doc.effectivenessState ||
                (!detected
                  ? "not_detected"
                  : !connected
                    ? "disconnected"
                    : !healthy
                      ? "needs_repair"
                      : totalCalls > 0
                        ? "verified_active"
                        : "configured_idle"),
            );
            return { doc, agentId, detected, connected, issues, healthy, totalCalls, readCalls, writeCalls, lastActiveAt, channels, effState };
          });

          const detectedCount = enriched.filter((x) => x.detected).length;
          const activeCount = enriched.filter((x) => x.effState === "verified_active").length;
          const repairCount = enriched.filter((x) => x.effState === "needs_repair").length;
          const idleCount = enriched.filter((x) => x.effState === "configured_idle").length;
          const disconnectedCount = enriched.filter((x) => x.effState === "disconnected").length;
          const totalCallsAll = enriched.reduce((sum, x) => sum + x.totalCalls, 0);

          const filtered = enriched.filter((x) => agentFilter === "all" || x.effState === agentFilter);

          return (
            <>
              <div class="agent-kpi-grid">
                <div class="kpi-box">
                  <div class="kpi-label">{t("kpiDetected")}</div>
                  <div class="kpi-value num">{detectedCount} / {enriched.length}</div>
                </div>
                <div class="kpi-box">
                  <div class="kpi-label">{t("kpiVerifiedActive")}</div>
                  <div class="kpi-value num" style={{ color: "var(--ok)" }}>{activeCount}</div>
                </div>
                <div class="kpi-box">
                  <div class="kpi-label">{t("kpiNeedsRepair")}</div>
                  <div class="kpi-value num" style={{ color: repairCount > 0 ? "var(--danger)" : "inherit" }}>{repairCount}</div>
                </div>
                <div class="kpi-box">
                  <div class="kpi-label">{t("kpiTotalCalls")}</div>
                  <div class="kpi-value num">{totalCallsAll}</div>
                </div>
              </div>

              <div class="agent-toolbar">
                <div class="agent-filter-pills">
                  {(
                    [
                      ["all", t("filterAllAgents"), enriched.length],
                      ["verified_active", t("filterActiveAgents"), activeCount],
                      ["needs_repair", t("filterRepairAgents"), repairCount],
                      ["configured_idle", t("filterIdleAgents"), idleCount],
                      ["disconnected", t("filterDisconnectedAgents"), disconnectedCount],
                    ] as const
                  ).map(([val, label, count]) => (
                    <button
                      type="button"
                      key={val}
                      class={`btn btn-sm ${agentFilter === val ? "btn-primary" : ""}`}
                      onClick={() => setAgentFilter(val)}
                    >
                      <span>{label}</span>
                      <span class="num" style={{ opacity: 0.78 }}>{count}</span>
                    </button>
                  ))}
                </div>
                <div class="row" style={{ gap: "6px", flexWrap: "wrap" }}>
                  {repairCount > 0 && (
                    <button
                      type="button"
                      class={`btn btn-primary btn-sm ${busyKey === "repair-all" ? "is-loading" : ""}`}
                      disabled={Boolean(busyKey)}
                      onClick={() =>
                        void runBusy("repair-all", async () => {
                          const res = await callServer("memloom_app_agent_action", { op: "repair-all" });
                          props.onToast(t("toastRepairDone", { count: String(res.repairedCount ?? 0) }));
                          await props.onRefresh();
                        })
                      }
                    >
                      <Icon name="shield" size={12} />
                      <span>{t("btnRepairAll", { count: repairCount })}</span>
                    </button>
                  )}
                  {disconnectedCount > 0 && (
                    <button
                      type="button"
                      class={`btn btn-soft btn-sm ${busyKey === "connect-all" ? "is-loading" : ""}`}
                      disabled={Boolean(busyKey)}
                      onClick={() =>
                        void runBusy("connect-all", async () => {
                          const res = await callServer("memloom_app_agent_action", { op: "connect-all" });
                          props.onToast(t("toastConnectAllDone", { count: String(res.connectedCount ?? 0) }));
                          await props.onRefresh();
                        })
                      }
                    >
                      <span>{t("btnConnectAllDetected", { count: disconnectedCount })}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    class={`btn btn-sm ${busyKey === "probe-all" ? "is-loading" : ""}`}
                    disabled={Boolean(busyKey)}
                    onClick={() =>
                      void runBusy("probe-all", async () => {
                        const res = await callServer("memloom_app_agent_action", { op: "probe" });
                        props.onToast(
                          t("toastProbeDone", {
                            ok: String(res.okCount ?? 0),
                            total: String(res.probedCount ?? 0),
                          }),
                          Number(res.okCount ?? 0) < Number(res.probedCount ?? 0),
                        );
                        await props.onRefresh();
                      })
                    }
                  >
                    <Icon name="radar" size={12} />
                    <span>{t("btnProbeAll")}</span>
                  </button>
                  <button
                    type="button"
                    class={`btn btn-soft btn-sm ${busyKey === "smoke-all" ? "is-loading" : ""}`}
                    disabled={Boolean(busyKey)}
                    onClick={() =>
                      void runBusy("smoke-all", async () => {
                        const res = await callServer("memloom_app_agent_action", { op: "smoke" });
                        const list = Array.isArray(res.results)
                          ? (res.results as Array<{ agentId?: string; ok?: boolean; detail?: string }>)
                          : [];
                        setSmokeResults((prev) => {
                          const next = { ...prev };
                          for (const r of list) {
                            if (r.agentId) next[r.agentId] = { ok: Boolean(r.ok), detail: String(r.detail || "") };
                          }
                          return next;
                        });
                        props.onToast(
                          t("toastSmokeDone", {
                            ok: String(res.okCount ?? 0),
                            total: String(res.smokedCount ?? 0),
                          }),
                          Number(res.okCount ?? 0) < Number(res.smokedCount ?? 0),
                        );
                        await props.onRefresh();
                      })
                    }
                  >
                    <Icon name="play" size={12} />
                    <span>{t("btnSmokeAll")}</span>
                  </button>
                </div>
              </div>

              <div class="agent-grid">
                {filtered.map((item) => {
                  const { doc, agentId, issues, connected, detected, totalCalls, readCalls, writeCalls, lastActiveAt, channels, effState } = item;
                  const nativePanel = Boolean(doc.nativePanelSupported);
                  const uiMode = String(doc.uiMode || "");
                  const panelBadgeText =
                    uiMode === "mcp-apps"
                      ? t("badgeNativePanel")
                      : uiMode === "cordis-panel"
                        ? t("badgeCordisPanel")
                        : uiMode === "magpie-page"
                          ? t("badgeMagpiePage")
                          : uiMode === "orca-panel"
                            ? t("badgeOrcaPanel")
                            : t("badgeBrowserStudio");
                  const effLabel =
                    effState === "verified_active"
                      ? t("effVerifiedActive")
                      : effState === "needs_repair"
                        ? t("effNeedsRepair")
                        : effState === "configured_idle"
                          ? t("effConfiguredIdle")
                          : effState === "disconnected"
                            ? t("effDisconnected")
                            : t("effNotDetected");
                  const effChipClass =
                    effState === "verified_active"
                      ? "chip-ok"
                      : effState === "needs_repair"
                        ? "chip-danger"
                        : effState === "configured_idle"
                          ? "chip-warn"
                          : detected
                            ? "chip-brand"
                            : "";
                  const cardClass = `agent-card ${
                    effState === "verified_active"
                      ? "is-active-verified"
                      : effState === "needs_repair"
                        ? "is-needs-repair"
                        : ""
                  }`;
                  return (
                    <div key={agentId} class={cardClass}>
                      <div class="row" style={{ justifyContent: "space-between", flexWrap: "wrap" }}>
                        <strong style={{ fontSize: "13px" }}>{String(doc.name || agentId)}</strong>
                        <div class="row" style={{ gap: "4px", flexWrap: "wrap" }}>
                          <span class={`chip ${nativePanel ? "chip-ok" : ""}`}>
                            {panelBadgeText}
                          </span>
                          {doc.hooksConnected && <span class="chip chip-indigo">{t("badgeMcpHooks")}</span>}
                          <span class={`chip ${effChipClass}`}>{effLabel}</span>
                        </div>
                      </div>
                      <div class="mono" style={{ wordBreak: "break-all" }}>{String(doc.configPath || "")}</div>
                      {connected && (
                        <div class={`agent-telemetry-row ${totalCalls > 0 ? "" : "is-muted"}`}>
                          {totalCalls > 0 ? (
                            <>
                              <span class="num">{t("lblAgentTelemetry", { calls: totalCalls, reads: readCalls, writes: writeCalls })}</span>
                              {channels.length > 0 && <span class="mono">· {channels.join("/")}</span>}
                              {lastActiveAt && <span class="mono">· {fmtDate(lastActiveAt)}</span>}
                            </>
                          ) : (
                            <span>{t("lblAgentNoTraffic")}</span>
                          )}
                        </div>
                      )}
                      {smokeResults[agentId] && (
                        <div class={`smoke-receipt-row ${smokeResults[agentId].ok ? "" : "is-err"}`}>
                          <Icon name={smokeResults[agentId].ok ? "check" : "alert"} size={11} />
                          <span>{smokeResults[agentId].detail}</span>
                        </div>
                      )}
                      {issues.length > 0 && (
                        <div style={{ fontSize: "11.5px", color: "var(--danger)", marginTop: "2px" }}>{issues.join(" · ")}</div>
                      )}
                      <div class="row" style={{ marginTop: "4px", gap: "6px", flexWrap: "wrap" }}>
                        {connected && issues.length > 0 && (
                          <button
                            type="button"
                            class={`btn btn-primary btn-sm ${busyKey === `repair-${agentId}` ? "is-loading" : ""}`}
                            disabled={Boolean(busyKey)}
                            onClick={() =>
                              void runBusy(`repair-${agentId}`, async () => {
                                const res = await callServer("memloom_app_agent_action", { op: "connect", agentId });
                                props.onToast(String(res.message || t("toastAgentUpdated")), res.ok === false);
                                await props.onRefresh();
                              })
                            }
                          >
                            {t("btnRepair")}
                          </button>
                        )}
                        {connected && (
                          <button
                            type="button"
                            class={`btn btn-sm ${busyKey === `probe-${agentId}` ? "is-loading" : ""}`}
                            disabled={Boolean(busyKey)}
                            onClick={() =>
                              void runBusy(`probe-${agentId}`, async () => {
                                const res = await callServer("memloom_app_agent_action", { op: "probe", agentId });
                                const probes = Array.isArray(res.probes) ? (res.probes as Array<{ detail?: string; ok?: boolean }>) : [];
                                props.onToast(String(probes[0]?.detail || res.message || t("toastAgentUpdated")), probes[0]?.ok === false);
                                await props.onRefresh();
                              })
                            }
                          >
                            {t("btnProbe")}
                          </button>
                        )}
                        {connected && (
                          <button
                            type="button"
                            class={`btn btn-soft btn-sm ${busyKey === `smoke-${agentId}` ? "is-loading" : ""}`}
                            disabled={Boolean(busyKey)}
                            onClick={() =>
                              void runBusy(`smoke-${agentId}`, async () => {
                                const res = await callServer("memloom_app_agent_action", { op: "smoke", agentId });
                                const list = Array.isArray(res.results)
                                  ? (res.results as Array<{ ok?: boolean; detail?: string }>)
                                  : [];
                                const first = list[0];
                                if (first) {
                                  setSmokeResults((prev) => ({
                                    ...prev,
                                    [agentId]: { ok: Boolean(first.ok), detail: String(first.detail || "") },
                                  }));
                                }
                                props.onToast(
                                  String(first?.detail || res.message || t("toastAgentUpdated")),
                                  first?.ok === false,
                                );
                                await props.onRefresh();
                              })
                            }
                          >
                            <Icon name="play" size={11} />
                            <span>{t("btnSmoke")}</span>
                          </button>
                        )}
                        <button
                          type="button"
                          class={`btn ${connected ? "" : "btn-primary"} btn-sm ${busyKey === `conn-${agentId}` ? "is-loading" : ""}`}
                          disabled={Boolean(busyKey)}
                          onClick={() =>
                            void runBusy(`conn-${agentId}`, async () => {
                              const op = connected ? "disconnect" : "connect";
                              const res = await callServer("memloom_app_agent_action", { op, agentId });
                              props.onToast(String(res.message || t("toastAgentUpdated")), res.ok === false);
                              await props.onRefresh();
                            })
                          }
                        >
                          {connected ? t("btnDisconnect") : t("btnConnect")}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          );
        })()}
      </div>
      )}

      {subTab === "cloud" && (
      <div class="grid-2">
        <div class="panel">
          <h3 class="panel-title" style={{ marginBottom: "10px" }}>{t("syncPanelTitle")}</h3>
          <div class="field">
            <label>{t("lblSyncProvider")}</label>
            <select class="select" value={syncProv} onChange={(e) => setSyncProv((e.currentTarget as HTMLSelectElement).value)}>
              <option value="none">{t("optSyncNone")}</option>
              <option value="s3">{t("optSyncS3")}</option>
              <option value="webdav">{t("optSyncWebdav")}</option>
              <option value="git">{t("optSyncGit")}</option>
              <option value="folder">{t("optSyncFolder")}</option>
            </select>
          </div>
          <div class="grid-2">
            <div class="field"><label>{t("lblSyncEndpoint")}</label><input class="input" value={syncEndpoint} placeholder={t("phSyncEndpoint")} onInput={(e) => setSyncEndpoint((e.currentTarget as HTMLInputElement).value)} /></div>
            <div class="field"><label>{t("lblSyncBucket")}</label><input class="input" value={syncBucket} placeholder={t("phSyncBucket")} onInput={(e) => setSyncBucket((e.currentTarget as HTMLInputElement).value)} /></div>
          </div>
          <div class="grid-2">
            <div class="field"><label>{t("lblSyncAk")}</label><input class="input" value={syncAk} placeholder={hasSavedCreds ? t("phKeySaved") : t("phOptional")} onInput={(e) => setSyncAk((e.currentTarget as HTMLInputElement).value)} /></div>
            <div class="field"><label>{t("lblSyncSk")}</label><input type="password" class="input" value={syncSk} placeholder={hasSavedCreds ? t("phKeySaved") : t("phOptional")} onInput={(e) => setSyncSk((e.currentTarget as HTMLInputElement).value)} /></div>
          </div>
          <label class="check-row"><input type="checkbox" checked={syncE2ee} onChange={(e) => setSyncE2ee((e.currentTarget as HTMLInputElement).checked)} /> <span>{t("chkSyncE2ee")}</span></label>
          <div class="field"><label>{t("lblSyncPass")}</label><input type="password" class="input" value={syncPass} placeholder={d.credentialsPresence?.hasE2eePassphrase ? t("phPassSaved") : t("phEnterPass")} onInput={(e) => setSyncPass((e.currentTarget as HTMLInputElement).value)} /></div>

          <div class="row" style={{ flexWrap: "wrap", marginTop: "6px" }}>
            <button
              type="button"
              class={`btn btn-primary btn-sm ${busyKey === "save-sync" ? "is-loading" : ""}`}
              onClick={() =>
                void runBusy("save-sync", async () => {
                  await callServer("memloom_app_settings_update", {
                    sync: {
                      provider: syncProv,
                      enabled: syncProv !== "none",
                      endpoint: syncProv === "s3" || syncProv === "webdav" ? syncEndpoint : undefined,
                      remoteUrl: syncProv === "git" ? syncEndpoint : undefined,
                      folderPath: syncProv === "folder" ? syncEndpoint : undefined,
                      bucket: syncProv === "s3" ? syncBucket : undefined,
                      branch: syncProv === "git" ? syncBucket || "main" : undefined,
                      e2eeEnabled: syncE2ee,
                    },
                  });
                  const creds: Record<string, string> = {};
                  if (syncAk && syncProv === "s3") creds.s3AccessKeyId = syncAk;
                  if (syncSk && syncProv === "s3") creds.s3SecretAccessKey = syncSk;
                  if (syncAk && syncProv === "webdav") creds.webdavUsername = syncAk;
                  if (syncSk && syncProv === "webdav") creds.webdavPassword = syncSk;
                  if (syncPass) creds.e2eePassphrase = syncPass;
                  if (Object.keys(creds).length > 0) {
                    await callServer("memloom_app_sync_action", { op: "save_credentials", credentials: creds });
                  }
                  props.onToast(t("toastSyncSaved"));
                  await props.onRefresh();
                })
              }
            >
              {t("btnSaveSync")}
            </button>
            <button
              type="button"
              class={`btn btn-sm ${busyKey === "test-sync" ? "is-loading" : ""}`}
              onClick={() =>
                void runBusy("test-sync", async () => {
                  const res = await callServer("memloom_app_sync_action", { op: "test" });
                  props.onToast(String(res.detail || (res.ok ? "OK" : "Error")), !res.ok);
                })
              }
            >
              {t("btnTestConn")}
            </button>
            <button
              type="button"
              class={`btn btn-sm ${busyKey === "diff" ? "is-loading" : ""}`}
              onClick={() =>
                void runBusy("diff", async () => {
                  const diff = await callServer("memloom_app_sync_action", { op: "check_remote" });
                  setDiffPreview(diff);
                  props.onToast(t("toastDiffPreview", { conf: String(diff.trueConflictsCount ?? 0), remote: String(diff.remoteOnlyCount ?? 0) }));
                })
              }
            >
              {t("btnPreviewDiff")}
            </button>
            {(["both", "push", "pull"] as const).map((dir) => (
              <button
                type="button"
                key={dir}
                class={`btn ${dir === "both" ? "btn-soft" : ""} btn-sm ${busyKey === `sync-${dir}` ? "is-loading" : ""}`}
                onClick={() =>
                  void runBusy(`sync-${dir}`, async () => {
                    const rep = await callServer("memloom_app_sync_action", { op: "sync", direction: dir });
                    props.onToast(t("toastSyncDone", { pulled: String(rep.pulled ?? 0), pushed: String(rep.pushed ?? 0) }));
                    await props.onRefresh();
                  })
                }
              >
                {dir === "push" && <Icon name="upload" size={12} />}
                {dir === "pull" && <Icon name="download" size={12} />}
                <span>{dir === "both" ? t("btnSyncBoth") : dir === "push" ? t("btnSyncPush") : t("btnSyncPull")}</span>
              </button>
            ))}
          </div>

          {diffPreview && (
            <div class="inset-box mono num" style={{ marginTop: "10px" }}>
              {t("diffSummary", {
                remote: String(diffPreview.remoteOnlyCount ?? 0),
                local: String(diffPreview.localOnlyCount ?? 0),
                tomb: String(diffPreview.fastForwardableCount ?? 0),
                conf: String(diffPreview.trueConflictsCount ?? 0),
              })}
            </div>
          )}
        </div>

        <div class="stack">
          {Boolean(d.reviewPlans?.length) && (
            <div class="panel">
              <h3 class="panel-title" style={{ marginBottom: "10px" }}>{t("reviewLedgerTitle", { count: d.reviewPlans?.length ?? 0 })}</h3>
              <div class="list-group">
                {(d.reviewPlans ?? []).map((pl) => {
                  const checks = reviewChecks[pl.id] ?? {};
                  return (
                    <div key={pl.id} class="list-row">
                      <div class="row" style={{ justifyContent: "space-between" }}>
                        <strong>{pl.title}</strong>
                        <span class="chip chip-warn num">{pl.status} ({pl.appliedOperations.length}/{pl.operations.length})</span>
                      </div>
                      <div class="stack" style={{ margin: "8px 0" }}>
                        {pl.operations.map((op) => {
                          const done = pl.appliedOperations.includes(op.index);
                          const checked = done || checks[op.index] !== false;
                          return (
                            <label key={op.index} class="row" style={{ fontSize: "12px", alignItems: "flex-start", cursor: "pointer" }}>
                              <input
                                type="checkbox"
                                checked={checked}
                                disabled={done}
                                onChange={(e) =>
                                  setReviewChecks((prev) => ({
                                    ...prev,
                                    [pl.id]: { ...(prev[pl.id] ?? {}), [op.index]: (e.currentTarget as HTMLInputElement).checked },
                                  }))
                                }
                              />
                              <span>[{op.kind}] {op.reason} {op.proposedContent ? <code>{op.proposedContent.slice(0, 90)}</code> : null}</span>
                            </label>
                          );
                        })}
                      </div>
                      <div class="row">
                        <button
                          type="button"
                          class={`btn btn-primary btn-sm ${busyKey === `apply-${pl.id}` ? "is-loading" : ""}`}
                          onClick={() =>
                            void runBusy(`apply-${pl.id}`, async () => {
                              const selectedIndices = pl.operations
                                .filter((op) => !pl.appliedOperations.includes(op.index) && checks[op.index] !== false)
                                .map((op) => op.index);
                              const res = await callServer("memloom_app_sync_action", { op: "review_plan_apply", planId: pl.id, selectedIndices });
                              props.onToast(t("toastReviewApplied", { count: String(res.appliedNow ?? 0) }));
                              await props.onRefresh();
                            })
                          }
                        >
                          {t("btnApplyChecked")}
                        </button>
                        <button
                          type="button"
                          class="btn btn-sm"
                          onClick={() =>
                            void runBusy(`reject-${pl.id}`, async () => {
                              await callServer("memloom_app_sync_action", { op: "review_plan_status", planId: pl.id, status: "rejected" });
                              await props.onRefresh();
                            })
                          }
                        >
                          {t("btnRejectPlan")}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          <div class="panel">
            <h3 class="panel-title" style={{ marginBottom: "10px" }}>{t("snapshotsTitle", { count: d.backups.length })}</h3>
            {d.backups.length === 0 ? (
              <div class="empty-box">{t("snapshotsEmpty")}</div>
            ) : (
              <div class="list-group">
                {d.backups.map((bk) => (
                  <div key={String(bk.snapshotDir)} class="list-row">
                    <div class="row" style={{ justifyContent: "space-between" }}>
                      <strong>{String(bk.label || "snapshot")}</strong>
                      <ConfirmButton
                        label={t("btnRestoreSnap")}
                        t={t}
                        onConfirm={async () => {
                          await runBusy(`restore-${String(bk.snapshotDir)}`, async () => {
                            await callServer("memloom_app_backup_restore", { snapshotDir: bk.snapshotDir });
                            props.onToast(t("toastSnapRestored"));
                            await props.onRefresh();
                          });
                        }}
                      />
                    </div>
                    <div class="mono num" style={{ marginTop: "4px" }}>
                      {fmtDate(String(bk.createdAt || ""))} · {t("filesUnit", { count: Number(bk.fileCount || 0) })} · {fmtBytes(Number(bk.totalBytes || 0))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
      )}
      </div>

      <Drawer
        open={Boolean(provModal)}
        title={t("modalProviderTitle", { id: provModal?.id || "" })}
        onClose={() => setProvModal(null)}
      >
        {provModal && (
          <div>
            <label class="check-row">
              <input
                type="checkbox"
                checked={provModal.enabled}
                onChange={(e) => setProvModal({ ...provModal, enabled: (e.currentTarget as HTMLInputElement).checked })}
              />
              <span>{t("chkEnableRemoteRecall", { id: provModal.id })}</span>
            </label>
            <div class="field">
              <label>{t("lblEndpoint")}</label>
              <input
                class="input"
                value={provModal.endpoint}
                onInput={(e) => setProvModal({ ...provModal, endpoint: (e.currentTarget as HTMLInputElement).value })}
              />
            </div>
            <div class="field">
              <label>{t("lblApiKeyLocal")}</label>
              <input
                type="password"
                class="input"
                value={provKey}
                placeholder={t("phKeepExistingKey")}
                onInput={(e) => setProvKey((e.currentTarget as HTMLInputElement).value)}
              />
            </div>
            <div class="row" style={{ justifyContent: "flex-end", marginTop: "14px" }}>
              <button type="button" class="btn" onClick={() => setProvModal(null)}>{t("btnCancel")}</button>
              <button
                type="button"
                class={`btn btn-primary ${busyKey === "save-prov" ? "is-loading" : ""}`}
                onClick={() =>
                  void runBusy("save-prov", async () => {
                    await callServer("memloom_pack_action", {
                      op: "update_provider",
                      providerId: provModal.id,
                      enabled: provModal.enabled,
                      endpoint: provModal.endpoint,
                      ...(provKey ? { apiKey: provKey } : {}),
                    });
                    const pid = provModal.id;
                    setProvModal(null);
                    props.onToast(t("toastProviderUpdated", { id: pid }));
                    await props.onRefresh();
                  })
                }
              >
                {t("btnSave")}
              </button>
            </div>
          </div>
        )}
      </Drawer>
    </div>
  );
}
