import { useFonts, type FontSource } from 'expo-font';
import {
  ACTIVE_BENGALI_FONT,
  ACTIVE_ENGLISH_FONT,
  BENGALI_FONT_PRESETS,
  ENGLISH_FONT_PRESETS,
  type FontPresetMeta,
} from '@palito/shared/typography';

function buildRemoteFontMap(preset: FontPresetMeta): Record<string, FontSource> {
  if (!preset.mobileRemoteTtf || preset.mobileSystemOverride) return {};
  const remote = preset.mobileRemoteTtf;
  const f = preset.mobileFamilies;
  return {
    [f.regular]: { uri: remote.regular },
    [f.medium]: { uri: remote.medium ?? remote.regular },
    [f.semibold]: { uri: remote.semibold ?? remote.bold ?? remote.regular },
    [f.bold]: { uri: remote.bold ?? remote.regular },
  };
}

const bundledAnekBangla: Record<string, FontSource> = {
  'AnekBangla-Regular': require('@/assets/palito/fonts/AnekBangla-Regular.ttf'),
  'AnekBangla-Medium': require('@/assets/palito/fonts/AnekBangla-Medium.ttf'),
  'AnekBangla-SemiBold': require('@/assets/palito/fonts/AnekBangla-SemiBold.ttf'),
  'AnekBangla-Bold': require('@/assets/palito/fonts/AnekBangla-Bold.ttf'),
};

/*
 * Optional local Shadhinota font drop-in (see frontend/shared/assets/fonts/README.md):
 * Place Shadhinota-Regular.ttf & Shadhinota-Bold.ttf in frontend/mobile/assets/palito/fonts/,
 * then uncomment below and set ACTIVE_BENGALI_FONT = 'shadhinota' in frontend/shared/src/typography.ts.
 *
 * const bundledShadhinota: Record<string, FontSource> = {
 *   'Shadhinota-Regular': require('@/assets/palito/fonts/Shadhinota-Regular.ttf'),
 *   'Shadhinota-Bold': require('@/assets/palito/fonts/Shadhinota-Bold.ttf'),
 * };
 */

const fontSources: Record<string, FontSource> = {
  ...bundledAnekBangla,
  ...(ACTIVE_BENGALI_FONT !== 'anek-bangla'
    ? buildRemoteFontMap(BENGALI_FONT_PRESETS[ACTIVE_BENGALI_FONT])
    : {}),
  ...(ACTIVE_ENGLISH_FONT !== 'plus-jakarta-sans'
    ? buildRemoteFontMap(ENGLISH_FONT_PRESETS[ACTIVE_ENGLISH_FONT])
    : {}),
};

export function useAppFonts() {
  // Native builds embed bundled fonts; Expo Go loads active developer presets at runtime.
  const [loaded, error] = useFonts(fontSources);
  return loaded || error !== null;
}
