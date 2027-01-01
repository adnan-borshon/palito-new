/**
 * Palito Developer-Only Typography Configuration
 * ----------------------------------------------
 * Change ACTIVE_BENGALI_FONT and ACTIVE_ENGLISH_FONT below to switch fonts
 * across both Web (Next.js) and Mobile (Expo). End users cannot change these
 * at runtime — this file is strictly developer-controlled.
 *
 * For custom local fonts that are not on Google Fonts (such as Shadhinota or
 * SolaimanLipi), see `frontend/shared/assets/fonts/README.md`.
 */

export type BengaliFontId =
  | 'anek-bangla'
  | 'noto-serif-bengali'
  | 'noto-sans-bengali'
  | 'hind-siliguri'
  | 'tiro-bangla'
  | 'baloo-da-2'
  | 'mina'
  | 'galada'
  | 'shadhinota';

export type EnglishFontId =
  | 'plus-jakarta-sans'
  | 'times-new-roman'
  | 'inter'
  | 'merriweather'
  | 'lora'
  | 'playfair-display'
  | 'dm-sans'
  | 'source-sans-3'
  | 'ibm-plex-sans';

// ============================================================================
// DEVELOPER CONTROLS — Edit these two constants to switch app typography
// ============================================================================
export const ACTIVE_BENGALI_FONT: BengaliFontId = 'anek-bangla';
export const ACTIVE_ENGLISH_FONT: EnglishFontId = 'plus-jakarta-sans';

export interface FontPresetMeta {
  label: string;
  category: 'sans-serif' | 'serif' | 'display';
  /** CSS font-family expression used on Web (`--font-bn-active` / `--font-en-active`). */
  webCssValue: string;
  /** Family names per weight used by Expo / React Native. */
  mobileFamilies: {
    regular: string;
    medium: string;
    semibold: string;
    bold: string;
  };
  /** Optional native platform system family overrides (e.g. Times New Roman on iOS / serif on Android). */
  mobileSystemOverride?: {
    ios: string;
    android: string;
    web: string;
  };
  /** Official Google Fonts TTF URLs used on Mobile only when this preset is active. */
  mobileRemoteTtf?: {
    regular: string;
    medium?: string;
    semibold?: string;
    bold?: string;
  };
  notes: string;
}

const GF_RAW = 'https://raw.githubusercontent.com/google/fonts/main/ofl';

