import { Link } from "expo-router";
import { Image, StyleSheet, View } from "react-native";
import type {
  CareAction,
  CareCard,
  CareMetric,
  CareProfile,
} from "@palito/shared/care";
import {
  workspaceLinks,
  type WorkspaceArea,
} from "@palito/shared/workspace-navigation";
import {
  classifyActionPresentation,
  classifyCardPresentation,
  formatLiveRoleLabel,
  formatLiveRoleSubtitle,
  resolveLiveRoleMeta,
  type PresentationIcon,
  type PresentationTone,
} from "@palito/shared/workspace-presentation";
import {
  AppText,
  Badge,
  Button,
  Card,
  Icon,
  type IconName,
  type Tone,
} from "@/components/ui";
import { colors, fonts, radii, spacing } from "@/theme";

const mark = require("@/assets/palito/images/palito-mark.png");

const iconMap: Record<PresentationIcon, IconName> = {
  "layout-dashboard": "home-outline",
  "file-check": "document-text-outline",
  landmark: "business-outline",
  bell: "notifications-outline",
  user: "person-outline",
  calendar: "calendar-outline",
  paw: "paw-outline",
  "shield-check": "shield-checkmark-outline",
  users: "people-outline",
  "book-open": "book-outline",
  "bar-chart-3": "bar-chart-outline",
  scan: "scan-outline",
  wallet: "wallet-outline",
  stethoscope: "medkit-outline",
  "shopping-bag": "bag-outline",
  radio: "radio-outline",
  "help-circle": "help-circle-outline",
  activity: "pulse-outline",
  alert: "alert-circle-outline",
  check: "checkmark-circle-outline",
  clock: "time-outline",
  phone: "call-outline",
  plus: "add-circle-outline",
  refresh: "refresh-outline",
  search: "search-outline",
  "shield-alert": "warning-outline",
  close: "close-circle-outline",
};

function nativeTone(tone: PresentationTone): Tone {
  return tone === "brand" ? "success" : tone;
}

export function WorkspaceHeader({
  area,
  profile,
  title,
  refresh,
  busy,
}: {
  area: WorkspaceArea;
  profile: CareProfile | null;
  title: string;
  refresh: CareAction;
  busy: boolean;
}) {
  const roleMeta = resolveLiveRoleMeta(profile);
  const roleLabel = formatLiveRoleLabel(roleMeta, profile?.locale);
  const roleSubtitle = formatLiveRoleSubtitle(roleMeta, profile?.locale);

  return (
    <>
      <View style={styles.brandRow}>
        <View style={styles.brand}>
          <Image
            source={mark}
            style={styles.mark}
            resizeMode="contain"
            accessible={false}
          />
          <AppText variant="heading" color={colors.brandDark}>
            পালিতো · Palito
          </AppText>
        </View>
        {profile && <Badge tone="success">{roleLabel}</Badge>}
      </View>

      <View style={styles.row}>
        {workspaceLinks(profile).map((link) => (
          <Link
            key={link.area}
            href={link.href}
            accessibilityState={{ selected: link.area === area }}
            style={[styles.link, link.area === area && styles.activeLink]}
          >
            {link.label}
          </Link>
        ))}
        <Link style={styles.link} href="/identity">
          Sign-in &amp; account
        </Link>
        {!profile && (
          <Link style={styles.link} href="/staff-identity">
            Staff MFA sign-in
          </Link>
        )}
      </View>

      <Card style={styles.hero}>
        <AppText variant="hero" accessibilityRole="header" color={colors.brandDark}>
          {title}
        </AppText>
        {profile && (
          <View style={styles.heroMeta}>
            <AppText variant="label" color={colors.text}>
              {profile.displayName}
            </AppText>
            <AppText variant="small" color={colors.muted}>
              {roleSubtitle}
            </AppText>
          </View>
        )}
        <Button
          title={refresh.label}
          variant="secondary"
          icon="refresh-outline"
          disabled={busy}
          onPress={refresh.run}
        />
      </Card>
    </>
  );
}

const metricIcons: Record<CareMetric["kind"], IconName> = {
  farm: "home-outline",
  animal: "paw-outline",
  visit: "calendar-outline",
  request: "document-text-outline",
};

