import { Link, router, type Href } from "expo-router";
import { memo, useMemo, useState } from "react";
import {
  Image,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  type ImageSourcePropType,
} from "react-native";
import { narrateCardForFarmer } from "@palito/shared/bangla-voice";
import type {
  CareAction,
  CareCard,
  CareMetric,
} from "@palito/shared/care";
import {
  formatLocaleNumber,
  localizeText,
  normalizeLocale,
  t,
  type UiLocale,
} from "@palito/shared/i18n";
import {
  isSidebarItemActive,
  workspaceLinks,
  workspaceSidebarGroups,
  type WorkspaceArea,
  type WorkspaceNavProfile,
} from "@palito/shared/workspace-navigation";
import {
  classifyActionPresentation,
  classifyCardPresentation,
  formatLiveRoleLabel,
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
import { NativeVoiceSpeakButton } from "@/features/care/voice-speak.native";
import { useMobileSession } from "@/features/mobile-session-provider";
import {
  peekMobileSessionToken,
  resolveMobileApiOrigin,
} from "@/lib/mobile-session";
import { colors, fonts, radii, spacing } from "@/theme";

const CardRemoteThumb = memo(function CardRemoteThumb({
  photoPath,
  fallbackAsset,
}: {
  photoPath: string;
  userId?: string;
  fallbackAsset?: ImageSourcePropType;
}) {
  const [failed, setFailed] = useState(false);
  const token = peekMobileSessionToken();
  let uri: string | null = null;
  if (token && !failed) {
    try {
      uri = `${resolveMobileApiOrigin()}/api/v1${photoPath}`;
    } catch {
      uri = null;
    }
  }

  if (uri && token) {
    return (
      <Image
        source={{
          uri,
          headers: {
            Authorization: `Bearer ${token}`,
            "X-Palito-Client": "mobile",
          },
        }}
        defaultSource={fallbackAsset}
        onError={() => setFailed(true)}
        style={styles.recordThumb}
        resizeMode="cover"
        accessible={false}
      />
    );
  }
  if (fallbackAsset) {
    return (
      <Image
        source={fallbackAsset}
        style={styles.recordThumb}
        resizeMode="cover"
        accessible={false}
      />
    );
  }
  return null;
});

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

const bottomNavIcons: Record<WorkspaceArea | "account" | "staff", IconName> = {
  care: "medkit-outline",
  finance: "business-outline",
  operations: "shield-checkmark-outline",
  inbox: "notifications-outline",
  account: "person-outline",
  staff: "key-outline",
};

function shortBottomLabel(area: WorkspaceArea, locale?: "bn" | "en"): string {
  const en = locale === "en";
  switch (area) {
    case "care":
      return en ? "Care" : "খামার";
    case "finance":
      return en ? "Finance" : "আর্থিক";
    case "operations":
      return en ? "Admin" : "প্রশাসন";
    case "inbox":
      return en ? "Inbox" : "ইনবক্স";
  }
}

function navigateTopLevel(href: Href, active: boolean) {
  if (active) return;
  if (typeof router?.replace === "function") {
    router.replace(href);
  } else if (typeof router?.push === "function") {
    router.push(href);
  }
}

export const WorkspaceBottomNav = memo(function WorkspaceBottomNav({
  area,
  profile,
}: {
  area: WorkspaceArea | "account";
  profile: WorkspaceNavProfile | null;
}) {
  const links = useMemo(() => workspaceLinks(profile), [profile]);
  const en = profile?.locale === "en";
  const accountHref = (profile ? "/profile" : "/identity") as Href;
  const accountLabel = profile
    ? en
      ? "My profile"
      : "আমার প্রোফাইল"
    : "Sign-in & account";
  const accountShort = profile
    ? en
      ? "Profile"
      : "প্রোফাইল"
    : en
      ? "Account"
      : "অ্যাকাউন্ট";
  const hasRouterReplace = typeof router?.replace === "function";

  return (
    <View style={styles.bottomNav} accessibilityLabel="Workspace navigation">
      {links.map((link) => {
        const active = link.area === area;
        if (hasRouterReplace) {
          return (
            <Pressable
              key={link.area}
              accessibilityRole="button"
              accessibilityLabel={link.label}
              accessibilityState={{ selected: active }}
              onPress={() => navigateTopLevel(link.href as Href, active)}
              style={({ pressed }) => [
                styles.bottomNavItem,
                active && styles.bottomNavItemActive,
                pressed && !active && styles.tabPressed,
              ]}
            >
              <Icon
                name={bottomNavIcons[link.area]}
                size={18}
                color={active ? colors.brandDeep : colors.muted}
              />
              <AppText
                variant="caption"
                color={active ? colors.brandDeep : colors.muted}
                style={[
                  styles.bottomNavLink,
                  active && styles.bottomNavLinkActive,
                ]}
              >
                {shortBottomLabel(link.area, profile?.locale)}
              </AppText>
            </Pressable>
          );
        }
        return (
          <View
            key={link.area}
            style={[styles.bottomNavItem, active && styles.bottomNavItemActive]}
          >
            <Icon
              name={bottomNavIcons[link.area]}
              size={18}
              color={active ? colors.brandDeep : colors.muted}
            />
            <Link
              href={link.href}
              accessibilityLabel={link.label}
              accessibilityState={{ selected: active }}
              style={[
                styles.bottomNavLink,
                active && styles.bottomNavLinkActive,
              ]}
            >
              {shortBottomLabel(link.area, profile?.locale)}
            </Link>
          </View>
        );
      })}
      {hasRouterReplace ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={accountLabel}
          accessibilityState={{ selected: area === "account" }}
          onPress={() => navigateTopLevel(accountHref, area === "account")}
          style={({ pressed }) => [
            styles.bottomNavItem,
            area === "account" && styles.bottomNavItemActive,
            pressed && area !== "account" && styles.tabPressed,
          ]}
        >
          <Icon
            name={bottomNavIcons.account}
            size={18}
            color={area === "account" ? colors.brandDeep : colors.muted}
          />
          <AppText
            variant="caption"
            color={area === "account" ? colors.brandDeep : colors.muted}
            style={[
              styles.bottomNavLink,
              area === "account" && styles.bottomNavLinkActive,
            ]}
          >
            {accountShort}
          </AppText>
        </Pressable>
      ) : (
        <View
          style={[
            styles.bottomNavItem,
            area === "account" && styles.bottomNavItemActive,
          ]}
        >
          <Icon
            name={bottomNavIcons.account}
            size={18}
            color={area === "account" ? colors.brandDeep : colors.muted}
          />
          <Link
            href={accountHref}
            accessibilityLabel={accountLabel}
            accessibilityState={{ selected: area === "account" }}
            style={[
              styles.bottomNavLink,
              area === "account" && styles.bottomNavLinkActive,
            ]}
          >
            {accountShort}
          </Link>
        </View>
      )}
      {!profile &&
        (hasRouterReplace ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Staff sign-in"
            onPress={() => navigateTopLevel("/staff-identity" as Href, false)}
            style={styles.bottomNavItem}
          >
            <Icon name={bottomNavIcons.staff} size={18} color={colors.muted} />
            <AppText
              variant="caption"
              color={colors.muted}
              style={styles.bottomNavLink}
            >
              {en ? "Staff" : "স্টাফ"}
            </AppText>
          </Pressable>
        ) : (
          <View style={styles.bottomNavItem}>
            <Icon name={bottomNavIcons.staff} size={18} color={colors.muted} />
            <Link
              href="/staff-identity"
              accessibilityLabel="Staff sign-in"
              style={styles.bottomNavLink}
            >
              {en ? "Staff" : "স্টাফ"}
            </Link>
          </View>
        ))}
    </View>
  );
});

