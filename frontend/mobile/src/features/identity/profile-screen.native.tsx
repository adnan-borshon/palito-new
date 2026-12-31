import { Link, useRouter } from 'expo-router';
import { useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, View } from 'react-native';
import { getFarmerPageVoiceGuide } from '@palito/shared/bangla-voice';
import { t } from '@palito/shared/i18n';
import {
  formatLiveRoleLabel,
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

  const roleMeta = resolveLiveRoleMeta(profile);
  const roleLabel = formatLiveRoleLabel(roleMeta, locale);
  const isFarmer = !profile?.memberships.length;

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
            {profile ? `${profile.displayName} · ${roleLabel}` : t(locale, 'সাইন ইন করুন', 'Not signed in')}
          </AppText>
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
              {t(locale, 'প্রোফাইল দেখতে আগে সাইন ইন করুন।', 'Sign in to view your profile.')}
            </AppText>
            <Button
              title={t(locale, 'সাইন ইন পাতায় যান', 'Go to Sign In')}
              variant="primary"
              onPress={() => router.replace('/identity')}
            />
          </Card>
        ) : (
          <>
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
              {isFarmer && (
                <Link href="/account-security" style={styles.linkBtn}>
                  {t(locale, 'অ্যাকাউন্ট নিরাপত্তা ও ফোন পরিবর্তন', 'Account Security & Phone Change')}
                </Link>
              )}
              <Button
                title={t(locale, 'সব ডিভাইস থেকে সাইন আউট (ওয়েব + মোবাইল)', 'Sign Out All Devices (Web + Mobile)')}
                variant="danger"
                disabled={busy || session.busy}
                onPress={confirmRevokeAll}
              />
              <Button
                title={t(locale, 'এই ডিভাইস থেকে সাইন আউট', 'Sign Out This Device')}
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
  card: { gap: 12 },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  langRow: { flexDirection: 'row', gap: 8 },
  langBtn: { flex: 1, minHeight: 44 },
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
