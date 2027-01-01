import { FontDisplay, useFonts, type FontSource } from 'expo-font';
import {
  ACTIVE_BENGALI_FONT,
  ACTIVE_ENGLISH_FONT,
  BENGALI_FONT_PRESETS,
  ENGLISH_FONT_PRESETS,
  type FontPresetMeta,
} from '@palito/shared/typography';

function buildRemoteWebFontMap(preset: FontPresetMeta): Record<string, FontSource> {
  if (!preset.mobileRemoteTtf || preset.mobileSystemOverride) return {};
  const remote = preset.mobileRemoteTtf;
  const f = preset.mobileFamilies;
  return {
    [f.regular]: { uri: remote.regular, display: FontDisplay.SWAP },
    [f.medium]: { uri: remote.medium ?? remote.regular, display: FontDisplay.SWAP },
    [f.semibold]: { uri: remote.semibold ?? remote.bold ?? remote.regular, display: FontDisplay.SWAP },
    [f.bold]: { uri: remote.bold ?? remote.regular, display: FontDisplay.SWAP },
  };
}

/* eslint-disable @typescript-eslint/no-require-imports -- Expo Font uses Metro asset IDs for bundled fonts. */
const bundledWebFonts: Record<string, FontSource> = {
  'AnekBangla-Regular': { uri: require('../../../shared/assets/fonts/AnekBangla-Regular.woff2'), display: FontDisplay.SWAP },
  'AnekBangla-Medium': { uri: require('../../../shared/assets/fonts/AnekBangla-Medium.woff2'), display: FontDisplay.SWAP },
  'AnekBangla-SemiBold': { uri: require('../../../shared/assets/fonts/AnekBangla-SemiBold.woff2'), display: FontDisplay.SWAP },
  'AnekBangla-Bold': { uri: require('../../../shared/assets/fonts/AnekBangla-Bold.woff2'), display: FontDisplay.SWAP },
  'PlusJakartaSans-Regular': { uri: require('../../../shared/assets/fonts/PlusJakartaSans-Regular.woff2'), display: FontDisplay.SWAP },
  'PlusJakartaSans-SemiBold': { uri: require('../../../shared/assets/fonts/PlusJakartaSans-SemiBold.woff2'), display: FontDisplay.SWAP },
  'PlusJakartaSans-Bold': { uri: require('../../../shared/assets/fonts/PlusJakartaSans-Bold.woff2'), display: FontDisplay.SWAP },
};
/* eslint-enable @typescript-eslint/no-require-imports */

const fontSources: Record<string, FontSource> = {
  ...bundledWebFonts,
  ...(ACTIVE_BENGALI_FONT !== 'anek-bangla'
    ? buildRemoteWebFontMap(BENGALI_FONT_PRESETS[ACTIVE_BENGALI_FONT])
    : {}),
  ...(ACTIVE_ENGLISH_FONT !== 'plus-jakarta-sans'
    ? buildRemoteWebFontMap(ENGLISH_FONT_PRESETS[ACTIVE_ENGLISH_FONT])
    : {}),
};

export function useAppFonts() {
  useFonts(fontSources);
  return true;
}
