import { useFonts } from 'expo-font';
import { fonts } from '.';

const fontSources = {
  [fonts.regular]: require('@/assets/palito/fonts/AnekBangla-Regular.ttf'),
  [fonts.medium]: require('@/assets/palito/fonts/AnekBangla-Medium.ttf'),
  [fonts.semibold]: require('@/assets/palito/fonts/AnekBangla-SemiBold.ttf'),
  [fonts.bold]: require('@/assets/palito/fonts/AnekBangla-Bold.ttf'),
};

export function useAppFonts() {
  // Native builds already embed these names. Expo Go loads the same faces at runtime.
  const [loaded, error] = useFonts(fontSources);
  return loaded || error !== null;
}
