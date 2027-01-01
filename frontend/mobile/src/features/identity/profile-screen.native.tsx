import { Link, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, View } from 'react-native';
import { getFarmerPageVoiceGuide } from '@palito/shared/bangla-voice';
import { formatLocaleNumber, t } from '@palito/shared/i18n';
import { workspaceLinks } from '@palito/shared/workspace-navigation';
import {
  formatLiveRoleLabel,
  formatLiveRoleSubtitle,
  resolveLiveRoleMeta,
} from '@palito/shared/workspace-presentation';
import { AppText, Badge, Button, Card } from '@/components/ui';
import { NativeVoiceSpeakButton } from '@/features/care/voice-speak.native';
import { useMobileSession } from '@/features/mobile-session-provider';
import { mobileAuthedRequest } from '@/lib/mobile-session';
import { colors, radii, spacing } from '@/theme';
import { ProfileSettings } from './profile-settings.native';
import { WorkspaceBottomNav } from '../workspace-layout.native';

export default function MobileProfileScreen() {
  const router = useRouter();
  const session = useMobileSession();
  const { profile, locale } = session;
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [farmerStats, setFarmerStats] = useState<{
    farms: number;
    animals: number;
  } | null>(null);

  const roleMeta = resolveLiveRoleMeta(profile);
  const roleLabel = formatLiveRoleLabel(roleMeta, locale);
  const roleSubtitle = formatLiveRoleSubtitle(roleMeta, locale);
  const isFarmer = !profile?.memberships.length;
  const links = workspaceLinks(profile);

  useEffect(() => {
    if (!profile || !isFarmer) return;
    let active = true;
    void Promise.all([
      mobileAuthedRequest<{ items?: unknown[] }>('/farms?limit=100').catch(
        () => null,
      ),
      mobileAuthedRequest<{ items?: { status?: string }[] }>(
        '/animals?limit=100',
      ).catch(() => null),
    ]).then(([farmsData, animalsData]) => {
      if (!active) return;
      const farms = Array.isArray(farmsData?.items) ? farmsData.items.length : 0;
      const animals = Array.isArray(animalsData?.items)
        ? animalsData.items.filter((a) => a.status === 'ACTIVE').length
        : 0;
      setFarmerStats({ farms, animals });
    });
    return () => {
      active = false;
    };
  }, [profile, isFarmer]);

  async function handleSignOut() {
    setBusy(true);
    try {
      await session.signOut();
      router.replace('/identity');
    } finally {
      setBusy(false);
    }
  }

  function confirmRevokeAll() {
    Alert.alert(
      t(locale, 'সব ডিভাইস থেকে সাইন আউট?', 'Sign out all devices?'),
      t(
        locale,
        'এটি আপনার ওয়েব ব্রাউজার এবং মোবাইল অ্যাপ উভয় সেশন তাৎক্ষণিকভাবে বন্ধ করে দেবে।',
        'This immediately revokes both your web browser and mobile app sessions.',
      ),
      [
        { text: t(locale, 'বাতিল', 'Cancel'), style: 'cancel' },
        {
          text: t(locale, 'হ্যাঁ, সব বন্ধ করুন', 'Revoke all'),
          style: 'destructive',
          onPress: () => {
            setBusy(true);
            void session
              .revokeAllDevices()
              .then(() => router.replace('/identity'))
              .catch(() =>
                setNotice(
                  t(
                    locale,
                    'সেশন বাতিল করা যায়নি। পুনরায় চেষ্টা করুন।',
                    'Could not revoke all sessions. Please try again.',
                  ),
                ),
              )
              .finally(() => setBusy(false));
          },
        },
      ],
    );
  }

  return (
    <View style={styles.shell}>
      <ScrollView style={styles.scroll} contentContainerStyle={styles.page}>
        <View style={styles.heroCard}>
          <AppText variant="heading" color={colors.surface}>
            {t(locale, 'আমার প্রোফাইল ও নিরাপত্তা', 'My Profile & Security')}
          </AppText>
          <AppText variant="caption" color="#D8E9DE">
            {profile
              ? `${profile.displayName} · ${roleLabel}`
              : t(locale, 'সাইন ইন করুন', 'Not signed in')}
          </AppText>
          {profile && (
            <AppText variant="caption" color="#D8E9DE">
              {roleSubtitle}
            </AppText>
          )}
          {profile && isFarmer && !!profile.features?.voice && (
            <NativeVoiceSpeakButton
              id="mobile-guide-profile"
              textBn={getFarmerPageVoiceGuide('profile').bn}
              textEn={getFarmerPageVoiceGuide('profile').en}
              locale={locale}
              variant="guide"
            />
          )}
        </View>

        {!profile ? (
          <Card style={styles.card}>
            <AppText variant="body" color={colors.text}>
              {t(
                locale,
                'প্রোফাইল দেখতে আগে সাইন ইন করুন।',
                'Sign in to view your profile.',
              )}
            </AppText>
            <Button
              title={t(locale, 'সাইন ইন পাতায় যান', 'Go to Sign In')}
              variant="primary"
              onPress={() => router.replace('/identity')}
            />
          </Card>
        ) : (
          <>
            {/* Role-Specific Account Summary KPIs (matches Web ProfilePage) */}
            <View style={styles.kpiRow}>
              {isFarmer ? (
                <>
                  <View style={styles.kpiTile}>
                    <AppText variant="caption" color={colors.muted}>
                      {t(locale, 'নিবন্ধিত খামার', 'Registered Farms')}
                    </AppText>
                    <AppText variant="title" color={colors.brandDeep}>
                      {formatLocaleNumber(farmerStats?.farms ?? 0, locale)}
                    </AppText>
                  </View>
                  <View style={styles.kpiTile}>
                    <AppText variant="caption" color={colors.muted}>
                      {t(locale, 'সক্রিয় পশু', 'Active Animals')}
                    </AppText>
                    <AppText variant="title" color={colors.brandDeep}>
                      {formatLocaleNumber(farmerStats?.animals ?? 0, locale)}
                    </AppText>
                  </View>
                </>
              ) : (
                <>
                  <View style={styles.kpiTile}>
                    <AppText variant="caption" color={colors.muted}>
                      {t(locale, 'সক্রিয় সদস্যপদ', 'Active Memberships')}
                    </AppText>
                    <AppText variant="title" color={colors.brandDeep}>
                      {formatLocaleNumber(profile.memberships.length, locale)}
                    </AppText>
                  </View>
                  <View style={styles.kpiTile}>
                    <AppText variant="caption" color={colors.muted}>
                      {t(locale, 'নিরাপত্তা স্তর', 'Security Level')}
                    </AppText>
                    <AppText variant="label" color={colors.brandDeep}>
                      {t(locale, 'এমএফএ যাচাইকৃত', 'MFA Verified')}
                    </AppText>
                  </View>
                </>
              )}
            </View>

            <Card style={styles.card}>
              <View style={styles.rowBetween}>
                <AppText variant="label" color={colors.brandDeep}>
                  {t(locale, 'ভূমিকা ও পরিচয়', 'Account Role & Identity')}
                </AppText>
                <Badge tone="success">{roleLabel}</Badge>
              </View>
              <AppText variant="title" color={colors.text}>
                {profile.displayName}
              </AppText>
              <AppText variant="caption" color={colors.muted}>
                {t(locale, 'ব্যবহারকারী আইডি:', 'Account ID:')} #
                {profile.userId.slice(-8)} ·{' '}
                {t(locale, 'চালু কর্মক্ষেত্র:', 'Workspaces:')}{' '}
                {formatLocaleNumber(links.length, locale)}
              </AppText>
              <View style={styles.langRow}>
                <Button
                  title="বাংলা"
                  variant={locale === 'bn' ? 'primary' : 'secondary'}
                  style={styles.langBtn}
                  disabled={busy || session.busy}
                  onPress={() => void session.switchLocale('bn')}
                />
                <Button
                  title="English"
                  variant={locale === 'en' ? 'primary' : 'secondary'}
                  style={styles.langBtn}
                  disabled={busy || session.busy}
                  onPress={() => void session.switchLocale('en')}
                />
              </View>
              {links.length > 0 && (
                <View style={styles.quickLinks}>
                  {links.map((link) => (
                    <Link key={link.area} href={link.href} style={styles.linkBtn}>
                      {link.label}
                    </Link>
                  ))}
                </View>
              )}
            </Card>

            <Card style={styles.card}>
              <ProfileSettings
                key={profile.userId}
                profile={profile}
                update={session.setProfile}
                busy={busy || session.busy}
                api={(path, init) => mobileAuthedRequest(path, init)}
              />
            </Card>

            <Card style={styles.card}>
              <AppText variant="label" color={colors.brandDeep}>
                {t(locale, 'নিরাপত্তা ও সেশন', 'Security & Cross-Device Sessions')}
              </AppText>
              <AppText variant="small" color={colors.muted}>
                {t(
                  locale,
                  'আপনার মোবাইল এবং ওয়েব অ্যাকাউন্ট একত্রে সিঙ্ক করা। সব ডিভাইস থেকে লগআউট করলে ওয়েব ও মোবাইল উভয়ই বন্ধ হবে।',
                  'Your mobile app and web portal share the same identity. Signing out all devices revokes both web and mobile sessions immediately.',
                )}
              </AppText>
              {isFarmer ? (
                <Link href="/account-security" style={styles.linkBtn}>
                  {t(
                    locale,
                    'অ্যাকাউন্ট নিরাপত্তা ও ফোন পরিবর্তন',
                    'Account Security & Phone Change',
                  )}
                </Link>
              ) : (
                <Link href="/staff-identity" style={styles.linkBtn}>
                  {t(
                    locale,
                    'স্টাফ এমএফএ ও পুনরুদ্ধার',
                    'Staff MFA & Account Recovery',
                  )}
                </Link>
              )}
              <Button
                title={t(
                  locale,
                  'সব ডিভাইস থেকে সাইন আউট (ওয়েব + মোবাইল)',
                  'Sign Out All Devices (Web + Mobile)',
                )}
                variant="danger"
                disabled={busy || session.busy}
                onPress={confirmRevokeAll}
              />
              <Button
                title={t(
                  locale,
                  'এই ডিভাইস থেকে সাইন আউট',
                  'Sign Out This Device',
                )}
                variant="secondary"
                disabled={busy || session.busy}
                onPress={() => void handleSignOut()}
              />
            </Card>
          </>
        )}

        {!!notice && (
          <Text accessibilityRole="alert" style={styles.notice}>
            {notice}
          </Text>
        )}
      </ScrollView>
      <WorkspaceBottomNav area="account" profile={profile} />
    </View>
  );
}

const styles = StyleSheet.create({
  shell: { flex: 1, backgroundColor: colors.background },
  scroll: { flex: 1 },
  page: { padding: 16, gap: 14, flexGrow: 1 },
  heroCard: {
    backgroundColor: colors.brandDeep,
    borderRadius: radii.lg,
    padding: spacing.md,
    gap: 4,
  },
  kpiRow: { flexDirection: 'row', gap: 10 },
  kpiTile: {
    flex: 1,
    padding: 12,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    gap: 4,
  },
  card: { gap: 12 },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  langRow: { flexDirection: 'row', gap: 8 },
  langBtn: { flex: 1, minHeight: 44 },
  quickLinks: { gap: 8 },
  linkBtn: {
    padding: 12,
    borderRadius: radii.md,
    backgroundColor: colors.brandPale,
    borderWidth: 1,
    borderColor: '#D8E9DE',
    color: colors.brandDeep,
    fontWeight: '600',
    fontSize: 14,
  },
  notice: {
    padding: 12,
    borderRadius: radii.md,
    backgroundColor: colors.dangerPale,
    color: colors.danger,
    fontWeight: '600',
  },
});
