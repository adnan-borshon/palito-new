'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import {
  formatLiveRoleLabel,
  formatLiveRoleSubtitle,
  resolveLiveRoleMeta,
} from '@palito/shared/workspace-presentation';
import { workspaceLinks } from '@palito/shared/workspace-navigation';
import { getFarmerPageVoiceGuide } from '@palito/shared/bangla-voice';
import {
  formatLocaleNumber,
  normalizeLocale,
  t,
} from '@palito/shared/i18n';
import { Badge, Button, KpiCard, WebIcon } from '@/components/ui';
import { ProfileSettings } from '@/app/identity/profile-settings';
import { AccountSecurityPanel } from '@/features/account-security-panel';
import { VoiceSpeakButton } from '@/features/bangla-voice';
import { useWorkspaceSession } from '@/features/workspace-session';
import { WorkspaceTabs } from '@/features/workspace-layout';

type ProfileTab = 'details' | 'security';

export default function ProfilePage() {
  const session = useWorkspaceSession();
  const [tab, setTab] = useState<ProfileTab>('details');
  const [farmerStats, setFarmerStats] = useState<{
    farms: number;
    animals: number;
  } | null>(null);

  const profile = session.profile;
  const locale = profile ? normalizeLocale(profile.locale) : session.locale;
  const roleMeta = resolveLiveRoleMeta(profile);
  const roleLabel = formatLiveRoleLabel(roleMeta, locale);
  const roleSubtitle = formatLiveRoleSubtitle(roleMeta, locale);
  const isStaff = (profile?.memberships.length ?? 0) > 0;
  const links = workspaceLinks(profile);
  const avatarSrc =
    roleMeta.key === 'vet'
      ? '/images/vet-avatar-1.png'
      : roleMeta.key === 'farmer'
        ? '/images/farmer-avatar.png'
        : null;
  const initial = (profile?.displayName?.trim() || 'P').slice(0, 1).toUpperCase();

  useEffect(() => {
    if (!profile || isStaff) return;
    let active = true;
    void Promise.all([
      fetch('/api/v1/farms?limit=100', {
        credentials: 'same-origin',
        cache: 'no-store',
      }).then((r) => (r.ok ? r.json() : null)),
      fetch('/api/v1/animals?limit=100', {
        credentials: 'same-origin',
        cache: 'no-store',
      }).then((r) => (r.ok ? r.json() : null)),
    ])
      .then(([farmsData, animalsData]) => {
        if (!active) return;
        const farms = Array.isArray(farmsData?.items)
          ? farmsData.items.length
          : 0;
        const animals = Array.isArray(animalsData?.items)
          ? animalsData.items.filter(
              (a: { status?: string }) => a.status === 'ACTIVE',
            ).length
          : 0;
        setFarmerStats({ farms, animals });
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [profile, isStaff]);

  if (!session.checked) {
    return (
      <div className="rounded-[16px] border border-[#DDE3E1] bg-white p-6 text-sm text-[#61706D]">
        {t(locale, 'প্রোফাইল লোড হচ্ছে…', 'Loading profile…')}
      </div>
    );
  }

  if (!profile) {
    return (
      <div className="rounded-[18px] border border-[#DDE3E1] bg-white p-8 text-center space-y-4">
        <h1 className="text-xl font-bold text-[#0C302A]">
          {t(locale, 'প্রোফাইল দেখতে সাইন ইন করুন', 'Sign in to view your profile')}
        </h1>
        <p className="text-sm text-[#61706D]">
          {t(
            locale,
            'আপনার খামারি বা প্রাতিষ্ঠানিক অ্যাকাউন্ট দিয়ে প্রবেশ করুন।',
            'Sign in with your verified farmer or staff account.',
          )}
        </p>
        <div className="flex justify-center gap-3">
          <Link
            href="/identity"
            className="inline-flex min-h-11 items-center gap-2 rounded-[10px] bg-[#1B5E52] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#13483F]"
          >
            {t(locale, 'সাইন ইন করুন', 'Sign in')}
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Unified Profile Hero Banner inside Dashboard */}
      <div className="rounded-[18px] border border-[#CCE0DB] bg-[#EDF5F3]/75 p-5 sm:p-6 shadow-2xs flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-4 min-w-0">
          {avatarSrc ? (
            <Image
              unoptimized
              src={avatarSrc}
              alt=""
              width={56}
              height={56}
              className="h-14 w-14 shrink-0 rounded-full object-cover border-2 border-[#1B5E52]/30"
            />
          ) : (
            <div
              aria-hidden="true"
              className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-[#1B5E52] text-xl font-bold text-white"
            >
              {initial}
            </div>
          )}
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl sm:text-2xl font-bold text-[#0C302A] truncate">
                {profile.displayName}
              </h1>
              <Badge tone="brand">{roleLabel}</Badge>
            </div>
            <p className="text-xs sm:text-sm text-[#13483F]">{roleSubtitle}</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {!isStaff && !!profile.features?.voice && (
            <VoiceSpeakButton
              id="guide-profile"
              textBn={getFarmerPageVoiceGuide('profile').bn}
              textEn={getFarmerPageVoiceGuide('profile').en}
              locale={locale}
              variant="guide"
            />
          )}
          <Button
            variant="outline"
            icon="close"
            className="min-h-11 bg-white text-[#B42336] border-[#F5CCD3] hover:bg-[#FDF2F4]"
            disabled={session.shellBusy}
            onClick={() => void session.signOut()}
          >
            {t(locale, 'সাইন আউট', 'Sign out')}
          </Button>
        </div>
      </div>

      {/* Role-Specific Account Summary Metrics */}
      <section
        aria-label={t(locale, 'অ্যাকাউন্ট সারসংক্ষেপ', 'Account summary')}
        className="grid grid-cols-2 lg:grid-cols-4 gap-3"
      >
        <KpiCard
          label={t(locale, 'অ্যাকাউন্ট ভূমিকা', 'Account Role')}
          value={roleLabel}
          icon="user"
          tone="brand"
        />
        <KpiCard
          label={t(locale, 'ভাষা', 'Language')}
          value={locale === 'bn' ? 'বাংলা' : 'English'}
          icon="book-open"
          tone="info"
        />
        {!isStaff ? (
          <>
            <KpiCard
              label={t(locale, 'নিবন্ধিত খামার', 'Registered Farms')}
              value={formatLocaleNumber(farmerStats?.farms ?? 0, locale)}
              icon="layout-dashboard"
              tone="brand"
            />
            <KpiCard
              label={t(locale, 'সক্রিয় পশু', 'Active Animals')}
              value={formatLocaleNumber(farmerStats?.animals ?? 0, locale)}
              icon="paw"
              tone="success"
            />
          </>
        ) : (
          <>
            <KpiCard
              label={t(locale, 'সক্রিয় সদস্যপদ', 'Active Memberships')}
              value={formatLocaleNumber(profile.memberships.length, locale)}
              icon="users"
              tone="brand"
            />
            <KpiCard
              label={t(locale, 'নিরাপত্তা স্তর', 'Security Level')}
              value={t(locale, 'সুরক্ষিত (২-ধাপ যাচাই)', 'Protected (2-Step)')}
              icon="shield-check"
              tone="success"
            />
          </>
        )}
      </section>

      {/* Clean Underlined Tabs inside Dashboard */}
      <WorkspaceTabs
        label={t(locale, 'প্রোফাইল বিভাগসমূহ', 'Profile sections')}
        busy={session.shellBusy}
        items={[
          {
            key: 'details',
            label: t(locale, 'প্রোফাইল ও বিবরণ', 'Profile & Details'),
            icon: 'user',
            active: tab === 'details',
            onSelect: () => setTab('details'),
          },
          {
            key: 'security',
            label: t(locale, 'অ্যাকাউন্ট নিরাপত্তা', 'Account Security'),
            icon: 'shield-check',
            active: tab === 'security',
            onSelect: () => setTab('security'),
          },
        ]}
      />

      {tab === 'details' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <div className="lg:col-span-7 rounded-[16px] border border-[#DDE3E1] bg-white p-5 sm:p-6 shadow-2xs">
            <ProfileSettings
              key={profile.userId}
              profile={profile}
              update={session.setProfile}
              busy={session.shellBusy}
            />
          </div>

          <div className="lg:col-span-5 space-y-4">
            <section className="rounded-[16px] border border-[#DDE3E1] bg-white p-5 shadow-2xs space-y-3">
              <h2 className="text-base font-bold text-[#17211F]">
                {t(locale, 'অ্যাকাউন্ট তথ্য', 'Account Information')}
              </h2>
              <dl className="space-y-2.5 text-sm">
                <div className="flex items-center justify-between gap-2 border-b border-[#EFF2F1] pb-2">
                  <dt className="text-[#61706D]">{t(locale, 'নাম', 'Name')}</dt>
                  <dd className="font-semibold text-[#17211F] text-right">
                    {profile.displayName}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-2 border-b border-[#EFF2F1] pb-2">
                  <dt className="text-[#61706D]">{t(locale, 'ভূমিকা', 'Role')}</dt>
                  <dd className="font-semibold text-[#13483F] text-right">
                    {roleLabel}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-2 border-b border-[#EFF2F1] pb-2">
                  <dt className="text-[#61706D]">
                    {t(locale, 'ব্যবহারকারী আইডি', 'Account ID')}
                  </dt>
                  <dd className="font-mono text-xs text-[#465451]">
                    #{profile.userId.slice(-8)}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-[#61706D]">
                    {t(locale, 'চালু কর্মক্ষেত্র', 'Enabled Workspaces')}
                  </dt>
                  <dd className="font-semibold text-[#17211F]">
                    {formatLocaleNumber(links.length, locale)}
                  </dd>
                </div>
              </dl>
              <div className="pt-2 flex flex-wrap gap-2">
                {links.map((link) => (
                  <Link
                    key={link.area}
                    href={link.href}
                    className="inline-flex min-h-11 items-center gap-1.5 rounded-[10px] border border-[#CCE0DB] bg-[#EDF5F3]/60 px-3 py-1.5 text-xs font-semibold text-[#13483F] hover:bg-[#CCE0DB]"
                  >
                    <span>{link.label}</span>
                    <WebIcon name="chevron-right" className="h-3.5 w-3.5" />
                  </Link>
                ))}
              </div>
            </section>
          </div>
        </div>
      ) : (
        <div className="max-w-2xl rounded-[16px] border border-[#DDE3E1] bg-white p-5 sm:p-6 shadow-2xs">
          <AccountSecurityPanel
            locale={locale}
            signedIn
            isStaff={isStaff}
          />
        </div>
      )}
    </div>
  );
}
