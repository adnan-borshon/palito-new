'use client';

import Image from 'next/image';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { t, type UiLocale } from '@palito/shared/i18n';
import { Badge, WebIcon } from '@/components/ui';

export function IdentityShell({
  topNav,
  badge,
  locale = 'bn',
  children,
}: {
  topNav?: ReactNode;
  badge?: string;
  locale?: UiLocale;
  children: ReactNode;
}) {
  const stakeholders =
    locale === 'en'
      ? ['Farmer', 'Veterinarian', 'Bank', 'Insurer', 'Admin']
      : ['খামারি', 'পশুচিকিৎসক', 'ব্যাংক', 'বীমা', 'প্রশাসন'];

  return (
    <div className="min-h-dvh grid grid-cols-1 lg:grid-cols-12 bg-[#F8FAFC] text-[#1F2937]">
      {/* Left Institutional Showcase Column (Compact Brand Bar on Mobile) */}
      <aside className="bg-[#0A401E] text-white px-4 py-3.5 sm:px-6 lg:col-span-5 xl:col-span-6 lg:p-12 xl:p-14 flex flex-col justify-between gap-6">
        <div className="flex items-center justify-between gap-3">
          <Link
            href="/identity"
            className="flex min-h-11 items-center gap-3 rounded-xl py-1 focus-visible:outline-2 focus-visible:outline-white"
          >
            <Image
              unoptimized
              width={40}
              height={40}
              src="/images/palito-mark.png"
              alt={t(locale, 'পালিতো', 'Palito')}
              className="h-10 w-10 rounded-[12px] bg-white p-1.5 object-contain shrink-0"
            />
            <div className="min-w-0">
              <div className="text-lg sm:text-xl font-bold tracking-tight leading-none text-white">
                {t(locale, 'পালিতো', 'Palito')}
              </div>
              <div className="text-xs text-[#D8E9DE] mt-1">
                {t(
                  locale,
                  'প্রাণী স্বাস্থ্য, চিকিৎসা ও কৃষি আর্থিক প্ল্যাটফর্ম',
                  'Livestock Health, Veterinary Care & Agri-Finance Platform',
                )}
              </div>
            </div>
          </Link>
          <span className="hidden sm:inline-flex items-center rounded-full border border-white/20 bg-white/10 px-3 py-1 text-xs font-semibold text-[#EBF4EE]">
            {t(locale, 'বাংলাদেশ · ৳ টাকা', 'Asia/Dhaka · BDT ৳')}
          </span>
        </div>

        <div className="hidden lg:flex flex-col gap-6 max-w-xl">
          <div className="space-y-3">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-white/10 px-3 py-1 text-xs font-semibold text-[#D8E9DE]">
              <WebIcon name="shield-check" className="w-3.5 h-3.5" />
              {t(
                locale,
                'যাচাইকৃত প্রাণী স্বাস্থ্য ও কৃষি প্ল্যাটফর্ম',
                'Verified Livestock Health Platform',
              )}
            </span>
            <h2 className="text-3xl xl:text-4xl font-bold leading-tight !text-white">
              {t(
                locale,
                'খামারি, পশুচিকিৎসক ও অংশীদারদের সমন্বিত প্ল্যাটফর্ম',
                'Unified Platform for Farmers, Veterinarians & Partners',
              )}
            </h2>
            <p className="text-base leading-relaxed text-[#EBF4EE]/90">
              {t(
                locale,
                'ডিজিটাল পশু স্বাস্থ্য পাসপোর্ট পরিচালনা করুন, যাচাইকৃত পশুচিকিৎসকের সাথে যুক্ত হন, টিকা ও রোগের সতর্কতা দেখুন এবং প্রাণিসম্পদ ঋণ ও বীমা সেবা গ্রহণ করুন।',
                'Manage herd health passports, connect with verified veterinarians, track vaccinations and alerts, and access livestock credit and insurance — all in one role-scoped workspace.',
              )}
            </p>
          </div>

          <div className="rounded-[16px] border border-white/15 bg-white/10 p-4 flex items-center gap-4">
            <Image
              unoptimized
              width={112}
              height={112}
              src="/images/onboarding-orbit.png"
              alt=""
              className="h-24 w-24 shrink-0 rounded-[12px] bg-[#EBF4EE] p-1.5 object-contain"
            />
            <div className="min-w-0 space-y-2">
              <div className="text-xs font-bold text-[#D8E9DE]">
                {t(locale, 'সকল অংশীজন', 'All Stakeholders')}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {stakeholders.map((label) => (
                  <span
                    key={label}
                    className="inline-flex items-center rounded-full border border-white/20 bg-white/10 px-2.5 py-0.5 text-[11px] font-semibold text-white"
                  >
                    {label}
                  </span>
                ))}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-3 gap-3 pt-1">
            <div className="rounded-[14px] border border-white/15 bg-white/10 p-4">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#D8E9DE]">
                <WebIcon name="stethoscope" className="w-4 h-4 shrink-0" />
                <span>{t(locale, 'ক্লিনিক্যাল কেয়ার', 'Clinical Care')}</span>
              </div>
              <div className="text-base font-bold mt-1.5 text-white tabular-nums">
                {t(locale, 'জরুরি ও নির্ধারিত ভিজিট', 'Urgent & Scheduled')}
              </div>
              <div className="text-xs text-white/75 mt-1">
                {t(
                  locale,
                  'যাচাইকৃত চিকিৎসক, স্বাক্ষরিত প্রেসক্রিপশন ও টিকা',
                  'Verified vet slots, signed prescriptions & vaccines',
                )}
              </div>
            </div>
            <div className="rounded-[14px] border border-white/15 bg-white/10 p-4">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#D8E9DE]">
                <WebIcon name="landmark" className="w-4 h-4 shrink-0" />
                <span>{t(locale, 'আর্থিক সেবা', 'Financial Services')}</span>
              </div>
              <div className="text-base font-bold mt-1.5 text-white tabular-nums">
                {t(locale, 'ঋণ ও বীমা', 'Credit & Insurance')}
              </div>
              <div className="text-xs text-white/75 mt-1">
                {t(
                  locale,
                  'স্বতন্ত্র প্রাণিসম্পদ মূল্যায়ন ও ন্যায্য দাবি নিষ্পত্তি',
                  'Independent livestock valuations & fair claim reviews',
                )}
              </div>
            </div>
            <div className="rounded-[14px] border border-white/15 bg-white/10 p-4">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#D8E9DE]">
                <WebIcon name="shield-check" className="w-4 h-4 shrink-0" />
                <span>{t(locale, 'নিরাপদ প্রবেশ', 'Secure Access')}</span>
              </div>
              <div className="text-base font-bold mt-1.5 text-white tabular-nums">
                {t(locale, 'ফোন ওটিপি ও এমএফএ', 'Phone OTP & MFA')}
              </div>
              <div className="text-xs text-white/75 mt-1">
                {t(
                  locale,
                  'খামারিদের জন্য ফোন ওটিপি এবং স্টাফদের জন্য এমএফএ',
                  'Verified phone sign-in for farmers & MFA for staff',
                )}
              </div>
            </div>
          </div>
        </div>

        <div className="hidden lg:flex items-center justify-between text-xs text-[#D8E9DE]/80 border-t border-white/15 pt-4">
          <span>
            {t(
              locale,
              'পালিতো লাইভস্টক প্ল্যাটফর্ম · বাংলাদেশ',
              'Palito Livestock Platform · Bangladesh',
            )}
          </span>
          <span>
            {t(locale, 'যাচাইকৃত পরিচয় ব্যবস্থা', 'Verified Identity')}
          </span>
        </div>
      </aside>

      {/* Right Interactive Auth / Security Column */}
      <main className="identity-controls lg:col-span-7 xl:col-span-6 p-4 sm:p-8 lg:p-12 flex items-center justify-center">
        <div className="w-full max-w-xl space-y-4">
          {topNav}
          <div className="rounded-[20px] border border-[#E2E8F0] bg-white p-5 sm:p-8 shadow-xs space-y-5">
            {badge ? (
              <div>
                <Badge tone="brand">{badge}</Badge>
              </div>
            ) : null}
            {children}
          </div>
        </div>
      </main>
    </div>
  );
}
