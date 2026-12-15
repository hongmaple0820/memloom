import { useEffect, useRef, useState } from "preact/hooks";
import { StarGraphController, type StarNode } from "../../graph-canvas.js";
import { callServer, discoverWorkspacePaths, tEnum, type TranslatorFn } from "../api/client.js";
import { Icon } from "../components/Icon.js";
import { Switch } from "../components/Switch.js";
import { fmtBytes, type DashboardPayload } from "../../ui-helpers.js";

export function SpacesView(props: {
  data: DashboardPayload;
  t: TranslatorFn;
  onRefresh: () => Promise<void>;
  onToast: (msg: string, isError?: boolean) => void;
  onInspectSpace: (spaceId: string) => void;
  onJumpEntity: (entityName: string) => void;
  onOpenNoteById: (noteId: string) => void;
}) {
  const { data: d, t } = props;
  const quickRepos = discoverWorkspacePaths(d);

  const [subTab, setSubTab] = useState<"dir" | "entities" | "graph">("dir");
  const [bootstrapPath, setBootstrapPath] = useState(quickRepos[0] || "");
  const [bootstrapping, setBootstrapping] = useState(false);
  const [isolating, setIsolating] = useState(false);
  const [newSpaceOpen, setNewSpaceOpen] = useState(false);
  const [spaceName, setSpaceName] = useState("");
  const [spaceDesc, setSpaceDesc] = useState("");
  const [selectedNode, setSelectedNode] = useState<StarNode | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const graphCtrlRef = useRef<StarGraphController | null>(null);

  useEffect(() => {
    if (subTab !== "graph" || !canvasRef.current) {
      graphCtrlRef.current?.destroy();
      graphCtrlRef.current = null;
      return;
    }
    graphCtrlRef.current?.destroy();
    const ctrl = new StarGraphController(canvasRef.current, d.graph, (node) => {
      if (!node) {
        setSelectedNode(null);
        return;
      }
      setSelectedNode(node);
      if (node.kind === "note") {
        props.onOpenNoteById(node.id.replace(/^doc:/, ""));
      }
    });
    graphCtrlRef.current = ctrl;
    return () => {
      ctrl.destroy();
      graphCtrlRef.current = null;
    };
  }, [subTab, d.graph]);

  return (
    <div class="view-shell">
      <div class="view-header">
        <div class="page-head">
          <div>
            <h1>{t("spacesTitle")}</h1>
            <p>{t("spacesSub")}</p>
          </div>
          <div class="head-actions">
            <button
              type="button"
              class={`btn btn-sm ${isolating ? "is-loading" : ""}`}
              disabled={isolating}
              onClick={async () => {
                setIsolating(true);
                try {
                  const rep = await callServer("memloom_app_space_action", { op: "isolate_legacy" });
                  props.onToast(
                    t("toastLegacyIsolated", {
                      space: String(rep.spaceId || ""),
                      notes: String(rep.notesMoved ?? 0),
                      facts: String(rep.factsMoved ?? 0),
                    }),
                  );
                  await props.onRefresh();
                } catch (err) {
                  props.onToast(String(err), true);
                } finally {
                  setIsolating(false);
                }
              }}
            >
              <Icon name="shield" size={13} />
              <span>{t("btnIsolateLegacy")}</span>
            </button>
            <button type="button" class="btn btn-primary btn-sm" onClick={() => setNewSpaceOpen(true)}>
              <Icon name="plus" size={13} />
              <span>{t("btnNewSpace")}</span>
            </button>
          </div>
        </div>

        <div class="sub-tabs" style={{ marginBottom: 0 }}>
          <button type="button" class={`sub-tab ${subTab === "dir" ? "active" : ""}`} onClick={() => setSubTab("dir")}>
            {t("subSpacesDir")} ({d.spaces.length})
          </button>
          <button type="button" class={`sub-tab ${subTab === "entities" ? "active" : ""}`} onClick={() => setSubTab("entities")}>
            {t("subEntities")} ({d.entities.length})
          </button>
          <button type="button" class={`sub-tab ${subTab === "graph" ? "active" : ""}`} onClick={() => setSubTab("graph")}>
            {t("subStarGraph")}
          </button>
        </div>
      </div>

      <div class="view-scroll">
        <div class="panel">
          <div class="row" style={{ gap: "8px" }}>
            <input
              class="input"
              style={{ flex: 1 }}
              value={bootstrapPath}
              placeholder={t("bootstrapPlaceholder")}
              onInput={(e) => setBootstrapPath((e.currentTarget as HTMLInputElement).value)}
            />
            <button
              type="button"
              class={`btn btn-primary ${bootstrapping ? "is-loading" : ""}`}
              disabled={bootstrapping}
              onClick={async () => {
                setBootstrapping(true);
                try {
                  const rep = await callServer("memloom_app_space_action", {
                    op: "bootstrap",
                    workspacePath: bootstrapPath,
                    force: true,
                  });
                  props.onToast(
                    t("toastBootstrapped", {
                      space: String(rep.spaceId || ""),
                      facts: String(rep.factsCreated ?? 0),
                      notes: String(rep.notesCreated ?? 0),
                    }),
                  );
                  await props.onRefresh();
                } catch (err) {
                  props.onToast(String(err), true);
                } finally {
                  setBootstrapping(false);
                }
              }}
            >
              <Icon name="radar" size={14} />
              <span>{t("btnBootstrapRun")}</span>
            </button>
          </div>

          {quickRepos.length > 0 && (
            <div class="row" style={{ marginTop: "9px", flexWrap: "wrap" }}>
              <span class="mono">{t("quickReposLabel")}</span>
              {quickRepos.map((p) => (
                <button
                  type="button"
                  key={p}
                  class="chip"
                  style={{ border: "1px solid var(--line-1)", cursor: "pointer" }}
                  onClick={() => setBootstrapPath(p)}
                >
                  {p}
                </button>
              ))}
            </div>
          )}
        </div>

        {subTab === "dir" && (
          <div class="domain-grid">
            {d.spaces.map((sp) => (
              <div key={sp.id} class="domain-card" style={{ opacity: sp.recallEnabled ? 1 : 0.74 }}>
                <div class="row" style={{ justifyContent: "space-between" }}>
                  <span class="domain-name">{sp.name}</span>
                  <Switch
                    checked={sp.recallEnabled}
                    label={sp.recallEnabled ? t("recallSwitchOn") : t("recallSwitchOff")}
                    onChange={async () => {
                      try {
                        await callServer("memloom_app_space_action", {
                          op: "toggle_recall",
                          id: sp.id,
                          recallEnabled: !sp.recallEnabled,
                        });
                        await props.onRefresh();
                      } catch (err) {
                        props.onToast(String(err), true);
                      }
                    }}
                  />
                </div>
                <div style={{ fontSize: "12px", color: "var(--ink-2)", minHeight: "34px", lineHeight: 1.5 }}>{sp.description}</div>
                <div class="row">
                  <span class="tier-pill L0 num">L0:{sp.stats.l0Facts}</span>
                  <span class="tier-pill L1 num">L1:{sp.stats.l1Facts}</span>
                  <span class="tier-pill L2 num">L2:{sp.stats.l2Notes + sp.stats.l2Facts}</span>
                  {sp.stats.l3Archived > 0 && <span class="tier-pill L3 num">L3:{sp.stats.l3Archived}</span>}
                  <span class="mono num">{fmtBytes(sp.stats.totalBytes)}</span>
                </div>
                <div class="row" style={{ justifyContent: "space-between", marginTop: "6px" }}>
                  <select
                    class="rail-select compact"
                    style={{ width: "auto" }}
                    value={sp.writePolicy}
                    onChange={async (e) => {
                      try {
                        await callServer("memloom_app_space_action", {
                          op: "set_policy",
                          id: sp.id,
                          writePolicy: (e.currentTarget as HTMLSelectElement).value,
                        });
                        await props.onRefresh();
                      } catch (err) {
                        props.onToast(String(err), true);
                      }
                    }}
                  >
                    <option value="smart_gate">{t("policySmartGate")}</option>
                    <option value="confirm_all">{t("policyConfirmAll")}</option>
                    <option value="auto">{t("policyAuto")}</option>
                    <option value="readonly">{t("policyReadonly")}</option>
                  </select>
                  <button type="button" class="btn btn-soft btn-sm" onClick={() => props.onInspectSpace(sp.id)}>
                    {t("btnInspectSpace")}
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        {subTab === "entities" &&
          (d.entities.length === 0 ? (
            <div class="empty-box">{t("entityEmpty")}</div>
          ) : (
            <div class="domain-grid">
              {d.entities.map((en) => (
                <div key={en.id} class="domain-card clickable" onClick={() => props.onJumpEntity(en.name)}>
                  <div class="row" style={{ justifyContent: "space-between" }}>
                    <span class="domain-name">{en.name}</span>
                    <span class="chip chip-indigo">{tEnum(t, "entity_", en.kind)}</span>
                  </div>
                  <div class="mono num">{en.mentions}× · {en.spaces.join(", ")}</div>
                  <div class="mono num" style={{ color: "var(--ink-3)" }}>L2:{en.noteIds.length} · F:{en.factIds.length}</div>
                </div>
              ))}
            </div>
          ))}

        {subTab === "graph" && (
          <div class="panel">
            <div class="panel-head">
              <div>
                <h3 class="panel-title">{t("subStarGraph")}</h3>
                <div style={{ fontSize: "12px", color: "var(--ink-3)" }}>{t("graphSub")}</div>
              </div>
              <button type="button" class="btn btn-sm" onClick={() => graphCtrlRef.current?.resetView()}>
                {t("btnResetZoom")}
              </button>
            </div>

            <div class="graph-shell">
              <div class="graph-canvas-wrap">
                <canvas id="star-canvas" ref={canvasRef} />
                <div class="graph-legend">
                  <span><span class="legend-dot" style={{ background: "var(--brand)" }} />{t("legendSpace")}</span>
                  <span><span class="legend-dot" style={{ background: "var(--indigo)" }} />{t("legendNote")}</span>
                  <span><span class="legend-dot" style={{ background: "var(--warn)" }} />{t("legendFact")}</span>
                  <span><span class="legend-dot" style={{ background: "var(--ok)" }} />{t("legendTask")}</span>
                </div>
              </div>
              <div class="panel" style={{ marginBottom: 0 }}>
                {selectedNode ? (
                  <div class="stack">
                    <div class="row" style={{ justifyContent: "space-between" }}>
                      <strong>{selectedNode.label}</strong>
                      <span class="chip chip-brand">{selectedNode.kind}</span>
                    </div>
                    {selectedNode.domain && <div class="mono">{selectedNode.domain}</div>}
                  </div>
                ) : (
                  <div class="empty-box">{t("graphSub")}</div>
                )}
              </div>
            </div>
          </div>
        )}
      </div>

      {newSpaceOpen && (
        <div class="overlay" onClick={(e) => { if (e.target === e.currentTarget) setNewSpaceOpen(false); }}>
          <div class="modal-card" role="dialog" aria-modal="true">
            <div class="modal-head">
              <h2>{t("modalNewSpaceTitle")}</h2>
              <button type="button" class="btn btn-sm" onClick={() => setNewSpaceOpen(false)}><Icon name="x" size={14} /></button>
            </div>
            <div class="field"><label>{t("lblSpaceName")}</label><input class="input" value={spaceName} placeholder={t("phSpaceName")} onInput={(e) => setSpaceName((e.currentTarget as HTMLInputElement).value)} /></div>
            <div class="field"><label>{t("lblSpaceDesc")}</label><input class="input" value={spaceDesc} onInput={(e) => setSpaceDesc((e.currentTarget as HTMLInputElement).value)} /></div>
            <div class="modal-foot">
              <button type="button" class="btn" onClick={() => setNewSpaceOpen(false)}>{t("btnCancel")}</button>
              <button
                type="button"
                class="btn btn-primary"
                disabled={!spaceName.trim()}
                onClick={async () => {
                  try {
                    await callServer("memloom_app_space_action", {
                      op: "upsert",
                      name: spaceName.trim(),
                      description: spaceDesc,
                      recallEnabled: true,
                    });
                    setNewSpaceOpen(false);
                    setSpaceName("");
                    setSpaceDesc("");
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
    </div>
  );
}
