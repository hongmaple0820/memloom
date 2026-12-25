# Memloom Studio — Design System (`DESIGN.md`)

> Aesthetic Direction: **Precision Memory Loom / 精密记忆织机**
> Grounded in architectural hairline discipline (Linear-grade density and contrast) paired with warm archival paper calm (Anthropic-grade editorial restraint). Zero generic AI glow, zero purple-teal gradient soup, zero emoji clutter.

---

## 1. Color System (Dual Theme)

### Light Theme — Archival Ivory (`[data-theme="light"]`)
| Token | Value | Role |
| :--- | :--- | :--- |
| `--surface-0` | `#f8f7f4` | Primary canvas (warm archival ivory) |
| `--surface-1` | `#ffffff` | Cards, panels, modals, inputs |
| `--surface-2` | `#f2f0eb` | Left rail, subtle recessed groups |
| `--surface-3` | `#e8e5de` | Hover states, active segmented wells |
| `--ink-1` | `#161614` | Primary text (deep warm charcoal) |
| `--ink-2` | `#52524c` | Secondary body copy |
| `--ink-3` | `#66655e` | Monospace metadata & inactive icons |
| `--line-1` | `rgba(22, 22, 20, 0.10)` | Hairline borders & structural dividers |
| `--line-2` | `rgba(22, 22, 20, 0.06)` | Inner table rules & subtle separators |
| `--brand` | `#0e7c74` | Single chromatic accent — Architectural Jade |
| `--brand-hover` | `#0b665f` | Active / hover Jade |
| `--brand-soft` | `rgba(14, 124, 116, 0.09)` | Selected nav item & focus wash |
| `--brand-border` | `rgba(14, 124, 116, 0.28)` | Active border hairline |

### Dark Theme — Obsidian Instrument (`[data-theme="dark"]` & `auto` dark)
| Token | Value | Role |
| :--- | :--- | :--- |
| `--surface-0` | `#0c1118` | Primary canvas (preserves plugin CSS contract) |
| `--surface-1` | `#111722` | Cards, panels, modals, inputs |
| `--surface-2` | `#0e141d` | Left rail, recessed surfaces |
| `--surface-3` | `#1a2330` | Hover states, active wells |
| `--ink-1` | `#f2f3f0` | Primary text |
| `--ink-2` | `#9ca6b2` | Secondary copy |
| `--ink-3` | `#8591a0` | Monospace metadata |
| `--line-1` | `rgba(255, 255, 255, 0.09)` | Hairline borders |
| `--line-2` | `rgba(255, 255, 255, 0.05)` | Inner dividers |
| `--brand` | `#14b8a6` | Single chromatic accent — Architectural Jade |
| `--brand-hover` | `#2dd4bf` | Hover Jade |
| `--brand-soft` | `rgba(20, 184, 166, 0.13)` | Selected nav item |
| `--brand-border` | `rgba(45, 212, 191, 0.34)` | Active hairline |

### Semantic Status (Restrained)
- `--ok`: `#0f7a53` (light) / `#34d399` (dark)
- `--warn`: `#9a5a08` (light) / `#fbbf24` (dark)
- `--danger`: `#b4232c` (light) / `#f87171` (dark)
- `--indigo`: `#475569` (light muted slate) / `#94a3b8` (dark muted slate) — reserved strictly for secondary metadata accents, never decorative gradients.

---

## 2. Typography & Information Hierarchy

- **Sans**: `-apple-system, BlinkMacSystemFont, "Inter", "PingFang SC", "Microsoft YaHei UI", "Segoe UI", sans-serif`
- **Mono**: `"JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, Consolas, monospace`
- **Scale**:
  - Page title (`h1`): `19px`, weight `600`, letter-spacing `-0.02em`, crisp line-height `1.25`.
  - Section title: `13px`, weight `600`, letter-spacing `-0.01em`.
  - Body: `13px`, line-height `1.5`.
  - Telemetry / counters / IDs / paths: `11px`–`12px` mono with `font-variant-numeric: tabular-nums`.
- **Density Discipline**:
  - At most **3 status chips** per card or list row.
  - Convert secondary metadata (IDs, timestamps, byte sizes, anchors) to quiet monospace text instead of pills.
  - Keep view headers crisp: eliminate multi-sentence gray explanatory paragraphs in operational views.
  - Zero Emoji anywhere in `ui/`. Use crisp `1.6px`-stroke inline SVG icons only.

---

## 3. Shape, Depth & Motion

- **Radius**: `--radius-sm: 5px`, `--radius-md: 8px`, `--radius-lg: 11px`.
- **Elevation**: Flat architectural planes separated by `1px` hairlines (`--line-1`). Drop shadows reserved exclusively for floating popovers, command palette, modals, and toasts.
- **No Decorative Gradients**: Zero teal-indigo background washes on logos, buttons, headers, or active tabs.
- **Boot Splash ("Architectural Loom")**:
  - Matte theme-matched canvas (`--surface-0`), precision hairline card, animated SVG warp/weft weaving lines + crisp rotating calibration ring (`@keyframes ml-boot-spin`), 2px progress track, tabular percentage telemetry, `Skip · Esc` hairline button.
  - Minimum visible floor `5000ms` (`MIN_VISIBLE_MS = 5000`), always skippable via button / backdrop click / `Escape`.
  - Full `prefers-reduced-motion: reduce` instant escape hatch.
  - Seamless hand-off to `StudioSkeleton` mirroring governance bar, toolbar, 4-column tier grid, and row placeholders.

---

## 4. Layout & Responsive Matrix

| Viewport | Layout Behavior | Overflow Contract |
| :--- | :--- | :--- |
| `1440×900` (Desktop) | Fixed `242px` left rail + slim `44px` governance bar + fluid stage | `scrollWidth <= innerWidth` |
| `768×1024` (Tablet) | Collapsible slide-over rail drawer with backdrop + mobile toggle button in top bar | `scrollWidth <= innerWidth` |
| `390×844` (Mobile) | Slide-over rail drawer + single-column card grids + horizontally scrollable sub-tabs | `scrollWidth <= innerWidth` |

### Slim Governance Bar Contract
- Left group (max 3 compact items): Live connection indicator + Version pill (`ver-pill`) + Active Scope/Host summary button.
- Right group: Write Policy selector + concise icon-labeled actions (Sleep, Anti-Rot, Refresh).
- Secondary diagnostics (team pack path, per-space recall badge) live inside their owning views or tooltips rather than crowding every screen.
