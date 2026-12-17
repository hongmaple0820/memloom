import { useEffect, useState } from "preact/hooks";
import { callServer, copyToClipboard, type TranslatorFn } from "../api/client.js";
import { fmtDate } from "../../ui-helpers.js";
import { ConfirmButton } from "./ConfirmButton.js";
import { Icon } from "./Icon.js";
import { Switch } from "./Switch.js";

interface ComponentStatus {
  id: "core" | "antigravity-plugin" | "shared-runtime" | "connected-agents";
  current?: string;
  latest?: string;
  installMode?: string;
  outdated: boolean;
  offline?: boolean;
  location?: string;
  updateCommand?: string;
  details?: string;
  issues?: string[];
}

interface PluginInstallInfo {
  id: string;
  agentId: string;
  name: string;
  uiMode: string;
  installed: boolean;
  drifted: boolean;
  sourceBuilt: boolean;
  canInstallOnline?: boolean;
  installedVersion?: string;
  availableVersion: string;
  installDir: string;
  restartRequired: boolean;
}

interface UpdatesPolicyInfo {
  autoCheck: boolean;
  autoSyncRuntime: boolean;
  checkIntervalHours: number;
  channel: "stable" | "next";
  skippedVersion?: string;
  lastCheckedAt?: string;
  lastAutoUpdatedAt?: string;
}

interface FullUninstallPlanInfo {
  vaultHome: string;
  connectedAgents: Array<{ agentId: string; name: string; configPath: string }>;
  installedPlugins: Array<{ id: string; name: string; installDir: string }>;
  sharedRuntimePaths: string[];
  preservedMemoryPaths: string[];
}

interface VersionReportData {
  checkedAt: string;
  offline: boolean;
  hasUpdatesOrDrift: boolean;
  updateAvailable?: boolean;
  skippedVersion?: string;
  restartRecommended?: boolean;
  stagedVersion?: string;
  restartRequiredToApply?: boolean;
  installMode: string;
  currentVersion: string;
  remoteLatest?: string;
  updatesConfig?: UpdatesPolicyInfo;
  plugins?: PluginInstallInfo[];
  components: ComponentStatus[];
  commands: {
    npmUpdate: string;
    cliSync: string;
    pluginInstall: string;
  };
}

type CenterTab = "overview" | "plugins" | "auto" | "uninstall";

