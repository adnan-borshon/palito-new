import AsyncStorage from "@react-native-async-storage/async-storage";
import { useState } from "react";
import { Button, Platform, Text, View } from "react-native";
import Constants from "expo-constants";
import {
  AndroidImportance,
  setNotificationChannelAsync,
  requestPermissionsAsync,
  getExpoPushTokenAsync,
} from "expo-notifications";
import type { CareWorkspace } from "@palito/shared/care";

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
      const projectId =
        Constants.expoConfig?.extra?.eas?.projectId ??
        Constants.easConfig?.projectId;
      if (!projectId) {
        setMessage("এই বিল্ডে বিজ্ঞপ্তি চালু নেই।");
        return;
      }
      if (Platform.OS === "android" && enabled) {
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
      if (enabled && !(await requestPermissionsAsync()).granted) {
        setMessage("বিজ্ঞপ্তির অনুমতি পাওয়া যায়নি।");
        return;
      }
      const token = await getExpoPushTokenAsync({ projectId });
      const registration = await workspace.registerPhone(token.data, spoken, enabled);
      if (enabled) {
        try {
          await AsyncStorage.setItem("palito.push.handle",registration.handle);
        } catch {
          await workspace.registerPhone(token.data,false,false);
          throw new Error("Storage unavailable");
        }
      } else await AsyncStorage.removeItem("palito.push.handle");
      setMessage(enabled ? "ফোন নিবন্ধিত হয়েছে।" : "ফোনের বিজ্ঞপ্তি বন্ধ।");
    } catch {
      setMessage("পছন্দ থেকে পুশ চালু করুন এবং আবার চেষ্টা করুন।");
    } finally {
      setBusy(false);
    }
  }
  return (
    <View>
      <Text>
        প্রথমে পছন্দ থেকে পুশ চালু করুন। বাংলা শব্দ লক স্ক্রিনেও শোনা যেতে পারে।
      </Text>
      <Button
        disabled={busy}
        title="সাধারণ শব্দ"
        onPress={() => void register(true, false)}
      />
      <Button
        disabled={busy}
        title="বাংলা শব্দ"
        onPress={() => void register(true, true)}
      />
      <Button
        disabled={busy}
        title="এই ফোনে বন্ধ করুন"
        onPress={() => void register(false, false)}
      />
      <Text accessibilityLiveRegion="polite">{message}</Text>
    </View>
  );
}
