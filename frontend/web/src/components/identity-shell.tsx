'use client';

import Image from 'next/image';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { Badge, WebIcon } from '@/components/ui';

export function IdentityShell({
  topNav,
  badge,
  children,
}: {
  topNav?: ReactNode;
  badge?: string;
  children: ReactNode;
}) {
  return (
    <div className="min-h-dvh grid grid-cols-1 lg:grid-cols-12 bg-[#F8FAFC] text-[#1F2937]">
      {/* Left Institutional Showcase Column (Compact Brand Bar on Mobile) */}
      <aside className="bg-[#0A401E] text-white px-4 py-3.5 sm:px-6 lg:col-span-5 xl:col-span-6 lg:p-12 xl:p-14 flex flex-col justify-between gap-6">
        <div className="flex items-center justify-between gap-3">
          <Link
            href="/identity"
            prefetch={false}
            className="flex min-h-11 items-center gap-3 rounded-xl py-1 focus-visible:outline-2 focus-visible:outline-white"
          >
            <Image
              unoptimized
              width={40}
              height={40}
              src="/images/palito-mark.png"
              alt="Palito"
              className="h-10 w-10 rounded-[12px] bg-white p-1.5 object-contain shrink-0"
            />
            <div className="min-w-0">
              <div className="text-lg sm:text-xl font-bold tracking-tight leading-none text-white">
                পালিতো · Palito
              </div>
              <div className="text-xs text-[#D8E9DE] mt-1">
                প্রাণী স্বাস্থ্য, চিকিৎসা ও কৃষি আর্থিক প্ল্যাটফর্ম
              </div>
            </div>
          </Link>
          <span className="hidden sm:inline-flex items-center rounded-full border border-white/20 bg-white/10 px-3 py-1 text-xs font-semibold text-[#EBF4EE]">
            Asia/Dhaka · BDT ৳
          </span>
        </div>

        <div className="hidden lg:flex flex-col gap-6 max-w-xl">
          <div className="space-y-3">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-white/10 px-3 py-1 text-xs font-semibold text-[#D8E9DE]">
              <WebIcon name="shield-check" className="w-3.5 h-3.5" />
              Verified Live Workspace · PostgreSQL &amp; Firebase Auth
            </span>
            <h2 className="text-3xl xl:text-4xl font-bold leading-tight !text-white">
              ব্যাংক, পশুচিকিৎসক, প্রশাসক ও খামারিদের সমন্বিত ওয়ার্কবেঞ্চ
            </h2>
            <p className="text-base leading-relaxed text-[#EBF4EE]/90">
              Unified live workbench for farmers, verified veterinarians, partner banks,
              insurers, and platform administrators — backed by verified digital health
              passports, real-time sync, and role-scoped access control.
            </p>
          </div>

          <div className="rounded-[16px] border border-white/15 bg-white/10 p-4 flex items-center gap-4">
            <Image
              unoptimized
              width={112}
              height={112}
              src="/images/onboarding.png"
              alt=""
              className="h-24 w-24 shrink-0 rounded-[12px] bg-[#EBF4EE] p-1.5 object-contain"
            />
            <div className="min-w-0 space-y-2">
              <div className="text-xs font-bold uppercase tracking-wider text-[#D8E9DE]">
                All Stakeholders · সকল অংশীজন
              </div>
              <div className="flex flex-wrap gap-1.5">
                {[
                  'খামারি · Farmer',
                  'পশুচিকিৎসক · Vet',
                  'ব্যাংক · Bank',
                  'বীমা · Insurer',
                  'প্রশাসন · Admin',
                ].map((label) => (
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
                <span>ক্লিনিক্যাল কেয়ার</span>
              </div>
              <div className="text-base font-bold mt-1.5 text-white tabular-nums">
                Urgent &amp; Scheduled
              </div>
              <div className="text-xs text-white/75 mt-1">
                Verified vet slots, signed prescriptions &amp; vaccines
              </div>
            </div>
            <div className="rounded-[14px] border border-white/15 bg-white/10 p-4">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#D8E9DE]">
                <WebIcon name="landmark" className="w-4 h-4 shrink-0" />
                <span>আন্ডাররাইটিং</span>
              </div>
              <div className="text-base font-bold mt-1.5 text-white tabular-nums">
                70% LTV Cap
              </div>
              <div className="text-xs text-white/75 mt-1">
                Maker-checker valuations &amp; debt-first claim rules
              </div>
            </div>
            <div className="rounded-[14px] border border-white/15 bg-white/10 p-4">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#D8E9DE]">
                <WebIcon name="shield-check" className="w-4 h-4 shrink-0" />
                <span>নিরাপদ অ্যাক্সেস</span>
              </div>
              <div className="text-base font-bold mt-1.5 text-white tabular-nums">
                SMS OTP &amp; MFA
              </div>
              <div className="text-xs text-white/75 mt-1">
                HttpOnly sessions, CSRF &amp; audited staff roles
              </div>
            </div>
          </div>
        </div>

        <div className="hidden lg:flex items-center justify-between text-xs text-[#D8E9DE]/80 border-t border-white/15 pt-4">
          <span>পালিতো লাইভস্টক প্ল্যাটফর্ম · বাংলাদেশ</span>
          <span>Bangla-first · Verified Identity</span>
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
