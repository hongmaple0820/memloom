import { useMemo, useState } from "preact/hooks";
import { callServer, loadSavedDeployTargets, saveDeployTargets, type TranslatorFn } from "../api/client.js";
import { ConfirmButton } from "../components/ConfirmButton.js";
import { Icon } from "../components/Icon.js";
import { Modal } from "../components/Modal.js";
import { Switch } from "../components/Switch.js";
import { VirtualList } from "../components/VirtualList.js";
import { fmtBytes, fmtDate, renderMarkdownSafe, type DashboardPayload, type SkillItem } from "../../ui-helpers.js";
import { SkillEvalsTab } from "./SkillEvalsTab.js";
import { SkillEvidenceTab } from "./SkillEvidenceTab.js";
import { SkillMarketTab } from "./SkillMarketTab.js";

export type SkillsSubTab = "lib" | "evo" | "evidence" | "evals" | "market" | "trash";

export function SkillsView(props: {
  data: DashboardPayload;
  locale: "zh-CN" | "en";
  t: TranslatorFn;
  subTab: SkillsSubTab;
  onSubTabChange: (next: SkillsSubTab) => void;
  selectedSkill: SkillItem | null;
  onSelectSkill: (id: string) => Promise<void>;
  onClearSkill: () => void;
  onRefresh: () => Promise<void>;
  onOptimisticPatch?: (updater: (prev: DashboardPayload) => DashboardPayload) => void;
  onToast: (msg: string, isError?: boolean) => void;
}) {
  const { data: d, t, selectedSkill: cur, subTab, onSubTabChange: setSubTab } = props;
  const [query, setQuery] = useState("");
  const [ecoFilter, setEcoFilter] = useState("all");
  const [deployTargets, setDeployTargets] = useState<Record<string, boolean>>(() => loadSavedDeployTargets());
  const [evalSlug, setEvalSlug] = useState<string | undefined>(undefined);
  const [busyKey, setBusyKey] = useState("");
  const [scrollToIdx, setScrollToIdx] = useState<number | undefined>(undefined);
  const [narrowDetail, setNarrowDetail] = useState(false);

  // Skill editor modal state
  const [editorMode, setEditorMode] = useState<"new" | "edit" | "fork" | null>(null);
  const [skSlug, setSkSlug] = useState("");
  const [skDesc, setSkDesc] = useState("");
  const [skBody, setSkBody] = useState("");

  const updateDeployTarget = (tg: string, checked: boolean) => {
    setDeployTargets((prev) => {
      const next = { ...prev, [tg]: checked };
      saveDeployTargets(next);
      return next;
    });
  };

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return d.skills.filter((sk) => {
      if (ecoFilter !== "all" && sk.ecosystem !== ecoFilter) return false;
      if (q && !`${sk.name} ${sk.slug} ${sk.description} ${sk.ecosystemLabel}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [d.skills, ecoFilter, query]);

  const activeTargetsList = Object.entries(deployTargets)
    .filter(([, v]) => v)
    .map(([k]) => k);

  const openInLibrary = async (slug: string) => {
    setQuery("");
    setEcoFilter("all");
    setSubTab("lib");
    const hitIdx = d.skills.findIndex((s) => s.slug === slug && s.ecosystem === "memloom");
    const fallbackIdx = hitIdx >= 0 ? hitIdx : d.skills.findIndex((s) => s.slug === slug);
    const hit = fallbackIdx >= 0 ? d.skills[fallbackIdx] : undefined;
    if (fallbackIdx >= 0) setScrollToIdx(fallbackIdx);
    setNarrowDetail(true);
    if (hit) {
      await props.onSelectSkill(hit.id);
    } else {
      await props.onSelectSkill(`memloom:${slug}`).catch(() => {});
    }
  };

  return (
    <div class="view-shell">
      <div class="view-header">
        <div class="page-head">
          <div>
            <h1>{t("skillsTitle")}</h1>
            <p>{t("skillsSub")}</p>
          </div>
          <div class="head-actions">
            <button
              type="button"
              class="btn btn-primary"
              onClick={() => {
                setSkSlug("");
                setSkDesc("");
                setSkBody("");
                setEditorMode("new");
              }}
            >
              <Icon name="plus" size={14} />
              <span>{t("btnNewSkill")}</span>
            </button>
          </div>
        </div>

        <div class="sub-tabs" style={{ flexWrap: "wrap", marginBottom: 0 }}>
          <button type="button" class={`sub-tab ${subTab === "lib" ? "active" : ""}`} onClick={() => setSubTab("lib")}>
            {t("subTabSkillLib")} ({d.skills.length})
          </button>
          <button type="button" class={`sub-tab ${subTab === "evo" ? "active" : ""}`} onClick={() => setSubTab("evo")}>
            {t("subTabSkillEvo")} ({d.skillCandidates.length + (d.skillLedger?.drafts?.length ?? 0)})
          </button>
          <button type="button" class={`sub-tab ${subTab === "evidence" ? "active" : ""}`} onClick={() => setSubTab("evidence")}>
            {t("subTabSkillEvidence")} ({d.trajectoriesCount ?? 0})
          </button>
          <button type="button" class={`sub-tab ${subTab === "evals" ? "active" : ""}`} onClick={() => setSubTab("evals")}>
            {t("subTabSkillEvals")}
          </button>
          <button type="button" class={`sub-tab ${subTab === "market" ? "active" : ""}`} onClick={() => setSubTab("market")}>
            {t("subTabSkillMarket")}
          </button>
          <button type="button" class={`sub-tab ${subTab === "trash" ? "active" : ""}`} onClick={() => setSubTab("trash")}>
            {t("subTabSkillTrash")} ({d.skillTrash?.length ?? 0})
          </button>
        </div>
      </div>

      {subTab === "lib" && (
        <div class="view-body-fixed">
          <div class="md-workspace">
            <div class={`kn-sidebar ${narrowDetail ? "narrow-hide" : ""}`}>
              <div class="kn-controls">
                <div class="search-box">
                  <span class="search-box-ico"><Icon name="search" size={13} /></span>
                  <input
                    class="kn-search"
                    data-view-search
                    value={query}
                    placeholder={t("searchSkillPlaceholder")}
                    onInput={(e) => setQuery((e.currentTarget as HTMLInputElement).value)}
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
                <select class="rail-select" value={ecoFilter} onChange={(e) => setEcoFilter((e.currentTarget as HTMLSelectElement).value)}>
                  <option value="all">{t("allEcosystems")} ({d.skills.length})</option>
                  {["memloom", "antigravity", "agents", "codex", "claude", "dsh"].map((eco) => (
                    <option key={eco} value={eco}>{eco} ({d.skills.filter((x) => x.ecosystem === eco).length})</option>
                  ))}
                </select>
              </div>
              <VirtualList
                items={filtered}
                itemHeight={90}
                overscan={6}
                scrollToIndex={scrollToIdx}
                empty={<div class="empty-box" style={{ marginTop: "4px" }}>{t("noResults")}</div>}
                renderItem={(sk) => (
                  <div
                    key={sk.id}
                    class={`kn-item kn-item-fixed ${cur?.id === sk.id ? "selected" : ""}`}
                    onClick={() => {
                      setNarrowDetail(true);
                      void props.onSelectSkill(sk.id);
                    }}
                  >
                    <div class="row" style={{ justifyContent: "space-between", width: "100%" }}>
                      <span class="kn-item-title" style={{ WebkitLineClamp: 1 }}>{sk.name}</span>
                      <Switch
                        checked={sk.enabled}
                        onChange={async () => {
                          const nextEnabled = !sk.enabled;
                          props.onOptimisticPatch?.((prev) => ({
                            ...prev,
                            skills: prev.skills.map((item) => (item.id === sk.id ? { ...item, enabled: nextEnabled } : item)),
                          }));
                          try {
                            await callServer("memloom_app_skill_action", { op: "toggle", id: sk.id, enabled: nextEnabled });
                            await props.onRefresh();
                          } catch (err) {
                            props.onToast(String(err), true);
                            await props.onRefresh();
                          }
                        }}
                      />
                    </div>
                    <div class="row">
                      <span class={`chip ${sk.ecosystem === "memloom" ? "chip-brand" : ""}`}>{sk.ecosystem}</span>
                      <span class={`chip ${sk.isSymlink ? "chip-warn" : "chip-ok"}`}>{sk.isSymlink ? t("badgeSymlink") : t("badgeEditable")}</span>
                      {sk.pendingSuggestions ? (
                        <span class="chip chip-indigo">{t("badgePendingDrafts", { count: sk.pendingSuggestions })}</span>
                      ) : null}
                    </div>
                    <div style={{ fontSize: "11.5px", color: "var(--ink-3)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                      {sk.description}
                    </div>
                  </div>
                )}
              />
            </div>

            <div class={`kn-detail ${!narrowDetail ? "narrow-hide" : ""}`}>
              <div class="row narrow-only-btn" style={{ marginBottom: "10px" }}>
                <button type="button" class="btn btn-sm" onClick={() => setNarrowDetail(false)}>
                  <Icon name="chevronLeft" size={12} />
                  <span>{t("btnBackToList")}</span>
                </button>
              </div>
              {!cur ? (
                <div class="empty-box">{t("skillSelectEmpty")}</div>
              ) : (
                <div>
                  <div class="row" style={{ justifyContent: "space-between", flexWrap: "wrap", gap: "8px" }}>
                    <div>
                      <h2 style={{ margin: 0, fontSize: "18px", letterSpacing: "-0.015em" }}>{cur.name}</h2>
                      <div class="mono" style={{ marginTop: "3px" }}>{cur.ecosystemLabel} · {cur.skillMdPath}</div>
                    </div>
                    <div class="row">
                      {cur.isSymlink ? (
                        <button
                          type="button"
                          class="btn btn-soft btn-sm"
                          onClick={() => {
                            setSkSlug(cur.slug);
                            setSkDesc(cur.description);
                            setSkBody(cur.body || "");
                            setEditorMode("fork");
                          }}
                        >
                          <Icon name="gitBranch" size={12} />
                          <span>{t("btnForkSkill")}</span>
                        </button>
                      ) : (
                        <>
                          <button
                            type="button"
                            class="btn btn-sm"
                            onClick={() => {
                              setSkSlug(cur.slug);
                              setSkDesc(cur.description);
                              setSkBody(cur.body || "");
                              setEditorMode("edit");
                            }}
                          >
                            <Icon name="edit" size={12} />
                            <span>{t("btnEdit")}</span>
                          </button>
                          <ConfirmButton
                            label={t("btnTrash")}
                            t={t}
                            onConfirm={async () => {
                              try {
                                await callServer("memloom_app_skill_action", { op: "trash", id: cur.id });
                                props.onClearSkill();
                                props.onToast(t("toastTrashed"));
                                await props.onRefresh();
                              } catch (err) {
                                props.onToast(String(err), true);
                              }
                            }}
                          />
                        </>
                      )}
                    </div>
                  </div>

                  {cur.isSymlink && (
                    <div class="status-banner" style={{ background: "var(--warn-soft)", color: "var(--warn)", marginTop: "10px", border: "1px solid var(--warn)" }}>
                      {t("bannerSymlinkReadonly")}
                    </div>
                  )}

                  <div class="inset-box" style={{ marginTop: "12px" }}>
                    <div class="row" style={{ justifyContent: "space-between", flexWrap: "wrap", gap: "8px" }}>
                      <div class="row" style={{ flexWrap: "wrap" }}>
                        {(["antigravity", "agents", "codex", "claude", "dsh"] as const).map((tg) => (
                          <label key={tg} class="row" style={{ fontSize: "12px", cursor: "pointer" }}>
                            <input
                              type="checkbox"
                              checked={Boolean(deployTargets[tg])}
                              onChange={(e) => updateDeployTarget(tg, (e.currentTarget as HTMLInputElement).checked)}
                            />
                            <span>{tg}</span>
                          </label>
                        ))}
                      </div>
                      <button
                        type="button"
                        class={`btn btn-primary btn-sm ${busyKey === "deploy" ? "is-loading" : ""}`}
                        onClick={async () => {
                          setBusyKey("deploy");
                          try {
                            const rep = await callServer("memloom_app_skill_action", {
                              op: "deploy",
                              id: cur.id,
                              targets: activeTargetsList,
                            });
                            props.onToast(t("toastDeployed", { count: (rep.deployed as unknown[] | undefined)?.length ?? 0 }));
                            await props.onRefresh();
                          } catch (err) {
                            props.onToast(String(err), true);
                          } finally {
                            setBusyKey("");
                          }
                        }}
                      >
                        <Icon name="boxes" size={12} />
                        <span>{t("btnDeploySkill")}</span>
                      </button>
                    </div>
                  </div>

                  {(() => {
                    const vers = d.skillLedger?.versions?.[cur.slug] ?? [];
                    if (!vers.length) return null;
                    return (
                      <div class="inset-box" style={{ marginTop: "10px" }}>
                        <div class="row" style={{ justifyContent: "space-between", flexWrap: "wrap", gap: "6px" }}>
                          <span class="mono">{t("versionsTitle", { count: vers.length })}</span>
                          <div class="row" style={{ flexWrap: "wrap", gap: "6px" }}>
                            {vers.slice(0, 5).map((v) => (
                              <button
                                type="button"
                                key={v.versionId}
                                class="btn btn-sm"
                                title={`${v.reason} · ${fmtDate(v.createdAt)}`}
                                onClick={async () => {
                                  try {
                                    await callServer("memloom_app_skill_action", { op: "rollback", id: cur.id, versionId: v.versionId });
                                    props.onToast(t("toastRolledBack", { ver: v.versionId }));
                                    await props.onRefresh();
                                    await props.onSelectSkill(cur.id);
                                  } catch (err) {
                                    props.onToast(String(err), true);
                                  }
                                }}
                              >
                                <Icon name="rotateCcw" size={12} />
                                <span>{v.versionId.slice(0, 12)}</span>
                              </button>
                            ))}
                          </div>
                        </div>
                      </div>
                    );
                  })()}

                  <div class="md-body" dangerouslySetInnerHTML={{ __html: renderMarkdownSafe(cur.body || "") }} />
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {subTab === "market" && (
        <div class="view-body-fixed">
          <SkillMarketTab
            data={d}
            locale={props.locale}
            t={t}
            deployTargets={deployTargets}
            onToggleDeployTarget={updateDeployTarget}
            onOpenInLibrary={(slug) => void openInLibrary(slug)}
            onRefresh={props.onRefresh}
            onToast={props.onToast}
          />
        </div>
      )}

      {(subTab === "evo" || subTab === "evidence" || subTab === "evals" || subTab === "trash") && (
        <div class="view-scroll">
          {subTab === "evo" && (
            <div class="stack">
              <div class="panel">
                <h3 class="panel-title">{t("evoHeader")}</h3>
                <p style={{ color: "var(--ink-3)", fontSize: "12.5px", margin: "4px 0 12px" }}>{t("evoSub")}</p>
                <div class="domain-grid">
                  {d.skillCandidates.map((c) => (
                    <div key={c.spaceId} class="domain-card">
                      <div class="row" style={{ justifyContent: "space-between" }}>
                        <span class="domain-name">{c.spaceName}</span>
                        {c.alreadyCrystallized ? <span class="chip chip-ok">{t("evoSynced")}</span> : <span class="chip chip-indigo">{t("evoReady")}</span>}
                      </div>
                      <div class="mono">SKILL: {c.suggestedSlug}</div>
                      <div class="row">
                        <span class="chip chip-danger num">{t("cntGuardrails", { count: c.guardrailCount })}</span>
                        <span class="chip chip-warn num">{t("cntPitfalls", { count: c.pitfallCount })}</span>
                        <span class="chip chip-indigo num">{t("cntDecisions", { count: c.decisionCount })}</span>
                        <span class="chip num">{t("cntNotes", { count: c.noteCount })}</span>
                      </div>
                      <button
                        type="button"
                        class={`btn btn-primary btn-sm ${busyKey === c.spaceId ? "is-loading" : ""}`}
                        style={{ marginTop: "6px" }}
                        onClick={async () => {
                          setBusyKey(c.spaceId);
                          try {
                            const res = await callServer("memloom_app_skill_action", {
                              op: "crystallize",
                              spaceId: c.spaceId,
                              targets: activeTargetsList,
                            });
                            const sk = res.skill as SkillItem | undefined;
                            props.onToast(t("toastCrystallized", { slug: sk?.slug || "" }));
                            setSubTab("lib");
                            await props.onRefresh();
                            if (sk?.id) await props.onSelectSkill(sk.id);
                          } catch (err) {
                            props.onToast(String(err), true);
                          } finally {
                            setBusyKey("");
                          }
                        }}
                      >
                        <Icon name="sparkles" size={12} />
                        <span>{t("btnCrystallize")}</span>
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              <div class="panel">
                <h3 class="panel-title" style={{ marginBottom: "10px" }}>
                  {t("evoDraftsTitle", { drafts: d.skillLedger?.drafts?.length ?? 0, suggestions: d.skillLedger?.suggestions?.length ?? 0 })}
                </h3>
                {(d.skillLedger?.suggestions?.length ?? 0) > 0 && (
                  <div class="list-group" style={{ marginBottom: "12px" }}>
                    {(d.skillLedger?.suggestions ?? [])
                      .filter((sg) => sg.status !== "dismissed")
                      .slice(0, 6)
                      .map((sg) => (
                        <div key={String(sg.id)} class="list-row">
                          <div class="row" style={{ justifyContent: "space-between" }}>
                            <div class="row">
                              <strong>{String(sg.targetSkillSlug)}</strong>
                              <span class="chip chip-indigo">{String(sg.status)}</span>
                            </div>
                            <button
                              type="button"
                              class={`btn btn-soft btn-sm ${busyKey === String(sg.id) ? "is-loading" : ""}`}
                              onClick={async () => {
                                setBusyKey(String(sg.id));
                                try {
                                  const res = await callServer("memloom_skill_evolve", { op: "auto_draft", suggestionId: sg.id });
                                  props.onToast(t("toastAutoDrafted", { engine: res.usedLlm ? "LLM" : t("badgeBuiltin") }));
                                  await props.onRefresh();
                                } catch (err) {
                                  props.onToast(String(err), true);
                                } finally {
                                  setBusyKey("");
                                }
                              }}
                            >
                              <Icon name="sparkles" size={12} />
                              <span>{t("btnAiDraft")}</span>
                            </button>
                          </div>
                          <div style={{ fontSize: "12px", color: "var(--ink-2)", marginTop: "4px" }}>{String(sg.summary || sg.reason || "")}</div>
                        </div>
                      ))}
                  </div>
                )}

                {!(d.skillLedger?.drafts?.length) ? (
                  <div class="empty-box">{t("evoDraftsEmpty")}</div>
                ) : (
                  <div class="list-group">
                    {(d.skillLedger?.drafts ?? []).map((dr) => {
                      const bt = dr.backtest as Record<string, unknown> | undefined;
                      const evalText = bt
                        ? bt.passed
                          ? t("evalPass", { base: String(bt.baselineScore ?? 0), cand: String(bt.candidateScore ?? 0) })
                          : t("evalBlocked", { base: String(bt.baselineScore ?? 0), cand: String(bt.candidateScore ?? 0) })
                        : "";
                      return (
                        <div key={String(dr.id)} class="list-row">
                          <div class="row" style={{ justifyContent: "space-between" }}>
                            <div class="row">
                              <strong>{String(dr.targetSkillSlug)}</strong>
                              <span class="chip">{String(dr.status)}</span>
                              {bt && <span class={`chip ${bt.passed ? "chip-ok" : "chip-danger"} num`}>{evalText}</span>}
                            </div>
                            <div class="row">
                              <button
                                type="button"
                                class="btn btn-sm"
                                onClick={async () => {
                                  try {
                                    const res = await callServer("memloom_skill_evolve", { op: "backtest", draftId: dr.id });
                                    const run = res.run as Record<string, unknown> | undefined;
                                    props.onToast(
                                      t("toastEvalResult", {
                                        base: String(run?.baselineScore ?? 0),
                                        cand: String(run?.candidateScore ?? 0),
                                        status: run?.passedGate ? "PASS" : "BLOCKED",
                                      }),
                                    );
                                    await props.onRefresh();
                                  } catch (err) {
                                    props.onToast(String(err), true);
                                  }
                                }}
                              >
                                {t("btnRunEvalGate")}
                              </button>
                              {dr.status !== "adopted" && (
                                <button
                                  type="button"
                                  class="btn btn-primary btn-sm"
                                  onClick={async () => {
                                    try {
                                      await callServer("memloom_app_skill_action", { op: "adopt_draft", draftId: dr.id, targets: activeTargetsList });
                                      props.onToast(t("toastAdoptedDraft"));
                                      await props.onRefresh();
                                    } catch (err) {
                                      props.onToast(String(err), true);
                                    }
                                  }}
                                >
                                  {t("btnAdoptDeploy")}
                                </button>
                              )}
                            </div>
                          </div>
                          <div style={{ fontSize: "12px", color: "var(--ink-2)", marginTop: "4px" }}>{String(dr.rationale || "")}</div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}

          {subTab === "evidence" && (
            <SkillEvidenceTab
              data={d}
              t={t}
              onConvertedToEval={(slug) => {
                setEvalSlug(slug);
                setSubTab("evals");
              }}
              onRefresh={props.onRefresh}
              onToast={props.onToast}
            />
          )}

          {subTab === "evals" && (
            <SkillEvalsTab data={d} initialSlug={evalSlug} t={t} onToast={props.onToast} />
          )}

          {subTab === "trash" && (
            <div class="panel">
              <h3 class="panel-title" style={{ marginBottom: "10px" }}>{t("trashTitle", { count: d.skillTrash?.length ?? 0 })}</h3>
              {!(d.skillTrash?.length) ? (
                <div class="empty-box">{t("trashEmpty")}</div>
              ) : (
                <div class="list-group">
                  {(d.skillTrash ?? []).map((tr) => (
                    <div key={tr.trashId} class="list-row">
                      <div class="row" style={{ justifyContent: "space-between" }}>
                        <div class="row">
                          <strong>{tr.slug}</strong>
                          <span class="chip">{tr.ecosystem}</span>
                          <span class="mono num">{fmtDate(tr.deletedAt)} · {fmtBytes(tr.sizeBytes)}</span>
                        </div>
                        <button
                          type="button"
                          class="btn btn-primary btn-sm"
                          onClick={async () => {
                            try {
                              await callServer("memloom_app_skill_action", { op: "restore_trash", trashId: tr.trashId });
                              props.onToast(t("toastRestoredTrash"));
                              await props.onRefresh();
                            } catch (err) {
                              props.onToast(String(err), true);
                            }
                          }}
                        >
                          <Icon name="rotateCcw" size={12} />
                          <span>{t("btnRestore")}</span>
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      <Modal
        open={Boolean(editorMode)}
        title={editorMode === "new" ? t("btnNewSkill") : editorMode === "fork" ? t("btnForkSkill") : t("btnEdit")}
        onClose={() => setEditorMode(null)}
        footer={
          <>
            <button type="button" class="btn" onClick={() => setEditorMode(null)}>{t("btnCancel")}</button>
            <button
              type="button"
              class={`btn btn-primary ${busyKey === "save-skill" ? "is-loading" : ""}`}
              disabled={!skSlug.trim() || busyKey === "save-skill"}
              onClick={async () => {
                setBusyKey("save-skill");
                try {
                  const res = await callServer("memloom_app_skill_action", {
                    op: "save",
                    id: editorMode === "edit" && cur ? cur.id : undefined,
                    slug: skSlug.trim(),
                    name: skSlug.trim(),
                    description: skDesc,
                    body: skBody,
                  });
                  setEditorMode(null);
                  await props.onRefresh();
                  const savedSk = res.skill as SkillItem | undefined;
                  if (savedSk?.id) await props.onSelectSkill(savedSk.id);
                } catch (err) {
                  props.onToast(String(err), true);
                } finally {
                  setBusyKey("");
                }
              }}
            >
              {t("btnSave")}
            </button>
          </>
        }
      >
        <div class="field"><label>{t("lblSkillSlug")}</label><input class="input" value={skSlug} onInput={(e) => setSkSlug((e.currentTarget as HTMLInputElement).value)} /></div>
        <div class="field"><label>{t("lblSkillDesc")}</label><input class="input" value={skDesc} onInput={(e) => setSkDesc((e.currentTarget as HTMLInputElement).value)} /></div>
        <div class="field"><label>{t("lblSkillBody")}</label><textarea class="textarea" style={{ minHeight: "200px" }} value={skBody} onInput={(e) => setSkBody((e.currentTarget as HTMLTextAreaElement).value)} /></div>
      </Modal>
    </div>
  );
}
