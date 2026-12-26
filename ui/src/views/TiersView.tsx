import { useMemo, useRef, useState } from "preact/hooks";
import { callServer, copyToClipboard, tEnum, type TranslatorFn } from "../api/client.js";
import { ConfirmButton } from "../components/ConfirmButton.js";
import { Drawer } from "../components/Drawer.js";
import { Icon } from "../components/Icon.js";
import { Modal } from "../components/Modal.js";
import { Switch } from "../components/Switch.js";
import {
  fmtBytes,
  fmtDate,
  pct,
  renderLineageHtml,
  type DashboardPayload,
  type FactItem,
  type LineageEntry,
  type MemoryTier,
} from "../../ui-helpers.js";

const PAGE_CHUNK = 40;

export function TiersView(props: {
  data: DashboardPayload;
  t: TranslatorFn;
  spaceFilter: string;
  tierFilter: "resident" | MemoryTier;
  onTierFilterChange: (next: "resident" | MemoryTier) => void;
  newFactOpen: boolean;
  onOpenNewFact: (open: boolean) => void;
  onRefresh: () => Promise<void>;
  onOptimisticPatch?: (updater: (prev: DashboardPayload) => DashboardPayload) => void;
  onToast: (msg: string, isError?: boolean) => void;
  onOpenNoteById?: (noteId: string) => void;
}) {
  const { data: d, t, tierFilter } = props;
  const ts = d.tierStats;
  const l1Cap = props.spaceFilter ? ts.l1BudgetBytes : (ts.l1EffectiveBudgetBytes || ts.l1BudgetBytes);
  const p0 = pct(ts.l0UsedBytes, ts.l0BudgetBytes);
  const p1 = pct(ts.l1UsedBytes, l1Cap);
  const p2 = pct(ts.l2UsedBytes, ts.l2BudgetBytes);
  const l1Title = !props.spaceFilter && (ts.l1ActiveSpaces ?? 1) > 1
    ? `${t("tierL1GlobalHint", { spaces: ts.l1ActiveSpaces ?? 1, cap: fmtBytes(ts.l1BudgetBytes) })}${ts.l1PeakSpaceId ? ` · peak ${ts.l1PeakSpaceId}: ${fmtBytes(ts.l1PeakSpaceBytes ?? 0)}` : ""}`
    : undefined;

  const [query, setQuery] = useState("");
  const [kindFilter, setKindFilter] = useState("all");
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [batchBusy, setBatchBusy] = useState("");
  const [visibleCount, setVisibleCount] = useState(PAGE_CHUNK);
  const [showBackTop, setShowBackTop] = useState(false);
  const [lineageMap, setLineageMap] = useState<Record<string, LineageEntry[]>>({});
  const [supFact, setSupFact] = useState<FactItem | null>(null);
  const [supBody, setSupBody] = useState("");
  const [saving, setSaving] = useState(false);
  const [budgetOpen, setBudgetOpen] = useState(false);

  // New fact modal state
  const [newTier, setNewTier] = useState<"L0" | "L1" | "L2">("L1");
  const [newKind, setNewKind] = useState("decision");
  const [newSpace, setNewSpace] = useState(props.spaceFilter || "personal");
  const [newBody, setNewBody] = useState("");
  const [newPin, setNewPin] = useState(false);

  const scrollRef = useRef<HTMLDivElement | null>(null);

  const filteredFacts = useMemo(() => {
    const q = query.trim().toLowerCase();
    return d.facts.filter((f) => {
      if (tierFilter === "resident") {
        if (f.tier !== "L0" && f.tier !== "L1") return false;
      } else if (f.tier !== tierFilter) {
        return false;
      }
      if (kindFilter !== "all" && f.kind !== kindFilter) {
        return false;
      }
      if (q) {
        const hay = `${f.content} ${f.kind} ${tEnum(t, "kind_", f.kind)} ${f.spaceId || f.domain} ${(f.tags || []).join(" ")} ${(f.anchors || []).join(" ")}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [d.facts, tierFilter, kindFilter, query, t]);

  const visibleFacts = useMemo(() => filteredFacts.slice(0, visibleCount), [filteredFacts, visibleCount]);

  const filteredDocs = useMemo(() => {
    if (tierFilter !== "L2" && tierFilter !== "L3") return [];
    const wantArchived = tierFilter === "L3";
    const q = query.trim().toLowerCase();
    return (d.docs ?? []).filter((doc) => {
      if (wantArchived ? doc.status !== "archived" : doc.status === "archived") return false;
      if (props.spaceFilter && (doc.spaceId || doc.project || "personal") !== props.spaceFilter && (doc.project || "personal") !== "personal") {
        return false;
      }
      if (q) {
        const hay = `${doc.title} ${doc.description} ${doc.spaceId || doc.project || ""} ${(doc.tags || []).join(" ")}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [d.docs, tierFilter, props.spaceFilter, query]);

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const runBatchOp = async (op: "pin" | "unpin" | "tier" | "delete", tier?: MemoryTier) => {
    const ids = Array.from(selectedIds);
    if (!ids.length) return;
    setBatchBusy(op);
    try {
      const res = await callServer("memloom_app_runtime_batch", { ids, op, ...(tier ? { tier } : {}) });
      setSelectedIds(new Set());
      props.onToast(t("toastBatchFactsDone", { count: String(res.processedCount ?? ids.length) }));
      await props.onRefresh();
    } catch (err) {
      props.onToast(String(err), true);
    } finally {
      setBatchBusy("");
    }
  };

  const toggleLineage = async (id: string) => {
    if (lineageMap[id]) {
      const next = { ...lineageMap };
      delete next[id];
      setLineageMap(next);
      return;
    }
    try {
      const res = await callServer("memloom_app_fact_lineage", { id });
      setLineageMap((prev) => ({ ...prev, [id]: (res.lineage as LineageEntry[]) || [] }));
    } catch (err) {
      props.onToast(String(err), true);
    }
  };

  return (
    <div class="view-shell">
      <div class="view-header">
        <div class="page-head">
          <div>
            <h1>{t("tiersTitle")}</h1>
          </div>
          <div class="head-actions">
            <button type="button" class="btn btn-sm" data-tier-budget-btn onClick={() => setBudgetOpen(true)}>
              <Icon name="sliders" size={14} />
              <span>{t("btnTierBudgets")}</span>
            </button>
            <button
              type="button"
              class="btn btn-primary"
              onClick={() => {
                setNewSpace(props.spaceFilter || "personal");
                setNewBody("");
                setNewPin(false);
                props.onOpenNewFact(true);
              }}
            >
              <Icon name="plus" size={14} />
              <span>{t("btnNewMemory")}</span>
            </button>
          </div>
        </div>

        <div class="view-header-row">
          <div class="sub-tabs" style={{ marginBottom: 0 }}>
            {(
              [
                ["resident", "filterAllResident"],
                ["L0", "filterL0"],
                ["L1", "filterL1"],
                ["L2", "filterL2"],
                ["L3", "filterL3"],
              ] as const
            ).map(([val, lbl]) => (
              <button
                type="button"
                key={val}
                class={`sub-tab ${tierFilter === val ? "active" : ""}`}
                onClick={() => {
                  setVisibleCount(PAGE_CHUNK);
                  props.onTierFilterChange(val);
                }}
              >
                {t(lbl)}
              </button>
            ))}
          </div>
          <div class="row" style={{ flexWrap: "wrap", gap: "8px" }}>
            <select
              class="rail-select compact"
              style={{ width: "auto" }}
              aria-label={t("lblKind")}
              value={kindFilter}
              onChange={(e) => {
                setVisibleCount(PAGE_CHUNK);
                setKindFilter((e.currentTarget as HTMLSelectElement).value);
              }}
            >
              <option value="all">{t("allKinds")}</option>
              {["guardrail", "decision", "pitfall", "preference", "fact"].map((k) => (
                <option key={k} value={k}>{tEnum(t, "kind_", k)}</option>
              ))}
            </select>
            <div class="search-box" style={{ maxWidth: "300px" }}>
              <span class="search-box-ico"><Icon name="search" size={13} /></span>
              <input
                class="kn-search"
                data-view-search
                value={query}
                placeholder={t("searchMemPlaceholder")}
                onInput={(e) => {
                  setVisibleCount(PAGE_CHUNK);
                  setQuery((e.currentTarget as HTMLInputElement).value);
                }}
              />
              {query && (
                <button
                  type="button"
                  class="search-box-clear"
                  title={t("btnClear")}
                  onClick={() => setQuery("")}
                >
                  <Icon name="x" size={12} />
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      <div
        ref={scrollRef}
        class="view-scroll"
        onScroll={(e) => {
          setShowBackTop((e.currentTarget as HTMLDivElement).scrollTop > 260);
        }}
      >
        <div class="tier-grid">
          <div class={`tier-card ${tierFilter === "L0" ? "active-tier" : ""}`} onClick={() => props.onTierFilterChange("L0")}>
            <div class="tier-head"><span class="tier-title">{t("tierL0Title")}</span><span class="tier-count">{ts.l0Count}</span></div>
            <div class="tier-desc">{t("tierL0Desc")}</div>
            <div class="meter-track"><div class={`meter-fill ${p0 > 85 ? "warn" : ""}`} style={{ width: `${p0}%` }} /></div>
            <div class="tier-foot">
              <span><Icon name="pin" size={11} /> {ts.l0PinnedCount}</span>
              <span class="num">{fmtBytes(ts.l0UsedBytes)} / {fmtBytes(ts.l0BudgetBytes)}</span>
            </div>
            {ts.l0AllPinnedOverflow && (
              <div style={{ marginTop: "6px", fontSize: "11px", color: "var(--warn)" }}>{t("tierL0AllPinnedWarn")}</div>
            )}
          </div>

          <div class={`tier-card ${tierFilter === "L1" ? "active-tier" : ""}`} title={l1Title} onClick={() => props.onTierFilterChange("L1")}>
            <div class="tier-head"><span class="tier-title">{t("tierL1Title")}</span><span class="tier-count">{ts.l1Count}</span></div>
            <div class="tier-desc">{t("tierL1Desc")}</div>
            <div class="meter-track"><div class={`meter-fill ${p1 > 85 ? "warn" : ""}`} style={{ width: `${p1}%` }} /></div>
            <div class="tier-foot"><span><Icon name="pin" size={11} /> {ts.l1PinnedCount}</span><span class="num">{fmtBytes(ts.l1UsedBytes)} / {fmtBytes(l1Cap)}</span></div>
          </div>

          <div class={`tier-card ${tierFilter === "L2" ? "active-tier" : ""}`} onClick={() => props.onTierFilterChange("L2")}>
            <div class="tier-head"><span class="tier-title">{t("tierL2Title")}</span><span class="tier-count">{ts.l2FactCount + ts.l2NoteCount}</span></div>
            <div class="tier-desc">{t("tierL2Desc")}</div>
            <div class="meter-track"><div class="meter-fill" style={{ width: `${Math.max(2, p2)}%` }} /></div>
            <div class="tier-foot"><span>{t("notesCountLabel", { count: ts.l2NoteCount })}</span><span class="num">{fmtBytes(ts.l2UsedBytes)} / {fmtBytes(ts.l2BudgetBytes)}</span></div>
          </div>

          <div class={`tier-card ${tierFilter === "L3" ? "active-tier" : ""}`} onClick={() => props.onTierFilterChange("L3")}>
            <div class="tier-head"><span class="tier-title">{t("tierL3Title")}</span><span class="tier-count">{ts.l3Count}</span></div>
            <div class="tier-desc">{t("tierL3Desc")}</div>
            <div class="meter-track"><div class="meter-fill" style={{ width: "100%", opacity: 0.24 }} /></div>
            <div class="tier-foot"><span>{t("zeroPromptCost")}</span><span class="num">{fmtBytes(ts.l3Bytes)}</span></div>
          </div>
        </div>

        <div class="panel">
          {selectedIds.size > 0 && (
            <div class="batch-bar">
              <div class="row">
                <strong style={{ fontSize: "12.5px", color: "var(--brand)" }}>
                  {t("batchSelectedCount", { count: selectedIds.size })}
                </strong>
                <button
                  type="button"
                  class="btn btn-sm"
                  onClick={() => setSelectedIds(new Set(visibleFacts.map((x) => x.id)))}
                >
                  {t("btnSelectAll")}
                </button>
                <button type="button" class="btn btn-sm" onClick={() => setSelectedIds(new Set())}>
                  {t("btnClearSelection")}
                </button>
              </div>
              <div class="row" style={{ flexWrap: "wrap" }}>
                <button
                  type="button"
                  class={`btn btn-sm ${batchBusy === "pin" ? "is-loading" : ""}`}
                  disabled={Boolean(batchBusy)}
                  onClick={() => void runBatchOp("pin")}
                >
                  <Icon name="pin" size={12} />
                  <span>{t("btnBatchPin")}</span>
                </button>
                <button
                  type="button"
                  class={`btn btn-soft btn-sm ${batchBusy === "tier" ? "is-loading" : ""}`}
                  disabled={Boolean(batchBusy)}
                  onClick={() => void runBatchOp("tier", "L1")}
                >
                  <Icon name="arrowUp" size={12} />
                  <span>{t("btnBatchPromote")}</span>
                </button>
                <button
                  type="button"
                  class="btn btn-sm"
                  disabled={Boolean(batchBusy)}
                  onClick={() => void runBatchOp("tier", "L2")}
                >
                  <Icon name="arrowDown" size={12} />
                  <span>{t("btnBatchDemote")}</span>
                </button>
                <ConfirmButton
                  label={t("btnBatchDelete")}
                  t={t}
                  onConfirm={() => runBatchOp("delete")}
                />
              </div>
            </div>
          )}

          <div class="list-group">
            {filteredFacts.length === 0 && filteredDocs.length === 0 ? (
              <div class="empty-box">{t("emptyTiers")}</div>
            ) : (
              visibleFacts.map((f) => {
                const hits = d.vitality?.[`runtime:${f.id}`] ?? 0;
                const bytes = new TextEncoder().encode(f.content).length;
                const lineage = lineageMap[f.id];
                const nextUp: MemoryTier | null = f.tier === "L3" ? "L1" : f.tier === "L2" ? "L1" : f.tier === "L1" ? "L0" : null;
                const nextDown: MemoryTier | null = f.tier === "L0" ? "L1" : f.tier === "L1" ? "L2" : f.tier === "L2" ? "L3" : null;

                return (
                  <div key={f.id} class="list-row">
                    <div class="row" style={{ justifyContent: "space-between", marginBottom: "6px" }}>
                      <div class="row">
                        <input
                          type="checkbox"
                          aria-label={`Select ${f.id}`}
                          checked={selectedIds.has(f.id)}
                          onChange={() => toggleSelect(f.id)}
                          style={{ cursor: "pointer" }}
                        />
                        <span class={`tier-pill ${f.tier}`}>{f.tier}</span>
                        <span class={`chip ${f.kind === "guardrail" || f.kind === "pitfall" ? "chip-danger" : f.kind === "decision" ? "chip-indigo" : "chip-brand"}`}>
                          {tEnum(t, "kind_", f.kind)}
                        </span>
                        {f.pinned && (
                          <span class="chip chip-warn">
                            <Icon name="pin" size={11} /> <span>{t("btnPinned")}</span>
                          </span>
                        )}
                        <span class="mono" style={{ fontSize: "11px", color: "var(--ink-3)" }}>{f.spaceId || f.domain || "personal"}</span>
                        {hits > 0 && (
                          <span class="mono num" style={{ fontSize: "11px", color: "var(--ok)" }}>
                            {hits}×
                          </span>
                        )}
                      </div>
                      <span class="mono num">{bytes} B · {f.sourceAgent} · {fmtDate(f.updatedAt)}</span>
                    </div>

                    <div style={{ fontSize: "13.2px", lineHeight: 1.62, whiteSpace: "pre-wrap", color: "var(--ink-1)" }}>
                      {f.content}
                    </div>

                    {f.anchors?.length > 0 && (
                      <div class="row" style={{ marginTop: "7px" }}>
                        {f.anchors.map((a) => (
                          <span key={a} class="chip mono">{a}</span>
                        ))}
                      </div>
                    )}

                    <div class="row" style={{ justifyContent: "flex-end", marginTop: "10px", gap: "6px", flexWrap: "wrap" }}>
                      <button
                        type="button"
                        class="btn btn-sm"
                        onClick={async () => {
                          const nextPin = !f.pinned;
                          props.onOptimisticPatch?.((prev) => ({
                            ...prev,
                            facts: prev.facts.map((item) => (item.id === f.id ? { ...item, pinned: nextPin } : item)),
                          }));
                          try {
                            await callServer("memloom_app_runtime_update", { id: f.id, pinned: nextPin });
                            await props.onRefresh();
                          } catch (err) {
                            props.onToast(String(err), true);
                            await props.onRefresh();
                          }
                        }}
                      >
                        <Icon name="pin" size={12} />
                        <span>{f.pinned ? t("btnPinned") : t("btnPin")}</span>
                      </button>

                      {nextUp && (
                        <button
                          type="button"
                          class="btn btn-soft btn-sm"
                          onClick={async () => {
                            props.onOptimisticPatch?.((prev) => ({
                              ...prev,
                              facts: prev.facts.map((item) => (item.id === f.id ? { ...item, tier: nextUp } : item)),
                            }));
                            try {
                              await callServer("memloom_app_runtime_update", { id: f.id, tier: nextUp });
                              await props.onRefresh();
                            } catch (err) {
                              props.onToast(String(err), true);
                              await props.onRefresh();
                            }
                          }}
                        >
                          <Icon name="arrowUp" size={12} />
                          <span>{f.tier === "L3" ? t("btnWake") : t("btnPromote")}</span>
                        </button>
                      )}

                      {!nextUp && nextDown && (
                        <button
                          type="button"
                          class="btn btn-sm"
                          onClick={async () => {
                            props.onOptimisticPatch?.((prev) => ({
                              ...prev,
                              facts: prev.facts.map((item) => (item.id === f.id ? { ...item, tier: nextDown } : item)),
                            }));
                            try {
                              await callServer("memloom_app_runtime_update", { id: f.id, tier: nextDown });
                              await props.onRefresh();
                            } catch (err) {
                              props.onToast(String(err), true);
                              await props.onRefresh();
                            }
                          }}
                        >
                          <Icon name="arrowDown" size={12} />
                          <span>{t("btnDemote")}</span>
                        </button>
                      )}

                      <details class="action-more">
                        <summary class="btn btn-sm" aria-label={t("btnMoreActions")}>
                          <span>{t("btnMoreActions")}</span>
                        </summary>
                        <div class="action-more-menu">
                          <button
                            type="button"
                            class="btn btn-sm"
                            onClick={async () => {
                              try {
                                await copyToClipboard(f.content);
                                props.onToast(t("copied"));
                              } catch (err) {
                                props.onToast(String(err), true);
                              }
                            }}
                          >
                            <Icon name="copy" size={12} />
                            <span>{t("btnCopyFact")}</span>
                          </button>

                          {nextUp && nextDown && (
                            <button
                              type="button"
                              class="btn btn-sm"
                              onClick={async () => {
                                props.onOptimisticPatch?.((prev) => ({
                                  ...prev,
                                  facts: prev.facts.map((item) => (item.id === f.id ? { ...item, tier: nextDown } : item)),
                                }));
                                try {
                                  await callServer("memloom_app_runtime_update", { id: f.id, tier: nextDown });
                                  await props.onRefresh();
                                } catch (err) {
                                  props.onToast(String(err), true);
                                  await props.onRefresh();
                                }
                              }}
                            >
                              <Icon name="arrowDown" size={12} />
                              <span>{t("btnDemote")}</span>
                            </button>
                          )}

                          <button
                            type="button"
                            class="btn btn-sm"
                            onClick={() => {
                              setSupFact(f);
                              setSupBody(f.content);
                            }}
                          >
                            <Icon name="sparkles" size={12} />
                            <span>{t("btnSupersede")}</span>
                          </button>

                          <button type="button" class="btn btn-sm" onClick={() => void toggleLineage(f.id)}>
                            <Icon name="gitBranch" size={12} />
                            <span>{t("btnDiff")}</span>
                          </button>

                          <button
                            type="button"
                            class="btn btn-sm"
                            title={t("btnFeedbackDown")}
                            onClick={async () => {
                              try {
                                const res = await callServer("memloom_anti_rot", { op: "feedback", recordKind: "fact", id: f.id });
                                props.onToast(t("toastNegFeedback", { count: String(res.negativeCount ?? 1) }));
                                await props.onRefresh();
                              } catch (err) {
                                props.onToast(String(err), true);
                              }
                            }}
                          >
                            <Icon name="thumbsDown" size={12} />
                            <span>{t("btnFeedbackDown")}</span>
                          </button>

                          <ConfirmButton
                            label={t("btnDelete")}
                            t={t}
                            onConfirm={async () => {
                              try {
                                await callServer("memloom_app_runtime_delete", { id: f.id });
                                props.onToast(t("toastDeleted"));
                                await props.onRefresh();
                              } catch (err) {
                                props.onToast(String(err), true);
                              }
                            }}
                          />
                        </div>
                      </details>
                    </div>

                    {lineage && (
                      <div
                        dangerouslySetInnerHTML={{
                          __html: renderLineageHtml(lineage, t("lineageTitle"), t("lineageVersions", { count: lineage.length })),
                        }}
                      />
                    )}
                  </div>
                );
              })
            )}
          </div>

          {filteredFacts.length > visibleCount && (
            <div class="row" style={{ justifyContent: "center", marginTop: "12px" }}>
              <button
                type="button"
                class="btn btn-soft btn-sm"
                onClick={() => setVisibleCount((c) => c + PAGE_CHUNK)}
              >
                {t("btnLoadMore", { count: filteredFacts.length - visibleCount })}
              </button>
            </div>
          )}

          {filteredDocs.length > 0 && (
            <div style={{ marginTop: filteredFacts.length > 0 ? "18px" : "0" }}>
              <div class="panel-head" style={{ padding: "0 4px", marginBottom: "8px" }}>
                <h3 class="panel-title">
                  {t(tierFilter === "L3" ? "tierArchivedDocsSection" : "tierDocsSection", { count: filteredDocs.length })}
                </h3>
              </div>
              <div class="list-group">
                {filteredDocs.map((doc) => {
                  const isDigest = Boolean(doc.tags?.includes("sleep-digest"));
                  return (
                    <div key={doc.id} class="list-row">
                      <div class="row" style={{ justifyContent: "space-between", marginBottom: "4px", gap: "8px" }}>
                        <div class="row" style={{ minWidth: 0, flexWrap: "wrap" }}>
                          <span class={`tier-pill ${tierFilter}`}>{tierFilter}</span>
                          {isDigest && <span class="chip chip-ok">{t("badgeSleepDigest")}</span>}
                          {doc.status === "archived" && <span class="chip">{t("badgeArchivedDoc")}</span>}
                          <strong style={{ fontSize: "13.2px", color: "var(--ink-1)" }}>{doc.title}</strong>
                        </div>
                        <span class="mono num" style={{ flexShrink: 0 }}>{fmtBytes(doc.sizeBytes)} · {fmtDate(doc.updatedAt)}</span>
                      </div>
                      {doc.description && (
                        <div style={{ fontSize: "12.5px", color: "var(--ink-2)", lineHeight: 1.55 }}>{doc.description}</div>
                      )}
                      <div class="row" style={{ justifyContent: "space-between", marginTop: "8px" }}>
                        <span class="mono" style={{ fontSize: "11px", color: "var(--ink-3)" }}>{doc.spaceId || doc.project || "personal"}</span>
                        {props.onOpenNoteById && (
                          <button type="button" class="btn btn-soft btn-sm" onClick={() => props.onOpenNoteById?.(doc.id)}>
                            <Icon name="book" size={12} />
                            <span>{t("btnOpenNote")}</span>
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {showBackTop && (
          <button
            type="button"
            class="back-top-btn"
            onClick={() => scrollRef.current?.scrollTo({ top: 0, behavior: "smooth" })}
          >
            <Icon name="arrowUp" size={13} />
            <span>{t("btnBackToTop")}</span>
          </button>
        )}
      </div>

      <Modal
        open={props.newFactOpen}
        title={t("modalNewFactTitle")}
        onClose={() => props.onOpenNewFact(false)}
        footer={
          <>
            <button type="button" class="btn" onClick={() => props.onOpenNewFact(false)}>{t("btnCancel")}</button>
            <button
              type="button"
              class={`btn btn-primary ${saving ? "is-loading" : ""}`}
              disabled={!newBody.trim() || saving}
              onClick={async () => {
                setSaving(true);
                try {
                  const res = await callServer("memloom_remember", {
                    content: newBody.trim(),
                    tier: newTier,
                    kind: newKind,
                    spaceId: newSpace || "personal",
                    project: newSpace || "personal",
                    pinned: newPin,
                  });
                  props.onOpenNewFact(false);
                  props.onToast(t("toastMemorySaved", { action: String(res.action || "saved") }));
                  await props.onRefresh();
                } catch (err) {
                  props.onToast(String(err), true);
                } finally {
                  setSaving(false);
                }
              }}
            >
              {t("btnSave")}
            </button>
          </>
        }
      >
        <div class="grid-2">
          <div class="field">
            <label>{t("lblTier")}</label>
            <select class="select" value={newTier} onChange={(e) => setNewTier((e.currentTarget as HTMLSelectElement).value as "L0" | "L1" | "L2")}>
              <option value="L0">{t("optTierL0")}</option>
              <option value="L1">{t("optTierL1")}</option>
              <option value="L2">{t("optTierL2")}</option>
            </select>
          </div>
          <div class="field">
            <label>{t("lblKind")}</label>
            <select class="select" value={newKind} onChange={(e) => setNewKind((e.currentTarget as HTMLSelectElement).value)}>
              {["decision", "guardrail", "pitfall", "preference", "fact"].map((k) => (
                <option key={k} value={k}>{tEnum(t, "kind_", k)}</option>
              ))}
            </select>
          </div>
        </div>
        <div class="field"><label>{t("lblSpace")}</label><input class="input" value={newSpace} onInput={(e) => setNewSpace((e.currentTarget as HTMLInputElement).value)} /></div>
        <div class="field"><label>{t("lblContent")}</label><textarea class="textarea" value={newBody} onInput={(e) => setNewBody((e.currentTarget as HTMLTextAreaElement).value)} /></div>
        <label class="check-row"><input type="checkbox" checked={newPin} onChange={(e) => setNewPin((e.currentTarget as HTMLInputElement).checked)} /> <span>{t("lblPinInTier")}</span></label>
      </Modal>

      <Modal
        open={Boolean(supFact)}
        title={t("modalSupersedeTitle")}
        onClose={() => setSupFact(null)}
        footer={
          <>
            <button type="button" class="btn" onClick={() => setSupFact(null)}>{t("btnCancel")}</button>
            <button
              type="button"
              class={`btn btn-primary ${saving ? "is-loading" : ""}`}
              disabled={!supBody.trim() || saving}
              onClick={async () => {
                if (!supFact) return;
                setSaving(true);
                try {
                  await callServer("memloom_app_fact_supersede", { oldId: supFact.id, newContent: supBody.trim() });
                  setSupFact(null);
                  await props.onRefresh();
                } catch (err) {
                  props.onToast(String(err), true);
                } finally {
                  setSaving(false);
                }
              }}
            >
              {t("btnSave")}
            </button>
          </>
        }
      >
        <div class="field"><label>{t("lblUpdatedContent")}</label><textarea class="textarea" value={supBody} onInput={(e) => setSupBody((e.currentTarget as HTMLTextAreaElement).value)} /></div>
      </Modal>

      <TierBudgetDrawer
        open={budgetOpen}
        data={d}
        t={t}
        onClose={() => setBudgetOpen(false)}
        onSaved={async () => {
          setBudgetOpen(false);
          props.onToast(t("toastBudgetsSaved"));
          await props.onRefresh();
        }}
        onToast={props.onToast}
      />
    </div>
  );
}

function TierBudgetDrawer(props: {
  open: boolean;
  data: DashboardPayload;
  t: TranslatorFn;
  onClose: () => void;
  onSaved: () => Promise<void>;
  onToast: (msg: string, isError?: boolean) => void;
}) {
  const { data, t } = props;
  const tiersCfg = (data.settings?.tiers ?? {}) as { autoSleepConsolidate?: boolean };
  const [l0Kb, setL0Kb] = useState(Math.max(2, Math.round(data.tierStats.l0BudgetBytes / 1024)));
  const [l1Kb, setL1Kb] = useState(Math.max(2, Math.round(data.tierStats.l1BudgetBytes / 1024)));
  const [autoSleep, setAutoSleep] = useState(tiersCfg.autoSleepConsolidate !== false);
  const [saving, setSaving] = useState(false);

  const fmtEst = (kb: number) => {
    const bytes = kb * 1024;
    return t("tierBudgetEstimate", {
      chars: Math.round(bytes / 3),
      tokens: Math.round(bytes / 4),
    });
  };

  return (
    <Drawer
      open={props.open}
      title={t("tierBudgetTitle")}
      trail={[{ label: t("navTiers"), onClick: props.onClose }, { label: t("btnTierBudgets") }]}
      onClose={props.onClose}
    >
      <div class="field">
        <label>{t("lblL0BudgetKb")}</label>
        <input
          type="number"
          class="input num"
          min={2}
          max={128}
          value={l0Kb}
          onInput={(e) => setL0Kb(Math.max(2, Math.min(128, Number((e.currentTarget as HTMLInputElement).value) || 8)))}
        />
        <div class="mono" style={{ fontSize: "11px", color: "var(--ink-3)", marginTop: "4px" }}>{fmtEst(l0Kb)}</div>
      </div>
      <div class="field">
        <label>{t("lblL1BudgetKb")}</label>
        <input
          type="number"
          class="input num"
          min={2}
          max={256}
          value={l1Kb}
          onInput={(e) => setL1Kb(Math.max(2, Math.min(256, Number((e.currentTarget as HTMLInputElement).value) || 16)))}
        />
        <div class="mono" style={{ fontSize: "11px", color: "var(--ink-3)", marginTop: "4px" }}>{fmtEst(l1Kb)}</div>
      </div>
      <div class="row" style={{ justifyContent: "space-between", marginTop: "12px", padding: "10px 0", borderTop: "1px solid var(--line-1)" }}>
        <span style={{ fontSize: "12.5px", color: "var(--ink-1)" }}>{t("lblAutoSleep")}</span>
        <Switch checked={autoSleep} onChange={() => setAutoSleep((v) => !v)} />
      </div>
      <div class="row" style={{ justifyContent: "flex-end", marginTop: "16px", gap: "8px" }}>
        <button type="button" class="btn btn-sm" onClick={props.onClose}>{t("btnCancel")}</button>
        <button
          type="button"
          class={`btn btn-primary btn-sm ${saving ? "is-loading" : ""}`}
          disabled={saving}
          onClick={async () => {
            setSaving(true);
            try {
              await callServer("memloom_app_settings_update", {
                tiers: {
                  l0BudgetBytes: l0Kb * 1024,
                  l1BudgetBytes: l1Kb * 1024,
                  autoSleepConsolidate: autoSleep,
                },
              });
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
    </Drawer>
  );
}
