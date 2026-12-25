---
name: studio-craft
description: Engineering and UI craftsmanship checklist for Memloom Studio and runtime hardening.
---

# Memloom Studio Craft Checklist

- **Design Discipline**: Follow `DESIGN.md` — flat archival surfaces, 1px hairline borders, single Architectural Jade accent, tabular numerals, zero emoji, zero decorative gradients, <= 3 status chips per card/row.
- **Responsive Zero-Overflow**: Verify `scrollWidth <= innerWidth` at `1440x900`, `768x1024`, and `390x844` in both Light and Dark themes.
- **Boot & Skeleton**: Maintain `MIN_VISIBLE_MS = 5000`, skip via button/backdrop/Esc, `prefers-reduced-motion` escape hatch, and seamless hand-off to `StudioSkeleton`.
- **Security**: Strict loopback `Host` & `Origin` validation (never `Origin: null` or `ACAO: *`), CSP + `nosniff` + `no-referrer`, auth rate limiting, prototype-pollution stripping, zero sourcemaps in `dist/ui/`.
- **i18n Parity**: Keep exact 1:1 `zh-CN` / `en` keys in `ui/i18n.ts` and zero forbidden legacy strings.
