import { lazy, Suspense } from "react";
import Constants from "expo-constants";
import { Text } from "react-native";
import type { SpokenView } from "@palito/shared/bangla-voice";
const Voice = lazy(() => import("./voice.native"));
export default function SampleVoice({ view }: { view: SpokenView }) {
  if (Constants.executionEnvironment === "storeClient")
    return <Text>Voice input needs a development build.</Text>;
  return (
    <Suspense fallback={null}>
      <Voice view={view} operations />
    </Suspense>
  );
}
