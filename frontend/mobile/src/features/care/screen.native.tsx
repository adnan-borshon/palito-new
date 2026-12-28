import { lazy, Suspense } from "react";
import { Text } from "react-native";
const Enabled = lazy(() => import("./screen-enabled.native"));
export default function Care({ operations = false, inboxOnly = false }: { operations?: boolean; inboxOnly?: boolean }) {
  if (process.env.EXPO_PUBLIC_FIREBASE_NATIVE_ENABLED !== "true")
    return <Text>Sign in on the Palito website to access this workspace.</Text>;
  return (
    <Suspense fallback={<Text>{inboxOnly ? "Loading inbox…" : "Loading care…"}</Text>}>
      <Enabled operations={operations} inboxOnly={inboxOnly} />
    </Suspense>
  );
}
