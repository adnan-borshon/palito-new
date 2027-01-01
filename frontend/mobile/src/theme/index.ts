import { Platform } from 'react-native';
import {
  ACTIVE_BENGALI_FONT,
  ACTIVE_ENGLISH_FONT,
  BENGALI_FONT_PRESETS,
  ENGLISH_FONT_PRESETS,
  type FontPresetMeta,
} from '@palito/shared/typography';
import type { UiLocale } from '@palito/shared/i18n';

export const colors = {
  brand: '#15803D', brandDark: '#0F602D', brandDeep: '#0A401E', brandPale: '#EBF4EE',
  background: '#F8FAFC', surface: '#FFFFFF', text: '#1F2937', muted: '#64748B',
  border: '#E2E8F0', danger: '#BE123C', dangerPale: '#FFF1F2', warning: '#92400E',
  warningPale: '#FFFBEB', info: '#1D4ED8', infoPale: '#EFF6FF', disabled: '#94A3B8',
} as const;

export interface FontWeightScale {
  readonly regular: string;
  readonly medium: string;
  readonly semibold: string;
  readonly bold: string;
}

function resolvePlatformFonts(preset: FontPresetMeta): FontWeightScale {
  if (preset.mobileSystemOverride) {
    const family =
      Platform.select({
        ios: preset.mobileSystemOverride.ios,
        android: preset.mobileSystemOverride.android,
        default: preset.mobileSystemOverride.web,
      }) ?? preset.mobileSystemOverride.web;
    return { regular: family, medium: family, semibold: family, bold: family };
  }
  return preset.mobileFamilies;
}

/**
 * Active Bengali font scale (controlled by `ACTIVE_BENGALI_FONT` in
 * `frontend/shared/src/typography.ts` — developer-only).
 */
export const fonts: FontWeightScale = resolvePlatformFonts(
  BENGALI_FONT_PRESETS[ACTIVE_BENGALI_FONT],
);

/**
 * Active English font scale (controlled by `ACTIVE_ENGLISH_FONT` in
 * `frontend/shared/src/typography.ts` — developer-only).
 */
export const englishFonts: FontWeightScale = resolvePlatformFonts(
  ENGLISH_FONT_PRESETS[ACTIVE_ENGLISH_FONT],
);

/** Returns the developer-configured font scale for the active UI locale. */
export function getLocaleFonts(locale: UiLocale): FontWeightScale {
  return locale === 'en' ? englishFonts : fonts;
}

export const spacing = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;
export const radii = { sm: 8, md: 12, lg: 16, xl: 24, pill: 999 } as const;
