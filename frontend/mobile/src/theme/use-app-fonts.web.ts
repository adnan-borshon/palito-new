import { FontDisplay, useFonts } from 'expo-font';
import { fonts } from '.';

/* eslint-disable @typescript-eslint/no-require-imports -- Expo Font uses Metro asset IDs for bundled fonts. */
const fontSources = {
  [fonts.regular]: { uri: require('../../../shared/assets/fonts/AnekBangla-Regular.woff2'), display: FontDisplay.SWAP },
  [fonts.medium]: { uri: require('../../../shared/assets/fonts/AnekBangla-Medium.woff2'), display: FontDisplay.SWAP },
  [fonts.semibold]: { uri: require('../../../shared/assets/fonts/AnekBangla-SemiBold.woff2'), display: FontDisplay.SWAP },
  [fonts.bold]: { uri: require('../../../shared/assets/fonts/AnekBangla-Bold.woff2'), display: FontDisplay.SWAP },
};
/* eslint-enable @typescript-eslint/no-require-imports */

export function useAppFonts() {
  useFonts(fontSources);
  return true;
}
