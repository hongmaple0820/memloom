import { applyDocumentTheme, applyHostStyleVariables } from "@modelcontextprotocol/ext-apps";
import { useCallback, useEffect, useRef, useState } from "preact/hooks";
import { type LocaleSetting } from "../i18n.js";
import type { DashboardPayload, FullNote, IconName, MainTab, MemoryTier, SkillItem } from "../ui-helpers.js";
import {
  callServer,
  detectMagpieTheme,
  detectOrcaTheme,
  getMagpieInitialDashboard,
  getMagpieServiceConfig,
  getWebStudioToken,
  isDshBridge,
  isMagpiePage,
  isOrcaPanel,
  isWebStudio,
  loadCachedDashboard,
  loadSavedTheme,
  makeTranslator,
  mcpApp,
  reloadMagpieLiveScript,
  saveCachedDashboard,
  saveThemeSetting,
  tAntiRotStatus,
  tEnum,
  type OrcaBridgeApi,
  type ThemeSetting,
} from "./api/client.js";
import { CommandPalette } from "./components/CommandPalette.js";
import { ErrorBoundary } from "./components/ErrorBoundary.js";
import { Icon } from "./components/Icon.js";
import { StudioSkeleton } from "./components/StudioSkeleton.js";
import { markAppReady } from "./boot.js";
import { VersionDialog } from "./components/VersionDialog.js";
import { CompositionView } from "./views/CompositionView.js";
import { InspectorView } from "./views/InspectorView.js";
import { SkillsView, type SkillsSubTab } from "./views/SkillsView.js";
import { SpacesView } from "./views/SpacesView.js";
import { SyncView } from "./views/SyncView.js";
import { TiersView } from "./views/TiersView.js";
import { TimelineView } from "./views/TimelineView.js";
import { VaultView } from "./views/VaultView.js";

const NAV_TABS: Array<{ id: MainTab; key: string; icon: IconName }> = [
  { id: "composition", key: "navComposition", icon: "sliders" },
  { id: "tiers", key: "navTiers", icon: "layers" },
  { id: "spaces", key: "navSpaces", icon: "boxes" },
  { id: "vault", key: "navVault", icon: "book" },
  { id: "inspector", key: "navInspector", icon: "radar" },
  { id: "skills", key: "navSkills", icon: "sparkles" },
  { id: "timeline", key: "navTimeline", icon: "clock" },
  { id: "sync", key: "navSync", icon: "cloud" },
];

const TAB_ALIASES: Record<string, MainTab> = {
  graph: "spaces",
  domains: "spaces",
  inbox: "tiers",
  knowledge: "vault",
  market: "skills",
  agents: "sync",
};