export function WorkspaceOverview({
  metrics,
}: {
  metrics: readonly CareMetric[];
}) {
  return (
    <View style={styles.row} accessibilityLabel="Care overview">
      {metrics.map((metric) => (
        <Card key={metric.kind} style={styles.metric}>
          <View style={styles.metricIcon}>
            <Icon name={metricIcons[metric.kind]} size={18} />
          </View>
          <AppText variant="title" color={colors.brandDark}>
            {metric.value}
          </AppText>
          <AppText variant="small" color={colors.muted}>
            {metric.label}
          </AppText>
        </Card>
      ))}
    </View>
  );
}

export function WorkspaceActions({
  actions,
  busy,
}: {
  actions: readonly CareAction[];
  busy: boolean;
}) {
  const grouped = actions.length > 4;
  return actions.length ? (
    <View style={grouped ? styles.row : styles.actions}>
      {actions.map((action) => {
        const { icon, variant } = classifyActionPresentation(action);
        const buttonVariant =
          variant === "danger"
            ? "danger"
            : variant === "primary"
              ? "primary"
              : "secondary";
        return (
          <Button
            key={action.label}
            title={action.label}
            variant={buttonVariant}
            icon={iconMap[icon]}
            style={grouped ? styles.quickAction : undefined}
            disabled={busy}
            onPress={action.run}
          />
        );
      })}
    </View>
  ) : null;
}

export function WorkspaceRecords({
  cards,
  busy,
}: {
  cards: readonly CareCard[];
  busy: boolean;
}) {
  return (
    <>
      {cards.map((record) => {
        const { icon, tone, statusBadge } = classifyCardPresentation(record);
        return (
          <Card
            key={record.id}
            style={[styles.record, record.urgent && styles.urgentRecord]}
          >
            <View style={styles.recordHeader}>
              <View style={styles.recordTitleGroup}>
                <View style={styles.recordIcon}>
                  <Icon
                    name={iconMap[icon]}
                    size={18}
                    color={
                      tone === "danger"
                        ? colors.danger
                        : tone === "warning"
                          ? colors.warning
                          : colors.brand
                    }
                  />
                </View>
                <AppText
                  variant="heading"
                  accessibilityRole="header"
                  style={styles.recordTitle}
                >
                  {record.title}
                </AppText>
              </View>
              {statusBadge && (
                <Badge tone={nativeTone(statusBadge.tone)}>
                  {statusBadge.label}
                </Badge>
              )}
            </View>
            {record.lines.length > 0 && (
              <View style={styles.recordBody}>
                {record.lines.map((line, index) => (
                  <AppText
                    key={index}
                    variant={index === 0 ? "body" : "small"}
                    color={index === 0 ? colors.text : colors.muted}
                  >
                    {line}
                  </AppText>
                ))}
              </View>
            )}
            <WorkspaceActions actions={record.actions} busy={busy} />
          </Card>
        );
      })}
    </>
  );
}

const styles = StyleSheet.create({
  brandRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    flexWrap: "wrap",
    gap: spacing.sm,
  },
  brand: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  mark: { width: 36, height: 36 },
  row: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  link: {
    minHeight: 44,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    color: colors.brandDark,
    fontFamily: fonts.semibold,
    fontSize: 15,
    borderRadius: radii.sm,
  },
  activeLink: { backgroundColor: colors.brandPale },
  hero: {
    backgroundColor: colors.brandPale,
    borderColor: "#D8E9DE",
    gap: spacing.md,
  },
  heroMeta: { gap: 2 },
  metric: { flexGrow: 1, flexBasis: 110, gap: spacing.xs },
  metricIcon: {
    width: 32,
    height: 32,
    borderRadius: 10,
    backgroundColor: colors.brandPale,
    alignItems: "center",
    justifyContent: "center",
  },
  actions: { gap: spacing.sm },
  quickAction: {
    flexBasis: 136,
    flexGrow: 1,
    minHeight: 52,
    paddingHorizontal: spacing.sm,
  },
  record: { gap: spacing.sm },
  urgentRecord: {
    borderColor: colors.danger,
    backgroundColor: colors.dangerPale,
  },
  recordHeader: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: spacing.sm,
  },
  recordTitleGroup: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },
  recordIcon: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: colors.brandPale,
    alignItems: "center",
    justifyContent: "center",
  },
  recordTitle: { flex: 1 },
  recordBody: {
    backgroundColor: colors.background,
    borderRadius: radii.sm,
    padding: spacing.sm,
    gap: 4,
  },
});
