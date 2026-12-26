import { useEffect, useState } from "preact/hooks";
import { callServer, copyToClipboard, tEnum, type TranslatorFn } from "../api/client.js";
import { Icon } from "../components/Icon.js";
import { fmtDate, type DashboardPayload, type SearchHitItem } from "../../ui-helpers.js";
import { OriginalHistoryTab } from "./OriginalHistoryTab.js";

export function InspectorView(props: {
  data: DashboardPayload;
  t: TranslatorFn;
  spaceFilter: string;
  initialSimQuery?: string;
  onRefresh: () => Promise<void>;
  onToast: (msg: string, isError?: boolean) => void;
}) {
  const { data: d, t } = props;
  const rq = (d.settings?.recallQuality ?? {}) as Record<string, unknown>;
  const curPolicy = String(rq.policy || "strict-v1");

  const [subTab, setSubTab] = useState<"projection" | "feed" | "inbox" | "history">("projection");
  const [simQuery, setSimQuery] = useState(props.initialSimQuery || "");
  const [simBudget, setSimBudget] = useState(d.projectionPreview?.charBudget || 6500);
  const [simPromptMd, setSimPromptMd] = useState(d.projectionPreview?.renderedMarkdown || "");
  const [simHits, setSimHits] = useState<SearchHitItem[]>([]);
  const [simBusy, setSimBusy] = useState(false);

  const [distillText, setDistillText] = useState("");
  const [distillBusy, setDistillBusy] = useState(false);
  const [distillBlocked, setDistillBlocked] = useState<Array<{ text: string; reason: string; detail?: string }>>([]);
  const [batchBusy, setBatchBusy] = useState("");

  const [auditHostFilter, setAuditHostFilter] = useState("all");
  const [auditChannelFilter, setAuditChannelFilter] = useState("all");
  const [auditOpFilter, setAuditOpFilter] = useState("all");
  const [diagOpen, setDiagOpen] = useState(false);
  const [diagEntries, setDiagEntries] = useState<Array<{ ts: string; level: string; module: string; message: string; detail?: string }>>([]);
  const [diagBusy, setDiagBusy] = useState(false);

  const toggleDiagnostics = async () => {
    const next = !diagOpen;
    setDiagOpen(next);
    if (!next) return;
    setDiagBusy(true);
    try {
      const res = await callServer("memloom_app_inspector", { op: "diagnostics", limit: 60 });
      setDiagEntries(Array.isArray(res.entries) ? (res.entries as typeof diagEntries) : []);
    } catch (err) {
      props.onToast(String(err), true);
    } finally {
      setDiagBusy(false);
    }
  };

  const auditList = d.turnAudit ?? [];
  const auditHosts = Array.from(new Set(auditList.map((ev) => ev.sourceAgent).filter(Boolean))).sort();
  const auditChannels = Array.from(new Set(auditList.map((ev) => ev.channel || "internal"))).sort();
  const auditOps = Array.from(new Set(auditList.map((ev) => ev.operation).filter(Boolean))).sort();
  const filteredAudit = auditList.filter((ev) => {
    if (auditHostFilter !== "all" && ev.sourceAgent !== auditHostFilter) return false;
    if (auditChannelFilter !== "all" && (ev.channel || "internal") !== auditChannelFilter) return false;
    if (auditOpFilter !== "all" && ev.operation !== auditOpFilter) return false;
    return true;
  });
  const hasAuditFilters = auditHostFilter !== "all" || auditChannelFilter !== "all" || auditOpFilter !== "all";

  const runInspector = async (queryText: string) => {
    setSimBusy(true);
    try {
      const res = await callServer("memloom_app_inspector", {
        project: props.spaceFilter || undefined,
        query: queryText,
        charBudget: simBudget,
      });
      setSimPromptMd(String((res.view as Record<string, unknown> | undefined)?.renderedMarkdown || ""));
      setSimHits((res.searchHits as SearchHitItem[]) || []);
    } catch (err) {
      props.onToast(String(err), true);
    } finally {
      setSimBusy(false);
    }
  };

  useEffect(() => {
    if (props.initialSimQuery) {
      setSimQuery(props.initialSimQuery);
      setSubTab("projection");
      void runInspector(props.initialSimQuery);
    }
  }, [props.initialSimQuery]);

  return (
    <div class="view-shell">
      <div class="view-header">
        <div class="page-head">
          <div>
            <h1>{t("inspectorTitle")}</h1>
          </div>
        </div>

        <div class="sub-tabs" style={{ marginBottom: 0 }}>
          <button type="button" class={`sub-tab ${subTab === "projection" ? "active" : ""}`} onClick={() => setSubTab("projection")}>
            {t("subTabProjection")}
          </button>
          <button type="button" class={`sub-tab ${subTab === "feed" ? "active" : ""}`} onClick={() => setSubTab("feed")}>
            {t("subTabTurnFeed")} ({d.turnAudit?.length ?? 0})
          </button>
          <button type="button" class={`sub-tab ${subTab === "inbox" ? "active" : ""}`} onClick={() => setSubTab("inbox")}>
            {t("subTabGateInbox")} ({d.inbox.length})
          </button>
          <button type="button" class={`sub-tab ${subTab === "history" ? "active" : ""}`} onClick={() => setSubTab("history")}>
            {t("subTabOriginalHistory")}
          </button>
        </div>
      </div>

      <div class="view-scroll">
        {subTab === "projection" && (
          <div>
            <div class="panel">
              <div class="row" style={{ gap: "8px", flexWrap: "wrap" }}>
                <div class="search-box" style={{ minWidth: "220px" }}>
                  <span class="search-box-ico"><Icon name="search" size={14} /></span>
                  <input
                    class="input"
                    data-view-search
                    value={simQuery}
                    placeholder={t("simQueryPlaceholder")}
                    onInput={(e) => setSimQuery((e.currentTarget as HTMLInputElement).value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        void runInspector(simQuery);
                      }
                    }}
                  />
                  {simQuery && (
                    <button type="button" class="search-box-clear" title={t("btnClear")} onClick={() => setSimQuery("")}>
                      <Icon name="x" size={12} />
                    </button>
                  )}
                </div>
                <div class="row" style={{ gap: "6px" }}>
                  <span class="mono">{t("lblCharBudget")}</span>
                  <input
                    type="number"
                    class="input num"
                    style={{ width: "94px" }}
                    value={simBudget}
                    onInput={(e) => setSimBudget(Number((e.currentTarget as HTMLInputElement).value) || 6500)}
                  />
                </div>
                <button
                  type="button"
                  class={`btn btn-primary ${simBusy ? "is-loading" : ""}`}
                  disabled={simBusy}
                  onClick={() => void runInspector(simQuery)}
                >
                  <Icon name="radar" size={14} />
                  <span>{t("btnRunSim")}</span>
                </button>
              </div>
              {distillBlocked.length > 0 && (
                <div class="noise-reason-box">
                  <div class="row" style={{ justifyContent: "space-between", gap: "8px" }}>
                    <strong style={{ fontSize: "12px", color: "var(--warn)" }}>
                      {t("distillBlockedNotice", { count: distillBlocked.length })}
                    </strong>
                    <button
                      type="button"
                      class="btn btn-sm"
                      onClick={() => setDistillBlocked([])}
                    >
                      <Icon name="x" size={11} />
                    </button>
                  </div>
                  {distillBlocked.map((b, idx) => (
                    <div key={`db-${idx}`} class="noise-sample-item">
                      <span class="chip chip-warn">{tEnum(t, "noiseReason_", b.reason)}</span>
                      <span class="mono" style={{ wordBreak: "break-all" }}>{b.text}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div class="grid-2">
              <div class="panel">
                <div class="panel-head">
                  <h3 class="panel-title">{t("compiledPromptHeader")}</h3>
                  <div class="row">
                    <span class="mono num">{simPromptMd.length} / {simBudget} {t("charsUnit")}</span>
                    <button
                      type="button"
                      class="btn btn-sm"
                      onClick={async () => {
                        try {
                          await copyToClipboard(simPromptMd);
                          props.onToast(t("copied"));
                        } catch (err) {
                          props.onToast(String(err), true);
                        }
                      }}
                    >
                      <Icon name="copy" size={12} />
                      <span>{t("btnCopy")}</span>
                    </button>
                  </div>
                </div>
                <pre class="prompt-box">{simPromptMd || t("emptyProjection")}</pre>
              </div>

              <div class="panel">
                <div class="panel-head">
                  <h3 class="panel-title">{t("recallBreakdownHeader")}</h3>
                  <span class="chip chip-indigo">{curPolicy === "strict-v1" ? "strict-v1" : "relaxed"}</span>
                </div>
                {simHits.length === 0 ? (
                  <div class="empty-box">{t("simEmptyHint")}</div>
                ) : (
                  <div class="list-group">
                    {simHits.map((h) => {
                      const bd = h.scoreBreakdown ?? { lexical: 0, vector: 0, graph: 0, vitality: 0 };
                      return (
                        <div key={h.id} class="list-row">
                          <div class="row" style={{ justifyContent: "space-between" }}>
                            <strong style={{ fontSize: "13px" }}>{h.title}</strong>
                            <span class="chip chip-brand num">{t("scoreLabel", { score: h.score.toFixed(3) })}</span>
                          </div>
                          <div class="mono" style={{ marginTop: "3px" }}>{h.kind} · {h.spaceId || h.project || "personal"}</div>
                          <div class="score-grid">
                            <div class="score-bar"><span>{t("scoreLex")} {bd.lexical.toFixed(2)}</span><div class="meter-track"><div class="meter-fill" style={{ width: `${Math.min(100, bd.lexical * 100)}%` }} /></div></div>
                            <div class="score-bar"><span>{t("scoreVec")} {bd.vector.toFixed(2)}</span><div class="meter-track"><div class="meter-fill" style={{ width: `${Math.min(100, bd.vector * 100)}%` }} /></div></div>
                            <div class="score-bar"><span>{t("scoreGraph")} {bd.graph.toFixed(2)}</span><div class="meter-track"><div class="meter-fill" style={{ width: `${Math.min(100, bd.graph * 100)}%` }} /></div></div>
                            <div class="score-bar"><span>{t("scoreVit")} {bd.vitality.toFixed(2)}</span><div class="meter-track"><div class="meter-fill" style={{ width: `${Math.min(100, bd.vitality * 100)}%` }} /></div></div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {subTab === "feed" && (
          <div class="stack">
            {d.doctor.length > 0 && (() => {
              const hostMap = new Map(
                (d.auditStats?.byHost ?? []).map((h) => [String(h.sourceAgent || "").toLowerCase(), h]),
              );
              const connectedDocs = d.doctor.filter((doc) => Boolean(doc.connected));
              const activeCount = connectedDocs.filter((doc) => {
                const id = String(doc.agentId || "").toLowerCase();
                const calls = typeof doc.totalCalls === "number" ? doc.totalCalls : (hostMap.get(id)?.totalCalls ?? 0);
                return calls > 0;
              }).length;
              const repairCount = connectedDocs.filter(
                (doc) => Array.isArray(doc.issues) && (doc.issues as unknown[]).length > 0,
              ).length;
              return (
                <div class="coverage-banner">
                  <strong style={{ fontSize: "12.5px" }}>
                    {t("auditCoverageSummary", {
                      active: activeCount,
                      connected: connectedDocs.length,
                      repair: repairCount,
                    })}
                  </strong>
                  <div class="row" style={{ gap: "5px", flexWrap: "wrap" }}>
                    {connectedDocs.map((doc) => {
                      const id = String(doc.agentId || "");
                      const calls = typeof doc.totalCalls === "number" ? doc.totalCalls : (hostMap.get(id.toLowerCase())?.totalCalls ?? 0);
                      const hasIssues = Array.isArray(doc.issues) && (doc.issues as unknown[]).length > 0;
                      return (
                        <button
                          key={id}
                          type="button"
                          class={`chip ${hasIssues ? "chip-danger" : calls > 0 ? "chip-ok" : "chip-warn"}`}
                          style={{ cursor: "pointer" }}
                          onClick={() => setAuditHostFilter(auditHostFilter === id ? "all" : id)}
                        >
                          {id} · {calls}
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })()}
            {d.auditStats && d.auditStats.byHost.length > 0 && (
              <div class="panel">
                <div class="panel-head" style={{ marginBottom: "10px" }}>
                  <h3 class="panel-title">
                    {t("auditHostActivityTitle", {
                      hosts: d.auditStats.uniqueHosts,
                      total: d.auditStats.totalReceipts,
                    })}
                  </h3>
                  <div class="row" style={{ gap: "6px", flexWrap: "wrap" }}>
                    {(d.auditStats.blockedCount ?? 0) > 0 && (
                      <button
                        type="button"
                        class="chip chip-warn num"
                        style={{ cursor: "pointer" }}
                        onClick={() =>
                          setAuditOpFilter(auditOpFilter === "noise_blocked" ? "all" : "noise_blocked")
                        }
                      >
                        {t("auditNoiseBlockedTotal", { count: d.auditStats.blockedCount ?? 0 })}
                      </button>
                    )}
                    {d.auditStats.errorCount > 0 && (
                      <span class="chip chip-danger num">{t("auditErrorsCount", { count: d.auditStats.errorCount })}</span>
                    )}
                  </div>
                </div>
                <div class="row" style={{ gap: "8px", flexWrap: "wrap" }}>
                  {d.auditStats.byHost.map((host) => {
                    const active = auditHostFilter === host.sourceAgent;
                    return (
                      <button
                        key={host.sourceAgent}
                        type="button"
                        class={`btn btn-sm ${active ? "btn-primary" : ""}`}
                        style={{
                          display: "flex",
                          flexDirection: "column",
                          alignItems: "flex-start",
                          gap: "3px",
                          padding: "8px 10px",
                          height: "auto",
                          textAlign: "left",
                        }}
                        onClick={() => setAuditHostFilter(active ? "all" : host.sourceAgent)}
                      >
                        <div class="row" style={{ gap: "6px" }}>
                          <strong>{host.sourceAgent}</strong>
                          <span class="chip chip-brand num">{t("auditCallsCount", { count: host.totalCalls })}</span>
                          {host.errorCalls > 0 && (
                            <span class="chip chip-danger num">{t("auditErrorsCount", { count: host.errorCalls })}</span>
                          )}
                        </div>
                        <div class="mono num" style={{ fontSize: "11px", opacity: 0.85 }}>
                          {t("auditReadWrite", { reads: host.readCalls, writes: host.writeCalls })} · {host.channels.join(", ")}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <div class="panel">
              <div class="panel-head" style={{ marginBottom: "10px", gap: "8px", flexWrap: "wrap" }}>
                <div class="row" style={{ gap: "8px" }}>
                  <h3 class="panel-title">{t("turnFeedTitle", { count: filteredAudit.length })}</h3>
                  <button
                    type="button"
                    data-diag-toggle
                    class={`btn btn-sm ${diagBusy ? "is-loading" : diagOpen ? "btn-soft" : ""}`}
                    onClick={() => void toggleDiagnostics()}
                  >
                    <span>{t("btnDiagnosticsLog")}</span>
                  </button>
                </div>
                {auditList.length > 0 && (
                  <div class="row" style={{ gap: "6px", flexWrap: "wrap" }}>
                    <select
                      class="input"
                      style={{ width: "auto", padding: "4px 8px", fontSize: "12px" }}
                      value={auditHostFilter}
                      onChange={(e) => setAuditHostFilter((e.currentTarget as HTMLSelectElement).value)}
                    >
                      <option value="all">{t("auditAllHosts")}</option>
                      {auditHosts.map((h) => (
                        <option key={h} value={h}>{h}</option>
                      ))}
                    </select>
                    <select
                      class="input"
                      style={{ width: "auto", padding: "4px 8px", fontSize: "12px" }}
                      value={auditChannelFilter}
                      onChange={(e) => setAuditChannelFilter((e.currentTarget as HTMLSelectElement).value)}
                    >
                      <option value="all">{t("auditAllChannels")}</option>
                      {auditChannels.map((ch) => (
                        <option key={ch} value={ch}>{ch}</option>
                      ))}
                    </select>
                    <select
                      class="input"
                      style={{ width: "auto", padding: "4px 8px", fontSize: "12px" }}
                      value={auditOpFilter}
                      onChange={(e) => setAuditOpFilter((e.currentTarget as HTMLSelectElement).value)}
                    >
                      <option value="all">{t("auditAllOps")}</option>
                      {auditOps.map((op) => (
                        <option key={op} value={op}>{op}</option>
                      ))}
                    </select>
                    {hasAuditFilters && (
                      <button
                        type="button"
                        class="btn btn-sm"
                        onClick={() => {
                          setAuditHostFilter("all");
                          setAuditChannelFilter("all");
                          setAuditOpFilter("all");
                        }}
                      >
                        {t("auditResetFilter")}
                      </button>
                    )}
                  </div>
                )}
              </div>

              {diagOpen && (
                <div class="inset-box" style={{ marginBottom: "12px" }}>
                  <div class="row" style={{ justifyContent: "space-between", marginBottom: "6px" }}>
                    <strong style={{ fontSize: "12px" }}>{t("diagnosticsLogTitle", { count: diagEntries.length })}</strong>
                    <button type="button" class="btn btn-sm" onClick={() => setDiagOpen(false)}>
                      <Icon name="x" size={11} />
                    </button>
                  </div>
                  {diagEntries.length === 0 ? (
                    <div class="mono" style={{ fontSize: "11.5px", color: "var(--ink-3)" }}>{t("diagnosticsLogEmpty")}</div>
                  ) : (
                    <div class="list-group">
                      {diagEntries.map((de, idx) => (
                        <div key={`${de.ts}-${idx}`} class="list-row" style={{ padding: "6px 8px" }}>
                          <div class="row" style={{ justifyContent: "space-between", gap: "8px", flexWrap: "wrap" }}>
                            <div class="row" style={{ gap: "6px" }}>
                              <span class={`chip ${de.level === "error" ? "chip-danger" : de.level === "warn" ? "chip-warn" : "chip-brand"}`}>{de.level}</span>
                              <span class="mono" style={{ fontSize: "11px" }}>{de.module}</span>
                              <span style={{ fontSize: "12px" }}>{de.message}</span>
                            </div>
                            <span class="mono num" style={{ fontSize: "11px", color: "var(--ink-3)" }}>{fmtDate(de.ts)}</span>
                          </div>
                          {de.detail && (
                            <div class="mono" style={{ fontSize: "11px", color: "var(--ink-3)", marginTop: "3px", wordBreak: "break-all" }}>{de.detail}</div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {auditList.length === 0 ? (
                <div class="empty-box">{t("turnFeedEmpty")}</div>
              ) : filteredAudit.length === 0 ? (
                <div class="empty-box">{t("auditFilteredEmpty")}</div>
              ) : (
                <div class="list-group">
                  {filteredAudit.map((ev) => (
                    <div key={ev.id} class="list-row">
                      <div class="row" style={{ justifyContent: "space-between", gap: "8px", flexWrap: "wrap" }}>
                        <div class="row" style={{ gap: "6px", flexWrap: "wrap" }}>
                          <span class={`chip ${ev.ok === false ? "chip-danger" : ev.operation === "noise_blocked" ? "chip-warn" : "chip-brand"}`}>{ev.operation}</span>
                          {ev.ok === false && <span class="chip chip-danger">{t("auditErrorBadge")}</span>}
                          {ev.channel && <span class="chip chip-indigo">{ev.channel}</span>}
                          {ev.toolName && <span class="mono" style={{ fontSize: "11px" }}>{ev.toolName}</span>}
                          <span class="chip">{ev.targetSpace}</span>
                          {ev.tier && <span class={`tier-pill ${ev.tier}`}>{ev.tier}</span>}
                          {ev.hitCount ? <span class="chip chip-indigo num">{t("badgeHits", { count: ev.hitCount })}</span> : null}
                          {ev.spilledCount ? <span class="chip chip-warn num">{t("badgeSpilled", { count: ev.spilledCount })}</span> : null}
                          {ev.blockedCount ? <span class="chip chip-warn num">{t("badgeNoiseBlocked", { count: ev.blockedCount })}</span> : null}
                          {ev.redactedCount ? <span class="chip chip-danger num">{t("badgeRedacted", { count: ev.redactedCount })}</span> : null}
                        </div>
                        <span class="mono num">
                          {typeof ev.durationMs === "number" ? `${ev.durationMs}ms · ` : ""}
                          {fmtDate(ev.timestamp)} · {ev.sourceAgent}
                        </span>
                      </div>
                      <div style={{ fontSize: "12.5px", color: "var(--ink-2)", marginTop: "5px" }}>{ev.summary}</div>
                      {ev.operation === "noise_blocked" && ev.blockedReason && (
                        <div class="row" style={{ gap: "4px", flexWrap: "wrap", marginTop: "5px" }}>
                          {ev.blockedReason.split(",").map((r) => {
                            const key = r.trim();
                            if (!key) return null;
                            return (
                              <span key={key} class="chip chip-warn">
                                {tEnum(t, "noiseReason_", key)}
                              </span>
                            );
                          })}
                        </div>
                      )}
                      {Array.isArray(ev.blockedSamples) && ev.blockedSamples.length > 0 && (
                        <div class="noise-reason-box">
                          {ev.blockedSamples.map((sample, idx) => (
                            <div key={`${ev.id}-s-${idx}`} class="noise-sample-item">
                              <span class="chip chip-warn">{tEnum(t, "noiseReason_", sample.reason)}</span>
                              <span class="mono" style={{ wordBreak: "break-all" }}>{sample.preview}</span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {subTab === "inbox" && (
          <div class="stack">
            <div class="panel">
              <textarea
                class="textarea"
                value={distillText}
                placeholder={t("distillPlaceholder")}
                onInput={(e) => setDistillText((e.currentTarget as HTMLTextAreaElement).value)}
              />
              <div class="row" style={{ justifyContent: "flex-end", marginTop: "8px" }}>
                <button
                  type="button"
                  class={`btn btn-primary ${distillBusy ? "is-loading" : ""}`}
                  disabled={distillBusy || !distillText.trim()}
                  onClick={async () => {
                    setDistillBusy(true);
                    try {
                      const rep = await callServer("memloom_distill", {
                        text: distillText,
                        domain: props.spaceFilter || "personal",
                      });
                      const blocked = Array.isArray(rep.blocked)
                        ? (rep.blocked as Array<{ text: string; reason: string; detail?: string }>)
                        : [];
                      setDistillBlocked(blocked);
                      setDistillText("");
                      if (blocked.length > 0) {
                        props.onToast(
                          t("toastDistilledWithBlocked", {
                            count: String(rep.queuedCount ?? 0),
                            blocked: String(blocked.length),
                          }),
                        );
                      } else {
                        props.onToast(t("toastDistilled", { count: String(rep.queuedCount ?? 0) }));
                      }
                      await props.onRefresh();
                    } catch (err) {
                      props.onToast(String(err), true);
                    } finally {
                      setDistillBusy(false);
                    }
                  }}
                >
                  <Icon name="sparkles" size={14} />
                  <span>{t("btnDistillNow")}</span>
                </button>
              </div>
              {distillBlocked.length > 0 && (
                <div class="noise-reason-box">
                  <div class="row" style={{ justifyContent: "space-between", gap: "8px" }}>
                    <strong style={{ fontSize: "12px", color: "var(--warn)" }}>
                      {t("distillBlockedNotice", { count: distillBlocked.length })}
                    </strong>
                    <button
                      type="button"
                      class="btn btn-sm"
                      onClick={() => setDistillBlocked([])}
                    >
                      <Icon name="x" size={11} />
                    </button>
                  </div>
                  {distillBlocked.map((b, idx) => (
                    <div key={`db-${idx}`} class="noise-sample-item">
                      <span class="chip chip-warn">{tEnum(t, "noiseReason_", b.reason)}</span>
                      <span class="mono" style={{ wordBreak: "break-all" }}>{b.text}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div class="panel">
              {d.inbox.length > 0 && (
                <div class="panel-head" style={{ marginBottom: "10px" }}>
                  <span class="mono">{t("subTabGateInbox")} ({d.inbox.length})</span>
                  <div class="row">
                    <button
                      type="button"
                      class={`btn btn-primary btn-sm ${batchBusy === "accept_all" ? "is-loading" : ""}`}
                      disabled={Boolean(batchBusy)}
                      onClick={async () => {
                        setBatchBusy("accept_all");
                        try {
                          const res = await callServer("memloom_app_inbox_action", {
                            action: "accept_all",
                            ids: d.inbox.map((it) => String(it.id)),
                          });
                          props.onToast(t("toastBatchInboxDone", { count: String(res.processedCount ?? d.inbox.length) }));
                          await props.onRefresh();
                        } catch (err) {
                          props.onToast(String(err), true);
                        } finally {
                          setBatchBusy("");
                        }
                      }}
                    >
                      <Icon name="check" size={12} />
                      <span>{t("btnBatchApprove", { count: d.inbox.length })}</span>
                    </button>
                    <button
                      type="button"
                      class={`btn btn-sm ${batchBusy === "dismiss_all" ? "is-loading" : ""}`}
                      disabled={Boolean(batchBusy)}
                      onClick={async () => {
                        setBatchBusy("dismiss_all");
                        try {
                          const res = await callServer("memloom_app_inbox_action", {
                            action: "dismiss_all",
                            ids: d.inbox.map((it) => String(it.id)),
                          });
                          props.onToast(t("toastBatchInboxDone", { count: String(res.processedCount ?? d.inbox.length) }));
                          await props.onRefresh();
                        } catch (err) {
                          props.onToast(String(err), true);
                        } finally {
                          setBatchBusy("");
                        }
                      }}
                    >
                      <span>{t("btnBatchDismiss")}</span>
                    </button>
                  </div>
                </div>
              )}

              {d.inbox.length === 0 ? (
                <div class="empty-box">{t("inboxEmpty")}</div>
              ) : (
                <div class="list-group">
                  {d.inbox.map((item) => {
                    const isTableNoise = /^\|.*\|/.test(String(item.content || "").trim());
                    return (
                    <div key={String(item.id)} class="list-row">
                      <div class="row" style={{ justifyContent: "space-between" }}>
                        <div class="row" style={{ flexWrap: "wrap" }}>
                          <span class="chip chip-warn">{tEnum(t, "kind_", String(item.kind || "fact"))}</span>
                          <span class="chip">{String(item.domain || "personal")}</span>
                          {isTableNoise && <span class="chip chip-warn">{t("badgeLegacyNoiseHint")}</span>}
                          <span class="mono">{String(item.reason || "")}</span>
                        </div>
                        <div class="row">
                          <button
                            type="button"
                            class="btn btn-primary btn-sm"
                            onClick={async () => {
                              try {
                                await callServer("memloom_app_inbox_action", { id: item.id, action: "accept" });
                                await props.onRefresh();
                              } catch (err) {
                                props.onToast(String(err), true);
                              }
                            }}
                          >
                            <Icon name="check" size={12} />
                            <span>{t("btnAccept")}</span>
                          </button>
                          <button
                            type="button"
                            class="btn btn-sm"
                            onClick={async () => {
                              try {
                                await callServer("memloom_app_inbox_action", { id: item.id, action: "dismiss" });
                                await props.onRefresh();
                              } catch (err) {
                                props.onToast(String(err), true);
                              }
                            }}
                          >
                            {t("btnDismiss")}
                          </button>
                        </div>
                      </div>
                      <div style={{ marginTop: "8px", whiteSpace: "pre-wrap", fontSize: "13px" }}>{String(item.content || "")}</div>
                    </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}
        {subTab === "history" && (
          <OriginalHistoryTab data={d} t={t} onToast={props.onToast} />
        )}
      </div>
    </div>
  );
}
