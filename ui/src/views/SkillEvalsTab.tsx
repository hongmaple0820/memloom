import { useEffect, useState } from "preact/hooks";
import { callServer, type TranslatorFn } from "../api/client.js";
import { ConfirmButton } from "../components/ConfirmButton.js";
import { Icon } from "../components/Icon.js";
import { fmtDate, type DashboardPayload } from "../../ui-helpers.js";

interface EvalCaseData {
  id: string;
  skillSlug: string;
  title: string;
  prompt: string;
  requiresImage?: boolean;
  enabled: boolean;
  checks: Array<{ id: string; description: string; severity: "must" | "should" }>;
}

interface BacktestRunData {
  id: string;
  skillSlug: string;
  baselineScore: number;
  candidateScore: number;
  delta: number;
  passedGate: boolean;
  executedBy: string;
  createdAt: string;
  caseResults: Array<{ caseId: string; title: string; skippedImage?: boolean; candidateScore: number }>;
}

export function SkillEvalsTab(props: {
  data: DashboardPayload;
  initialSlug?: string;
  t: TranslatorFn;
  onToast: (msg: string, isError?: boolean) => void;
}) {
  const { data: d, t } = props;
  const uniqueSlugs = Array.from(new Set(d.skills.map((s) => s.slug)));
  const [slug, setSlug] = useState(props.initialSlug || uniqueSlugs[0] || "");
  const [cases, setCases] = useState<EvalCaseData[]>([]);
  const [runs, setRuns] = useState<BacktestRunData[]>([]);
  const [running, setRunning] = useState(false);

  const [modalOpen, setModalOpen] = useState(false);
  const [cTitle, setCTitle] = useState("");
  const [cPrompt, setCPrompt] = useState("");
  const [cRequiresImg, setCRequiresImg] = useState(false);
  const [cMust, setCMust] = useState("");
  const [cShould, setCShould] = useState("");

  useEffect(() => {
    if (props.initialSlug) setSlug(props.initialSlug);
  }, [props.initialSlug]);

  const loadEvals = async (targetSlug: string) => {
    if (!targetSlug) return;
    try {
      const res = await callServer("memloom_app_skill_action", { op: "eval_list", skillSlug: targetSlug });
      setCases((res.cases as EvalCaseData[]) || []);
      setRuns((res.runs as BacktestRunData[]) || []);
    } catch (err) {
      props.onToast(String(err), true);
    }
  };

  useEffect(() => {
    void loadEvals(slug);
  }, [slug]);

  return (
    <div class="stack">
      <div class="panel">
        <div class="row" style={{ justifyContent: "space-between", flexWrap: "wrap", gap: "8px" }}>
          <div class="row">
            <span class="mono">{t("lblSelectSkillForEvals")}</span>
            <select class="select" style={{ width: "auto" }} value={slug} onChange={(e) => setSlug((e.currentTarget as HTMLSelectElement).value)}>
              {uniqueSlugs.map((sl) => (
                <option key={sl} value={sl}>{sl}</option>
              ))}
            </select>
          </div>
          <div class="row">
            <button type="button" class="btn btn-soft btn-sm" onClick={() => setModalOpen(true)}>
              <Icon name="plus" size={12} />
              <span>{t("btnAddEvalCase")}</span>
            </button>
            <button
              type="button"
              class={`btn btn-primary btn-sm ${running ? "is-loading" : ""}`}
              disabled={running || !slug}
              onClick={async () => {
                setRunning(true);
                try {
                  const res = await callServer("memloom_app_skill_action", { op: "eval_run_skill", skillSlug: slug });
                  const run = res.run as BacktestRunData | undefined;
                  props.onToast(
                    t("toastEvalResult", {
                      base: String(run?.baselineScore ?? 0),
                      cand: String(run?.candidateScore ?? 0),
                      status: run?.passedGate ? "PASS" : "BLOCKED",
                    }),
                  );
                  await loadEvals(slug);
                } catch (err) {
                  props.onToast(String(err), true);
                } finally {
                  setRunning(false);
                }
              }}
            >
              <Icon name="play" size={12} />
              <span>{t("btnRunSkillEvals")}</span>
            </button>
          </div>
        </div>
      </div>

      <div class="grid-2">
        <div class="panel">
          <h3 class="panel-title" style={{ marginBottom: "10px" }}>{t("subTabSkillEvals")} ({cases.length})</h3>
          {cases.length === 0 ? (
            <div class="empty-box">{t("evalsEmpty")}</div>
          ) : (
            <div class="list-group">
              {cases.map((c) => (
                <div key={c.id} class="list-row">
                  <div class="row" style={{ justifyContent: "space-between" }}>
                    <div class="row">
                      <strong>{c.title}</strong>
                      {c.requiresImage && <span class="chip chip-warn">{t("badgeImageSkipped")}</span>}
                    </div>
                    <ConfirmButton
                      label={t("btnDelete")}
                      t={t}
                      onConfirm={async () => {
                        await callServer("memloom_app_skill_action", {
                          op: "eval_delete_case",
                          skillSlug: slug,
                          caseId: c.id,
                        });
                        await loadEvals(slug);
                      }}
                    />
                  </div>
                  <div style={{ fontSize: "12px", color: "var(--ink-2)", marginTop: "4px" }}>{c.prompt}</div>
                  <div class="row" style={{ marginTop: "6px", flexWrap: "wrap" }}>
                    {c.checks.map((chk) => (
                      <span key={chk.id} class={`chip ${chk.severity === "must" ? "chip-danger" : ""}`}>
                        [{chk.severity}] {chk.description}
                      </span>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div class="panel">
          <h3 class="panel-title" style={{ marginBottom: "10px" }}>{t("evalRunsTitle", { count: runs.length })}</h3>
          {runs.length === 0 ? (
            <div class="empty-box">{t("noResults")}</div>
          ) : (
            <div class="list-group">
              {runs.map((r) => (
                <div key={r.id} class="list-row">
                  <div class="row" style={{ justifyContent: "space-between" }}>
                    <span class={`chip ${r.passedGate ? "chip-ok" : "chip-danger"} num`}>
                      {r.passedGate ? t("evalPass", { base: r.baselineScore, cand: r.candidateScore }) : t("evalBlocked", { base: r.baselineScore, cand: r.candidateScore })}
                    </span>
                    <span class="mono num">{r.executedBy} · {fmtDate(r.createdAt)}</span>
                  </div>
                  <div class="row" style={{ marginTop: "6px", flexWrap: "wrap" }}>
                    {r.caseResults.map((cr) => (
                      <span key={cr.caseId} class="chip mono num">
                        {cr.title}: {cr.skippedImage ? t("badgeImageSkipped") : `${cr.candidateScore}%`}
                      </span>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {modalOpen && (
        <div class="overlay" onClick={(e) => { if (e.target === e.currentTarget) setModalOpen(false); }}>
          <div class="modal-card" role="dialog" aria-modal="true">
            <div class="modal-head">
              <h2>{t("btnAddEvalCase")}</h2>
              <button type="button" class="btn btn-sm" onClick={() => setModalOpen(false)}><Icon name="x" size={14} /></button>
            </div>
            <div class="field"><label>{t("lblTitle")}</label><input class="input" value={cTitle} onInput={(e) => setCTitle((e.currentTarget as HTMLInputElement).value)} /></div>
            <div class="field"><label>{t("lblEvalPrompt")}</label><textarea class="textarea" value={cPrompt} onInput={(e) => setCPrompt((e.currentTarget as HTMLTextAreaElement).value)} /></div>
            <label class="check-row"><input type="checkbox" checked={cRequiresImg} onChange={(e) => setCRequiresImg((e.currentTarget as HTMLInputElement).checked)} /> <span>{t("lblRequiresImage")}</span></label>
            <div class="field"><label>{t("evalMustChecks")}</label><textarea class="textarea" value={cMust} onInput={(e) => setCMust((e.currentTarget as HTMLTextAreaElement).value)} /></div>
            <div class="field"><label>{t("evalShouldChecks")}</label><textarea class="textarea" value={cShould} onInput={(e) => setCShould((e.currentTarget as HTMLTextAreaElement).value)} /></div>
            <div class="modal-foot">
              <button type="button" class="btn" onClick={() => setModalOpen(false)}>{t("btnCancel")}</button>
              <button
                type="button"
                class="btn btn-primary"
                onClick={async () => {
                  const checks = [
                    ...cMust.split(/\r?\n/).map((s) => s.trim()).filter(Boolean).map((description) => ({ description, severity: "must" })),
                    ...cShould.split(/\r?\n/).map((s) => s.trim()).filter(Boolean).map((description) => ({ description, severity: "should" })),
                  ];
                  await callServer("memloom_app_skill_action", {
                    op: "eval_upsert_case",
                    skillSlug: slug,
                    title: cTitle || "Eval case",
                    prompt: cPrompt,
                    requiresImage: cRequiresImg,
                    checks,
                  });
                  setModalOpen(false);
                  setCTitle("");
                  setCPrompt("");
                  setCMust("");
                  setCShould("");
                  props.onToast(t("toastEvalCaseSaved", { slug }));
                  await loadEvals(slug);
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
