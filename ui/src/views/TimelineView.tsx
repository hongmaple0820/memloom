import { useState } from "preact/hooks";
import { callServer, copyToClipboard, tEnum, type TranslatorFn } from "../api/client.js";
import { Icon } from "../components/Icon.js";
import { fmtDate, type DashboardPayload } from "../../ui-helpers.js";

export function TimelineView(props: {
  data: DashboardPayload;
  t: TranslatorFn;
  spaceFilter: string;
  onRefresh: () => Promise<void>;
  onToast: (msg: string, isError?: boolean) => void;
}) {
  const { data: d, t } = props;
  const [newTaskOpen, setNewTaskOpen] = useState(false);
  const [tkTitle, setTkTitle] = useState("");
  const [tkProj, setTkProj] = useState(props.spaceFilter || "memloom");
  const [tkPrio, setTkPrio] = useState("p1");
  const [tkNext, setTkNext] = useState("");

  const [handoffText, setHandoffText] = useState<string | null>(null);
  const [handoffBusy, setHandoffBusy] = useState(false);

  return (
    <div class="view-shell">
      <div class="view-header">
        <div class="page-head">
          <div>
            <h1>{t("timelineTitle")}</h1>
            <p>{t("timelineSub")}</p>
          </div>
          <div class="head-actions">
            <button
              type="button"
              class={`btn btn-soft ${handoffBusy ? "is-loading" : ""}`}
              disabled={handoffBusy}
              onClick={async () => {
                setHandoffBusy(true);
                try {
                  const res = await callServer("memloom_handoff_export", { project: props.spaceFilter || "memloom" });
                  setHandoffText(String(res.text || ""));
                } catch (err) {
                  props.onToast(String(err), true);
                } finally {
                  setHandoffBusy(false);
                }
              }}
            >
              <Icon name="file" size={14} />
              <span>{t("btnExportHandoff")}</span>
            </button>
            <button
              type="button"
              class="btn btn-primary"
              onClick={() => {
                setTkProj(props.spaceFilter || "memloom");
                setNewTaskOpen(true);
              }}
            >
              <Icon name="plus" size={14} />
              <span>{t("btnNewTask")}</span>
            </button>
          </div>
        </div>
      </div>

      <div class="view-scroll">
        <div class="grid-2">
          <div class="panel">
            <h3 class="panel-title" style={{ marginBottom: "10px" }}>{t("tasksSectionTitle", { count: d.tasks.length })}</h3>
            {d.tasks.length === 0 ? (
              <div class="empty-box">{t("tasksEmpty")}</div>
            ) : (
              <div class="list-group">
                {d.tasks.map((tk) => (
                  <div key={String(tk.id)} class="list-row">
                    <div class="row" style={{ justifyContent: "space-between" }}>
                      <strong style={{ fontSize: "13px" }}>{String(tk.title || "")}</strong>
                      <select
                        class="rail-select compact"
                        style={{ width: "auto" }}
                        value={String(tk.status || "todo")}
                        onChange={async (e) => {
                          try {
                            await callServer("memloom_app_task_update", {
                              id: tk.id,
                              status: (e.currentTarget as HTMLSelectElement).value,
                            });
                            await props.onRefresh();
                          } catch (err) {
                            props.onToast(String(err), true);
                          }
                        }}
                      >
                        {["todo", "in_progress", "blocked", "done", "cancelled"].map((st) => (
                          <option key={st} value={st}>{tEnum(t, "task_", st)}</option>
                        ))}
                      </select>
                    </div>
                    <div class="row" style={{ marginTop: "5px" }}>
                      <span class="chip chip-brand num">{String(tk.priority || "p1").toUpperCase()}</span>
                      <span class="chip">{String(tk.project || "personal")}</span>
                    </div>
                    {tk.nextStep && (
                      <div style={{ fontSize: "12px", color: "var(--ink-2)", marginTop: "6px" }}>
                        <span class="mono">{t("lblNextStep")}:</span> {String(tk.nextStep)}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          <div class="panel">
            <h3 class="panel-title" style={{ marginBottom: "10px" }}>{t("timelineSectionTitle", { count: d.timeline.length })}</h3>
            {d.timeline.length === 0 ? (
              <div class="empty-box">{t("timelineEmpty")}</div>
            ) : (
              <div class="tl-list">
                {d.timeline.slice(0, 35).map((item, idx) => (
                  <div key={`${String(item.id || idx)}-${idx}`} class="tl-item">
                    <span class={`tl-dot ${String(item.kind || "fact")}`} />
                    <div class="row" style={{ justifyContent: "space-between" }}>
                      <strong style={{ fontSize: "13px" }}>{String(item.title || "")}</strong>
                      <span class="mono num">{fmtDate(String(item.timestamp || ""))}</span>
                    </div>
                    <div class="row" style={{ margin: "4px 0" }}>
                      <span class="chip">{tEnum(t, "tl_", String(item.kind || "fact"))}</span>
                      <span class="chip">{String(item.domain || "personal")}</span>
                      <span class="mono">{String(item.sourceAgent || "")}</span>
                    </div>
                    <div style={{ fontSize: "12px", color: "var(--ink-2)", lineHeight: 1.5 }}>
                      {String(item.summary || "").slice(0, 200)}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {newTaskOpen && (
        <div class="overlay" onClick={(e) => { if (e.target === e.currentTarget) setNewTaskOpen(false); }}>
          <div class="modal-card" role="dialog" aria-modal="true">
            <div class="modal-head">
              <h2>{t("btnNewTask")}</h2>
              <button type="button" class="btn btn-sm" onClick={() => setNewTaskOpen(false)}><Icon name="x" size={14} /></button>
            </div>
            <div class="field"><label>{t("lblTitleTask")}</label><input class="input" value={tkTitle} onInput={(e) => setTkTitle((e.currentTarget as HTMLInputElement).value)} /></div>
            <div class="grid-2">
              <div class="field"><label>{t("lblSpaceProject")}</label><input class="input" value={tkProj} onInput={(e) => setTkProj((e.currentTarget as HTMLInputElement).value)} /></div>
              <div class="field">
                <label>{t("lblPriority")}</label>
                <select class="select" value={tkPrio} onChange={(e) => setTkPrio((e.currentTarget as HTMLSelectElement).value)}>
                  <option value="p1">P1</option>
                  <option value="p0">P0</option>
                  <option value="p2">P2</option>
                </select>
              </div>
            </div>
            <div class="field"><label>{t("lblNextStepField")}</label><input class="input" value={tkNext} onInput={(e) => setTkNext((e.currentTarget as HTMLInputElement).value)} /></div>
            <div class="modal-foot">
              <button type="button" class="btn" onClick={() => setNewTaskOpen(false)}>{t("btnCancel")}</button>
              <button
                type="button"
                class="btn btn-primary"
                disabled={!tkTitle.trim()}
                onClick={async () => {
                  try {
                    await callServer("memloom_task_upsert", {
                      title: tkTitle.trim(),
                      project: tkProj || "personal",
                      priority: tkPrio,
                      status: "in_progress",
                      nextStep: tkNext,
                    });
                    setNewTaskOpen(false);
                    setTkTitle("");
                    setTkNext("");
                    await props.onRefresh();
                  } catch (err) {
                    props.onToast(String(err), true);
                  }
                }}
              >
                {t("btnSave")}
              </button>
            </div>
          </div>
        </div>
      )}

      {handoffText !== null && (
        <div class="overlay" onClick={(e) => { if (e.target === e.currentTarget) setHandoffText(null); }}>
          <div class="modal-card" role="dialog" aria-modal="true">
            <div class="modal-head">
              <h2>{t("modalHandoffTitle")}</h2>
              <div class="row">
                <button
                  type="button"
                  class="btn btn-sm"
                  onClick={async () => {
                    await copyToClipboard(handoffText);
                    props.onToast(t("copied"));
                  }}
                >
                  <Icon name="copy" size={12} />
                  <span>{t("btnCopy")}</span>
                </button>
                <button type="button" class="btn btn-sm" onClick={() => setHandoffText(null)}><Icon name="x" size={14} /></button>
              </div>
            </div>
            <pre class="prompt-box">{handoffText}</pre>
          </div>
        </div>
      )}
    </div>
  );
}