export const WorkspaceHeader = memo(function WorkspaceHeader({
  area,
  profile,
  title,
  refresh,
  busy,
  voiceGuide,
  activeView,
}: {
  area: WorkspaceArea;
  profile: WorkspaceNavProfile | null;
  title: string;
  refresh: CareAction;
  busy: boolean;
  voiceGuide?: { id: string; bn: string; en: string } | null;
  activeView?: string;
}) {
  const session = useMobileSession();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const locale = profile?.locale ? normalizeLocale(profile.locale) : session.locale;
  const roleMeta = resolveLiveRoleMeta(profile);
  const roleLabel = formatLiveRoleLabel(roleMeta, locale);
  const isFarmer = roleMeta.key === "farmer";
  const aiEnabled = isFarmer && !!session.profile?.features?.aiChat;
  const voiceEnabled = isFarmer && !!(profile?.features?.voice ?? session.profile?.features?.voice);
  const sidebarGroups = useMemo(
    () => (drawerOpen && profile ? workspaceSidebarGroups(profile, "mobile") : []),
    [drawerOpen, profile],
  );
  const currentPath =
    area === "care"
      ? "/care"
      : area === "finance"
        ? "/finance"
        : area === "operations"
          ? "/operations"
          : "/inbox";
  const currentParams: Record<string, string | undefined> = activeView
    ? { view: activeView, tab: activeView, section: activeView }
    : {};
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
          {profile && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t(locale, "মেনু খুলুন", "Open navigation menu")}
              onPress={() => setDrawerOpen(true)}
              style={styles.menuPill}
            >
              <Icon name="menu-outline" size={20} color={colors.brandDeep} />
            </Pressable>
          )}
          <View style={styles.markWrap}>
            <Image
              source={mark}
              style={styles.mark}
              resizeMode="contain"
              accessible={false}
            />
          </View>
          <View style={styles.brandText}>
            <AppText variant="label" color={colors.brandDeep}>
              {t(locale, "পালিতো", "Palito")}
            </AppText>
            {profile && (
              <View style={styles.userLine}>
                <AppText variant="caption" color={colors.text}>
                  {profile.displayName}
                </AppText>
                <AppText variant="caption" color={colors.brand}>
                  {roleLabel}
                </AppText>
              </View>
            )}
          </View>
        </View>
        <View style={styles.topControls}>
          {profile && aiEnabled && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t(locale, "এআই সহায়ক", "AI Assistant")}
              disabled={busy}
              onPress={session.openAi}
              style={styles.aiPill}
            >
              <Icon name="medkit-outline" size={14} color={colors.brandDeep} />
              <AppText variant="caption" color={colors.brandDeep} style={styles.aiPillText}>
                {t(locale, "এআই", "AI")}
              </AppText>
            </Pressable>
          )}
          {profile && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t(locale, "ভাষা পরিবর্তন", "Switch language")}
              disabled={busy || session.busy}
              onPress={() => void session.switchLocale(locale === "bn" ? "en" : "bn")}
              style={styles.langPill}
            >
              <AppText variant="caption" color={colors.brandDeep} style={styles.aiPillText}>
                {locale === "bn" ? "EN" : "বাংলা"}
              </AppText>
            </Pressable>
          )}
          {profile && avatar && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t(locale, "আমার প্রোফাইল", "My profile")}
              onPress={() => router?.push("/profile" as Href)}
            >
              <Image
                source={avatar}
                style={styles.smallAvatar}
                resizeMode="cover"
                accessible={false}
              />
            </Pressable>
          )}
        </View>
      </View>

      {/* Compact Emerald Workspace Title Bar */}
      <View style={styles.emeraldHero}>
        <View style={styles.heroCopy}>
          <AppText
            variant="heading"
            accessibilityRole="header"
            color={colors.surface}
          >
            {localizeText(title, locale)}
          </AppText>
        </View>
        <View style={styles.heroActionsRow}>
          {voiceEnabled && voiceGuide && (
            <NativeVoiceSpeakButton
              id={voiceGuide.id}
              textBn={voiceGuide.bn}
              textEn={voiceGuide.en}
              locale={locale}
              variant="guide"
            />
          )}
          <Button
            title={localizeText(refresh.label, locale)}
            variant="secondary"
            icon="refresh-outline"
            style={styles.compactRefresh}
            disabled={busy}
            onPress={refresh.run}
          />
        </View>
      </View>

      {profile && drawerOpen && (
        <Modal
          visible={drawerOpen}
          transparent
          animationType="none"
          onRequestClose={() => setDrawerOpen(false)}
        >
          <View style={styles.drawerBackdrop}>
            <View style={styles.drawerPanel}>
              <View style={styles.drawerHeader}>
                <View style={styles.brand}>
                  <View style={styles.markWrap}>
                    <Image
                      source={mark}
                      style={styles.mark}
                      resizeMode="contain"
                      accessible={false}
                    />
                  </View>
                  <View style={styles.brandText}>
                    <AppText variant="label" color={colors.brandDeep}>
                      {t(locale, "পালিতো", "Palito")}
                    </AppText>
                    <AppText variant="caption" color={colors.brand}>
                      {roleLabel}
                    </AppText>
                  </View>
                </View>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t(locale, "মেনু বন্ধ করুন", "Close navigation menu")}
                  onPress={() => setDrawerOpen(false)}
                  style={styles.menuPill}
                >
                  <Icon name="close-outline" size={20} color={colors.text} />
                </Pressable>
              </View>
              <ScrollView
                style={styles.drawerScroll}
                contentContainerStyle={styles.drawerContent}
              >
                {sidebarGroups.map((group) => (
                  <View key={group.id} style={styles.drawerGroup}>
                    <AppText
                      variant="caption"
                      color={colors.muted}
                      style={styles.drawerGroupLabel}
                    >
                      {group.label}
                    </AppText>
                    {group.items.map((item) => {
                      const active = isSidebarItemActive(
                        item,
                        currentPath,
                        currentParams,
                      );
                      return (
                        <Pressable
                          key={item.id}
                          accessibilityRole="button"
                          accessibilityState={{ selected: active }}
                          onPress={() => {
                            setDrawerOpen(false);
                            navigateTopLevel(item.href as Href, active);
                          }}
                          style={({ pressed }) => [
                            styles.drawerItem,
                            active && styles.drawerItemActive,
                            pressed && styles.tabPressed,
                          ]}
                        >
                          <Icon
                            name={iconMap[item.icon]}
                            size={18}
                            color={active ? colors.brand : colors.muted}
                          />
                          <AppText
                            variant="body"
                            color={active ? colors.brandDeep : colors.text}
                            style={[
                              styles.drawerItemText,
                              active && styles.drawerItemTextActive,
                            ]}
                          >
                            {item.label}
                          </AppText>
                        </Pressable>
                      );
                    })}
                  </View>
                ))}
              </ScrollView>
            </View>
            <Pressable
              style={styles.drawerScrim}
              accessibilityLabel={t(locale, "মেনু বন্ধ করুন", "Close navigation menu")}
              onPress={() => setDrawerOpen(false)}
            />
          </View>
        </Modal>
      )}
    </>
  );
});

