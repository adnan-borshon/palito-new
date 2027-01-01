# Palito Design System

Canonical token source of truth: [`frontend/shared/src/colors.ts`](../frontend/shared/src/colors.ts) and [`frontend/shared/src/typography.ts`](../frontend/shared/src/typography.ts), mirrored in [`frontend/web/src/app/globals.css`](../frontend/web/src/app/globals.css) and [`frontend/mobile/src/theme/index.ts`](../frontend/mobile/src/theme/index.ts).

## Color System — Deep Riverine Pine-Teal + Mineral Stone

Palito uses a calm, high-contrast **Deep Riverine Pine-Teal** primary brand paired with crisp **Mineral Stone** neutrals and harmonized clinical/agricultural status colors. Every text/surface pair meets WCAG 2.1 AA (≥ 4.5:1), and primary actions + body ink exceed WCAG AAA (≥ 7.0:1) for bright outdoor sunlight legibility on Android phones.

| Semantic Token | Hex | Contrast / Usage |
|---|---|---|
| `brand` (Primary) | `#1B5E52` | **7.58:1 (AAA)** on `#FFFFFF` — primary CTAs, active tabs, accents |
| `brandDark` (Hover / Strong) | `#13483F` | **10.36:1 (AAA)** on `#FFFFFF` — button hover, dark brand labels, focus outlines |
| `brandDeep` (Hero / Deep) | `#0C302A` | **12.88:1 (AAA)** on `#EDF5F3` — sign-in brand panel, deep headers, toasts |
| `brandSurfaceDark` | `#154E44` | Elevated KPI tiles inside dark mobile brand banners |
| `brandPale` (Soft Tint) | `#EDF5F3` | Subtle active nav highlight, icon wells, soft banner surfaces |
| `brandBorder` (Strong Tint) | `#CCE0DB` | Hairline border for tinted brand cards and pills |
| `brandHoverTint` | `#DCECE8` | Hover fill for secondary brand buttons |
| `brandOnDarkAccent` | `#7DD3C0` | High-contrast accent icon on `#0C302A` dark surfaces |
| `background` (Canvas) | `#F6F7F6` | Crisp architectural mineral-stone canvas |
| `surface` (Card / Sheet) | `#FFFFFF` | Primary card and modal background |
| `surfaceMuted` | `#EFF2F1` | Table headers and secondary row hover |
| `text` (Primary Ink) | `#17211F` | **16.49:1 (AAA)** primary headings and body copy |
| `textSecondary` | `#465451` | **7.93:1 (AAA)** secondary descriptions |
| `muted` | `#61706D` | **5.19:1** on white / **4.83:1 (AA)** on canvas — captions & metadata |
| `border` / `borderStrong` | `#DDE3E1` / `#C5CECB` | Card dividers and form input outlines |
| `disabled` | `#8F9D99` | Disabled icons and subtle chevrons |
| `danger` / `dangerPale` / `dangerBorder` | `#B42336` / `#FDF2F4` / `#F5CCD3` | **6.49:1 (AA+)** Clinical Crimson — urgent vet visits & destructive confirmations |
| `warning` / `warningPale` / `warningBorder` | `#9A5B13` / `#FEF9EE` / `#F2DCA8` | **5.15:1 (AA)** Harvest Ochre — pending approvals, awaiting premium, cautions |
| `info` / `infoPale` / `infoBorder` | `#1E4E8C` / `#EFF5FC` / `#C8DCF4` | **7.58:1 (AAA)** Trust Slate-Blue — informational notices |

Contrast invariants are verified automatically in [`frontend/web/src/__tests__/web-workflows.test.ts`](../frontend/web/src/__tests__/web-workflows.test.ts).

## Typography (Developer-Only Presets)

Default families are **Anek Bangla** (400/500/600/700) for Bengali and **Plus Jakarta Sans** (400/600/700) for English, configured in [`frontend/shared/src/typography.ts`](../frontend/shared/src/typography.ts).

Developers can switch the app-wide font pairing by editing two constants in `frontend/shared/src/typography.ts`:
- `ACTIVE_BENGALI_FONT` — 9 presets (`anek-bangla`, `noto-sans-bengali`, `noto-serif-bengali`, `hind-siliguri`, `tiro-bangla`, `mina`, `baloo-da-2`, `galada`, `shadhinota`).
- `ACTIVE_ENGLISH_FONT` — 9 presets (`plus-jakarta-sans`, `inter`, `times-new-roman`, `merriweather`, `lora`, `source-serif-4`, `ibm-plex-sans`, `dm-sans`, `georgia`).

See [`frontend/shared/assets/fonts/README.md`](../frontend/shared/assets/fonts/README.md) for optional self-hosted `.woff2` / `.ttf` setup (e.g. Shadhinota).

| Role | Size / Line Height | Weight |
|---|---|---|
| Supporting metadata | 12 / 16 | Regular or medium |
| Secondary body | 14 / 20 | Regular |
| Body / button | 16 / 22–26 | Regular / semibold |
| Section heading | 18 / 24 | Bold |
| Screen heading | 20 / 28 | Bold |
| Prominent value | 24 / 32 | Bold (use `tabular-nums`) |
| Sign-in headline | 30 / 38 | Bold |

## Layout, Accessibility & Interaction Standards

- **Touch targets:** Minimum `44×44px` on Web and `44–48dp` on Mobile across all buttons, tabs, voice controls, and form fields.
- **Responsive discipline:** Mobile-first (`320px` / `360px` / `375px` up to `1440px`), zero horizontal overflow, safe-area padding, and keyboard avoidance on mobile modals/forms.
- **Status clarity:** Never rely on color alone — always pair status badges with localized labels and icons, and keep Bangla/English copy free of internal technical jargon or raw HTTP status codes.
- **Voice ergonomics:** All farmer forms, Urgent Visit symptoms, and AI Assistant composers include tap-to-start / tap-to-stop Bangla & English dictation with live timer (`শুনছি… ০:০৪`) and `"লেখা হচ্ছে…"` feedback.
- **Reduced motion & focus:** Respect `prefers-reduced-motion`, preserve visible focus rings (`--brand-hover`), and trap scroll cleanly inside `<dialog>` modals.
