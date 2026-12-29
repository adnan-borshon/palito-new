import { Link } from "expo-router";
import { Image, StyleSheet, View, type ImageSourcePropType } from "react-native";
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
const farmerAvatar = require("@/assets/palito/images/farmer-avatar.png");
const vetAvatar = require("@/assets/palito/images/vet-avatar-1.png");

const thumbnailAssets: Record<string, ImageSourcePropType> = {
  "/images/cow.jpg": require("@/assets/palito/images/cow.jpg"),
  "/images/article-farm.jpg": require("@/assets/palito/images/article-farm.jpg"),
  "/images/vet-consultation.png": require("@/assets/palito/images/vet-consultation.png"),
  "/images/medication.png": require("@/assets/palito/images/medication.png"),
  "/images/disease-awareness.png": require("@/assets/palito/images/disease-awareness.png"),
  "/images/support.png": require("@/assets/palito/images/support.png"),
  "/images/article-cattle.jpg": require("@/assets/palito/images/article-cattle.jpg"),
};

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
  const avatar =
    roleMeta.key === "vet"
      ? vetAvatar
      : roleMeta.key === "farmer"
        ? farmerAvatar
        : null;

  return (
    <>
      <View style={styles.brandRow}>
        <View style={styles.brand}>
          <View style={styles.markWrap}>
            <Image
              source={mark}
              style={styles.mark}
              resizeMode="contain"
              accessible={false}
            />
          </View>
          <View>
            <AppText variant="heading" color={colors.brandDeep}>
              পালিতো · Palito
            </AppText>
            {profile && (
              <AppText variant="caption" color={colors.brand}>
                {roleLabel}
              </AppText>
            )}
          </View>
        </View>
        {profile && <Badge tone="success">Live DB</Badge>}
      </View>

      {/* Pre-Nov 29 Dark-Emerald Mobile Hero Summary Card */}
      <View style={styles.emeraldHero}>
        <View style={styles.heroTopRow}>
          {avatar && (
            <Image
              source={avatar}
              style={styles.heroAvatar}
              resizeMode="cover"
              accessible={false}
            />
          )}
          <View style={styles.heroCopy}>
            <AppText
              variant="title"
              accessibilityRole="header"
              color={colors.surface}
            >
              {title}
            </AppText>
            {profile && (
              <AppText variant="label" color="#EBF4EE">
                {profile.displayName}
              </AppText>
            )}
            <AppText variant="caption" color="#D8E9DE">
              {roleSubtitle}
            </AppText>
          </View>
        </View>
        <Button
          title={refresh.label}
          variant="secondary"
          icon="refresh-outline"
          disabled={busy}
          onPress={refresh.run}
        />
      </View>

      {/* Mobile Workspace Navigation Pill Strip */}
      <View style={styles.navBar}>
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
    <View style={styles.kpiGrid} accessibilityLabel="Care overview">
      {metrics.map((metric) => (
        <View key={metric.kind} style={styles.metricTile}>
          <View style={styles.metricIcon}>
            <Icon name={metricIcons[metric.kind]} size={18} color={colors.surface} />
          </View>
          <AppText variant="title" color={colors.surface}>
            {metric.value}
          </AppText>
          <AppText variant="caption" color="#D8E9DE">
            {metric.label}
          </AppText>
        </View>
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
  const grouped = actions.length > 3;
  return actions.length ? (
    <View style={grouped ? styles.quickGrid : styles.actions}>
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
            style={grouped ? styles.quickTile : undefined}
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
        const { icon, tone, statusBadge, thumbnail } =
          classifyCardPresentation(record);
        const thumbAsset = thumbnail ? thumbnailAssets[thumbnail] : undefined;
        return (
          <Card
            key={record.id}
            style={[styles.record, record.urgent && styles.urgentRecord]}
          >
            <View style={styles.recordHeader}>
              <View style={styles.recordTitleGroup}>
                {thumbAsset ? (
                  <Image
                    source={thumbAsset}
                    style={styles.recordThumb}
                    resizeMode="cover"
                    accessible={false}
                  />
                ) : (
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
                )}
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
  markWrap: {
    width: 40,
    height: 40,
    borderRadius: radii.md,
    backgroundColor: colors.brandPale,
    alignItems: "center",
    justifyContent: "center",
    padding: 4,
  },
  mark: { width: 32, height: 32 },
  emeraldHero: {
    backgroundColor: colors.brandDark,
    borderRadius: radii.lg,
    padding: spacing.lg,
    gap: spacing.md,
  },
  heroTopRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
  },
  heroAvatar: {
    width: 48,
    height: 48,
    borderRadius: 24,
    borderWidth: 2,
    borderColor: "#D8E9DE",
  },
  heroCopy: {
    flex: 1,
    gap: 2,
  },
  navBar: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.xs,
    backgroundColor: colors.surface,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.xs,
  },
  link: {
    minHeight: 44,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    color: colors.brandDark,
    fontFamily: fonts.semibold,
    fontSize: 14,
    borderRadius: radii.sm,
  },
  activeLink: {
    backgroundColor: colors.brandPale,
    color: colors.brandDeep,
  },
  kpiGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm,
  },
  metricTile: {
    flexGrow: 1,
    flexBasis: 104,
    backgroundColor: "#15582E",
    borderRadius: radii.md,
    padding: spacing.md,
    gap: 4,
  },
  metricIcon: {
    width: 30,
    height: 30,
    borderRadius: radii.sm,
    backgroundColor: "rgba(255,255,255,0.16)",
    alignItems: "center",
    justifyContent: "center",
  },
  actions: { gap: spacing.sm },
  quickGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm,
  },
  quickTile: {
    flexBasis: "47%",
    flexGrow: 1,
    minHeight: 54,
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
  recordThumb: {
    width: 48,
    height: 48,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: "#D8E9DE",
  },
  recordIcon: {
    width: 38,
    height: 38,
    borderRadius: radii.md,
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
