import type { TranslatorFn } from "../api/client.js";

/**
 * Studio skeleton — mirrors the slim governance bar, toolbar, 4-column tier
 * cards, and compact list rows so the hand-off from the boot splash is seamless.
 */
export function StudioSkeleton({ t }: { t: TranslatorFn }) {
  return (
    <div class="sk-studio" role="status" aria-busy="true" aria-label={t("loading")}>
      <div class="sk-gov" aria-hidden="true">
        <span class="sk-chip" />
        <span class="sk-chip wide" />
        <span class="sk-chip ml-auto" />
      </div>
      <div class="sk-toolbar" aria-hidden="true">
        <span class="sk-line w-40" />
        <span class="sk-line w-20" />
        <span class="sk-line pill ml-auto" />
      </div>
      <div class="sk-grid sk-grid-4" aria-hidden="true">
        {Array.from({ length: 4 }).map((_, index) => (
          <span key={index} class="sk-card" />
        ))}
      </div>
      <div class="sk-rows" aria-hidden="true">
        {Array.from({ length: 5 }).map((_, index) => (
          <span key={index} class="sk-row" />
        ))}
      </div>
    </div>
  );
}
