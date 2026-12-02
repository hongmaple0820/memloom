import { useEffect, useState } from "preact/hooks";
import { callServer, type TranslatorFn } from "../api/client.js";
import { ConfirmButton } from "../components/ConfirmButton.js";
import { Icon } from "../components/Icon.js";
import { fmtDate, type DashboardPayload } from "../../ui-helpers.js";

interface Trajectory {
  id: string;
  sessionId: string;
  workspace?: string;
  pinned?: boolean;
  score: number;
  steps: Array<{ step: number; kind: string; summary: string }>;
  createdAt: string;
}

export function SkillEvidenceTab(props: {
  data: DashboardPayload;
  t: TranslatorFn;
  onConvertedToEval: (skillSlug: string) => void;
  onRefresh: () => Promise<void>;
  onToast: (msg: string, isError?: boolean) => void;
}) {
  const { t } = props;
  const [trajectories, setTrajectories] = useState<Trajectory[]>([]);
  const [loading, setLoading] = useState(false);
  const [convertTarget, setConvertTarget] = useState<Trajectory | null>(null);
  const [targetSlug, setTargetSlug] = useState(props.data.skills[0]?.slug || "");
  const [caseTitle, setCaseTitle] = useState("");

  const loadTrajectories = async () => {
    setLoading(true);
    try {
      const res = await callServer("memloom_app_skill_action", { op: "evidence_list", limit: 40 });
      setTrajectories((res.trajectories as Trajectory[]) || []);
    } catch (err) {
      props.onToast(String(err), true);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadTrajectories();
  }, [props.data.trajectoriesCount]);

  return (
    <div class="panel">
      <div class="panel-head">
        <h3 class="panel-title">{t("subTabSkillEvidence")} ({trajectories.length})</h3>
        <button type="button" class={`btn btn-sm ${loading ? "is-loading" : ""}`} onClick={() => void loadTrajectories()}>
          <Icon name="refresh" size={13} />
          <span>{t("btnRefresh")}</span>
        </button>
      </div>

      {trajectories.length === 0 ? (
        <div class="empty-box">{loading ? t("loading") : t("evidenceEmpty")}</div>
      ) : (
        <div class="list-group">
          {trajectories.map((tr) => (
            <div key={tr.id} class="list-row">
              <div class="row" style={{ justifyContent: "space-between", flexWrap: "wrap", gap: "8px" }}>
                <div class="row">
                  <strong class="mono">{tr.sessionId}</strong>
                  <span class="chip chip-indigo num">Score: {tr.score}</span>
                  {tr.pinned && <span class="chip chip-warn"><Icon name="pin" size={11} /></span>}
                  {tr.workspace && <span class="chip">{tr.workspace}</span>}
                  <span class="mono num">{fmtDate(tr.createdAt)}</span>
                </div>
                <div class="row">
                  <button
                    type="button"
                    class="btn btn-sm"
                    onClick={async () => {
                      await callServer("memloom_app_skill_action", { op: "evidence_pin", id: tr.id, pinned: !tr.pinned });
                      props.onToast(t("toastEvidencePinned"));
                      await loadTrajectories();
                    }}
                  >
                    <Icon name="pin" size={12} />
                    <span>{tr.pinned ? t("btnUnpinEvidence") : t("btnPinEvidence")}</span>
                  </button>
                  <button
                    type="button"
                    class="btn btn-soft btn-sm"
                    onClick={() => {
                      setConvertTarget(tr);
                      setTargetSlug(props.data.skills[0]?.slug || "workflow-skill");
                      setCaseTitle(`Evidence ${tr.sessionId.slice(0, 14)}`);
                    }}
                  >
                    <Icon name="plus" size={12} />
                    <span>{t("btnToEvalCase")}</span>
                  </button>
                  <ConfirmButton
                    label={t("btnDelete")}
                    t={t}
                    onConfirm={async () => {
                      await callServer("memloom_app_skill_action", { op: "evidence_delete", id: tr.id });
                      props.onToast(t("toastDeleted"));
                      await loadTrajectories();
                      await props.onRefresh();
                    }}
                  />
                </div>
              </div>

              <div class="inset-box" style={{ marginTop: "8px" }}>
                {tr.steps.slice(0, 8).map((st) => (
                  <div key={st.step} style={{ fontSize: "12px", marginBottom: "3px", lineHeight: 1.45 }}>
                    <span class="mono num">#{st.step}</span>{" "}
                    <span class={`chip ${st.kind === "correction" || st.kind === "tool_error" ? "chip-danger" : ""}`}>{st.kind}</span>{" "}
                    <span>{st.summary}</span>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {convertTarget && (
        <div class="overlay" onClick={(e) => { if (e.target === e.currentTarget) setConvertTarget(null); }}>
          <div class="modal-card" role="dialog" aria-modal="true">
            <div class="modal-head">
              <h2>{t("btnToEvalCase")}</h2>
              <button type="button" class="btn btn-sm" onClick={() => setConvertTarget(null)}><Icon name="x" size={14} /></button>
            </div>
            <div class="field">
              <label>{t("lblSkillSlug")}</label>
              <input class="input" value={targetSlug} onInput={(e) => setTargetSlug((e.currentTarget as HTMLInputElement).value)} />
            </div>
            <div class="field">
              <label>{t("lblTitle")}</label>
              <input class="input" value={caseTitle} onInput={(e) => setCaseTitle((e.currentTarget as HTMLInputElement).value)} />
            </div>
            <div class="modal-foot">
              <button type="button" class="btn" onClick={() => setConvertTarget(null)}>{t("btnCancel")}</button>
              <button
                type="button"
                class="btn btn-primary"
                onClick={async () => {
                  const res = await callServer("memloom_app_skill_action", {
                    op: "evidence_to_eval_case",
                    trajectoryId: convertTarget.id,
                    skillSlug: targetSlug,
                    title: caseTitle,
                  });
                  const c = res.evalCase as { skillSlug?: string } | undefined;
                  const finalSlug = c?.skillSlug || targetSlug;
                  setConvertTarget(null);
                  props.onToast(t("toastEvalCaseSaved", { slug: finalSlug }));
                  props.onConvertedToEval(finalSlug);
                }}
              >
                {t("btnSave")}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
