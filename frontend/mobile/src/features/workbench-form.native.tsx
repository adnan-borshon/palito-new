import { lazy, Suspense, useState } from "react";
import {
  Pressable,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from "react-native";
import { inferVoiceFieldKind } from "@palito/shared/bangla-voice";
import {
  careMedicineFields,
  type CareField,
  type CareForm,
  type CareProfile,
} from "@palito/shared/care";
import {
  bdtToMinorPoisha,
  formatLocaleBdt,
  formatLocaleNumber,
  localizeText,
  minorPoishaToBdt,
  normalizeLocale,
  t,
} from "@palito/shared/i18n";
import { isMinorCurrencyField } from "@palito/shared/workspace-presentation";
import { Button as UiButton } from "@/components/ui";
import { colors, radii } from "@/theme";

const DictationButton = lazy(() =>
  import("./care/voice.native").then((m) => ({ default: m.DictationButton })),
);

export function NativeWorkbenchForm({
  form,
  profile,
  busy,
  submitting,
  submitLabel,
  checkStyle = "switch",
  onSubmit,
  onDismiss,
}: {
  form: CareForm;
  profile: CareProfile | null;
  busy: boolean;
  submitting: boolean;
  submitLabel: string;
  checkStyle?: "switch" | "checkbox";
  onSubmit: (values: Record<string, string>, formId: number) => void;
  onDismiss: () => void;
}) {
  const locale = normalizeLocale(profile?.locale);

  // Store minor currency fields in whole BDT for intuitive entry (matching Web WorkbenchForm)
  const currencyFieldKeys = new Set(
    form.fields
      .filter((field) => isMinorCurrencyField(field.key, field.label))
      .map((field) => field.key),
  );

  const [values, setValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      form.fields.map((f) => [
        f.key,
        currencyFieldKeys.has(f.key) && f.value
          ? minorPoishaToBdt(f.value)
          : f.value,
      ]),
    ),
  );
  const [count, setCount] = useState(1);
  const medicineFields = form.medicines ? careMedicineFields(count) : [];

  const animalCheckFields = form.fields.filter(
    (field) =>
      field.type === "check" &&
      field.key.startsWith("animal") &&
      field.key !== "animalId",
  );
  const standardFields = form.fields.filter(
    (field) =>
      !(
        field.type === "check" &&
        field.key.startsWith("animal") &&
        field.key !== "animalId"
      ),
  );

  const handleSubmit = () => {
    const outgoing: Record<string, string> = {};
    for (const [key, val] of Object.entries(values)) {
      outgoing[key] = currencyFieldKeys.has(key)
        ? bdtToMinorPoisha(val)
        : val;
    }
    onSubmit(outgoing, form.id);
  };

  const renderField = (field: CareField) => {
    const isCurrency = currencyFieldKeys.has(field.key);
    const rawValue = values[field.key] ?? "";
    const minorPreview = isCurrency ? bdtToMinorPoisha(rawValue) : "";
    const formattedBdt =
      isCurrency && /^\d+$/.test(minorPreview)
        ? formatLocaleBdt(minorPreview, locale, { comma: true })
        : "";

    const rawLabel = localizeText(field.label, locale);
    const displayLabel = isCurrency
      ? rawLabel
          .replace(/\s*\(poisha;?\s*100\s*=\s*BDT\s*1\)/i, " (BDT)")
          .replace(/\bin poisha\b/i, "(BDT)")
      : rawLabel;

    const placeholder = isCurrency
      ? t(locale, "যেমন: ৫০০০০", "e.g. 50000")
      : field.type === "date"
        ? "YYYY-MM-DD"
        : field.type === "time"
          ? "HH:MM (e.g. 14:00)"
          : undefined;

    return (
      <View key={field.key} style={{ gap: 6 }}>
        {field.type !== "check" && (
          <Text style={styles.text}>{displayLabel}</Text>
        )}
        {!busy &&
          (profile?.memberships?.length ?? 0) === 0 &&
          profile?.features?.voice &&
          ["text", "multiline", "number"].includes(field.type ?? "text") && (
            <Suspense fallback={null}>
              <DictationButton
                label={displayLabel}
                numeric={field.type === "number" || isCurrency}
                fieldKind={inferVoiceFieldKind(field.key, {
                  label: field.label,
                  numeric: field.type === "number",
                  isCurrency,
                })}
                locale={locale}
                onText={(value) =>
                  setValues((previous) => ({
                    ...previous,
                    [field.key]: value,
                  }))
                }
              />
            </Suspense>
          )}
        {field.type === "check" ? (
          checkStyle === "checkbox" ? (
            <Pressable
              accessibilityRole="checkbox"
              accessibilityLabel={displayLabel}
              accessibilityState={{
                checked: values[field.key] === "true",
                disabled: busy,
              }}
              disabled={busy}
              style={styles.input}
              onPress={() =>
                setValues({
                  ...values,
                  [field.key]: String(values[field.key] !== "true"),
                })
              }
            >
              <Text style={styles.text}>
                {values[field.key] === "true" ? "☑ " : "☐ "}
                {displayLabel}
              </Text>
            </Pressable>
          ) : (
            <View style={styles.switchRow}>
              <Text style={styles.switchLabel}>{displayLabel}</Text>
              <Switch
                disabled={busy}
                accessibilityLabel={displayLabel}
                value={values[field.key] === "true"}
                onValueChange={(v) =>
                  setValues({ ...values, [field.key]: String(v) })
                }
              />
            </View>
          )
        ) : field.type === "select" ? (
          <View style={styles.chipGrid}>
            {field.options
              ?.filter((option) => field.optional || option.value)
              .map((option) => {
                const selected =
                  (values[field.key] ?? field.value) === option.value;
                const optionLabel = localizeText(option.label, locale);
                return (
                  <Pressable
                    key={option.value}
                    accessibilityRole="radio"
                    accessibilityLabel={`${displayLabel}: ${optionLabel}`}
                    accessibilityState={{ checked: selected, disabled: busy }}
                    disabled={busy}
                    onPress={() =>
                      setValues({ ...values, [field.key]: option.value })
                    }
                    style={[styles.chip, selected && styles.chipSelected]}
                  >
                    <Text
                      style={[
                        styles.chipText,
                        selected && styles.chipTextSelected,
                      ]}
                    >
                      {selected ? "✓ " : ""}
                      {optionLabel}
                    </Text>
                  </Pressable>
                );
              })}
          </View>
        ) : (
          <TextInput
            style={styles.input}
            accessibilityLabel={displayLabel}
            value={rawValue}
            placeholder={placeholder}
            placeholderTextColor={colors.muted}
            onChangeText={(v) => setValues({ ...values, [field.key]: v })}
            editable={!busy}
            secureTextEntry={field.type === "secret"}
            multiline={field.type === "multiline"}
            keyboardType={
              field.type === "number" || isCurrency ? "decimal-pad" : "default"
            }
            autoCapitalize="none"
            maxLength={field.maxLength ?? 4000}
          />
        )}
        {!!formattedBdt && (
          <Text style={styles.helper}>
            {t(
              locale,
              `মোট পরিমাণ: ${formattedBdt}`,
              `Amount: ${formattedBdt}`,
            )}
          </Text>
        )}
        {field.key === "followUpAt" && (
          <Text style={styles.mutedHint}>
            {t(
              locale,
              "বাংলাদেশ তারিখ YYYY-MM-DD (সকাল ৯:০০) অথবা ISO UTC গ্রহণযোগ্য।",
              "YYYY-MM-DD (09:00 Dhaka) or ISO UTC accepted.",
            )}
          </Text>
        )}
      </View>
    );
  };

  return (
    <View style={styles.card}>
      <Text accessibilityRole="header" style={styles.title}>
        {localizeText(form.title, locale)}
      </Text>
      {standardFields.map(renderField)}
      {animalCheckFields.length > 0 && (
        <View style={styles.subCard}>
          <Text style={styles.subCardTitle}>
            {t(
              locale,
              `পশু নির্বাচন (${formatLocaleNumber(animalCheckFields.length, locale)})`,
              `Select animals (${animalCheckFields.length})`,
            )}
          </Text>
          {animalCheckFields.map(renderField)}
        </View>
      )}
      {form.medicines &&
        Array.from({ length: count }, (_, idx) => (
          <View key={idx} style={styles.subCard}>
            <Text style={styles.subCardTitle}>
              {t(
                locale,
                `ওষুধ #${formatLocaleNumber(idx + 1, locale)}`,
                `Medicine #${idx + 1}`,
              )}
            </Text>
            {medicineFields.slice(idx * 4, idx * 4 + 4).map(renderField)}
          </View>
        ))}
      {form.medicines && (
        <>
          <UiButton
            variant="secondary"
            icon="add-circle-outline"
            title={t(locale, "ওষুধ যোগ করুন", "Add medicine")}
            disabled={busy || count >= 20}
            onPress={() => setCount(count + 1)}
          />
          {count > 1 && (
            <UiButton
              variant="ghost"
              title={t(locale, "শেষ ওষুধ সরান", "Remove last medicine")}
              disabled={busy}
              onPress={() => {
                setValues(
                  Object.fromEntries(
                    Object.entries(values).filter(
                      ([k]) => !k.startsWith(`medicine${count - 1}`),
                    ),
                  ),
                );
                setCount(count - 1);
              }}
            />
          )}
        </>
      )}
      <UiButton
        variant="primary"
        icon="checkmark-circle-outline"
        title={localizeText(submitLabel, locale)}
        disabled={busy}
        onPress={handleSubmit}
      />
      <UiButton
        variant="ghost"
        title={t(locale, "বন্ধ করুন", "Close form")}
        disabled={submitting}
        onPress={onDismiss}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    padding: 16,
    gap: 12,
    backgroundColor: colors.surface,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.border,
  },
  title: { fontSize: 20, fontWeight: "700", color: colors.brandDeep },
  input: {
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.background,
    padding: 12,
    borderRadius: radii.md,
    minHeight: 48,
    fontSize: 16,
    color: colors.text,
  },
  text: { fontSize: 15, color: colors.text },
  helper: { fontSize: 13, fontWeight: "600", color: colors.brandDark },
  mutedHint: { fontSize: 12, color: colors.muted },
  switchRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.background,
    borderRadius: radii.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
    minHeight: 48,
  },
  switchLabel: { flex: 1, fontSize: 15, color: colors.text },
  chipGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    padding: 8,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.background,
  },
  chip: {
    minHeight: 44,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: radii.sm,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    justifyContent: "center",
  },
  chipSelected: {
    borderColor: colors.brand,
    backgroundColor: colors.brandPale,
  },
  chipText: { fontSize: 14, color: colors.text, fontWeight: "500" },
  chipTextSelected: { color: colors.brandDeep, fontWeight: "700" },
  subCard: {
    padding: 12,
    gap: 10,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: "#CCE0DB",
    backgroundColor: colors.background,
  },
  subCardTitle: { fontSize: 13, fontWeight: "700", color: colors.brandDark },
});
