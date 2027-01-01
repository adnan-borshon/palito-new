import type { CSSProperties } from 'react';
import localFont from 'next/font/local';
import {
  Baloo_Da_2,
  DM_Sans,
  Galada,
  Hind_Siliguri,
  IBM_Plex_Sans,
  Inter,
  Lora,
  Merriweather,
  Mina,
  Noto_Sans_Bengali,
  Noto_Serif_Bengali,
  Playfair_Display,
  Source_Sans_3,
  Tiro_Bangla,
} from 'next/font/google';
import {
  ACTIVE_BENGALI_FONT,
  ACTIVE_ENGLISH_FONT,
  resolveWebFontVariables,
  type BengaliFontId,
  type EnglishFontId,
} from '@palito/shared/typography';

// Bundled offline default fonts
const anekBangla = localFont({
  src: [
    { path: '../../../shared/assets/fonts/AnekBangla-Regular.woff2', weight: '400' },
    { path: '../../../shared/assets/fonts/AnekBangla-Medium.woff2', weight: '500' },
    { path: '../../../shared/assets/fonts/AnekBangla-SemiBold.woff2', weight: '600' },
    { path: '../../../shared/assets/fonts/AnekBangla-Bold.woff2', weight: '700' },
  ],
  variable: '--font-anek-bangla',
  display: 'swap',
  preload: false,
  adjustFontFallback: false,
});

const plusJakartaSans = localFont({
  src: [
    { path: '../../../shared/assets/fonts/PlusJakartaSans-Regular.woff2', weight: '400' },
    { path: '../../../shared/assets/fonts/PlusJakartaSans-SemiBold.woff2', weight: '600' },
    { path: '../../../shared/assets/fonts/PlusJakartaSans-Bold.woff2', weight: '700' },
  ],
  variable: '--font-plus-jakarta-sans',
  display: 'swap',
  preload: false,
  adjustFontFallback: false,
});

// Developer-selectable Bengali Google Fonts (self-hosted at build time; only loaded by browser when active)
const notoSerifBengali = Noto_Serif_Bengali({
  subsets: ['bengali', 'latin'],
  variable: '--font-noto-serif-bengali',
  display: 'swap',
  preload: false,
});

const notoSansBengali = Noto_Sans_Bengali({
  subsets: ['bengali', 'latin'],
  variable: '--font-noto-sans-bengali',
  display: 'swap',
  preload: false,
});

const hindSiliguri = Hind_Siliguri({
  subsets: ['bengali', 'latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-hind-siliguri',
  display: 'swap',
  preload: false,
});

const tiroBangla = Tiro_Bangla({
  subsets: ['bengali', 'latin'],
  weight: '400',
  variable: '--font-tiro-bangla',
  display: 'swap',
  preload: false,
});

const balooDa2 = Baloo_Da_2({
  subsets: ['bengali', 'latin'],
  variable: '--font-baloo-da-2',
  display: 'swap',
  preload: false,
});

const mina = Mina({
  subsets: ['bengali', 'latin'],
  weight: ['400', '700'],
  variable: '--font-mina',
  display: 'swap',
  preload: false,
});

const galada = Galada({
  subsets: ['bengali', 'latin'],
  weight: '400',
  variable: '--font-galada',
  display: 'swap',
  preload: false,
});

// Developer-selectable English Google Fonts (self-hosted at build time; only loaded by browser when active)
const inter = Inter({
  subsets: ['latin'],
  variable: '--font-inter',
  display: 'swap',
  preload: false,
});

const merriweather = Merriweather({
  subsets: ['latin'],
  variable: '--font-merriweather',
  display: 'swap',
  preload: false,
});

const lora = Lora({
  subsets: ['latin'],
  variable: '--font-lora',
  display: 'swap',
  preload: false,
});

const playfairDisplay = Playfair_Display({
  subsets: ['latin'],
  variable: '--font-playfair-display',
  display: 'swap',
  preload: false,
});

const dmSans = DM_Sans({
  subsets: ['latin'],
  variable: '--font-dm-sans',
  display: 'swap',
  preload: false,
});

const sourceSans3 = Source_Sans_3({
  subsets: ['latin'],
  variable: '--font-source-sans-3',
  display: 'swap',
  preload: false,
});

const ibmPlexSans = IBM_Plex_Sans({
  subsets: ['latin'],
  variable: '--font-ibm-plex-sans',
  display: 'swap',
  preload: false,
});

const BENGALI_CLASS_MAP: Record<BengaliFontId, string> = {
  'anek-bangla': anekBangla.variable,
  'noto-serif-bengali': notoSerifBengali.variable,
  'noto-sans-bengali': notoSansBengali.variable,
  'hind-siliguri': hindSiliguri.variable,
  'tiro-bangla': tiroBangla.variable,
  'baloo-da-2': balooDa2.variable,
  mina: mina.variable,
  galada: galada.variable,
  // Shadhinota falls back to Noto Serif Bengali until local Shadhinota .woff2 files are placed in /public/fonts
  shadhinota: notoSerifBengali.variable,
};

const ENGLISH_CLASS_MAP: Record<EnglishFontId, string> = {
  'plus-jakarta-sans': plusJakartaSans.variable,
  'times-new-roman': '',
  inter: inter.variable,
  merriweather: merriweather.variable,
  lora: lora.variable,
  'playfair-display': playfairDisplay.variable,
  'dm-sans': dmSans.variable,
  'source-sans-3': sourceSans3.variable,
  'ibm-plex-sans': ibmPlexSans.variable,
};

export const activeFontClassNames = [
  BENGALI_CLASS_MAP[ACTIVE_BENGALI_FONT],
  ENGLISH_CLASS_MAP[ACTIVE_ENGLISH_FONT],
]
  .filter(Boolean)
  .join(' ');

const resolved = resolveWebFontVariables(ACTIVE_BENGALI_FONT, ACTIVE_ENGLISH_FONT);

export const activeFontStyle = {
  '--font-bn-active': resolved.bnCssValue,
  '--font-en-active': resolved.enCssValue,
  '--font-fallback-active': resolved.fallback,
} as CSSProperties;
