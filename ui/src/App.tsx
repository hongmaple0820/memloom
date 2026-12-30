import { applyDocumentTheme, applyHostStyleVariables } from "@modelcontextprotocol/ext-apps";
import { useCallback, useEffect, useRef, useState } from "preact/hooks";
import { type LocaleSetting } from "../i18n.js";
import type { DashboardPayload, FullNote, IconName, MainTab, MemoryTier, SkillItem } from "../ui-helpers.js";
import {
  callServer,
  detectMagpieTheme,
  detectOrcaTheme,
  getMagpieAuthenticatedStudioUrl,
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
  onMagpieConnectBlocked,
  reloadMagpieLiveScript,
  resolveStudioApiUrl,
  saveCachedDashboard,
  saveThemeSetting,
  tEnum,
  type OrcaBridgeApi,
  type ThemeSetting,
} from "./api/client.js";
import { AntiRotBanner } from "./components/AntiRotBanner.js";
import { CommandPalette } from "./components/CommandPalette.js";
import { usePresence } from "./hooks/usePresence.js";
import { ErrorBoundary } from "./components/ErrorBoundary.js";
import { GovBar } from "./components/GovBar.js";
import { Icon } from "./components/Icon.js";
import { SidebarRail } from "./components/SidebarRail.js";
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
  const [hostLocale, setHostLocale] = useState<string | undefined>(() => {
    if (typeof window === "undefined") return undefined;
    try {
      const lang = new URLSearchParams(window.location.search).get("lang")?.trim();
      return lang || undefined;
    } catch {
      return undefined;
    }
  });
  const [theme, setTheme] = useState<ThemeSetting>(() => loadSavedTheme());
  const [hostTheme, setHostTheme] = useState<"light" | "dark" | undefined>(() => {
    if (typeof window === "undefined") return undefined;
    try {
      const raw = new URLSearchParams(window.location.search).get("theme");
      return raw === "light" || raw === "dark" ? raw : undefined;
    } catch {
      return undefined;
    }
  });
  const [spaceFilter, setSpaceFilter] = useState("");
  const [tierFilter, setTierFilter] = useState<"resident" | MemoryTier>("resident");
  const [newFactOpen, setNewFactOpen] = useState(false);

  const [selectedNote, setSelectedNote] = useState<FullNote | null>(null);
  const [selectedSkill, setSelectedSkill] = useState<SkillItem | null>(null);
  const [simJumpQuery, setSimJumpQuery] = useState("");

  const [cmdOpen, setCmdOpen] = useState(false);
  const [versionOpen, setVersionOpen] = useState(false);
  const [navOpen, setNavOpen] = useState(false);
  const [toast, setToast] = useState<{ msg: string; err: boolean } | null>(null);
  const magpieNavRef = useRef(false);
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
    const ver = data?.versionSummary?.currentVersion || "5.1.0";
    document.documentElement.lang = locale;
    document.title =
      locale === "zh-CN"
        ? `Memloom Studio v${ver} — 认知与技能记忆工作台`
        : `Memloom Studio v${ver} — Cognitive Memory & Skill Workbench`;
  }, [locale, data?.versionSummary?.currentVersion]);

  // Magpie WebView CSP (`connect-src 'none'`) auto-fallback: navigate plugin frame via location.replace
  // (never nest a child <iframe>, which Magpie's sandbox CSP blocks with "已阻止此内容").
  useEffect(() => {
    if (!isMagpiePage) return;
    return onMagpieConnectBlocked((blocked) => {
      if (!blocked || magpieNavRef.current) return;
      const targetUrl = getMagpieAuthenticatedStudioUrl(tab, { theme: hostTheme, lang: hostLocale });
      if (targetUrl) {
        magpieNavRef.current = true;
        window.location.replace(targetUrl);
      }
    });
  }, [tab, hostTheme, hostLocale]);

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
          es = new EventSource(resolveStudioApiUrl(`api/events?token=${encodeURIComponent(getWebStudioToken())}`));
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
      setNavOpen(false);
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
        setNavOpen(false);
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
    <div id="app" class={`studio ${navOpen ? "nav-open" : ""}`}>
      <SidebarRail
        data={data}
        t={t}
        navTabs={NAV_TABS}
        tab={tab}
        navOpen={navOpen}
        spaceFilter={spaceFilter}
        localeSetting={localeSetting}
        theme={theme}
        badgeCount={badgeCount}
        onCloseNav={() => setNavOpen(false)}
        onOpenCmd={() => setCmdOpen(true)}
        onNavigate={navigateTab}
        onSpaceChange={(val) => {
          setSpaceFilter(val);
          void refreshDashboard(val);
        }}
        onLocaleChange={async (next) => {
          setLocaleSetting(next);
          await callServer("memloom_app_settings_update", { locale: next });
        }}
        onThemeChange={setTheme}
      />

      <main class="stage">
        {data && (
          <GovBar
            data={data}
            t={t}
            connState={connState}
            scopeName={scopeName}
            activeSpaceName={activeSpace?.name}
            curPolicy={curPolicy}
            attentionCount={attentionCount}
            govBusy={govBusy}
            onToggleNav={() => setNavOpen((v) => !v)}
            onReconnect={() => {
              setConnState("reconnecting");
              reconnectTriggerRef.current?.();
              void refreshDashboard(undefined, true).catch((err) => showToast(String(err), true));
            }}
            onOpenVersions={() => setVersionOpen(true)}
            onOpenSync={() => navigateTab("sync")}
            onPolicyChange={async (nextPolicy) => {
              try {
                await callServer("memloom_app_settings_update", { writePolicy: nextPolicy });
                await refreshDashboard(undefined, true);
              } catch (err) {
                showToast(String(err), true);
              }
            }}
            onRunSleep={() => void runSleepCycle()}
            onScanAntiRot={() => void scanAntiRot()}
            onRefresh={async () => {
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
          />
        )}

        {data && (data.antiRotAlerts?.length ?? 0) > 0 && (
          <AntiRotBanner
            alerts={data.antiRotAlerts!}
            t={t}
            spaceFilter={spaceFilter}
            collapsed={alertsCollapsed}
            govBusy={govBusy}
            onSetBusy={setGovBusy}
            onSetCollapsed={setAlertsCollapsed}
            onRefresh={() => refreshDashboard(undefined, true)}
            onToast={showToast}
          />
        )}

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
                  onOpenNoteById={(nid) => {
                    setTab("vault");
                    void loadFullNote(nid);
                  }}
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

      <ToastBanner toast={toast} />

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

function ToastBanner(props: { toast: { msg: string; err: boolean } | null }) {
  const lastRef = useRef<{ msg: string; err: boolean } | null>(props.toast);
  if (props.toast) lastRef.current = props.toast;
  const { mounted, state } = usePresence(Boolean(props.toast), 170, true);
  const active = props.toast || lastRef.current;
  if (!mounted || !active) return null;

  return (
    <div
      id="global-toast"
      class={`toast ${active.err ? "err" : "ok"}`}
      data-state={state}
      role="status"
      aria-live="polite"
    >
      <Icon name={active.err ? "alert" : "check"} size={14} />
      <span>{active.msg}</span>
    </div>
  );
}
