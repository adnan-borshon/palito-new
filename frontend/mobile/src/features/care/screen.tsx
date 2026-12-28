import { Link } from "expo-router";
import { Text, View } from "react-native";
export default function Care({ operations = false }: { operations?: boolean }) {
  return (
    <View style={{ padding: 24, gap: 16 }}>
      <Text>
        {operations ? "Sign in on the Palito website to open administration." :
          "Sign in on the Palito website to manage your farm and animal care."}
      </Text>
      <Link href="/identity">Sign-in help</Link>
    </View>
  );
}
