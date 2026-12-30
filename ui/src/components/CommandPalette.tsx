import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { tEnum, type TranslatorFn } from "../api/client.js";
import type { DashboardPayload, IconName, MainTab, MemoryTier } from "../../ui-helpers.js";
import { usePresence } from "../hooks/usePresence.js";
import { Icon } from "./Icon.js";

interface CmdItem {
  id: string;
  icon: IconName;
  title: string;
  meta: string;
  run: () => void;
}

export function CommandPalette(props: {
  open: boolean;
  data: DashboardPayload | null;
  t: TranslatorFn;
  onClose: () => void;
  onNavigate: (tab: MainTab) => void;
  onOpenNote: (id: string) => void;
  onOpenSkill: (id: string) => void;
  onOpenFactTier: (tier: MemoryTier) => void;
  onRunSleep: () => void;
  onScanAntiRot: () => void;
  onNewFact: () => void;
  onOpenMarket: () => void;
  onOpenVersions: () => void;
  onToggleTheme: () => void;
  onToggleLang: () => void;
}) {
  const { t, data } = props;
  const [query, setQuery] = useState("");
  const [activeIdx, setActiveIdx] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const { mounted, state } = usePresence(props.open, 170);

  useEffect(() => {
    if (props.open) {
      setQuery("");
      setActiveIdx(0);
      window.setTimeout(() => inputRef.current?.focus(), 10);
    }
  }, [props.open]);

  const sections = useMemo(() => {
    const q = query.trim().toLowerCase();
    const matches = (title: string, meta: string) =>
      !q || title.toLowerCase().includes(q) || meta.toLowerCase().includes(q);

    const allActions: CmdItem[] = [
      { id: "act-sleep", icon: "moon", title: t("cmdActionSleep"), meta: t("navTiers"), run: props.onRunSleep },
      { id: "act-antirot", icon: "shield", title: t("cmdActionAntiRot"), meta: t("btnScanAntiRot"), run: props.onScanAntiRot },
      { id: "act-new-fact", icon: "plus", title: t("cmdActionNewFact"), meta: t("btnNewMemory"), run: props.onNewFact },
      { id: "act-market", icon: "download", title: t("cmdGoToMarket"), meta: t("subTabSkillMarket"), run: props.onOpenMarket },
      { id: "act-ver", icon: "zap", title: t("verTitle"), meta: t("verSyncAll"), run: props.onOpenVersions },
      { id: "act-theme", icon: "sun", title: t("cmdActionToggleTheme"), meta: "auto / light / dark", run: props.onToggleTheme },
      { id: "act-lang", icon: "boxes", title: t("cmdActionToggleLang"), meta: "zh-CN / en", run: props.onToggleLang },
    ];
    const actions: CmdItem[] = allActions.filter((a) => matches(a.title, a.meta));

    const notes: CmdItem[] = (data?.docs ?? [])
      .filter((n) => !q || `${n.title} ${n.spaceId || ""} ${(n.tags || []).join(" ")}`.toLowerCase().includes(q))
      .slice(0, 4)
      .map((n) => ({
        id: `note-${n.id}`,
        icon: "file" as IconName,
        title: n.title,
        meta: n.spaceId || n.domain || "",
        run: () => props.onOpenNote(n.id),
      }));

    const facts: CmdItem[] = (data?.facts ?? [])
      .filter((f) => !q || `${f.content} ${f.kind} ${f.spaceId || ""}`.toLowerCase().includes(q))
      .slice(0, 4)
      .map((f) => ({
        id: `fact-${f.id}`,
        icon: "layers" as IconName,
        title: f.content.slice(0, 80),
        meta: `${f.tier} · ${tEnum(t, "kind_", f.kind)}`,
        run: () => props.onOpenFactTier(f.tier),
      }));

    const skills: CmdItem[] = (data?.skills ?? [])
      .filter((sk) => !q || `${sk.name} ${sk.description} ${sk.ecosystem}`.toLowerCase().includes(q))
      .slice(0, 4)
      .map((sk) => ({
        id: `skill-${sk.id}`,
        icon: "sparkles" as IconName,
        title: sk.name,
        meta: sk.ecosystem,
        run: () => props.onOpenSkill(sk.id),
      }));

    const navMap: Array<[MainTab, string, IconName]> = [
      ["composition", "navComposition", "sliders"],
      ["tiers", "navTiers", "layers"],
      ["spaces", "navSpaces", "boxes"],
      ["vault", "navVault", "book"],
      ["inspector", "navInspector", "radar"],
      ["skills", "navSkills", "sparkles"],
      ["timeline", "navTimeline", "clock"],
      ["sync", "navSync", "cloud"],
    ];
    const navs: CmdItem[] = navMap
      .map(([tb, key, ic]) => ({
        id: `nav-${tb}`,
        icon: ic,
        title: t("cmdGoTo", { label: t(key) }),
        meta: t(key),
        run: () => props.onNavigate(tb),
      }))
      .filter((nv) => matches(nv.title, nv.meta));

    return [
      { label: t("cmdGroupActions"), items: actions },
      { label: t("cmdGroupNotes"), items: notes },
      { label: t("cmdGroupFacts"), items: facts },
      { label: t("cmdGroupSkills"), items: skills },
      { label: t("cmdGroupNav"), items: navs },
    ].filter((sec) => sec.items.length > 0);
  }, [query, data, t]);

  const flatItems = useMemo(() => sections.flatMap((s) => s.items), [sections]);

  useEffect(() => {
    if (activeIdx >= flatItems.length) {
      setActiveIdx(Math.max(0, flatItems.length - 1));
    }
  }, [flatItems.length, activeIdx]);

  if (!mounted) return null;

  let cursor = 0;

  return (
    <div
      class="overlay"
      data-state={state}
      onClick={(ev) => {
        if (ev.target === ev.currentTarget) props.onClose();
      }}
    >
      <div
        class="palette"
        data-state={state}
        role="dialog"
        aria-modal="true"
        onKeyDown={(ev) => {
          if (ev.key === "Escape") {
            props.onClose();
          } else if (ev.key === "ArrowDown" && flatItems.length > 0) {
            ev.preventDefault();
            setActiveIdx((i) => (i + 1) % flatItems.length);
          } else if (ev.key === "ArrowUp" && flatItems.length > 0) {
            ev.preventDefault();
            setActiveIdx((i) => (i - 1 + flatItems.length) % flatItems.length);
          } else if (ev.key === "Enter" && flatItems.length > 0) {
            ev.preventDefault();
            const chosen = flatItems[activeIdx] || flatItems[0];
            props.onClose();
            chosen?.run();
          }
        }}
      >
        <div class="palette-head">
          <span class="palette-ico">
            <Icon name="search" size={15} />
          </span>
          <input
            ref={inputRef}
            value={query}
            placeholder={t("cmdSearchPlaceholder")}
            onInput={(ev) => {
              setQuery((ev.currentTarget as HTMLInputElement).value);
              setActiveIdx(0);
            }}
          />
          <button type="button" class="btn btn-sm" onClick={props.onClose} aria-label="Close">
            <Icon name="x" size={14} />
          </button>
        </div>

        <div class="palette-results">
          {flatItems.length === 0 ? (
            <div class="empty-box" style={{ margin: "12px" }}>
              {t("noResults")}
            </div>
          ) : (
            sections.map((sec) => (
              <div key={sec.label}>
                <div class="cmd-group-title">{sec.label}</div>
                {sec.items.map((item) => {
                  const idx = cursor;
                  cursor += 1;
                  return (
                    <button
                      type="button"
                      key={item.id}
                      class={`cmd-item ${idx === activeIdx ? "kbd-active" : ""}`}
                      onMouseEnter={() => setActiveIdx(idx)}
                      onClick={() => {
                        props.onClose();
                        item.run();
                      }}
                    >
                      <span class="row" style={{ minWidth: 0, overflow: "hidden" }}>
                        <Icon name={item.icon} size={14} />
                        <span style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                          {item.title}
                        </span>
                      </span>
                      <span class="mono" style={{ flexShrink: 0 }}>
                        {item.meta}
                      </span>
                    </button>
                  );
                })}
              </div>
            ))
          )}
        </div>

        <div class="palette-foot">
          <span>{t("cmdHintKeys")}</span>
        </div>
      </div>
    </div>
  );
}