function resolveValidTab(raw: string | null | undefined): MainTab | null {
  if (!raw) return null;
  const clean = raw.replace(/^#/, "").trim().toLowerCase();
  if (NAV_TABS.some((item) => item.id === clean)) return clean as MainTab;
  return TAB_ALIASES[clean] ?? null;
}

function parseTabFromUrl(): MainTab | null {
  if (typeof window === "undefined") return null;
  const fromHash = resolveValidTab(window.location.hash);
  if (fromHash) return fromHash;
  try {
    const params = new URLSearchParams(window.location.search);
    return resolveValidTab(params.get("tab"));
  } catch {
    return null;
  }
}

export function App() {
  const [data, setData] = useState<DashboardPayload | null>(() =>
    isMagpiePage ? (getMagpieInitialDashboard() as DashboardPayload | null) : loadCachedDashboard(),
  );
  const [tab, setTab] = useState<MainTab>(() => parseTabFromUrl() ?? "tiers");
  const [skillsSubTab, setSkillsSubTab] = useState<SkillsSubTab>("lib");
  const [localeSetting, setLocaleSetting] = useState<LocaleSetting>("auto");
  const [hostLocale, setHostLocale] = useState<string | undefined>(undefined);
  const [theme, setTheme] = useState<ThemeSetting>(() => loadSavedTheme());
  const [hostTheme, setHostTheme] = useState<"light" | "dark" | undefined>(undefined);
  const [spaceFilter, setSpaceFilter] = useState("");
  const [tierFilter, setTierFilter] = useState<"resident" | MemoryTier>("resident");
  const [newFactOpen, setNewFactOpen] = useState(false);

  const [selectedNote, setSelectedNote] = useState<FullNote | null>(null);
  const [selectedSkill, setSelectedSkill] = useState<SkillItem | null>(null);
  const [simJumpQuery, setSimJumpQuery] = useState("");

  const [cmdOpen, setCmdOpen] = useState(false);
  const [versionOpen, setVersionOpen] = useState(false);
  const [toast, setToast] = useState<{ msg: string; err: boolean } | null>(null);
  const [govBusy, setGovBusy] = useState("");
  const [alertsCollapsed, setAlertsCollapsed] = useState(false);
  const [connState, setConnState] = useState<"live" | "reconnecting" | "offline">(() =>
    typeof navigator !== "undefined" && navigator.onLine === false ? "offline" : "live",
  );

  const spaceFilterRef = useRef(spaceFilter);
  spaceFilterRef.current = spaceFilter;
  const dashboardVersionRef = useRef<string>(data?.dashboardVersion || "");
  const inFlightRefreshRef = useRef<Promise<void> | null>(null);
  const pendingRefreshRef = useRef<{ space?: string; forceFresh?: boolean } | null>(null);
  const reconnectTriggerRef = useRef<(() => void) | null>(null);

  const { locale, t } = makeTranslator(localeSetting, hostLocale);

  const showToast = useCallback((msg: string, isError = false) => {
    setToast({ msg, err: isError });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 4200);
    return () => window.clearTimeout(timer);
  }, [toast]);

  // Dismiss the boot splash once the first dashboard snapshot (or cache) is ready.
  useEffect(() => {
    if (data) markAppReady();
  }, [data]);

  // Apply theme cleanly
  useEffect(() => {
    const root = document.documentElement;
    if (theme === "light" || theme === "dark") {
      root.dataset.theme = theme;
      if (!isWebStudio && !isDshBridge && !isMagpiePage && !isOrcaPanel) applyDocumentTheme(theme);
    } else if (hostTheme) {
      root.dataset.theme = hostTheme;
    } else {
      root.dataset.theme = "auto";
    }
    saveThemeSetting(theme);
  }, [theme, hostTheme]);

  // Apply HTML language & document title cleanly
  useEffect(() => {
    document.documentElement.lang = locale;
    document.title =
      locale === "zh-CN"
        ? "Memloom Studio v5.0 — 认知与技能记忆工作台"
        : "Memloom Studio v5.0 — Cognitive Memory & Skill Workbench";
  }, [locale]);

  const applyDashboardPayload = useCallback((payload: DashboardPayload) => {
    if (typeof payload.dashboardVersion === "string" && payload.dashboardVersion) {
      dashboardVersionRef.current = payload.dashboardVersion;
    }
    setData(payload);
    saveCachedDashboard(payload);
    const savedLoc = payload.settings?.locale;
    if (savedLoc === "zh-CN" || savedLoc === "en" || savedLoc === "auto") {
      setLocaleSetting(savedLoc);
    }
  }, []);

  const optimisticPatch = useCallback((updater: (prev: DashboardPayload) => DashboardPayload) => {
    setData((prev) => {
      if (!prev) return prev;
      const next = updater(prev);
      saveCachedDashboard(next);
      return next;
    });
  }, []);

  const refreshDashboard = useCallback(
    async (explicitSpace?: string, forceFresh = false): Promise<void> => {
      if (inFlightRefreshRef.current) {
        pendingRefreshRef.current = {
          space: explicitSpace !== undefined ? explicitSpace : pendingRefreshRef.current?.space,
          forceFresh: forceFresh || pendingRefreshRef.current?.forceFresh,
        };
        return inFlightRefreshRef.current;
      }

      const run = (async () => {
        const targetSpace = explicitSpace !== undefined ? explicitSpace : spaceFilterRef.current;
        const canConditional = !forceFresh && explicitSpace === undefined && Boolean(dashboardVersionRef.current);
        try {
          const payload = (await callServer("memloom_app_dashboard", {
            spaceId: targetSpace || undefined,
            includeClosedTasks: true,
            includeArchivedDocs: true,
            includeSupersededFacts: true,
            ...(forceFresh ? { forceFresh: true } : {}),
            ...(canConditional ? { ifNoneMatch: dashboardVersionRef.current } : {}),
          })) as unknown as DashboardPayload;
          if (payload?.unchanged) {
            if (typeof payload.dashboardVersion === "string" && payload.dashboardVersion) {
              dashboardVersionRef.current = payload.dashboardVersion;
            }
            if (typeof navigator === "undefined" || navigator.onLine !== false) {
              setConnState("live");
            }
            return;
          }
          if (payload?.status) {
            applyDashboardPayload(payload);
            if (typeof navigator === "undefined" || navigator.onLine !== false) {
              setConnState("live");
            }
          }
        } catch (err) {
          if (typeof navigator !== "undefined" && navigator.onLine === false) {
            setConnState("offline");
          } else {
            setConnState("reconnecting");
          }
          throw err;
        } finally {
          inFlightRefreshRef.current = null;
          const nextPending = pendingRefreshRef.current;
          if (nextPending) {
            pendingRefreshRef.current = null;
            void refreshDashboard(nextPending.space, Boolean(nextPending.forceFresh)).catch(() => {});
          }
        }
      })();

      inFlightRefreshRef.current = run;
      return run;
    },
    [applyDashboardPayload],
  );

  // Browser online/offline self-healing listeners
  useEffect(() => {
    const onOnline = () => {
      setConnState("reconnecting");
      reconnectTriggerRef.current?.();
      void refreshDashboard(undefined, true).catch(() => {});
    };
    const onOffline = () => setConnState("offline");
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, [refreshDashboard]);

  // Startup connection: Web Studio SSE + REST vs Antigravity MCP App
  useEffect(() => {
    if (isWebStudio) {
      let active = true;
      let refreshDebounce = 0;
      let reconnectTimer = 0;
      let es: EventSource | null = null;

      const connectSse = () => {
        if (!active) return;
        es?.close();
        try {
          es = new EventSource(`/api/events?token=${encodeURIComponent(getWebStudioToken())}`);
          es.onopen = () => {
            if (active) setConnState("live");
          };
          es.onerror = () => {
            if (!active) return;
            setConnState(typeof navigator !== "undefined" && navigator.onLine === false ? "offline" : "reconnecting");
            if (es && es.readyState === EventSource.CLOSED) {
              window.clearTimeout(reconnectTimer);
              reconnectTimer = window.setTimeout(connectSse, 2500);
            }
          };
          es.addEventListener("update", () => {
            window.clearTimeout(refreshDebounce);
            refreshDebounce = window.setTimeout(() => {
              void refreshDashboard().catch(() => {});
            }, 240);
          });
        } catch {
          setConnState("offline");
        }
      };

      reconnectTriggerRef.current = connectSse;
      connectSse();
      void refreshDashboard().catch((err) => showToast(String(err), true));
      return () => {
        active = false;
        reconnectTriggerRef.current = null;
        window.clearTimeout(refreshDebounce);
        window.clearTimeout(reconnectTimer);
        es?.close();
      };
    }

    if (isDshBridge) {
      void refreshDashboard().catch((err) => showToast(String(err), true));
      return;
    }

    if (isMagpiePage) {
      let active = true;
      let visible = true;
      let sseOpen = false;
      let refreshDebounce = 0;
      let es: EventSource | null = null;
      let pollTimer = 0;

      const initialDash = getMagpieInitialDashboard();
      if (initialDash?.status) {
        applyDashboardPayload(initialDash as unknown as DashboardPayload);
      }

      const applyMagpieThemeObj = (th: unknown) => {
        if (!active) return;
        const resolved = detectMagpieTheme(th);
        if (resolved) setHostTheme(resolved);
        if (th && typeof th === "object" && typeof (th as { lang?: unknown }).lang === "string") {
          const lang = String((th as { lang?: unknown }).lang || "").trim();
          if (lang) setHostLocale(lang);
        }
      };

      const connectSse = () => {
        if (!active || es) return;
        const { apiBase, token } = getMagpieServiceConfig();
        if (!apiBase || !token) return;
        try {
          es = new EventSource(`${apiBase}/api/events?token=${encodeURIComponent(token)}`);
          es.onopen = () => {
            sseOpen = true;
            if (active) setConnState("live");
          };
          es.onerror = () => {
            sseOpen = false;
            if (active) setConnState("reconnecting");
          };
          es.addEventListener("update", () => {
            window.clearTimeout(refreshDebounce);
            refreshDebounce = window.setTimeout(() => {
              void refreshDashboard().catch(() => {});
            }, 240);
          });
        } catch {
          sseOpen = false;
          if (active) setConnState("reconnecting");
        }
      };

      reconnectTriggerRef.current = () => {
        es?.close();
        es = null;
        sseOpen = false;
        void reloadMagpieLiveScript().then(() => connectSse());
      };

      const m = (globalThis as unknown as {
        magpie?: {
          ready?: Promise<unknown>;
          visible?: boolean;
          onTheme?: (cb: (th: unknown) => void) => void;
          onVisibility?: (cb: (v: boolean) => void) => void;
        };
      }).magpie;

      const bootstrap = async () => {
        if (m) {
          if (typeof m.visible === "boolean") visible = m.visible;
          m.onTheme?.(applyMagpieThemeObj);
          m.onVisibility?.((v) => {
            visible = v !== false;
            if (visible) {
              void refreshDashboard().catch(() => {});
            }
          });
          if (m.ready && typeof m.ready.then === "function") {
            const readyVal = await Promise.race([
              m.ready.catch(() => null),
              new Promise<null>((resolve) => window.setTimeout(() => resolve(null), 500)),
            ]);
            if (readyVal) applyMagpieThemeObj(readyVal);
          }
        }
        if (!active) return;
        connectSse();
        await refreshDashboard().catch(() => {});
      };

      void bootstrap();
      pollTimer = window.setInterval(() => {
        if (!active || !visible || document.hidden) return;
        if (!sseOpen) {
          void reloadMagpieLiveScript().then(() => {
            connectSse();
            return refreshDashboard().catch(() => {});
          });
        }
      }, 4000);

      return () => {
        active = false;
        reconnectTriggerRef.current = null;
        window.clearTimeout(refreshDebounce);
        window.clearInterval(pollTimer);
        es?.close();
      };
    }

    if (isOrcaPanel) {
      let active = true;
      let refreshDebounce = 0;
      const orca = (globalThis as unknown as { orca?: OrcaBridgeApi }).orca;
      const initialTheme = detectOrcaTheme(orca?.theme);
      if (initialTheme) setHostTheme(initialTheme);

      const unsubUpdate = orca?.on?.("memloom.update", () => {
        if (!active) return;
        window.clearTimeout(refreshDebounce);
        refreshDebounce = window.setTimeout(() => {
          void refreshDashboard().catch(() => {});
        }, 240);
      });
      const unsubTheme = orca?.on?.("theme", (th) => {
        if (!active) return;
        const resolved = detectOrcaTheme(th);
        if (resolved) setHostTheme(resolved);
      });

      void refreshDashboard().catch((err) => showToast(String(err), true));
      return () => {
        active = false;
        window.clearTimeout(refreshDebounce);
        if (typeof unsubUpdate === "function") unsubUpdate();
        if (typeof unsubTheme === "function") unsubTheme();
      };
    }

    mcpApp.ontoolresult = (result) => {
      if (result.structuredContent && typeof result.structuredContent === "object") {
        const payload = result.structuredContent as unknown as DashboardPayload;
        const initTab = resolveValidTab(payload.initialTab);
        if (initTab) setTab(initTab);
        if (payload.status && payload.tierStats) applyDashboardPayload(payload);
      }
    };
    mcpApp.onhostcontextchanged = (ctx) => {
      if (ctx.theme) setHostTheme(ctx.theme === "dark" ? "dark" : "light");
      if (ctx.styles?.variables) applyHostStyleVariables(ctx.styles.variables);
      if (typeof ctx.locale === "string" && ctx.locale) setHostLocale(ctx.locale);
    };
    void mcpApp
      .connect()
      .then(async () => {
        const ctx = mcpApp.getHostContext();
        if (ctx?.theme) setHostTheme(ctx.theme === "dark" ? "dark" : "light");
        if (ctx?.styles?.variables) applyHostStyleVariables(ctx.styles.variables);
        if (typeof ctx?.locale === "string" && ctx.locale) setHostLocale(ctx.locale);
        await refreshDashboard();
      })
      .catch(() => {
        // Initial payload arrives via ontoolresult
      });
  }, []);

  const loadFullNote = async (id: string) => {
    try {
      const res = (await callServer("memloom_app_doc_get", { id })) as unknown as FullNote;
      if (res?.id) setSelectedNote(res);
    } catch (err) {
      showToast(String(err), true);
    }
  };

  const loadFullSkill = async (id: string) => {
    try {
      const res = (await callServer("memloom_app_skill_action", { op: "read", id })) as unknown as SkillItem;
      if (res?.id) setSelectedSkill(res);
    } catch (err) {
      showToast(String(err), true);
    }
  };

  const navigateTab = useCallback(
    (next: MainTab) => {
      setTab(next);
      try {
        window.history.replaceState(null, "", `#${next}`);
      } catch {
        // ignore sandboxed history error
      }
      if (next === "vault" && !selectedNote && data?.docs?.length) {
        void loadFullNote(data.docs[0].id);
      }
      if (next === "skills" && !selectedSkill && data?.skills?.length) {
        void loadFullSkill(data.skills[0].id);
      }
    },
    [selectedNote, selectedSkill, data],
  );

  // Global keyboard shortcuts: Ctrl/Cmd+K, Alt+1..8, / search focus, Escape
  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => {
      if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === "k") {
        ev.preventDefault();
        setCmdOpen((v) => !v);
        return;
      }
      if (ev.key === "Escape") {
        setCmdOpen(false);
        setVersionOpen(false);
        return;
      }
      if (ev.altKey && !ev.ctrlKey && !ev.metaKey && !ev.shiftKey) {
        const idx = Number(ev.key) - 1;
        if (idx >= 0 && idx < NAV_TABS.length) {
          ev.preventDefault();
          navigateTab(NAV_TABS[idx]!.id);
          return;
        }
      }
      if (ev.key === "/" && !ev.ctrlKey && !ev.metaKey && !ev.altKey && !cmdOpen && !versionOpen) {
        const ae = document.activeElement as HTMLElement | null;
        const tag = ae?.tagName;
        if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || ae?.isContentEditable) return;
        const target = document.querySelector<HTMLInputElement>(".stage-body [data-view-search]");
        if (target) {
          ev.preventDefault();
          target.focus();
          target.select();
        }
      }
    };
    window.addEventListener("keydown", onKey);
    const onHash = () => {
      const next = parseTabFromUrl();
      if (next) setTab(next);
    };
    window.addEventListener("hashchange", onHash);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("hashchange", onHash);
    };
  }, [navigateTab, cmdOpen, versionOpen]);

  const runSleepCycle = async () => {
    setGovBusy("sleep");
    try {
      const rep = await callServer("memloom_app_sleep", { dryRun: false });
      showToast(
        t("toastSleepDone", {
          spilled: String(rep.spilledL1ToL2 ?? 0),
          promoted: String(rep.promotedL2ToL1 ?? 0),
          digests: String((rep.synthesizedDigestNotes as unknown[] | undefined)?.length ?? 0),
        }),
      );
      await refreshDashboard(undefined, true);
    } catch (err) {
      showToast(String(err), true);
    } finally {
      setGovBusy("");
    }
  };

  const scanAntiRot = async () => {
    setGovBusy("antirot");
    try {
      const rep = await callServer("memloom_anti_rot", { op: "scan" });
      showToast(
        t("toastAntiRotScan", {
          drifted: String(rep.driftedCount ?? 0),
          missing: String(rep.missingCount ?? 0),
          stale: String(rep.suspectStaleCount ?? 0),
        }),
      );
      await refreshDashboard(undefined, true);
    } catch (err) {
      showToast(String(err), true);
    } finally {
      setGovBusy("");
    }
  };

  const badgeCount = (id: MainTab): string | null => {
    if (!data) return null;
    if (id === "composition" && (data.composition?.unmetCount ?? 0) > 0) return String(data.composition!.unmetCount);
    if (id === "tiers") return String(data.tierStats.l0Count + data.tierStats.l1Count);
    if (id === "spaces") return String(data.spaces?.length ?? 0);
    if (id === "vault") return String(data.docs?.filter((n) => n.status !== "archived").length ?? 0);
    if (id === "inspector") return String(data.inbox?.length ?? 0);
    if (id === "skills") return String(data.skills?.length ?? 0);
    if (id === "timeline") return String(data.tasks?.filter((tk) => tk.status !== "done" && tk.status !== "cancelled").length ?? 0);
    return null;
  };

  const curPolicy = String(data?.settings?.writePolicy ?? "smart_gate");
  const activeSpace = (data?.spaces ?? []).find((s) => s.id === (spaceFilter || "memloom"));
  const scopeName = data?.storageScope?.configuredScope ? tEnum(t, "scope_", data.storageScope.configuredScope) : tEnum(t, "scope_", "auto");
  const verSum = data?.versionSummary;
  const attentionCount =
    (verSum?.pluginDrift ? 1 : 0) +
    (verSum?.sharedRuntimeDrift ? 1 : 0) +
    (verSum?.driftedPlugins ?? 0) +
    (verSum?.unhealthyAgents ? 1 : 0) +
    (verSum?.updateAvailable ? 1 : 0);

  return (
    <div id="app" class="studio">
      <aside class="rail" id="rail">
        <div class="rail-brand">
          <div class="rail-logo" aria-hidden="true">
            <svg viewBox="0 0 28 28" width="26" height="26">
              <defs>
                <linearGradient id="ml-s" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stop-color="#0f766e" />
                  <stop offset="100%" stop-color="#4338ca" />
                </linearGradient>
              </defs>
              <rect width="28" height="28" rx="8" fill="url(#ml-s)" />
              <path d="M6 9 C11 9, 11 14, 14 14 C17 14, 17 9, 22 9" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" />
              <path d="M6 19 C11 19, 11 14, 14 14 C17 14, 17 19, 22 19" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" />
              <circle cx="14" cy="14" r="2.6" fill="#5eead4" />
            </svg>
          </div>
          <div class="rail-brand-text">
            <span class="rail-title">{t("brandName")}</span>
            <span class="rail-ver">{t("brandTag")}</span>
          </div>
        </div>

        <button type="button" id="cmd-trigger" class="cmd-trigger" title="Ctrl+K / Cmd+K" onClick={() => setCmdOpen(true)}>
          <Icon name="search" size={14} />
          <span>{t("cmdSearchPlaceholder")}</span>
          <kbd>⌘K</kbd>
        </button>

        <nav class="rail-nav" role="tablist">
          {NAV_TABS.map((item) => {
            const cnt = badgeCount(item.id);
            const accent = item.id === "inspector" || (item.id === "composition" && Boolean(cnt));
            return (
              <button
                type="button"
                key={item.id}
                class={`rail-item ${tab === item.id ? "active" : ""}`}
                role="tab"
                onClick={() => navigateTab(item.id)}
              >
                <Icon name={item.icon} size={15} />
                <span class="rail-label">{t(item.key)}</span>
                {cnt !== null && <span class={`rail-badge ${accent ? "accent" : ""}`}>{cnt}</span>}
              </button>
            );
          })}
        </nav>

        <div class="rail-foot">
          <select
            class="rail-select"
            aria-label="Space filter"
            value={spaceFilter}
            onChange={(e) => {
              const val = (e.currentTarget as HTMLSelectElement).value;
              setSpaceFilter(val);
              void refreshDashboard(val);
            }}
          >
            <option value="">{t("allSpaces")}</option>
            {(data?.spaces ?? []).map((sp) => (
              <option key={sp.id} value={sp.id}>
                {sp.name} ({sp.stats.l0Facts + sp.stats.l1Facts + sp.stats.l2Notes})
              </option>
            ))}
          </select>

          <div class="rail-foot-row">
            <select
              class="rail-select compact"
              aria-label="Language"
              value={localeSetting}
              onChange={async (e) => {
                const next = ((e.currentTarget as HTMLSelectElement).value as LocaleSetting) || "auto";
                setLocaleSetting(next);
                await callServer("memloom_app_settings_update", { locale: next });
              }}
            >
              <option value="auto">{t("langAuto")}</option>
              <option value="zh-CN">{t("langZh")}</option>
              <option value="en">{t("langEn")}</option>
            </select>

            <div class="theme-seg" role="group" aria-label="Theme">
              <button type="button" id="theme-btn-auto" class={`theme-btn ${theme === "auto" ? "active" : ""}`} title={t("themeAuto")} onClick={() => setTheme("auto")}>
                <Icon name="monitor" size={13} />
              </button>
              <button type="button" id="theme-btn-light" class={`theme-btn ${theme === "light" ? "active" : ""}`} title={t("themeLight")} onClick={() => setTheme("light")}>
                <Icon name="sun" size={13} />
              </button>
              <button type="button" id="theme-btn-dark" class={`theme-btn ${theme === "dark" ? "active" : ""}`} title={t("themeDark")} onClick={() => setTheme("dark")}>
                <Icon name="moon" size={13} />
              </button>
            </div>
          </div>
          <div class="rail-kbd-hint">{t("kbdShortcutHint")}</div>
        </div>
      </aside>

      <main class="stage">
        {data && (
          <div class="gov-bar-wrap">
            <div id="global-gov-bar" class="gov-bar">
              <div class="gov-left">
                <button
                  type="button"
                  class={`chip conn-btn ${connState === "live" ? "chip-ok" : connState === "reconnecting" ? "chip-warn" : "chip-danger"}`}
                  title={t("connClickReconnect")}
                  onClick={() => {
                    setConnState("reconnecting");
                    reconnectTriggerRef.current?.();
                    void refreshDashboard(undefined, true).catch((err) => showToast(String(err), true));
                  }}
                >
                  <span class={`loop-dot ${connState === "reconnecting" ? "warn" : connState === "offline" ? "err" : ""}`} />
                  <span>
                    {connState === "live"
                      ? t("connLive")
                      : connState === "reconnecting"
                        ? t("connReconnecting")
                        : t("connOffline")}
                  </span>
                </button>
                <button
                  type="button"
                  class={`ver-pill ${verSum?.hasAttention ? "attention" : ""}`}
                  onClick={() => setVersionOpen(true)}
                >
                  <Icon name="zap" size={11} />
                  <span>
                    {verSum?.updateAvailable && verSum.remoteLatest
                      ? `v${verSum.currentVersion} → v${verSum.remoteLatest}`
                      : t("verPillLabel", { ver: verSum?.currentVersion || "5.0.0" })}
                  </span>
                  {attentionCount > 0 && <span>· {t("verPillAttention", { count: attentionCount })}</span>}
                </button>
                <button
                  type="button"
                  class="chip mono"
                  style={{ border: "1px solid var(--line-1)", cursor: "pointer", background: "var(--surface-2)" }}
                  title={data.storageScope?.effectiveRoot || ""}
                  onClick={() => navigateTab("sync")}
                >
                  <Icon name="folder" size={12} /> <span>{scopeName}</span>
                </button>
                {(() => {
                  const connectedDocs = (data.doctor ?? []).filter((doc) => Boolean(doc.connected));
                  if (connectedDocs.length === 0) return null;
                  const hostMap = new Map(
                    (data.auditStats?.byHost ?? []).map((h) => [String(h.sourceAgent || "").toLowerCase(), h]),
                  );
                  const activeCount = connectedDocs.filter((doc) => {
                    const id = String(doc.agentId || "").toLowerCase();
                    const calls =
                      typeof doc.totalCalls === "number" ? doc.totalCalls : (hostMap.get(id)?.totalCalls ?? 0);
                    return calls > 0;
                  }).length;
                  const repairCount = connectedDocs.filter(
                    (doc) => Array.isArray(doc.issues) && (doc.issues as unknown[]).length > 0,
                  ).length;
                  const cls = repairCount > 0 ? "chip-danger" : activeCount === connectedDocs.length ? "chip-ok" : "chip-warn";
                  const label =
                    repairCount > 0
                      ? t("govAgentsRepairPill", { active: activeCount, total: connectedDocs.length, repair: repairCount })
                      : t("govAgentsActivePill", { active: activeCount, total: connectedDocs.length });
                  return (
                    <button
                      type="button"
                      class={`chip num ${cls}`}
                      style={{ cursor: "pointer" }}
                      title={t("auditCoverageSummary", {
                        active: activeCount,
                        connected: connectedDocs.length,
                        repair: repairCount,
                      })}
                      onClick={() => navigateTab("sync")}
                    >
                      <Icon name="radar" size={11} /> <span>{label}</span>
                    </button>
                  );
                })()}
                {activeSpace && (
                  <span class={`chip ${activeSpace.recallEnabled ? "chip-brand" : ""}`}>
                    {activeSpace.name}: {activeSpace.recallEnabled ? t("recallSwitchOn") : t("recallSwitchOff")}
                  </span>
                )}
                {data.teamPack && (
                  <span class="chip chip-indigo" title={data.teamPack.teamDir}>
                    {data.teamPack.teamDir.split(/[/\\]/).pop() || "team"}: {data.teamPack.factsCount}/{data.teamPack.docsCount}
                  </span>
                )}
              </div>

              <div class="gov-right">
                <select
                  class="rail-select compact"
                  style={{ width: "auto" }}
                  value={curPolicy}
                  onChange={async (e) => {
                    try {
                      await callServer("memloom_app_settings_update", { writePolicy: (e.currentTarget as HTMLSelectElement).value });
                      await refreshDashboard(undefined, true);
                    } catch (err) {
                      showToast(String(err), true);
                    }
                  }}
                >
                  <option value="smart_gate">{t("policySmartGate")}</option>
                  <option value="confirm_all">{t("policyConfirmAll")}</option>
                  <option value="auto">{t("policyAuto")}</option>
                  <option value="readonly">{t("policyReadonly")}</option>
                </select>
                <button type="button" class="btn btn-sm" onClick={() => navigateTab("spaces")}>
                  <Icon name="radar" size={13} />
                  <span>{t("btnQuickBootstrap")}</span>
                </button>
                <button type="button" class={`btn btn-soft btn-sm ${govBusy === "sleep" ? "is-loading" : ""}`} onClick={() => void runSleepCycle()}>
                  <Icon name="moon" size={13} />
                  <span>{t("btnQuickSleep")}</span>
                </button>
                <button type="button" class={`btn btn-sm ${govBusy === "antirot" ? "is-loading" : ""}`} onClick={() => void scanAntiRot()}>
                  <Icon name="shield" size={13} />
                  <span>{t("btnScanAntiRot")}</span>
                </button>
                <button
                  type="button"
                  class={`btn btn-sm ${govBusy === "refresh" ? "is-loading" : ""}`}
                  onClick={async () => {
                    setGovBusy("refresh");
                    try {
                      await refreshDashboard(undefined, true);
                      showToast(t("toastRefreshed"));
                    } catch (err) {
                      showToast(String(err), true);
                    } finally {
                      setGovBusy("");
                    }
                  }}
                >
                  <Icon name="refresh" size={13} />
                  <span>{t("btnRefresh")}</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {data && (data.antiRotAlerts?.length ?? 0) > 0 && (() => {
          const alerts = data.antiRotAlerts!;
          const healableCount = alerts.filter((a) => Object.keys(a.suggestedAnchors || {}).length > 0).length;
          const staleCount = alerts.filter((a) => a.rotStatus === "suspect_stale").length;
          return (
            <div class="antirot-bar-wrap">
              {alertsCollapsed ? (
                <div class="antirot-collapsed">
                  <span class="chip chip-danger">
                    <Icon name="alert" size={12} />
                    <span>{t("antiRotAlertTitle", { count: alerts.length })}</span>
                  </span>
                  <div class="row">
                    {healableCount > 0 && (
                      <button
                        type="button"
                        class={`btn btn-primary btn-sm ${govBusy === "heal_all" ? "is-loading" : ""}`}
                        onClick={async () => {
                          setGovBusy("heal_all");
                          try {
                            const rep = await callServer("memloom_anti_rot", {
                              op: "heal_all",
                              spaceId: spaceFilter || undefined,
                            });
                            showToast(t("toastHealedAll", { count: String(rep.healedCount ?? healableCount) }));
                            await refreshDashboard(undefined, true);
                          } catch (err) {
                            showToast(String(err), true);
                          } finally {
                            setGovBusy("");
                          }
                        }}
                      >
                        <Icon name="sparkles" size={12} />
                        <span>{t("btnHealAll", { count: healableCount })}</span>
                      </button>
                    )}
                    {staleCount > 0 && (
                      <button
                        type="button"
                        class={`btn btn-sm ${govBusy === "ack_all" ? "is-loading" : ""}`}
                        onClick={async () => {
                          setGovBusy("ack_all");
                          try {
                            const rep = await callServer("memloom_anti_rot", {
                              op: "ack_all",
                              spaceId: spaceFilter || undefined,
                            });
                            showToast(t("toastAckedAll", { count: String(rep.acknowledgedCount ?? staleCount) }));
                            await refreshDashboard(undefined, true);
                          } catch (err) {
                            showToast(String(err), true);
                          } finally {
                            setGovBusy("");
                          }
                        }}
                      >
                        <Icon name="check" size={12} />
                        <span>{t("btnAckAll", { count: staleCount })}</span>
                      </button>
                    )}
                    <button type="button" class="btn btn-sm" onClick={() => setAlertsCollapsed(false)}>
                      {t("btnExpandAlerts", { count: alerts.length })}
                    </button>
                  </div>
                </div>
              ) : (
                <div class="antirot-bar">
                  <div class="row" style={{ justifyContent: "space-between", marginBottom: "6px", flexWrap: "wrap", gap: "8px" }}>
                    <div class="row" style={{ flexWrap: "wrap" }}>
                      <span class="chip chip-danger"><Icon name="alert" size={12} /> <span>{t("antiRotAlertTitle", { count: alerts.length })}</span></span>
                      <span style={{ fontSize: "12px", color: "var(--ink-2)" }}>{t("antiRotAlertDesc")}</span>
                    </div>
                    <div class="row">
                      {healableCount > 0 && (
                        <button
                          type="button"
                          class={`btn btn-primary btn-sm ${govBusy === "heal_all" ? "is-loading" : ""}`}
                          onClick={async () => {
                            setGovBusy("heal_all");
                            try {
                              const rep = await callServer("memloom_anti_rot", {
                                op: "heal_all",
                                spaceId: spaceFilter || undefined,
                              });
                              showToast(t("toastHealedAll", { count: String(rep.healedCount ?? healableCount) }));
                              await refreshDashboard(undefined, true);
                            } catch (err) {
                              showToast(String(err), true);
                            } finally {
                              setGovBusy("");
                            }
                          }}
                        >
                          <Icon name="sparkles" size={12} />
                          <span>{t("btnHealAll", { count: healableCount })}</span>
                        </button>
                      )}
                      {staleCount > 0 && (
                        <button
                          type="button"
                          class={`btn btn-sm ${govBusy === "ack_all" ? "is-loading" : ""}`}
                          onClick={async () => {
                            setGovBusy("ack_all");
                            try {
                              const rep = await callServer("memloom_anti_rot", {
                                op: "ack_all",
                                spaceId: spaceFilter || undefined,
                              });
                              showToast(t("toastAckedAll", { count: String(rep.acknowledgedCount ?? staleCount) }));
                              await refreshDashboard(undefined, true);
                            } catch (err) {
                              showToast(String(err), true);
                            } finally {
                              setGovBusy("");
                            }
                          }}
                        >
                          <Icon name="check" size={12} />
                          <span>{t("btnAckAll", { count: staleCount })}</span>
                        </button>
                      )}
                      <button type="button" class="btn btn-sm" onClick={() => setAlertsCollapsed(true)}>
                        {t("btnCollapseAlerts")}
                      </button>
                    </div>
                  </div>
                  <div class="antirot-list">
                    {alerts.slice(0, 6).map((a) => (
                      <div key={a.id} class="antirot-item">
                        <div class="row" style={{ minWidth: 0, flex: 1, overflow: "hidden" }}>
                          <span class="chip chip-danger">{tAntiRotStatus(t, a.rotStatus)}</span>
                          <span class="mono">{a.brokenAnchors.join(", ") || a.brokenSymbols?.join(", ") || a.id}</span>
                          <span style={{ fontSize: "12px", color: "var(--ink-2)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                            {a.rotReason || a.title}
                          </span>
                        </div>
                        <div class="row" style={{ flexShrink: 0 }}>
                          {Object.keys(a.suggestedAnchors || {}).length > 0 && (
                            <button
                              type="button"
                              class="btn btn-primary btn-sm"
                              onClick={async () => {
                                try {
                                  await callServer("memloom_anti_rot", { op: "heal", recordKind: a.recordKind, id: a.id });
                                  showToast(t("toastHealed"));
                                  await refreshDashboard(undefined, true);
                                } catch (err) {
                                  showToast(String(err), true);
                                }
                              }}
                            >
                              <Icon name="sparkles" size={12} />
                              <span>{t("btnSelfHeal")}</span>
                            </button>
                          )}
                          <button
                            type="button"
                            class="btn btn-sm"
                            onClick={async () => {
                              try {
                                await callServer("memloom_anti_rot", { op: "ack", recordKind: a.recordKind, id: a.id });
                                showToast(t("toastAcked"));
                                await refreshDashboard(undefined, true);
                              } catch (err) {
                                showToast(String(err), true);
                              }
                            }}
                          >
                            <Icon name="check" size={12} />
                            <span>{t("btnAckFresh")}</span>
                          </button>
                        </div>
                      </div>
                    ))}
                    {alerts.length > 6 && (
                      <div class="mono" style={{ fontSize: "11px", color: "var(--ink-3)", padding: "2px 4px" }}>
                        {t("antiRotMoreAlerts", { count: alerts.length - 6 })}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          );
        })()}

        <div class="stage-body">
          {!data ? (
            <div class="view-shell">
              <div class="view-scroll">
                <StudioSkeleton t={t} />
              </div>
            </div>
          ) : (
            <ErrorBoundary resetKey={`${tab}:${spaceFilter}`} t={t} onReload={() => refreshDashboard(undefined, true)}>
              {tab === "composition" ? (
                <CompositionView data={data} t={t} onNavigate={navigateTab} onRefresh={refreshDashboard} onToast={showToast} />
              ) : tab === "tiers" ? (
                <TiersView
                  data={data}
                  t={t}
                  spaceFilter={spaceFilter}
                  tierFilter={tierFilter}
                  onTierFilterChange={setTierFilter}
                  newFactOpen={newFactOpen}
                  onOpenNewFact={setNewFactOpen}
                  onRefresh={refreshDashboard}
                  onOptimisticPatch={optimisticPatch}
                  onToast={showToast}
                />
              ) : tab === "spaces" ? (
                <SpacesView
                  data={data}
                  t={t}
                  onRefresh={refreshDashboard}
                  onToast={showToast}
                  onInspectSpace={(spId) => {
                    setSpaceFilter(spId);
                    setTab("tiers");
                    void refreshDashboard(spId);
                  }}
                  onJumpEntity={(entityName) => {
                    setSimJumpQuery(entityName.replace(/^#/, ""));
                    setTab("inspector");
                  }}
                  onOpenNoteById={(nid) => {
                    setTab("vault");
                    void loadFullNote(nid);
                  }}
                />
              ) : tab === "vault" ? (
                <VaultView
                  data={data}
                  t={t}
                  spaceFilter={spaceFilter}
                  selectedNote={selectedNote}
                  onSelectNote={loadFullNote}
                  onClearNote={() => setSelectedNote(null)}
                  onRefresh={refreshDashboard}
                  onToast={showToast}
                />
              ) : tab === "inspector" ? (
                <InspectorView
                  data={data}
                  t={t}
                  spaceFilter={spaceFilter}
                  initialSimQuery={simJumpQuery}
                  onRefresh={refreshDashboard}
                  onToast={showToast}
                />
              ) : tab === "skills" ? (
                <SkillsView
                  data={data}
                  locale={locale}
                  t={t}
                  subTab={skillsSubTab}
                  onSubTabChange={setSkillsSubTab}
                  selectedSkill={selectedSkill}
                  onSelectSkill={loadFullSkill}
                  onClearSkill={() => setSelectedSkill(null)}
                  onRefresh={refreshDashboard}
                  onOptimisticPatch={optimisticPatch}
                  onToast={showToast}
                />
              ) : tab === "timeline" ? (
                <TimelineView data={data} t={t} spaceFilter={spaceFilter} onRefresh={refreshDashboard} onToast={showToast} />
              ) : (
                <SyncView
                  data={data}
                  t={t}
                  onRefresh={refreshDashboard}
                  onToast={showToast}
                  onOpenVersions={() => setVersionOpen(true)}
                />
              )}
            </ErrorBoundary>
          )}
        </div>
      </main>

      {toast && (
        <div id="global-toast" class={`toast ${toast.err ? "err" : "ok"}`} role="status" aria-live="polite">
          <Icon name={toast.err ? "alert" : "check"} size={14} />
          <span>{toast.msg}</span>
        </div>
      )}

      <CommandPalette
        open={cmdOpen}
        data={data}
        t={t}
        onClose={() => setCmdOpen(false)}
        onNavigate={navigateTab}
        onOpenNote={(id) => {
          setTab("vault");
          void loadFullNote(id);
        }}
        onOpenSkill={(id) => {
          setTab("skills");
          void loadFullSkill(id);
        }}
        onOpenFactTier={(tier) => {
          setTierFilter(tier);
          setTab("tiers");
        }}
        onRunSleep={() => void runSleepCycle()}
        onScanAntiRot={() => void scanAntiRot()}
        onNewFact={() => {
          setTab("tiers");
          setNewFactOpen(true);
        }}
        onOpenMarket={() => {
          setSkillsSubTab("market");
          navigateTab("skills");
        }}
        onOpenVersions={() => setVersionOpen(true)}
        onToggleTheme={() => setTheme((cur) => (cur === "dark" ? "light" : cur === "light" ? "auto" : "dark"))}
        onToggleLang={async () => {
          const nextLoc: LocaleSetting = locale === "zh-CN" ? "en" : "zh-CN";
          setLocaleSetting(nextLoc);
          await callServer("memloom_app_settings_update", { locale: nextLoc });
        }}
      />

      <VersionDialog
        open={versionOpen}
        t={t}
        onClose={() => setVersionOpen(false)}
        onToast={showToast}
        onSynced={() => refreshDashboard()}
      />
    </div>
  );
}
