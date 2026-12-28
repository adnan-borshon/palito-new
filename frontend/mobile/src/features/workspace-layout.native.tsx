import { Link } from "expo-router";
import { Image, StyleSheet, View } from "react-native";
import type { CareAction, CareCard, CareMetric, CareProfile } from "@palito/shared/care";
import { workspaceLinks, type WorkspaceArea } from "@palito/shared/workspace-navigation";
import { AppText, Button, Card, Icon, type IconName } from "@/components/ui";
import { colors, fonts, radii, spacing } from "@/theme";

const mark = require("@/assets/palito/images/palito-mark.png");

export function WorkspaceHeader({ area, profile, title, refresh, busy }: {
  area: WorkspaceArea;
  profile: CareProfile | null;
  title: string;
  refresh: CareAction;
  busy: boolean;
}) {
  return (
    <>
      <View style={styles.brand}>
        <Image source={mark} style={styles.mark} resizeMode="contain" accessible={false} />
        <AppText variant="heading" color={colors.brandDark}>পালিতো · Palito</AppText>
      </View>
      <View style={styles.row}>
        {workspaceLinks(profile).map(link => <Link key={link.area} href={link.href}
          accessibilityState={{ selected: link.area === area }}
          style={[styles.link, link.area === area && styles.activeLink]}>{link.label}</Link>)}
        <Link style={styles.link} href="/identity">Sign-in &amp; account</Link>
        {!profile && <Link style={styles.link} href="/staff-identity">Staff MFA sign-in</Link>}
      </View>
      <Card style={styles.hero}>
        <AppText variant="hero" accessibilityRole="header" color={colors.brandDark}>{title}</AppText>
        {profile && <AppText variant="body">{profile.displayName}</AppText>}
        <Button title={refresh.label} variant="secondary" icon="refresh-outline" disabled={busy} onPress={refresh.run} />
      </Card>
    </>
  );
}

const metricIcons: Record<CareMetric["kind"], IconName> = {
  farm: "home-outline", animal: "paw-outline", visit: "calendar-outline", request: "document-text-outline",
};
export function WorkspaceOverview({ metrics }: { metrics: readonly CareMetric[] }) {
  return <View style={styles.row} accessibilityLabel="Care overview">
    {metrics.map(metric => (
      <Card key={metric.kind} style={styles.metric}>
        <Icon name={metricIcons[metric.kind]} size={19} />
        <AppText variant="title">{metric.value}</AppText>
        <AppText variant="small" color={colors.muted}>{metric.label}</AppText>
      </Card>
    ))}
  </View>;
}

export function WorkspaceActions({ actions, busy }: { actions: readonly CareAction[]; busy: boolean }) {
  const grouped = actions.length > 4;
  return actions.length ? <View style={grouped ? styles.row : styles.actions}>
    {actions.map(action => <Button key={action.label} title={action.label} variant={action.urgent ? "primary" : "secondary"}
      style={grouped ? styles.quickAction : undefined} disabled={busy} onPress={action.run} />)}
  </View> : null;
}

export function WorkspaceRecords({ cards, busy }: { cards: readonly CareCard[]; busy: boolean }) {
  return <>{cards.map(record => (
    <Card key={record.id} style={styles.record}>
      <AppText variant="heading" accessibilityRole="header">{record.title}</AppText>
      {record.lines.map((line, index) => <AppText key={index}>{line}</AppText>)}
      <WorkspaceActions actions={record.actions} busy={busy} />
    </Card>
  ))}</>;
}

const styles = StyleSheet.create({
  brand: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  mark: { width: 36, height: 36 },
  row: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  link: {
    minHeight: 44, paddingVertical: spacing.sm, paddingHorizontal: spacing.md,
    color: colors.brandDark, fontFamily: fonts.semibold, fontSize: 16, borderRadius: radii.sm,
  },
  activeLink: { backgroundColor: colors.brandPale },
  hero: { backgroundColor: colors.brandPale, borderColor: "#D8E9DE", gap: spacing.md },
  metric: { flexGrow: 1, flexBasis: 110, gap: spacing.xs },
  actions: { gap: spacing.sm },
  quickAction: { flexBasis: 136, flexGrow: 1, minHeight: 52, paddingHorizontal: spacing.sm },
  record: { gap: spacing.sm },
});
