import { useMemo, useRef, useState } from "preact/hooks";
import { callServer, copyToClipboard, type TranslatorFn } from "../api/client.js";
import { ConfirmButton } from "../components/ConfirmButton.js";
import { Icon } from "../components/Icon.js";
import { Modal } from "../components/Modal.js";
import { VirtualList } from "../components/VirtualList.js";
import { fmtBytes, pct, renderMarkdownSafe, type DashboardPayload, type FullNote } from "../../ui-helpers.js";

export function VaultView(props: {
  data: DashboardPayload;
  t: TranslatorFn;
  spaceFilter: string;
  selectedNote: FullNote | null;
  onSelectNote: (id: string) => Promise<void>;
  onClearNote: () => void;
  onRefresh: () => Promise<void>;
  onToast: (msg: string, isError?: boolean) => void;
}) {
  const { data: d, t, selectedNote: cur } = props;
  const [vaultTab, setVaultTab] = useState<"active" | "archived">("active");
  const [query, setQuery] = useState("");
  const [modalMode, setModalMode] = useState<"new" | "edit" | null>(null);
  const [mTitle, setMTitle] = useState("");
  const [mSpace, setMSpace] = useState(props.spaceFilter || "personal");
  const [mBody, setMBody] = useState("");
  const [saving, setSaving] = useState(false);
  const [narrowDetail, setNarrowDetail] = useState(false);
  const bodyAreaRef = useRef<HTMLTextAreaElement | null>(null);

  const activeNotes = useMemo(() => d.docs.filter((n) => n.status !== "archived"), [d.docs]);
  const archivedNotes = useMemo(() => d.docs.filter((n) => n.status === "archived"), [d.docs]);

  const filtered = useMemo(() => {
    const pool = vaultTab === "active" ? activeNotes : archivedNotes;
    const q = query.trim().toLowerCase();
    return q ? pool.filter((n) => `${n.title} ${n.description} ${(n.tags || []).join(" ")}`.toLowerCase().includes(q)) : pool;
  }, [vaultTab, activeNotes, archivedNotes, query]);

  const previewHtml = useMemo(() => renderMarkdownSafe(mBody), [mBody]);

  const saveNote = async () => {
    if (!mTitle.trim() || !mBody.trim() || saving) return;
    setSaving(true);
    try {
      const saved = await callServer("memloom_save_doc", {
        id: modalMode === "edit" && cur ? cur.id : undefined,
        title: mTitle.trim(),
        project: mSpace || "personal",
        body: mBody,
      });
      setModalMode(null);
      await props.onRefresh();
      if (saved.id) await props.onSelectNote(String(saved.id));
    } catch (err) {
      props.onToast(String(err), true);
    } finally {
      setSaving(false);
    }
  };

  const insertWikilink = (title: string) => {
    if (!title) return;
    const token = `[[${title}]]`;
    const ta = bodyAreaRef.current;
    if (ta && typeof ta.selectionStart === "number") {
      const s = ta.selectionStart;
      const e = ta.selectionEnd ?? s;
      const next = `${mBody.slice(0, s)}${token}${mBody.slice(e)}`;
      setMBody(next);
      window.setTimeout(() => {
        ta.focus();
        ta.setSelectionRange(s + token.length, s + token.length);
      }, 0);
    } else {
      setMBody((prev) => (prev ? `${prev} ${token}` : token));
    }
  };

  return (
    <div class="view-shell">
      <div class="view-header">
        <div class="page-head">
          <div>
            <h1>{t("vaultTitle")}</h1>
            <p>{t("vaultSub")}</p>
          </div>
          <div class="head-actions">
            <button
              type="button"
              class="btn btn-primary"
              onClick={() => {
                setMTitle("");
                setMSpace(props.spaceFilter || "personal");
                setMBody("");
                setModalMode("new");
              }}
            >
              <Icon name="plus" size={14} />
              <span>{t("btnNewNote")}</span>
            </button>
          </div>
        </div>

        <div class="kpi-strip" style={{ marginBottom: 0 }}>
          <div class="kpi-box"><div class="kpi-label">{t("kpiActiveNotes")}</div><div class="kpi-value">{activeNotes.length}</div><div class="kpi-sub">{t("vaultPureIndexBadge")}</div></div>
          <div class="kpi-box"><div class="kpi-label">{t("kpiArchivedNotes")}</div><div class="kpi-value">{archivedNotes.length}</div><div class="kpi-sub">{t("vaultZeroOverhead")}</div></div>
          <div class="kpi-box"><div class="kpi-label">{t("kpiActiveCap")}</div><div class="kpi-value">{pct(d.tierStats.l2UsedBytes, d.tierStats.l2BudgetBytes)}%</div><div class="kpi-sub num">{fmtBytes(d.tierStats.l2UsedBytes)} / {fmtBytes(d.tierStats.l2BudgetBytes)}</div></div>
        </div>
      </div>

      <div class="view-body-fixed">
        <div class="md-workspace">
          <div class={`kn-sidebar ${narrowDetail ? "narrow-hide" : ""}`}>
            <div class="kn-controls">
              <div class="sub-tabs" style={{ marginBottom: 0 }}>
                <button type="button" class={`sub-tab ${vaultTab === "active" ? "active" : ""}`} onClick={() => setVaultTab("active")}>
                  {t("tabVaultActive", { count: activeNotes.length })}
                </button>
                <button type="button" class={`sub-tab ${vaultTab === "archived" ? "active" : ""}`} onClick={() => setVaultTab("archived")}>
                  {t("tabVaultArchived", { count: archivedNotes.length })}
                </button>
              </div>
              <div class="search-box">
                <span class="search-box-ico"><Icon name="search" size={13} /></span>
                <input
                  class="kn-search"
                  data-view-search
                  value={query}
                  placeholder={t("phSearchNotes")}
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
            </div>

            <VirtualList
              items={filtered}
              itemHeight={82}
              overscan={6}
              empty={<div class="empty-box" style={{ marginTop: "4px" }}>{t("noResults")}</div>}
              renderItem={(n) => (
                <div
                  key={n.id}
                  class={`kn-item kn-item-fixed-vault ${cur?.id === n.id ? "selected" : ""}`}
                  onClick={() => {
                    setNarrowDetail(true);
                    void props.onSelectNote(n.id);
                  }}
                >
                  <div class="kn-item-title" style={{ WebkitLineClamp: 1 }}>{n.title}</div>
                  <div class="row">
                    <span class="chip">{n.spaceId || n.domain || "personal"}</span>
                    <span class="mono num">v{n.revision} · {fmtBytes(n.sizeBytes)}</span>
                  </div>
                  <div style={{ fontSize: "11.5px", color: "var(--ink-3)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                    {n.description}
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
              <div class="empty-box">{t("vaultSelectEmpty")}</div>
            ) : (
              <div>
                <div class="row" style={{ justifyContent: "space-between", flexWrap: "wrap", gap: "8px" }}>
                  <h2 style={{ margin: 0, fontSize: "18px", letterSpacing: "-0.015em" }}>{cur.title}</h2>
                  <div class="row" style={{ flexWrap: "wrap" }}>
                    <span class={`tier-pill ${cur.status === "archived" ? "L3" : "L2"}`}>
                      {cur.status === "archived" ? t("badgeL3Cold") : t("badgeL2Active")}
                    </span>
                    <button
                      type="button"
                      class="btn btn-sm"
                      onClick={async () => {
                        try {
                          await copyToClipboard(cur.body);
                          props.onToast(t("copied"));
                        } catch (err) {
                          props.onToast(String(err), true);
                        }
                      }}
                    >
                      <Icon name="copy" size={12} />
                      <span>{t("btnCopy")}</span>
                    </button>
                    <button
                      type="button"
                      class="btn btn-sm"
                      onClick={() => {
                        setMTitle(cur.title);
                        setMSpace(cur.spaceId || "personal");
                        setMBody(cur.body);
                        setModalMode("edit");
                      }}
                    >
                      <Icon name="edit" size={12} />
                      <span>{t("btnEdit")}</span>
                    </button>
                    <button
                      type="button"
                      class="btn btn-sm"
                      onClick={async () => {
                        try {
                          await callServer("memloom_app_doc_status", {
                            id: cur.id,
                            status: cur.status === "archived" ? "active" : "archived",
                          });
                          await props.onRefresh();
                          await props.onSelectNote(cur.id);
                        } catch (err) {
                          props.onToast(String(err), true);
                        }
                      }}
                    >
                      <Icon name="boxes" size={12} />
                      <span>{cur.status === "archived" ? t("btnWakeNote") : t("btnArchiveNote")}</span>
                    </button>
                    <ConfirmButton
                      label={t("btnDelete")}
                      t={t}
                      onConfirm={async () => {
                        try {
                          await callServer("memloom_app_doc_delete", { id: cur.id });
                          props.onClearNote();
                          setNarrowDetail(false);
                          props.onToast(t("toastDeleted"));
                          await props.onRefresh();
                        } catch (err) {
                          props.onToast(String(err), true);
                        }
                      }}
                    />
                  </div>
                </div>

                <div class="meta-strip">
                  <div><div class="meta-cell-label">{t("metaSpace")}</div><div class="meta-cell-val">{cur.spaceId || cur.domain}</div></div>
                  <div><div class="meta-cell-label">{t("metaRev")}</div><div class="meta-cell-val">v{cur.revision}</div></div>
                  <div><div class="meta-cell-label">{t("metaHash")}</div><div class="meta-cell-val">{cur.contentHash}</div></div>
                  <div><div class="meta-cell-label">{t("metaSize")}</div><div class="meta-cell-val">{fmtBytes(cur.sizeBytes)}</div></div>
                </div>

                {cur.sourcePaths?.length > 0 && (
                  <div class="row" style={{ marginTop: "10px", flexWrap: "wrap" }}>
                    <span class="mono">{t("metaAnchors")}:</span>
                    {cur.sourcePaths.map((a) => <span key={a} class="chip mono">{a}</span>)}
                  </div>
                )}

                {cur.backlinks && cur.backlinks.length > 0 && (
                  <div class="row" style={{ marginTop: "8px", flexWrap: "wrap" }}>
                    <span class="mono">{t("metaBacklinks")}:</span>
                    {cur.backlinks.map((b) => (
                      <button type="button" key={b.id} class="chip chip-indigo" onClick={() => void props.onSelectNote(b.id)}>
                        {b.title}
                      </button>
                    ))}
                  </div>
                )}

                <div
                  class="md-body"
                  onClick={(ev) => {
                    const btn = (ev.target as HTMLElement | null)?.closest<HTMLElement>("[data-wikilink]");
                    if (!btn?.dataset.wikilink) return;
                    const targetTitle = btn.dataset.wikilink.toLowerCase();
                    const hit = d.docs.find((x) => x.title.toLowerCase() === targetTitle);
                    if (hit) void props.onSelectNote(hit.id);
                  }}
                  dangerouslySetInnerHTML={{ __html: renderMarkdownSafe(cur.body) }}
                />
              </div>
            )}
          </div>
        </div>
      </div>

      <Modal
        open={Boolean(modalMode)}
        wide
        title={modalMode === "edit" ? t("btnEdit") : t("btnNewNote")}
        onClose={() => setModalMode(null)}
        headerRight={<span class="mono" style={{ fontSize: "11px", color: "var(--ink-3)" }}>{t("hintCtrlSave")}</span>}
        footer={
          <>
            <button type="button" class="btn" onClick={() => setModalMode(null)}>{t("btnCancel")}</button>
            <button
              type="button"
              class={`btn btn-primary ${saving ? "is-loading" : ""}`}
              disabled={!mTitle.trim() || !mBody.trim() || saving}
              onClick={() => void saveNote()}
            >
              {t("btnSave")}
            </button>
          </>
        }
      >
        <div class="grid-2">
          <div class="field"><label>{t("lblTitle")}</label><input class="input" value={mTitle} onInput={(e) => setMTitle((e.currentTarget as HTMLInputElement).value)} /></div>
          <div class="field"><label>{t("lblSpace")}</label><input class="input" value={mSpace} onInput={(e) => setMSpace((e.currentTarget as HTMLInputElement).value)} /></div>
        </div>
        <div class="md-editor-split">
          <div class="md-editor-pane">
            <div class="row" style={{ justifyContent: "space-between", gap: "8px" }}>
              <label style={{ fontSize: "12px", fontWeight: 550, color: "var(--ink-2)" }}>{t("lblMarkdownBody")}</label>
              {d.docs.length > 0 && (
                <select
                  class="rail-select compact"
                  style={{ width: "auto", maxWidth: "200px" }}
                  aria-label={t("btnInsertWikilink")}
                  value=""
                  onChange={(e) => {
                    const val = (e.currentTarget as HTMLSelectElement).value;
                    if (val) insertWikilink(val);
                    (e.currentTarget as HTMLSelectElement).value = "";
                  }}
                >
                  <option value="">{t("phPickWikilink")}</option>
                  {d.docs.slice(0, 50).map((doc) => (
                    <option key={doc.id} value={doc.title}>{doc.title}</option>
                  ))}
                </select>
              )}
            </div>
            <textarea
              ref={bodyAreaRef}
              class="textarea"
              style={{ minHeight: "260px", height: "320px", fontFamily: "var(--mono)", fontSize: "12px" }}
              value={mBody}
              placeholder={t("phNoteBody")}
              onInput={(e) => setMBody((e.currentTarget as HTMLTextAreaElement).value)}
              onKeyDown={(e) => {
                if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
                  e.preventDefault();
                  void saveNote();
                }
              }}
            />
          </div>
          <div class="md-editor-pane">
            <label style={{ fontSize: "12px", fontWeight: 550, color: "var(--ink-2)" }}>{t("lblLivePreview")}</label>
            <div class="md-preview-pane">
              {mBody.trim() ? (
                <div class="md-body" style={{ marginTop: 0 }} dangerouslySetInnerHTML={{ __html: previewHtml }} />
              ) : (
                <div class="empty-box" style={{ minHeight: "200px" }}>{t("phNoteBody")}</div>
              )}
            </div>
          </div>
        </div>
      </Modal>
    </div>
  );
}
