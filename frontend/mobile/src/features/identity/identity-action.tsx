import { Pressable, StyleSheet, Text } from "react-native";
import { colors } from "@/theme";

type Props = {
  title: string;
  onPress: () => void;
  disabled?: boolean;
  selected?: boolean;
  primary?: boolean;
};

export function IdentityAction({ title, onPress, disabled = false, selected, primary }: Props) {
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ disabled, selected }}
      disabled={disabled} onPress={onPress}
      style={({ pressed }) => [
        styles.button, selected && styles.selected, primary && styles.primary,
        disabled && styles.disabled, pressed && styles.pressed,
      ]}>
      <Text style={[styles.label, primary && styles.light, disabled && styles.inactive]}>{title}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: { minHeight: 48, justifyContent: "center", padding: 12, borderRadius: 10, borderColor: colors.brandDark, borderWidth: 1 },
  selected: { borderWidth: 2, backgroundColor: colors.brandPale },
  primary: { backgroundColor: colors.brandDark },
  disabled: { backgroundColor: colors.border, borderColor: colors.disabled },
  pressed: { opacity: 0.8 },
  label: { color: colors.brandDark, fontSize: 16, fontWeight: "600", textAlign: "center" },
  light: { color: colors.surface },
  inactive: { color: "#465451" },
});
