'use client';

import dynamic from 'next/dynamic';
import type { Role } from '@palito/shared';
import { isCommonWebScreen } from '@/navigation.ts';

function FeatureLoadingFallback() {
  return (
    <div className="rounded-[16px] border border-[#E2E8F0] bg-white p-6 text-sm font-medium text-[#475569]">
      ওয়ার্কস্পেস লোড হচ্ছে · Loading workspace module...
    </div>
  );
}

const CommonWebFeature = dynamic(
  () => import('./common.tsx').then((m) => m.CommonWebFeature),
  { loading: FeatureLoadingFallback },
);
const BankWebFeature = dynamic(
  () => import('./bank.tsx').then((m) => m.BankWebFeature),
  { loading: FeatureLoadingFallback },
);
const VetWebFeature = dynamic(
  () => import('./vet.tsx').then((m) => m.VetWebFeature),
  { loading: FeatureLoadingFallback },
);
const AdminWebFeature = dynamic(
  () => import('./admin.tsx').then((m) => m.AdminWebFeature),
  { loading: FeatureLoadingFallback },
);
const InsurerWebFeature = dynamic(
  () => import('./insurer.tsx').then((m) => m.InsurerWebFeature),
  { loading: FeatureLoadingFallback },
);
const FarmerWebFeature = dynamic(
  () => import('./farmer.tsx').then((m) => m.FarmerWebFeature),
  { loading: FeatureLoadingFallback },
);

export function WebFeatureRegistry({
  role,
  screen,
  id,
}: {
  role: Role;
  screen: string;
  id?: string;
}) {
  if (isCommonWebScreen(screen)) {
    return <CommonWebFeature screen={screen} id={id} />;
  }

  switch (role) {
    case 'bank':
      return <BankWebFeature screen={screen} id={id} />;
    case 'vet':
      return <VetWebFeature screen={screen} id={id} />;
    case 'admin':
      return <AdminWebFeature screen={screen} id={id} />;
    case 'insurer':
      return <InsurerWebFeature screen={screen} id={id} />;
    case 'farmer':
      return <FarmerWebFeature screen={screen} id={id} />;
  }
}
