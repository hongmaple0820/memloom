import { useState } from "preact/hooks";
import type { DashboardPayload } from "../../ui-helpers.js";
import { fmtDate } from "../../ui-helpers.js";
import { callServer, copyToClipboard, discoverWorkspacePaths, type TranslatorFn } from "../api/client.js";
import { Icon } from "../components/Icon.js";

interface HistoryHit {
  id: number;
  session: string;
  line: number;
  part: number;
  role: "user" | "assistant";
  snippet: string;
  sha256: string;
  redacted: boolean;
  archivedAt: string;
}

interface HistoryEntry extends HistoryHit {
  workspace: string;
  body: string;
}

export function OriginalHistoryTab(props: {
  data: DashboardPayload;
  t: TranslatorFn;
  onToast: (msg: string, isError?: boolean) => void;
}) {
  const { t } = props;
  const knownPaths = discoverWorkspacePaths(props.data);
  const [workspacePath, setWorkspacePath] = useState(knownPaths[0] || "");
  const [redactSecrets, setRedactSecrets] = useState(true);
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<HistoryHit[]>([]);
  const [selected, setSelected] = useState<HistoryEntry | null>(null);
  const [syncSummary, setSyncSummary] = useState("");
  const [busy, setBusy] = useState("");

  const runSync = async () => {
    if (!workspacePath.trim()) {
      props.onToast(t("histNeedWorkspace"), true);
      return;
    }
    setBusy("sync");
    try {
      const res = (await callServer("memloom_pack_action", {
        op: "history_sync",
        workspacePath: workspacePath.trim(),
        redactSecrets,
      })) as { messagesAdded?: number; totalMessages?: number; filesScanned?: number };
      const msg = t("histSyncedSummary", {
        added: String(res.messagesAdded ?? 0),
        total: String(res.totalMessages ?? 0),
        files: String(res.filesScanned ?? 0),
      });
      setSyncSummary(msg);
      props.onToast(msg);
    } catch (err) {
      props.onToast(String(err), true);
    } finally {
      setBusy("");
    }
  };

  const runSearch = async () => {
    if (!workspacePath.trim()) {
      props.onToast(t("histNeedWorkspace"), true);
      return;
    }
    setBusy("search");
    try {
      const res = (await callServer("memloom_pack_action", {
        op: "history_search",
        workspacePath: workspacePath.trim(),
        query,
        limit: 50,
      })) as { hits?: HistoryHit[] };
      setHits(Array.isArray(res.hits) ? res.hits : []);
      setSelected(null);
    } catch (err) {
      props.onToast(String(err), true);
    } finally {
      setBusy("");
    }
  };

  const openEntry = async (id: number) => {
    setBusy(`read-${id}`);
    try {
      const entry = (await callServer("memloom_pack_action", {
        op: "history_read",
        workspacePath: workspacePath.trim(),
        id,
      })) as unknown as HistoryEntry;
      setSelected(entry);
    } catch (err) {
      props.onToast(String(err), true);
    } finally {
      setBusy("");
    }
  };

  return (
    <div>
      <div class="panel">
        <div class="row" style={{ gap: "8px", flexWrap: "wrap", alignItems: "center" }}>
          <input
            class="kn-search"
            style={{ minWidth: "240px", flex: 1 }}
            list="ml-known-workspaces"
            value={workspacePath}
            placeholder={t("histWorkspacePlaceholder")}
            onInput={(e) => setWorkspacePath((e.currentTarget as HTMLInputElement).value)}
          />
          <datalist id="ml-known-workspaces">
            {knownPaths.map((p) => (
              <option key={p} value={p} />
            ))}
          </datalist>
          <label class="row" style={{ gap: "6px", fontSize: "12px", color: "var(--ink-2)", cursor: "pointer" }}>
            <input
              type="checkbox"
              checked={redactSecrets}
              onChange={(e) => setRedactSecrets((e.currentTarget as HTMLInputElement).checked)}
            />
            <span>{t("histRedactLabel")}</span>
          </label>
          <button
            type="button"
            class={`btn btn-sm ${busy === "sync" ? "is-loading" : ""}`}
            onClick={() => void runSync()}
          >
            <Icon name="refresh" size={12} />
            <span>{t("histBtnSync")}</span>
          </button>
        </div>

        <div class="row" style={{ gap: "8px", flexWrap: "wrap", marginTop: "10px" }}>
          <div class="search-box" style={{ flex: 1, minWidth: "220px" }}>
            <span class="search-box-ico"><Icon name="search" size={13} /></span>
            <input
              class="kn-search"
              data-view-search
              value={query}
              placeholder={t("histSearchPlaceholder")}
              onInput={(e) => setQuery((e.currentTarget as HTMLInputElement).value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") void runSearch();
              }}
            />
          </div>
          <button
            type="button"
            class={`btn btn-primary btn-sm ${busy === "search" ? "is-loading" : ""}`}
            onClick={() => void runSearch()}
          >
            <Icon name="search" size={12} />
            <span>{t("histBtnSearch")}</span>
          </button>
        </div>

        {syncSummary && (
          <div class="mono" style={{ marginTop: "8px", fontSize: "11px", color: "var(--ink-3)" }}>
            {syncSummary}
          </div>
        )}
      </div>

      <div class="grid-2" style={{ marginTop: "12px" }}>
        <div class="panel">
          <h3 class="panel-title">{t("histResultsTitle", { count: hits.length })}</h3>
          {hits.length === 0 ? (
            <div class="empty-box">{t("histEmpty")}</div>
          ) : (
            <div class="list-stack">
              {hits.map((h) => (
                <button
                  type="button"
                  key={h.id}
                  class={`list-row ${selected?.id === h.id ? "active-tier" : ""}`}
                  style={{ width: "100%", textAlign: "left", cursor: "pointer" }}
                  onClick={() => void openEntry(h.id)}
                >
                  <div class="row" style={{ justifyContent: "space-between" }}>
                    <div class="row">
                      <span class="chip">{h.role}</span>
                      <span class="mono num" style={{ fontSize: "11px", color: "var(--ink-3)" }}>
                        #{h.id} · L{h.line}:{h.part}
                      </span>
                    </div>
                    <span class="mono num" style={{ fontSize: "11px", color: "var(--ink-3)" }}>
                      {fmtDate(h.archivedAt)}
                    </span>
                  </div>
                  <div style={{ marginTop: "6px", fontSize: "12.5px", color: "var(--ink-2)", whiteSpace: "pre-wrap" }}>
                    {h.snippet}
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>

        <div class="panel">
          <div class="row" style={{ justifyContent: "space-between", marginBottom: "8px" }}>
            <h3 class="panel-title" style={{ margin: 0 }}>{t("histVerbatimTitle")}</h3>
            {selected && (
              <button
                type="button"
                class="btn btn-sm"
                onClick={async () => {
                  try {
                    await copyToClipboard(selected.body);
                    props.onToast(t("toastCopied"));
                  } catch (err) {
                    props.onToast(String(err), true);
                  }
                }}
              >
                <Icon name="copy" size={12} />
                <span>{t("btnCopy")}</span>
              </button>
            )}
          </div>
          {!selected ? (
            <div class="empty-box">{t("histSelectPrompt")}</div>
          ) : (
            <div>
              <div class="mono" style={{ fontSize: "11px", color: "var(--ink-3)", marginBottom: "8px", wordBreak: "break-all" }}>
                SHA-256: {selected.sha256.slice(0, 16)}… · {selected.redacted ? t("histRedactedTag") : t("histRawTag")}
              </div>
              <pre style={{ margin: 0, whiteSpace: "pre-wrap", fontFamily: "var(--mono)", fontSize: "12px", color: "var(--ink-1)", background: "var(--surface-0)", padding: "12px", borderRadius: "var(--radius-sm)", border: "1px solid var(--line-1)" }}>
                {selected.body}
              </pre>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
