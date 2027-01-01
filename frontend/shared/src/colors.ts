/**
 * Palito Canonical Design System Color Tokens
 *
 * Palette identity: "Deep Riverine Pine-Teal + Mineral Stone"
 * Grounded in Bangladesh's agricultural heritage, veterinary clinical authority,
 * and institutional banking trust — deliberately avoiding synthetic default
 * Tailwind emerald/green SaaS presets.
 *
 * Every foreground/background pair meets or exceeds WCAG 2.1 AA (4.5:1+), with
 * primary brand actions and body text meeting WCAG AAA (7:1+) for high-glare
 * outdoor readability on low-cost mobile screens.
 */
export const PALITO_COLORS = {
  // Brand — Deep Riverine Pine-Teal
  brand: "#1B5E52", // 7.58:1 on #FFFFFF (AAA)
  brandDark: "#13483F", // 10.36:1 on #FFFFFF (AAA)
  brandDeep: "#0C302A", // 12.88:1 on #EDF5F3 (AAA)
  brandSurfaceDark: "#154E44", // Elevated KPI tile on dark brand hero
  brandPale: "#EDF5F3", // Soft mineral-teal surface tint
  brandBorder: "#CCE0DB", // Hairline border for tinted brand containers
  brandHoverTint: "#DCECE8", // Hover fill for secondary brand buttons
  brandOnDarkAccent: "#7DD3C0", // High-contrast accent icon on #0C302A

  // Neutrals — Crisp Mineral Stone
  background: "#F6F7F6", // Architectural stone canvas
  surface: "#FFFFFF", // Primary card & sheet surface
  surfaceMuted: "#EFF2F1", // Table headers & secondary row hover
  text: "#17211F", // 16.49:1 primary ink (AAA)
  textSecondary: "#465451", // 7.93:1 secondary copy (AAA)
  muted: "#61706D", // 5.19:1 on white, 4.83:1 on canvas (AA)
  border: "#DDE3E1", // Card & section hairline
  borderStrong: "#C5CECB", // Form input borders
  disabled: "#8F9D99", // Disabled text & subtle chevrons

  // Semantic Status — Harmonized & High-Contrast
  danger: "#B42336", // 6.49:1 Clinical Crimson (AA+)
  dangerDeep: "#911B2B", // Urgent notice copy
  dangerPale: "#FDF2F4", // Soft crimson surface
  dangerHover: "#FADDE2", // Crimson chip hover
  dangerBorder: "#F5CCD3", // Crimson alert border

  warning: "#9A5B13", // 5.15:1 Harvest Ochre (AA)
  warningDeep: "#7A460E", // Warning body text
  warningPale: "#FEF9EE", // Soft ochre wash
  warningBorder: "#F2DCA8", // Warning card border

  info: "#1E4E8C", // 7.58:1 Trust Slate-Blue (AAA)
  infoPale: "#EFF5FC", // Soft info surface
  infoBorder: "#C8DCF4", // Info card border
} as const;

export type PalitoColorToken = keyof typeof PALITO_COLORS;