export const WorkspaceTabs = memo(function WorkspaceTabs({
  label,
  items,
  busy,
  locale: localeProp,
}: {
  label: string;
  items: readonly {
    key: string;
    label: string;
    icon?: PresentationIcon;
    count?: number;
    active?: boolean;
    onSelect: () => void;
  }[];
  busy: boolean;
  locale?: UiLocale;
}) {
  const session = useMobileSession();
  const locale =
    localeProp ??
    (session.profile?.locale
      ? normalizeLocale(session.profile.locale)
      : session.locale);
  if (!items.length) return null;
  return (
    <View style={styles.tabStrip} accessibilityLabel={label}>
      {items.map((item) => {
        const displayLabel = localizeText(item.label, locale);
        return (
          <Pressable
            key={item.key}
            accessibilityRole="button"
            accessibilityLabel={displayLabel}
            accessibilityState={{ selected: !!item.active, disabled: busy }}
            disabled={busy}
            onPress={item.onSelect}
            style={({ pressed }) => [
              styles.tabPill,
              item.active && styles.tabPillActive,
              busy && styles.tabDisabled,
              pressed && styles.tabPressed,
            ]}
          >
            {item.icon && (
              <Icon
                name={iconMap[item.icon]}
                size={15}
                color={item.active ? colors.surface : colors.brandDark}
              />
            )}
            <AppText
              variant="caption"
              color={item.active ? colors.surface : colors.brandDark}
              style={styles.tabLabel}
            >
              {displayLabel}
              {item.count !== undefined
                ? ` (${formatLocaleNumber(item.count, locale)})`
                : ""}
            </AppText>
          </Pressable>
        );
      })}
    </View>
  );
});

