import { lazy, Suspense } from "react";
import { Text } from "react-native";
import { isMobileAuthEnabled } from "@/lib/mobile-session";
const Enabled = lazy(() => import("./screen-enabled.native"));
export default function Care({ operations = false, inboxOnly = false }: { operations?: boolean; inboxOnly?: boolean }) {
  if (!isMobileAuthEnabled())
    return <Text>Sign in on the Palito website to access this workspace.</Text>;
  return (
    <Suspense fallback={<Text>{inboxOnly ? "Loading inbox…" : "Loading care…"}</Text>}>
      <Enabled operations={operations} inboxOnly={inboxOnly} />
    </Suspense>
  );
}
