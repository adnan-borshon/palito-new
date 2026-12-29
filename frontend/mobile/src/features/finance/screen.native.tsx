import { lazy, Suspense } from "react";
import { Text } from "react-native";
import { isMobileAuthEnabled } from "@/lib/mobile-session";

const Enabled = lazy(() => import("./screen-enabled.native"));

export default function Finance() {
  if (!isMobileAuthEnabled()) {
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