const metricIcons: Record<CareMetric["kind"], IconName> = {
  farm: "home-outline",
  animal: "paw-outline",
  visit: "calendar-outline",
  request: "document-text-outline",
};

export const WorkspaceOverview = memo(function WorkspaceOverview({
  metrics,
  onSelectKind,
  locale: localeProp,
}: {
  metrics: readonly CareMetric[];
  onSelectKind?: (kind: CareMetric["kind"]) => void;
  locale?: UiLocale;
}) {
  const session = useMobileSession();
  const locale =
    localeProp ??
    (session.profile?.locale
      ? normalizeLocale(session.profile.locale)
      : session.locale);
  return (
    <View style={styles.kpiGrid} accessibilityLabel="Care overview">
      {metrics.map((metric) => {
        const content = (
          <>
            <View style={styles.metricIcon}>
              <Icon name={metricIcons[metric.kind]} size={18} color={colors.surface} />
            </View>
            <AppText variant="title" color={colors.surface}>
              {formatLocaleNumber(metric.value, locale)}
            </AppText>
            <AppText variant="caption" color="#CCE0DB">
              {localizeText(metric.label, locale)}
            </AppText>
          </>
        );
        return onSelectKind ? (
          <Pressable
            key={metric.kind}
            accessibilityRole="button"
            onPress={() => onSelectKind(metric.kind)}
            style={({ pressed }) => [styles.metricTile, pressed && styles.tabPressed]}
          >
            {content}
          </Pressable>
        ) : (
          <View key={metric.kind} style={styles.metricTile}>
            {content}
          </View>
        );
      })}
    </View>
  );
});

