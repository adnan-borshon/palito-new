'use client';

import Image from 'next/image';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { t, type UiLocale } from '@palito/shared/i18n';
import { Badge } from '@/components/ui';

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
  return (
    <div className="min-h-dvh grid grid-cols-1 lg:grid-cols-12 bg-[#F6F7F6] text-[#17211F]">
      {/* Left Clean Brand Showcase */}
      <aside className="bg-[#0C302A] text-white px-5 py-4 sm:px-8 lg:col-span-5 xl:col-span-6 lg:p-12 xl:p-14 flex flex-col justify-between gap-8">
        <div>
          <Link
            href="/identity"
            className="inline-flex min-h-11 items-center gap-3 rounded-xl py-1 focus-visible:outline-2 focus-visible:outline-white"
          >
            <Image
              unoptimized
              width={40}
              height={40}
              src="/images/palito-mark.png"
              alt={t(locale, 'পালিতো', 'Palito')}
              className="h-10 w-10 rounded-[12px] bg-white p-1.5 object-contain shrink-0"
            />
            <span className="text-xl font-bold tracking-tight leading-none text-white">
              {t(locale, 'পালিতো', 'Palito')}
            </span>
          </Link>
        </div>

        <div className="hidden lg:flex flex-col gap-6 max-w-lg my-auto">
          <div className="overflow-hidden rounded-[20px] border border-white/15 bg-white/5 shadow-lg">
            <Image
              unoptimized
              width={640}
              height={400}
              src="/images/article-farm.jpg"
              alt={t(locale, 'পালিতো খামার ও প্রাণিসম্পদ', 'Palito livestock farm')}
              className="w-full h-64 xl:h-72 object-cover"
            />
          </div>
          <div className="space-y-2.5">
            <h2 className="text-3xl xl:text-4xl font-bold leading-tight !text-white">
              {t(
                locale,
                'খামারের যত্নে পালিতো',
                'Smart Care for Your Farm',
              )}
            </h2>
            <p className="text-base leading-relaxed text-[#EDF5F3]/85">
              {t(
                locale,
                'পশুর ডিজিটাল স্বাস্থ্য রেকর্ড, পশুচিকিৎসা এবং কৃষি আর্থিক সেবা — সবকিছু এক সহজ প্ল্যাটফর্মে।',
                'Digital livestock health records, veterinary care, and farm financial services — all in one simple place.',
              )}
            </p>
          </div>
        </div>

        <div className="hidden lg:flex items-center justify-between text-xs text-[#CCE0DB]/70 border-t border-white/15 pt-4">
          <span>{t(locale, '© পালিতো · বাংলাদেশ', '© Palito · Bangladesh')}</span>
        </div>
      </aside>

      {/* Right Interactive Sign-In Column */}
      <main className="identity-controls lg:col-span-7 xl:col-span-6 p-4 sm:p-8 lg:p-12 flex items-center justify-center">
        <div className="w-full max-w-md space-y-4">
          {topNav}
          <div className="rounded-[20px] border border-[#DDE3E1] bg-white p-6 sm:p-8 shadow-xs space-y-5">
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
