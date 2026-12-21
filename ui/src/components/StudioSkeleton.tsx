import type { TranslatorFn } from "../api/client.js";

/**
 * Studio skeleton — shown after the boot splash while the first dashboard
 * snapshot is still in flight, so the shell never flashes an empty box.
 * Mirrors the real governance bar + card grid so the swap is seamless.
 */
export function StudioSkeleton({ t }: { t: TranslatorFn }) {
  return (
    <div class="sk-studio" role="status" aria-busy="true" aria-label={t("loading")}>
      <div class="sk-gov" aria-hidden="true">
        <span class="sk-chip" />
        <span class="sk-chip" />
        <span class="sk-chip wide" />
        <span class="sk-chip ml-auto" />
      </div>
      <div class="sk-toolbar" aria-hidden="true">
        <span class="sk-line w-40" />
        <span class="sk-line w-20" />
        <span class="sk-line pill ml-auto" />
      </div>
      <div class="sk-grid" aria-hidden="true">
        {Array.from({ length: 6 }).map((_, index) => (
          <span key={index} class="sk-card" />
        ))}
      </div>
      <div class="sk-rows" aria-hidden="true">
        {Array.from({ length: 3 }).map((_, index) => (
          <span key={index} class="sk-row" />
        ))}
      </div>
      <p class="sk-note mono">{t("loading")}</p>
    </div>
  );
}