export const WorkspaceActions = memo(function WorkspaceActions({
  actions,
  busy,
  locale: localeProp,
}: {
  actions: readonly CareAction[];
  busy: boolean;
  locale?: UiLocale;
}) {
  const session = useMobileSession();
  const locale =
    localeProp ??
    (session.profile?.locale
      ? normalizeLocale(session.profile.locale)
      : session.locale);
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
        const displayLabel = localizeText(action.label, locale);
        return (
          <Button
            key={action.label}
            title={displayLabel}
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
});

export const WorkspaceRecords = memo(function WorkspaceRecords({
  cards,
  busy,
  locale: localeProp,
}: {
  cards: readonly CareCard[];
  busy: boolean;
  locale?: UiLocale;
}) {
  const session = useMobileSession();
  const activeProfile = session.profile;
  const locale =
    localeProp ??
    (activeProfile?.locale
      ? normalizeLocale(activeProfile.locale)
      : session.locale);
  const isFarmerVoice =
    !!activeProfile &&
    activeProfile.memberships.length === 0 &&
    !!activeProfile.features?.voice;
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  if (!cards.length) return null;

  const sections: { label: string | null; items: CareCard[] }[] = [];
  for (const card of cards) {
    const label = card.group ?? null;
    const last = sections.at(-1);
    if (last && last.label === label) last.items.push(card);
    else sections.push({ label, items: [card] });
  }
  const showGroupHeadings = sections.some((section) => section.label !== null);

  return (
    <>
      {sections.map((section, sectionIdx) => (
        <View
          key={section.label ?? `group-${sectionIdx}`}
          style={styles.groupWrap}
        >
          {showGroupHeadings && section.label && (
            <View style={styles.groupHeader}>
              <AppText variant="label" color={colors.muted}>
                {localizeText(section.label, locale)}
              </AppText>
              <Badge tone="neutral">
                {formatLocaleNumber(section.items.length, locale)}
              </Badge>
            </View>
          )}
          {section.items.map((record) => {
            const { icon, tone, statusBadge, thumbnail } =
              classifyCardPresentation(record, locale);
            const thumbAsset = thumbnail ? thumbnailAssets[thumbnail] : undefined;
            const hasOverflow = record.lines.length > 4;
            const isExpanded = !!expanded[record.id];
            const visibleLines =
              hasOverflow && !isExpanded ? record.lines.slice(0, 4) : record.lines;
            const cardVoice = isFarmerVoice
              ? narrateCardForFarmer(record)
              : null;
            return (
              <Card
                key={record.id}
                style={[styles.record, record.urgent && styles.urgentRecord]}
              >
                <View style={styles.recordHeader}>
                  <View style={styles.recordTitleGroup}>
                    {record.photoPath ? (
                      <CardRemoteThumb
                        photoPath={record.photoPath}
                        userId={activeProfile?.userId}
                        fallbackAsset={thumbAsset}
                      />
                    ) : thumbAsset ? (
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
                      {localizeText(record.title, locale)}
                    </AppText>
                  </View>
                  <View style={styles.recordTrailing}>
                    {statusBadge && (
                      <Badge tone={nativeTone(statusBadge.tone)}>
                        {statusBadge.label}
                      </Badge>
                    )}
                    {cardVoice && (
                      <NativeVoiceSpeakButton
                        id={`mobile-card-${record.id}`}
                        textBn={cardVoice.bn}
                        textEn={cardVoice.en}
                        locale={locale}
                        variant="icon"
                      />
                    )}
                  </View>
                </View>
                {visibleLines.length > 0 && (
                  <View style={styles.recordBody}>
                    {visibleLines.map((line, index) => (
                      <AppText
                        key={index}
                        variant={index === 0 ? "body" : "small"}
                        color={index === 0 ? colors.text : colors.muted}
                      >
                        {record.privateLines ? line : localizeText(line, locale)}
                      </AppText>
                    ))}
                    {hasOverflow && (
                      <Pressable
                        accessibilityRole="button"
                        onPress={() =>
                          setExpanded((prev) => ({
                            ...prev,
                            [record.id]: !prev[record.id],
                          }))
                        }
                        style={styles.moreToggle}
                      >
                        <AppText variant="caption" color={colors.brandDark}>
                          {isExpanded
                            ? t(locale, "কম দেখুন", "Show less")
                            : t(
                                locale,
                                `আরও দেখুন (+${formatLocaleNumber(record.lines.length - 4, locale)})`,
                                `Show more (+${record.lines.length - 4})`,
                              )}
                        </AppText>
                      </Pressable>
                    )}
                  </View>
                )}
                <WorkspaceActions actions={record.actions} busy={busy} locale={locale} />
              </Card>
            );
          })}
        </View>
      ))}
    </>
  );
});

const styles = StyleSheet.create({
  brandRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.sm,
  },
  brand: { flex: 1, flexDirection: "row", alignItems: "center", gap: spacing.sm },
  brandText: { flex: 1 },
  topControls: { flexDirection: "row", alignItems: "center", gap: 6 },
  aiPill: {
    minHeight: 36,
    paddingHorizontal: 10,
    borderRadius: radii.pill,
    borderWidth: 1,
    borderColor: colors.brand,
    backgroundColor: colors.brandPale,
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  langPill: {
    minHeight: 36,
    paddingHorizontal: 10,
    borderRadius: radii.pill,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    alignItems: "center",
    justifyContent: "center",
  },
  aiPillText: { fontFamily: fonts.bold },
  userLine: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  markWrap: {
    width: 36,
    height: 36,
    borderRadius: radii.md,
    backgroundColor: colors.brandPale,
    alignItems: "center",
    justifyContent: "center",
    padding: 4,
  },
  mark: { width: 28, height: 28 },
  smallAvatar: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: "#CCE0DB",
  },
  emeraldHero: {
    backgroundColor: colors.brandDark,
    borderRadius: radii.lg,
    padding: spacing.md,
    gap: spacing.sm,
  },
  heroCopy: {
    gap: 2,
  },
  heroActionsRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: spacing.xs,
  },
  recordTrailing: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  compactRefresh: {
    minHeight: 44,
    paddingVertical: 8,
  },
  bottomNav: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-around",
    backgroundColor: colors.surface,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingHorizontal: spacing.xs,
    paddingVertical: 6,
    gap: 4,
  },
  bottomNavItem: {
    flex: 1,
    minHeight: 48,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radii.md,
    paddingVertical: 4,
    paddingHorizontal: 4,
    gap: 2,
  },
  bottomNavItemActive: {
    backgroundColor: colors.brandPale,
  },
  bottomNavLink: {
    fontSize: 12,
    fontFamily: fonts.semibold,
    color: colors.muted,
    textAlign: "center",
  },
  bottomNavLinkActive: {
    color: colors.brandDeep,
  },
  tabStrip: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
    backgroundColor: colors.surface,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.xs,
  },
  tabPill: {
    minHeight: 44,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: radii.sm,
    borderWidth: 1,
    borderColor: "transparent",
    backgroundColor: colors.background,
  },
  tabPillActive: {
    backgroundColor: colors.brand,
    borderColor: colors.brandDark,
  },
  tabLabel: {
    fontFamily: fonts.semibold,
  },
  tabDisabled: {
    opacity: 0.5,
  },
  tabPressed: {
    opacity: 0.8,
  },
  groupWrap: {
    gap: spacing.sm,
  },
  groupHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingTop: 4,
  },
  moreToggle: {
    minHeight: 36,
    justifyContent: "center",
    paddingTop: 4,
  },
  kpiGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm,
  },
  metricTile: {
    flexGrow: 1,
    flexBasis: 104,
    backgroundColor: "#154E44",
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
    borderColor: "#CCE0DB",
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
  menuPill: {
    width: 38,
    height: 38,
    borderRadius: radii.sm,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    alignItems: "center",
    justifyContent: "center",
  },
  drawerBackdrop: {
    flex: 1,
    flexDirection: "row",
    backgroundColor: "rgba(12, 48, 42, 0.42)",
  },
  drawerScrim: {
    flex: 1,
  },
  drawerPanel: {
    width: "80%",
    maxWidth: 310,
    backgroundColor: colors.surface,
    borderRightWidth: 1,
    borderRightColor: colors.border,
    paddingTop: spacing.xl,
  },
  drawerHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: spacing.md,
    paddingBottom: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  drawerScroll: {
    flex: 1,
  },
  drawerContent: {
    padding: spacing.md,
    gap: spacing.md,
    paddingBottom: spacing.xl,
  },
  drawerGroup: {
    gap: 4,
  },
  drawerGroupLabel: {
    fontFamily: fonts.bold,
    textTransform: "uppercase",
    letterSpacing: 0.6,
    paddingHorizontal: spacing.xs,
    marginBottom: 2,
  },
  drawerItem: {
    minHeight: 44,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    paddingHorizontal: spacing.sm,
    paddingVertical: 9,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: "transparent",
  },
  drawerItemActive: {
    backgroundColor: colors.brandPale,
    borderColor: "#CCE0DB",
  },
  drawerItemText: {
    flex: 1,
    fontSize: 14,
  },
  drawerItemTextActive: {
    fontFamily: fonts.bold,
  },
});
