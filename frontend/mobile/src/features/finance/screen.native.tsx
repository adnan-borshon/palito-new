import { lazy, Suspense } from "react";
import { Text } from "react-native";

const Enabled = lazy(() => import("./screen-enabled.native"));

export default function Finance() {
  if (process.env.EXPO_PUBLIC_FIREBASE_NATIVE_ENABLED !== "true") {
    return (
      <Text>
        Financial services are unavailable in this version of the app.
      </Text>
    );
  }
  return (
    <Suspense fallback={<Text>Checking financial services…</Text>}>
      <Enabled />
    </Suspense>
  );
}
