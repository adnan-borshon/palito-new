import NotificationEntry from "@/features/care/notification-entry";
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { DemoProvider } from '@/providers/demo';
import { colors } from '@/theme';
import { useAppFonts } from '@/theme/use-app-fonts';

void SplashScreen.preventAutoHideAsync();
export default function RootLayout() {
  return <SafeAreaProvider><View style={styles.frame}><View style={styles.canvas}><DemoProvider>
    <AppNavigator />
  </DemoProvider></View></View></SafeAreaProvider>;
}

function AppNavigator() {
  const fontsReady = useAppFonts();
  useEffect(() => { if (fontsReady) SplashScreen.hide(); }, [fontsReady]);
  if (!fontsReady) return null;
  return <>
    <StatusBar style="dark" />
    <NotificationEntry />
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.background } }} />
  </>;
}

const styles = StyleSheet.create({ frame: { flex: 1, backgroundColor: '#DCE6DF', alignItems: 'center' }, canvas: { flex: 1, width: '100%', maxWidth: Platform.OS === 'web' ? 480 : undefined, backgroundColor: colors.background } });
