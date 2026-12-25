import type { LocaleSetting } from "../../i18n.js";
import type { DashboardPayload, IconName, MainTab } from "../../ui-helpers.js";
import type { ThemeSetting, TranslatorFn } from "../api/client.js";
import { Icon } from "./Icon.js";

export interface NavTabEntry {
  id: MainTab;
  key: string;
  icon: IconName;
}

export function SidebarRail(props: {
  data: DashboardPayload | null;
  t: TranslatorFn;
  navTabs: NavTabEntry[];
  tab: MainTab;
  navOpen: boolean;
  spaceFilter: string;
  localeSetting: LocaleSetting;
  theme: ThemeSetting;
  badgeCount: (id: MainTab) => string | null;
  onCloseNav: () => void;
  onOpenCmd: () => void;
  onNavigate: (next: MainTab) => void;
  onSpaceChange: (spaceId: string) => void;
  onLocaleChange: (next: LocaleSetting) => void;
  onThemeChange: (next: ThemeSetting) => void;
}) {
  const { data, t } = props;

  return (
    <>
      {props.navOpen && (
        <button
          type="button"
          class="rail-backdrop"
          aria-label="Close navigation"
          onClick={props.onCloseNav}
        />
      )}
      <aside class="rail" id="rail">
        <div class="rail-brand">
          <div class="rail-logo" aria-hidden="true">
            <svg viewBox="0 0 28 28" width="26" height="26">
              <defs>
                <linearGradient id="ml-s" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stop-color="var(--ink-1)" />
                  <stop offset="100%" stop-color="var(--ink-1)" />
                </linearGradient>
              </defs>
              <rect width="28" height="28" rx="6" fill="var(--surface-1)" stroke="var(--line-1)" stroke-width="1.2" />
              <line x1="9" y1="5" x2="9" y2="23" stroke="var(--line-1)" stroke-width="1" />
              <line x1="19" y1="5" x2="19" y2="23" stroke="var(--line-1)" stroke-width="1" />
              <path d="M5.5 9.5 C10.5 9.5, 11 14, 14 14 C17 14, 17.5 9.5, 22.5 9.5" fill="none" stroke="var(--brand)" stroke-width="1.9" stroke-linecap="round" />
              <path d="M5.5 18.5 C10.5 18.5, 11 14, 14 14 C17 14, 17.5 18.5, 22.5 18.5" fill="none" stroke="url(#ml-s)" stroke-width="1.7" stroke-linecap="round" opacity="0.82" />
              <circle cx="14" cy="14" r="2.2" fill="var(--brand)" />
            </svg>
          </div>
          <div class="rail-brand-text">
            <span class="rail-title">{t("brandName")}</span>
            <span class="rail-ver">
              {data?.versionSummary?.currentVersion ? `v${data.versionSummary.currentVersion}` : t("brandTag")}
            </span>
          </div>
          <button
            type="button"
            class="btn btn-sm rail-close-btn"
            aria-label="Close navigation"
            onClick={props.onCloseNav}
          >
            <Icon name="x" size={14} />
          </button>
        </div>

        <button type="button" id="cmd-trigger" class="cmd-trigger" title="Ctrl+K / Cmd+K" onClick={props.onOpenCmd}>
          <Icon name="search" size={14} />
          <span>{t("cmdSearchPlaceholder")}</span>
          <kbd>⌘K</kbd>
        </button>

        <nav class="rail-nav" role="tablist">
          {props.navTabs.map((item) => {
            const cnt = props.badgeCount(item.id);
            const accent = item.id === "inspector" || (item.id === "composition" && Boolean(cnt));
            return (
              <button
                type="button"
                key={item.id}
                class={`rail-item ${props.tab === item.id ? "active" : ""}`}
                role="tab"
                onClick={() => props.onNavigate(item.id)}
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
            value={props.spaceFilter}
            onChange={(e) => props.onSpaceChange((e.currentTarget as HTMLSelectElement).value)}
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
              value={props.localeSetting}
              onChange={(e) => props.onLocaleChange(((e.currentTarget as HTMLSelectElement).value as LocaleSetting) || "auto")}
            >
              <option value="auto">{t("langAuto")}</option>
              <option value="zh-CN">{t("langZh")}</option>
              <option value="en">{t("langEn")}</option>
            </select>

            <div class="theme-seg" role="group" aria-label="Theme">
              <button type="button" id="theme-btn-auto" class={`theme-btn ${props.theme === "auto" ? "active" : ""}`} title={t("themeAuto")} onClick={() => props.onThemeChange("auto")}>
                <Icon name="monitor" size={13} />
              </button>
              <button type="button" id="theme-btn-light" class={`theme-btn ${props.theme === "light" ? "active" : ""}`} title={t("themeLight")} onClick={() => props.onThemeChange("light")}>
                <Icon name="sun" size={13} />
              </button>
              <button type="button" id="theme-btn-dark" class={`theme-btn ${props.theme === "dark" ? "active" : ""}`} title={t("themeDark")} onClick={() => props.onThemeChange("dark")}>
                <Icon name="moon" size={13} />
              </button>
            </div>
          </div>
        </div>
      </aside>
    </>
  );
}
