import { Link } from "expo-router";
import { Image, ScrollView, StyleSheet, View } from "react-native";
import { AppText, Badge, Card } from "@/components/ui";
import { colors, radii, spacing } from "@/theme";

const mark = require("@/assets/palito/images/palito-mark.png");
const onboarding = require("@/assets/palito/images/onboarding-orbit.png");

export function MobileWebCompanion({
  title,
  badge,
  description,
}: {
  title: string;
  badge: string;
  description: string;
}) {
  return (
    <ScrollView contentContainerStyle={styles.page}>
      <View style={styles.shell}>
        <View style={styles.hero}>
          <View style={styles.brandRow}>
            <View style={styles.markWrap}>
              <Image source={mark} style={styles.mark} resizeMode="contain" accessible={false} />
            </View>
            <View style={styles.flex}>
              <AppText variant="heading" color={colors.surface}>
                পালিতো · Palito
              </AppText>
              <AppText variant="caption" color="#D8E9DE">
                Livestock Health, Care &amp; Financial Platform
              </AppText>
            </View>
          </View>
          <View style={styles.artWrap}>
            <Image source={onboarding} style={styles.art} resizeMode="contain" accessible={false} />
          </View>
        </View>

        <Card style={styles.card}>
          <Badge tone="success">{badge}</Badge>
          <AppText variant="title" accessibilityRole="header" color={colors.brandDeep}>
            {title}
          </AppText>
          <AppText variant="body" color={colors.muted}>
            {description}
          </AppText>

          <View style={styles.group}>
            <AppText variant="caption" color={colors.muted}>
              প্রবেশ করুন · Sign in
            </AppText>
            <View style={styles.links}>
              <Link style={styles.primaryLink} href="/identity">
                খামারি সাইন ইন · Farmer sign-in
              </Link>
              <Link style={styles.link} href="/staff-identity">
                স্টাফ ও পার্টনার পোর্টাল · Staff MFA sign-in
              </Link>
            </View>
          </View>

          <View style={styles.group}>
            <AppText variant="caption" color={colors.muted}>
              কর্মক্ষেত্র · Workspaces (after sign-in)
            </AppText>
            <View style={styles.links}>
              <Link style={styles.link} href="/care">
                খামার ও চিকিৎসা · Farm &amp; care
              </Link>
              <Link style={styles.link} href="/finance">
                আর্থিক সেবা · Financial services
              </Link>
              <Link style={styles.link} href="/operations">
                প্রশাসন · Administration
              </Link>
              <Link style={styles.link} href="/inbox">
                বিজ্ঞপ্তি ও সহায়তা · Inbox &amp; support
              </Link>
            </View>
          </View>
        </Card>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: {
    flexGrow: 1,
    padding: spacing.lg,
    backgroundColor: colors.background,
    alignItems: "center",
    justifyContent: "center",
  },
  shell: {
    width: "100%",
    maxWidth: 480,
    gap: spacing.lg,
  },
  hero: {
    backgroundColor: colors.brandDeep,
    borderRadius: radii.lg,
    padding: spacing.lg,
    gap: spacing.md,
  },
  brandRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
  },
  flex: { flex: 1 },
  markWrap: {
    width: 44,
    height: 44,
    borderRadius: radii.md,
    backgroundColor: colors.surface,
    padding: 6,
    alignItems: "center",
    justifyContent: "center",
  },
  mark: { width: 32, height: 32 },
  artWrap: {
    backgroundColor: colors.brandPale,
    borderRadius: radii.md,
    padding: spacing.md,
    alignItems: "center",
  },
  art: { width: 180, height: 140 },
  card: { gap: spacing.md },
  group: { gap: spacing.xs, paddingTop: spacing.xs },
  links: { gap: spacing.sm },
  primaryLink: {
    minHeight: 48,
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: radii.md,
    backgroundColor: colors.brand,
    color: colors.surface,
    fontSize: 15,
    fontWeight: "700",
  },
  link: {
    minHeight: 48,
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: radii.md,
    backgroundColor: colors.brandPale,
    borderWidth: 1,
    borderColor: "#D8E9DE",
    color: colors.brandDeep,
    fontSize: 15,
    fontWeight: "600",
  },
});
