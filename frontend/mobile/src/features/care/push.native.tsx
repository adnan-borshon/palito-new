import { useEffect, useState } from "react";
import { Platform, StyleSheet, View } from "react-native";
import Constants from "expo-constants";
import {
  AndroidImportance,
  setNotificationChannelAsync,
  requestPermissionsAsync,
  getExpoPushTokenAsync,
  getPermissionsAsync,
  addPushTokenListener,
  type DevicePushToken,
} from "expo-notifications";
import { CareFailure, type CareWorkspace } from "@palito/shared/care";
import { AppText, Button as UiButton, Card } from "@/components/ui";
import { colors, spacing } from "@/theme";
import { parsePushRegistration, pushHandle, pushRegistrationStorage, serializePushRegistration } from "./push-registration.native";

const renewalInterval = 7 * 86400000;
const pushProjectId = () => Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;

async function saveRegistration({ workspace, userId, projectId, spoken, previous, active, renew, devicePushToken }: {
  workspace: CareWorkspace; userId: string; projectId: string; spoken: boolean; previous: string | null;
  active: () => boolean; renew?: boolean; devicePushToken?: DevicePushToken;
}) {
  const token = await getExpoPushTokenAsync({ projectId, devicePushToken });
  if (!active() || workspace.view.profile?.userId !== userId) return;
  const { handle } = await workspace.registerPhone(token.data, spoken, projectId, renew ? previous ?? undefined : undefined);
  if (!active() || workspace.view.profile?.userId !== userId) return;
  try {
    if (!renew && previous && previous !== handle) await workspace.revokePhone(previous);
    await pushRegistrationStorage.save({ userId, handle, projectId, spoken, renewedAt: Date.now() });
  } catch (error) {
    await workspace.revokePhone(handle).catch(() => undefined);
    throw error;
  }
}

export function PushRefresh({ workspace, userId }: { workspace: CareWorkspace; userId: string }) {
  useEffect(() => {
    const projectId = pushProjectId();
    if (!projectId) return;
    let live = true;
    const refresh = (devicePushToken?: DevicePushToken) => {
      void serializePushRegistration(async () => {
        if (!live) return;
        const registration = parsePushRegistration(await pushRegistrationStorage.read());
        if (registration?.userId !== userId || registration.projectId !== projectId) return;
        const permission = await getPermissionsAsync();
        if (!live || workspace.view.profile?.userId !== userId) return;
        if (!permission.granted) {
          await workspace.revokePhone(registration.handle);
          await pushRegistrationStorage.clear();
          return;
        }
        if (devicePushToken || Date.now() - registration.renewedAt >= renewalInterval) {
          try {
            await saveRegistration({ workspace, userId, projectId, spoken: registration.spoken, previous: registration.handle,
              active: () => live, renew: true, devicePushToken });
          } catch (error) {
            if (!(error instanceof CareFailure) || ![403, 404].includes(error.status)) throw error;
            await pushRegistrationStorage.clear();
          }
        }
      }).catch(() => { /* The stored registration can be retried when Care becomes active again. */ });
    };
    refresh();
    const subscription = addPushTokenListener(refresh);
    return () => { live = false; subscription.remove(); };
  }, [workspace, userId]);
  return null;
}

export default function PushDevice({
  workspace,
}: {
  workspace: CareWorkspace;
}) {
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  async function register(enabled: boolean, spoken: boolean) {
    setBusy(true);
    try {
      await serializePushRegistration(async () => {
        const userId = workspace.view.profile?.userId;
        if (!userId) return;
        const stored = await pushRegistrationStorage.read();
        const registration = parsePushRegistration(stored);
        const previous = !registration || registration.userId === userId ? pushHandle(stored) : null;
        if (!enabled) {
          if (previous) await workspace.revokePhone(previous);
          if (!registration || registration.userId === userId) await pushRegistrationStorage.clear();
          setMessage("ফোনের বিজ্ঞপ্তি বন্ধ। · Push is off on this phone.");
          return;
        }
        const projectId = pushProjectId();
        if (!projectId) {
          setMessage("এই বিল্ডে বিজ্ঞপ্তি চালু নেই।");
          return;
        }
        if (Platform.OS === "android") {
          for (const sound of ["default", "area", "notice"])
            await setNotificationChannelAsync("palito-" + sound, {
              name:
                sound === "area"
                  ? "এলাকার সতর্কতা"
                  : sound === "notice"
                    ? "বাংলা বার্তা"
                    : "পালিতো",
              importance: AndroidImportance.HIGH,
              sound: sound === "default" ? sound : sound + ".wav",
            });
        }
        if (!(await requestPermissionsAsync()).granted) {
          setMessage("বিজ্ঞপ্তির অনুমতি পাওয়া যায়নি।");
          return;
        }
        await saveRegistration({ workspace, userId, projectId, spoken, previous, active: () => true });
        if (workspace.view.profile?.userId === userId) setMessage("ফোন নিবন্ধিত হয়েছে। · Phone registered.");
      });
    } catch {
      setMessage("পছন্দ থেকে পুশ চালু করুন এবং আবার চেষ্টা করুন।");
    } finally {
      setBusy(false);
    }
  }
  return (
    <Card style={styles.card}>
      <AppText variant="label" color={colors.brandDeep}>
        ফোনের পুশ বিজ্ঞপ্তি · Phone push settings
      </AppText>
      <AppText variant="small" color={colors.muted}>
        প্রথমে পছন্দ থেকে পুশ চালু করুন। বাংলা শব্দ লক স্ক্রিনেও শোনা যেতে পারে।
      </AppText>
      <View style={styles.actions}>
        <UiButton
          variant="secondary"
          icon="notifications-outline"
          disabled={busy}
          title="সাধারণ শব্দ"
          onPress={() => void register(true, false)}
        />
        <UiButton
          variant="primary"
          icon="volume-high-outline"
          disabled={busy}
          title="বাংলা শব্দ"
          onPress={() => void register(true, true)}
        />
        <UiButton
          variant="danger"
          icon="notifications-off-outline"
          disabled={busy}
          title="এই ফোনে বন্ধ করুন"
          onPress={() => void register(false, false)}
        />
      </View>
      {!!message && (
        <AppText variant="small" color={colors.brandDark} accessibilityLiveRegion="polite">
          {message}
        </AppText>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: spacing.sm },
  actions: { gap: spacing.sm },
});