export const BENGALI_FONT_PRESETS: Record<BengaliFontId, FontPresetMeta> = {
  'anek-bangla': {
    label: 'Anek Bangla',
    category: 'sans-serif',
    webCssValue: 'var(--font-anek-bangla)',
    mobileFamilies: {
      regular: 'AnekBangla-Regular',
      medium: 'AnekBangla-Medium',
      semibold: 'AnekBangla-SemiBold',
      bold: 'AnekBangla-Bold',
    },
    notes: 'Default bundled geometric Bangla sans-serif (works 100% offline).',
  },
  'noto-serif-bengali': {
    label: 'Noto Serif Bengali',
    category: 'serif',
    webCssValue: 'var(--font-noto-serif-bengali)',
    mobileFamilies: {
      regular: 'NotoSerifBengali-Regular',
      medium: 'NotoSerifBengali-Medium',
      semibold: 'NotoSerifBengali-SemiBold',
      bold: 'NotoSerifBengali-Bold',
    },
    mobileRemoteTtf: {
      regular: `${GF_RAW}/notoserifbengali/NotoSerifBengali%5Bwdth%2Cwght%5D.ttf`,
    },
    notes: 'Classic editorial book & newspaper Bangla serif (Google Fonts).',
  },
  'noto-sans-bengali': {
    label: 'Noto Sans Bengali',
    category: 'sans-serif',
    webCssValue: 'var(--font-noto-sans-bengali)',
    mobileFamilies: {
      regular: 'NotoSansBengali-Regular',
      medium: 'NotoSansBengali-Medium',
      semibold: 'NotoSansBengali-SemiBold',
      bold: 'NotoSansBengali-Bold',
    },
    mobileRemoteTtf: {
      regular: `${GF_RAW}/notosansbengali/NotoSansBengali%5Bwdth%2Cwght%5D.ttf`,
    },
    notes: 'Crisp, neutral Google UI sans-serif with complete Bangla conjunct coverage.',
  },
  'hind-siliguri': {
    label: 'Hind Siliguri',
    category: 'sans-serif',
    webCssValue: 'var(--font-hind-siliguri)',
    mobileFamilies: {
      regular: 'HindSiliguri-Regular',
      medium: 'HindSiliguri-Medium',
      semibold: 'HindSiliguri-SemiBold',
      bold: 'HindSiliguri-Bold',
    },
    mobileRemoteTtf: {
      regular: `${GF_RAW}/hindsiliguri/HindSiliguri-Regular.ttf`,
      medium: `${GF_RAW}/hindsiliguri/HindSiliguri-Medium.ttf`,
      semibold: `${GF_RAW}/hindsiliguri/HindSiliguri-SemiBold.ttf`,
      bold: `${GF_RAW}/hindsiliguri/HindSiliguri-Bold.ttf`,
    },
    notes: 'Popular modern Bangladeshi UI sans-serif — clean and very readable on mobile.',
  },
  'tiro-bangla': {
    label: 'Tiro Bangla',
    category: 'serif',
    webCssValue: 'var(--font-tiro-bangla)',
    mobileFamilies: {
      regular: 'TiroBangla-Regular',
      medium: 'TiroBangla-Regular',
      semibold: 'TiroBangla-Regular',
      bold: 'TiroBangla-Regular',
    },
    mobileRemoteTtf: {
      regular: `${GF_RAW}/tirobangla/TiroBangla-Regular.ttf`,
    },
    notes: 'Traditional literary print Bangla serif (close heritage feel to Shadhinota/SolaimanLipi).',
  },
  'baloo-da-2': {
    label: 'Baloo Da 2',
    category: 'sans-serif',
    webCssValue: 'var(--font-baloo-da-2)',
    mobileFamilies: {
      regular: 'BalooDa2-Regular',
      medium: 'BalooDa2-Medium',
      semibold: 'BalooDa2-SemiBold',
      bold: 'BalooDa2-Bold',
    },
    mobileRemoteTtf: {
      regular: `${GF_RAW}/balooda2/BalooDa2%5Bwght%5D.ttf`,
    },
    notes: 'Warm, friendly rounded Bangla typeface suited for farmer-facing mobile cards.',
  },
  mina: {
    label: 'Mina',
    category: 'sans-serif',
    webCssValue: 'var(--font-mina)',
    mobileFamilies: {
      regular: 'Mina-Regular',
      medium: 'Mina-Regular',
      semibold: 'Mina-Bold',
      bold: 'Mina-Bold',
    },
    mobileRemoteTtf: {
      regular: `${GF_RAW}/mina/Mina-Regular.ttf`,
      bold: `${GF_RAW}/mina/Mina-Bold.ttf`,
    },
    notes: 'Contemporary geometric Bangla sans-serif with clean uniform strokes.',
  },
  galada: {
    label: 'Galada',
    category: 'display',
    webCssValue: 'var(--font-galada)',
    mobileFamilies: {
      regular: 'Galada-Regular',
      medium: 'Galada-Regular',
      semibold: 'Galada-Regular',
      bold: 'Galada-Regular',
    },
    mobileRemoteTtf: {
      regular: `${GF_RAW}/galada/Galada-Regular.ttf`,
    },
    notes: 'Expressive calligraphic Bangla serif best for traditional branding & headings.',
  },
  shadhinota: {
    label: 'Shadhinota (Custom Local)',
    category: 'serif',
    webCssValue: '"Shadhinota", "SolaimanLipi", "Kalpurush", var(--font-noto-serif-bengali)',
    mobileFamilies: {
      regular: 'Shadhinota-Regular',
      medium: 'Shadhinota-Regular',
      semibold: 'Shadhinota-Bold',
      bold: 'Shadhinota-Bold',
    },
    notes:
      'Custom local Bangla font slot (Shadhinota / SolaimanLipi). Place .woff2/.ttf files per frontend/shared/assets/fonts/README.md; falls back to Noto Serif Bengali on Web.',
  },
};

