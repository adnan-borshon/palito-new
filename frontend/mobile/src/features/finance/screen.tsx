import { Link } from "expo-router";
import { Text, View } from "react-native";

export default function Finance() {
  return (
    <View style={{ padding: 24, gap: 16 }}>
      <Text>
        Sign in on the Palito website to check financial services.
      </Text>
      <Link href="/identity">Sign-in help</Link>
    </View>
  );
}