export function VersionDialog(props: {
  open: boolean;
  t: TranslatorFn;
  onClose: () => void;
  onToast: (msg: string, isError?: boolean) => void;
  onSynced: () => Promise<void>;
}) {
  const { t } = props;
  const [tab, setTab] = useState<CenterTab>("overview");
  const [report, setReport] = useState<VersionReportData | null>(null);
  const [uninstallPlan, setUninstallPlan] = useState<FullUninstallPlanInfo | null>(null);
  const [busyKey, setBusyKey] = useState("");
  const [syncErrors, setSyncErrors] = useState<string[]>([]);

  const loadStatus = async (checkRemote: boolean) => {
    setBusyKey(checkRemote ? "remote" : "load");
    try {
      const res = await callServer("memloom_app_version_action", {
        op: checkRemote ? "check_remote" : "status",
      });
      if (res.report) setReport(res.report as VersionReportData);
    } catch (err) {
      props.onToast(String(err), true);
    } finally {
      setBusyKey("");
    }
  };

  const loadUninstallPreview = async () => {
    try {
      const res = await callServer("memloom_app_version_action", { op: "uninstall_preview" });
      if (res.plan) setUninstallPlan(res.plan as FullUninstallPlanInfo);
    } catch (err) {
      props.onToast(String(err), true);
    }
  };

  useEffect(() => {
    if (props.open) {
      setTab("overview");
      void loadStatus(false);
    }
  }, [props.open]);

  useEffect(() => {
    if (props.open && tab === "uninstall") {
      void loadUninstallPreview();
    }
  }, [props.open, tab]);

  if (!props.open) return null;

  const compLabel = (id: ComponentStatus["id"]): string => {
    if (id === "core") return t("verCompCore");
    if (id === "antigravity-plugin") return t("verCompPlugin");
    if (id === "shared-runtime") return t("verCompShared");
    return t("verCompAgents");
  };

  const runAction = async (key: string, fn: () => Promise<void>) => {
    setBusyKey(key);
    try {
      await fn();
    } catch (err) {
      props.onToast(String(err), true);
    } finally {
      setBusyKey("");
    }
  };

  const handleSyncAll = () =>
    runAction("sync", async () => {
      const res = await callServer("memloom_app_version_action", { op: "sync_all" });
      if (res.report) setReport(res.report as VersionReportData);
      const sync = res.sync as
        | {
            syncedFiles?: string[];
            updatedPlugins?: string[];
            syncErrors?: string[];
            restartRequired?: boolean;
            upgradedFrom?: string;
            upgradedTo?: string;
          }
        | undefined;
      const errs = Array.isArray(sync?.syncErrors) ? sync.syncErrors : [];
      setSyncErrors(errs);
      if (errs.length > 0) {
        props.onToast(errs.join(" · "), true);
      } else if (sync?.restartRequired && sync.upgradedTo && sync.upgradedTo !== sync.upgradedFrom) {
        props.onToast(
          t("toastUpgradedRestart", {
            ver: sync.upgradedTo,
            count: sync?.syncedFiles?.length ?? 0,
            plugins: sync?.updatedPlugins?.length ?? 0,
          }),
        );
      } else {
        props.onToast(
          t("toastSyncedAll", {
            count: sync?.syncedFiles?.length ?? 0,
            plugins: sync?.updatedPlugins?.length ?? 0,
          }),
        );
      }
      await props.onSynced();
    });

  const copyCmd = async (cmd: string) => {
    try {
      await copyToClipboard(cmd);
      props.onToast(t("copied"));
    } catch (err) {
      props.onToast(String(err), true);
    }
  };

  const plugins = report?.plugins ?? [];
  const installedCount = plugins.filter((p) => p.installed).length;
  const driftedCount = plugins.filter((p) => p.installed && p.drifted).length;
  const connectedAgentsText = report?.components.find((c) => c.id === "connected-agents")?.current || "0";
  const agentNum = parseInt(connectedAgentsText, 10) || 0;
  const isHealthy = Boolean(report && !report.hasUpdatesOrDrift && !report.updateAvailable);
  const policy: UpdatesPolicyInfo = report?.updatesConfig ?? {
    autoCheck: true,
    autoSyncRuntime: true,
    checkIntervalHours: 24,
    channel: "stable",
  };

  const uiModeChip = (uiMode: string): string => {
    if (uiMode === "mcp-apps") return t("badgeNativePanel");
    if (uiMode === "cordis-panel") return t("badgeCordisPanel");
    if (uiMode === "magpie-page") return t("badgeMagpiePage");
    return t("badgeBrowserStudio");
  };

  const savePolicy = (patch: Partial<UpdatesPolicyInfo>) =>
    runAction("policy", async () => {
      const res = await callServer("memloom_app_version_action", { op: "update_policy", ...patch });
      if (res.report) setReport(res.report as VersionReportData);
      props.onToast(t("toastAutoPolicySaved"));
      await props.onSynced();
    });

  return (
    <div
      class="overlay"
      onClick={(ev) => {
        if (ev.target === ev.currentTarget) props.onClose();
      }}
    >
      <div class="modal-card modal-card-wide" role="dialog" aria-modal="true" aria-label={t("verTitle")}>
        <div class="modal-head">
          <div class="row" style={{ gap: "8px", flexWrap: "wrap" }}>
            <h2>{t("verTitle")}</h2>
            {report && <span class="chip chip-brand mono">v{report.currentVersion}</span>}
            {report && <span class="chip">{t("verInstallMode", { mode: report.installMode })}</span>}
            {report?.offline && <span class="chip chip-warn">{t("verOffline")}</span>}
          </div>
          <button type="button" class="btn btn-sm" onClick={props.onClose} aria-label="Close">
            <Icon name="x" size={14} />
          </button>
        </div>

        <p style={{ fontSize: "12.5px", color: "var(--ink-2)", marginTop: 0 }}>{t("verSub")}</p>

        <div class="ver-tabs" role="tablist">
          {(
            [
              ["overview", t("verTabOverview")],
              ["plugins", t("verTabPlugins", { count: plugins.length })],
              ["auto", t("verTabAuto")],
              ["uninstall", t("verTabUninstall")],
            ] as const
          ).map(([id, label]) => (
            <button
              type="button"
              key={id}
              role="tab"
              aria-selected={tab === id}
              class={`ver-tab ${tab === id ? "active" : ""}`}
              onClick={() => setTab(id)}
            >
              {label}
            </button>
          ))}
        </div>

        {tab === "overview" && (
          <div>
            <div class={`ver-hero ${isHealthy ? "healthy" : "attention"}`}>
              <div style={{ flex: "1 1 280px" }}>
                <strong style={{ fontSize: "14px", display: "block", marginBottom: "4px" }}>
                  {report?.restartRequiredToApply && report.stagedVersion
                    ? t("verHeroStagedTitle", { staged: report.stagedVersion, ver: report.currentVersion })
                    : isHealthy
                      ? t("verHeroHealthyTitle")
                      : report?.updateAvailable && report.remoteLatest
                        ? t("verHeroUpdateTitle", { latest: report.remoteLatest, ver: report.currentVersion })
                        : t("verHeroDriftTitle", {
                            count:
                              (report?.components.filter((c) => c.outdated).length ?? 0) + driftedCount,
                          })}
                </strong>
                <div style={{ fontSize: "12px", color: "var(--ink-2)" }}>
                  {report?.restartRequiredToApply && report.stagedVersion
                    ? t("verHeroStagedSub", { staged: report.stagedVersion, ver: report.currentVersion })
                    : isHealthy
                      ? t("verHeroHealthySub", {
                          ver: report?.currentVersion || "5.0.0",
                          agents: agentNum,
                          plugins: installedCount,
                        })
                      : report?.updateAvailable && report.remoteLatest
                        ? t("verHeroUpdateSub", { latest: report.remoteLatest, ver: report.currentVersion })
                        : t("verHeroDriftSub")}
                </div>
                {report?.restartRecommended && (
                  <div style={{ fontSize: "11.5px", color: "var(--ink-3)", marginTop: "4px" }}>
                    {t("verRestartHint")}
                  </div>
                )}
              </div>
              <div class="row" style={{ gap: "6px", flexWrap: "wrap" }}>
                {report?.updateAvailable && report.remoteLatest && (
                  <button
                    type="button"
                    class="btn btn-sm"
                    disabled={Boolean(busyKey)}
                    onClick={() =>
                      void runAction("skip", async () => {
                        const res = await callServer("memloom_app_version_action", {
                          op: "skip_version",
                          version: report.remoteLatest,
                        });
                        if (res.report) setReport(res.report as VersionReportData);
                        await props.onSynced();
                      })
                    }
                  >
                    <span>{t("verSkipVersion", { ver: report.remoteLatest })}</span>
                  </button>
                )}
                <button
                  type="button"
                  class={`btn btn-sm ${busyKey === "remote" ? "is-loading" : ""}`}
                  disabled={Boolean(busyKey)}
                  onClick={() => void loadStatus(true)}
                >
                  <Icon name="refresh" size={13} />
                  <span>{t("verCheckRemote")}</span>
                </button>
                <button
                  type="button"
                  class={`btn btn-primary btn-sm ${busyKey === "sync" ? "is-loading" : ""}`}
                  disabled={Boolean(busyKey)}
                  onClick={() => void handleSyncAll()}
                >
                  <Icon name="zap" size={13} />
                  <span>{t("verSyncAll")}</span>
                </button>
              </div>
            </div>

            {report?.skippedVersion && (
              <div class="row" style={{ justifyContent: "space-between", marginBottom: "10px", fontSize: "12px" }}>
                <span style={{ color: "var(--ink-2)" }}>
                  {t("verSkippedNotice", { ver: report.skippedVersion })}
                </span>
                <button
                  type="button"
                  class="btn btn-sm"
                  onClick={() =>
                    void runAction("clear-skip", async () => {
                      const res = await callServer("memloom_app_version_action", { op: "clear_skipped" });
                      if (res.report) setReport(res.report as VersionReportData);
                      await props.onSynced();
                    })
                  }
                >
                  {t("verClearSkip")}
                </button>
              </div>
            )}

            {syncErrors.length > 0 && (
              <div style={{ fontSize: "12px", color: "var(--danger)", marginBottom: "10px" }}>
                {syncErrors.join(" · ")}
              </div>
            )}

            <div class="list-group" style={{ marginBottom: "12px" }}>
              {(report?.components ?? []).map((c) => (
                <div key={c.id} class="list-row">
                  <div class="row" style={{ justifyContent: "space-between" }}>
                    <strong>{compLabel(c.id)}</strong>
                    <span class={`chip ${c.outdated ? "chip-warn" : "chip-ok"}`}>
                      {c.outdated ? (c.id === "shared-runtime" ? t("verDriftDetected") : t("verOutdated")) : t("verUpToDate")}
                    </span>
                  </div>
                  <div class="row" style={{ marginTop: "5px", flexWrap: "wrap" }}>
                    <span class="mono num">
                      {t("verCurrentLabel")}: {c.current || "—"}
                    </span>
                    {c.latest && (
                      <span class="mono num">
                        · {t("verLatestLabel")}: {c.latest}
                      </span>
                    )}
                    {c.location && <span class="mono">{c.location}</span>}
                  </div>
                  {Array.isArray(c.issues) && c.issues.length > 0 && (
                    <div style={{ fontSize: "11.5px", color: "var(--danger)", marginTop: "4px" }}>
                      {c.issues.join(" · ")}
                    </div>
                  )}
                </div>
              ))}
            </div>

            {report?.commands && (
              <details class="adv-details">
                <summary>{t("verAdvancedCmds")}</summary>
                <div class="stack" style={{ marginTop: "8px" }}>
                  {[report.commands.cliSync, report.commands.npmUpdate, report.commands.pluginInstall].map((cmd) => (
                    <div key={cmd} class="cmd-snippet">
                      <code>{cmd}</code>
                      <button type="button" class="btn btn-sm" onClick={() => void copyCmd(cmd)}>
                        <Icon name="copy" size={12} />
                        <span>{t("btnCopy")}</span>
                      </button>
                    </div>
                  ))}
                </div>
              </details>
            )}
          </div>
        )}

        {tab === "plugins" && (
          <div>
            <p style={{ fontSize: "12px", color: "var(--ink-2)", marginTop: 0 }}>{t("verPluginsSub")}</p>
            <div class="plugin-grid">
              {plugins.map((pl) => {
                const actionKey = `pl-${pl.id}`;
                return (
                  <div key={pl.id} class={`plugin-card ${pl.drifted ? "is-drifted" : ""}`}>
                    <div>
                      <div class="row" style={{ justifyContent: "space-between", alignItems: "flex-start", gap: "6px" }}>
                        <strong style={{ fontSize: "13px" }}>{pl.name}</strong>
                        <span
                          class={`chip ${
                            pl.drifted
                              ? "chip-warn"
                              : pl.installed
                                ? "chip-ok"
                                : ""
                          }`}
                        >
                          {pl.drifted
                            ? t("verPluginDrifted")
                            : pl.installed
                              ? t("verPluginInstalled", { ver: pl.installedVersion || pl.availableVersion })
                              : pl.sourceBuilt
                                ? t("verPluginNotInstalled")
                                : pl.canInstallOnline !== false
                                  ? t("verPluginOnlineReady")
                                  : t("verPluginNotBuilt")}
                        </span>
                      </div>
                      <div class="row" style={{ gap: "6px", marginTop: "6px", flexWrap: "wrap" }}>
                        <span class="chip">{uiModeChip(pl.uiMode)}</span>
                      </div>
                      <div class="mono" style={{ fontSize: "10.5px", marginTop: "6px", wordBreak: "break-all" }}>
                        {pl.installDir}
                      </div>
                    </div>

                    <div class="row" style={{ justifyContent: "flex-end", gap: "6px", marginTop: "4px" }}>
                      {(!pl.installed || pl.drifted) && (
                        <button
                          type="button"
                          class={`btn btn-primary btn-sm ${busyKey === actionKey ? "is-loading" : ""}`}
                          disabled={Boolean(busyKey) || (!pl.sourceBuilt && pl.canInstallOnline === false)}
                          onClick={() =>
                            void runAction(actionKey, async () => {
                              const res = await callServer("memloom_app_version_action", {
                                op: "install_plugin",
                                platform: pl.id,
                                ...(!pl.sourceBuilt
                                  ? { version: report?.remoteLatest || report?.currentVersion }
                                  : {}),
                              });
                              if (res.report) setReport(res.report as VersionReportData);
                              props.onToast(t("toastPluginInstalled", { name: pl.name }));
                              await props.onSynced();
                            })
                          }
                        >
                          <Icon name={pl.drifted ? "refresh" : "download"} size={12} />
                          <span>{pl.drifted ? t("verBtnUpdatePlugin") : t("verBtnInstallPlugin")}</span>
                        </button>
                      )}
                      {pl.installed && (
                        <ConfirmButton
                          label={t("verBtnUninstallPlugin")}
                          t={t}
                          className="btn-sm"
                          busy={busyKey === `un-${pl.id}`}
                          onConfirm={() =>
                            void runAction(`un-${pl.id}`, async () => {
                              const res = await callServer("memloom_app_version_action", {
                                op: "uninstall_plugin",
                                platform: pl.id,
                              });
                              if (res.report) setReport(res.report as VersionReportData);
                              props.onToast(t("toastPluginUninstalled", { name: pl.name }));
                              await props.onSynced();
                            })
                          }
                        />
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {tab === "auto" && (
          <div class="stack">
            <div class="comp-section-title">{t("verAutoTitle")}</div>
            <div class="list-group">
              <div class="list-row">
                <div class="row" style={{ justifyContent: "space-between", gap: "12px" }}>
                  <div>
                    <strong>{t("verAutoCheckLabel")}</strong>
                    <div class="sub" style={{ fontSize: "12px" }}>{t("verAutoCheckDesc")}</div>
                  </div>
                  <Switch
                    checked={policy.autoCheck}
                    disabled={Boolean(busyKey)}
                    onChange={() => void savePolicy({ autoCheck: !policy.autoCheck })}
                  />
                </div>
              </div>
              <div class="list-row">
                <div class="row" style={{ justifyContent: "space-between", gap: "12px" }}>
                  <div>
                    <strong>{t("verAutoSyncLabel")}</strong>
                    <div class="sub" style={{ fontSize: "12px" }}>{t("verAutoSyncDesc")}</div>
                  </div>
                  <Switch
                    checked={policy.autoSyncRuntime}
                    disabled={Boolean(busyKey)}
                    onChange={() => void savePolicy({ autoSyncRuntime: !policy.autoSyncRuntime })}
                  />
                </div>
              </div>
              <div class="list-row">
                <div class="row" style={{ justifyContent: "space-between", gap: "12px", flexWrap: "wrap" }}>
                  <strong>{t("verCheckIntervalLabel")}</strong>
                  <select
                    class="rail-select"
                    style={{ width: "auto" }}
                    value={String(policy.checkIntervalHours)}
                    disabled={Boolean(busyKey)}
                    onChange={(e) =>
                      void savePolicy({ checkIntervalHours: Number((e.currentTarget as HTMLSelectElement).value) })
                    }
                  >
                    <option value="6">{t("verInterval6h")}</option>
                    <option value="24">{t("verInterval24h")}</option>
                    <option value="168">{t("verInterval168h")}</option>
                  </select>
                </div>
              </div>
              <div class="list-row">
                <div class="row" style={{ justifyContent: "space-between", gap: "12px", flexWrap: "wrap" }}>
                  <strong>{t("verChannelLabel")}</strong>
                  <select
                    class="rail-select"
                    style={{ width: "auto" }}
                    value={policy.channel}
                    disabled={Boolean(busyKey)}
                    onChange={(e) =>
                      void savePolicy({
                        channel: ((e.currentTarget as HTMLSelectElement).value === "next" ? "next" : "stable"),
                      })
                    }
                  >
                    <option value="stable">{t("verChannelStable")}</option>
                    <option value="next">{t("verChannelNext")}</option>
                  </select>
                </div>
              </div>
            </div>

            <div class="row" style={{ justifyContent: "space-between", flexWrap: "wrap", gap: "8px" }}>
              <span class="mono" style={{ fontSize: "11.5px", color: "var(--ink-2)" }}>
                {policy.lastCheckedAt ? t("verLastChecked", { time: fmtDate(policy.lastCheckedAt) }) : ""}
              </span>
              <button
                type="button"
                class={`btn btn-primary btn-sm ${busyKey === "auto-now" ? "is-loading" : ""}`}
                disabled={Boolean(busyKey)}
                onClick={() =>
                  void runAction("auto-now", async () => {
                    const res = await callServer("memloom_app_version_action", { op: "run_auto_update", force: true });
                    if (res.report) setReport(res.report as VersionReportData);
                    const cycle = res.cycle as { detail?: string } | undefined;
                    props.onToast(t("toastAutoRunDone", { detail: cycle?.detail || "OK" }));
                    await props.onSynced();
                  })
                }
              >
                <Icon name="play" size={12} />
                <span>{t("verRunAutoNow")}</span>
              </button>
            </div>
          </div>
        )}

        {tab === "uninstall" && (
          <div>
            <strong style={{ fontSize: "14px", display: "block", marginBottom: "4px" }}>{t("verUninstallTitle")}</strong>
            <p style={{ fontSize: "12px", color: "var(--ink-2)", marginTop: 0 }}>{t("verUninstallSub")}</p>

            <div class="safe-keep-box">
              <div class="row" style={{ gap: "6px", marginBottom: "4px" }}>
                <Icon name="shield" size={14} />
                <strong style={{ fontSize: "13px" }}>{t("verWillPreserveTitle")}</strong>
              </div>
              <div style={{ fontSize: "12px", color: "var(--ink-2)", marginBottom: "6px" }}>
                {t("verWillPreserveDesc")}
              </div>
              <div class="stack" style={{ gap: "3px" }}>
                {(uninstallPlan?.preservedMemoryPaths ?? []).map((p) => (
                  <div key={p} class="mono" style={{ fontSize: "11px", wordBreak: "break-all" }}>
                    ✓ {p}
                  </div>
                ))}
              </div>
            </div>

            <div class="danger-preview-box">
              <strong style={{ fontSize: "12.5px", display: "block", marginBottom: "6px" }}>
                {t("verWillRemoveTitle")}
              </strong>
              {!uninstallPlan ||
              (uninstallPlan.connectedAgents.length === 0 &&
                uninstallPlan.installedPlugins.length === 0 &&
                uninstallPlan.sharedRuntimePaths.length === 0) ? (
                <div style={{ fontSize: "12px", color: "var(--ink-3)" }}>{t("verWillRemoveEmpty")}</div>
              ) : (
                <div class="stack" style={{ gap: "4px" }}>
                  {uninstallPlan.connectedAgents.map((a) => (
                    <div key={a.agentId} class="mono" style={{ fontSize: "11px", wordBreak: "break-all" }}>
                      • {a.name} ({a.configPath})
                    </div>
                  ))}
                  {uninstallPlan.installedPlugins.map((pl) => (
                    <div key={pl.id} class="mono" style={{ fontSize: "11px", wordBreak: "break-all" }}>
                      • {pl.name} ({pl.installDir})
                    </div>
                  ))}
                  {uninstallPlan.sharedRuntimePaths.map((rp) => (
                    <div key={rp} class="mono" style={{ fontSize: "11px", wordBreak: "break-all" }}>
                      • {rp}
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div class="row" style={{ justifyContent: "flex-end" }}>
              <ConfirmButton
                label={t("verBtnUninstallSafe")}
                t={t}
                className="btn-danger btn-sm"
                busy={busyKey === "full-uninstall"}
                onConfirm={() =>
                  void runAction("full-uninstall", async () => {
                    const res = await callServer("memloom_app_version_action", { op: "uninstall_execute" });
                    if (res.report) setReport(res.report as VersionReportData);
                    const out = res.result as { preservedMemoryPaths?: string[] } | undefined;
                    props.onToast(t("toastUninstallDone", { count: out?.preservedMemoryPaths?.length ?? 0 }));
                    await loadUninstallPreview();
                    await props.onSynced();
                  })
                }
              />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