export const ENGLISH_FONT_PRESETS: Record<EnglishFontId, FontPresetMeta> = {
  'plus-jakarta-sans': {
    label: 'Plus Jakarta Sans',
    category: 'sans-serif',
    webCssValue: 'var(--font-plus-jakarta-sans)',
    mobileFamilies: {
      regular: 'PlusJakartaSans-Regular',
      medium: 'PlusJakartaSans-Regular',
      semibold: 'PlusJakartaSans-SemiBold',
      bold: 'PlusJakartaSans-Bold',
    },
    mobileRemoteTtf: {
      regular: `${GF_RAW}/plusjakartasans/PlusJakartaSans%5Bwght%5D.ttf`,
    },
    notes: 'Default bundled geometric fintech/clinical sans-serif.',
  },
  'times-new-roman': {
    label: 'Times New Roman',
    category: 'serif',
    webCssValue: '"Times New Roman", Times, Georgia, serif',
    mobileFamilies: {
      regular: 'Times New Roman',
      medium: 'Times New Roman',
      semibold: 'Times New Roman',
      bold: 'Times New Roman',
    },
    mobileSystemOverride: {
      ios: 'Times New Roman',
      android: 'serif',
      web: '"Times New Roman", Times, Georgia, serif',
    },
    notes: 'Classic editorial & formal document serif (native OS font, zero download).',
  },
  inter: {
    label: 'Inter',
    category: 'sans-serif',
    webCssValue: 'var(--font-inter)',
    mobileFamilies: {
      regular: 'Inter-Regular',
      medium: 'Inter-Medium',
      semibold: 'Inter-SemiBold',
      bold: 'Inter-Bold',
    },
    mobileRemoteTtf: {
      regular: `${GF_RAW}/inter/Inter%5Bopsz%2Cwght%5D.ttf`,
    },
    notes: 'Gold-standard high-legibility UI sans-serif with crisp tabular numerals.',
  },
  merriweather: {
    label: 'Merriweather',
    category: 'serif',
    webCssValue: 'var(--font-merriweather)',
    mobileFamilies: {
      regular: 'Merriweather-Regular',
      medium: 'Merriweather-Regular',
      semibold: 'Merriweather-Bold',
      bold: 'Merriweather-Bold',
    },
    mobileRemoteTtf: {
      regular: `${GF_RAW}/merriweather/Merriweather%5Bopsz%2Cwdth%2Cwght%5D.ttf`,
    },
    notes: 'Screen-optimized editorial serif with sturdy serifs and generous x-height.',
  },
  lora: {
    label: 'Lora',
    category: 'serif',
    webCssValue: 'var(--font-lora)',
    mobileFamilies: {
      regular: 'Lora-Regular',
      medium: 'Lora-Medium',
      semibold: 'Lora-SemiBold',
      bold: 'Lora-Bold',
    },
    mobileRemoteTtf: {
      regular: `${GF_RAW}/lora/Lora%5Bwght%5D.ttf`,
    },
    notes: 'Warm contemporary literary serif — pairs naturally with Noto Serif Bengali or Tiro Bangla.',
  },
  'playfair-display': {
    label: 'Playfair Display',
    category: 'serif',
    webCssValue: 'var(--font-playfair-display)',
    mobileFamilies: {
      regular: 'PlayfairDisplay-Regular',
      medium: 'PlayfairDisplay-Medium',
      semibold: 'PlayfairDisplay-SemiBold',
      bold: 'PlayfairDisplay-Bold',
    },
    mobileRemoteTtf: {
      regular: `${GF_RAW}/playfairdisplay/PlayfairDisplay%5Bwght%5D.ttf`,
    },
    notes: 'High-contrast classic serif suited for formal editorial presentation.',
  },
  'dm-sans': {
    label: 'DM Sans',
    category: 'sans-serif',
    webCssValue: 'var(--font-dm-sans)',
    mobileFamilies: {
      regular: 'DMSans-Regular',
      medium: 'DMSans-Medium',
      semibold: 'DMSans-SemiBold',
      bold: 'DMSans-Bold',
    },
    mobileRemoteTtf: {
      regular: `${GF_RAW}/dmsans/DMSans%5Bopsz%2Cwght%5D.ttf`,
    },
    notes: 'Minimal low-contrast geometric sans-serif.',
  },
  'source-sans-3': {
    label: 'Source Sans 3',
    category: 'sans-serif',
    webCssValue: 'var(--font-source-sans-3)',
    mobileFamilies: {
      regular: 'SourceSans3-Regular',
      medium: 'SourceSans3-Medium',
      semibold: 'SourceSans3-SemiBold',
      bold: 'SourceSans3-Bold',
    },
    mobileRemoteTtf: {
      regular: `${GF_RAW}/sourcesans3/SourceSans3%5Bwght%5D.ttf`,
    },
    notes: 'Adobe humanist sans-serif designed for dense clinical and financial tables.',
  },
  'ibm-plex-sans': {
    label: 'IBM Plex Sans',
    category: 'sans-serif',
    webCssValue: 'var(--font-ibm-plex-sans)',
    mobileFamilies: {
      regular: 'IBMPlexSans-Regular',
      medium: 'IBMPlexSans-Medium',
      semibold: 'IBMPlexSans-SemiBold',
      bold: 'IBMPlexSans-Bold',
    },
    mobileRemoteTtf: {
      regular: `${GF_RAW}/ibmplexsans/IBMPlexSans%5Bwdth%2Cwght%5D.ttf`,
    },
    notes: 'Precise institutional fintech & banking sans-serif.',
  },
};

export function resolveWebFontVariables(
  bn: BengaliFontId = ACTIVE_BENGALI_FONT,
  en: EnglishFontId = ACTIVE_ENGLISH_FONT,
): { bnCssValue: string; enCssValue: string; fallback: string } {
  const bnMeta = BENGALI_FONT_PRESETS[bn];
  const enMeta = ENGLISH_FONT_PRESETS[en];
  const fallback =
    bnMeta.category === 'serif' || enMeta.category === 'serif'
      ? 'Georgia, serif'
      : 'system-ui, -apple-system, sans-serif';
  return {
    bnCssValue: bnMeta.webCssValue,
    enCssValue: enMeta.webCssValue,
    fallback,
  };
}
