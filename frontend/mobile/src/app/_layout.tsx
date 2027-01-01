import NotificationEntry from "@/features/care/notification-entry";
import { AiAssistantModal } from "@/features/ai/ai-assistant-modal";
import {
  MobileSessionProvider,
  useMobileSession,
} from "@/features/mobile-session-provider";
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { colors } from '@/theme';
import { useAppFonts } from '@/theme/use-app-fonts';

void SplashScreen.preventAutoHideAsync();
export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <SafeAreaView style={styles.frame}>
        <View style={styles.canvas}>
          <MobileSessionProvider>
            <AppNavigator />
          </MobileSessionProvider>
        </View>
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

function AppNavigator() {
  const fontsReady = useAppFonts();
  const session = useMobileSession();
  useEffect(() => { if (fontsReady) SplashScreen.hide(); }, [fontsReady]);
  if (!fontsReady) return null;
  return <>
    <StatusBar style="dark" />
    <NotificationEntry />
    <Stack
      screenOptions={{
        headerShown: false,
        animation: 'none',
        contentStyle: { backgroundColor: colors.background },
      }}
    />
    <AiAssistantModal
      visible={session.aiOpen}
      onClose={session.closeAi}
      profile={session.profile}
      locale={session.locale}
    />
  </>;
}

const styles = StyleSheet.create({ frame: { flex: 1, backgroundColor: '#DCE6DF', alignItems: 'center' }, canvas: { flex: 1, width: '100%', maxWidth: Platform.OS === 'web' ? 480 : undefined, backgroundColor: colors.background } });
