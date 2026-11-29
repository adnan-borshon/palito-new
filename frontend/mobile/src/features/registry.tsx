import type { Role } from '@palito/shared';
import { Suspense } from 'react';
import { LoadingState } from '@/components/ui';
import { featureComponents } from './feature-loaders';
import type { FeatureProps } from './types';

const commonScreens = new Set(['profile', 'profile-edit', 'settings', 'notifications', 'support', 'demo']);

export function FeatureScreen({ role, screen, id }: FeatureProps & { role: Role }) {
  const Feature = featureComponents[commonScreens.has(screen) ? 'common' : role];
  return <Suspense fallback={<LoadingState />}><Feature screen={screen} id={id} /></Suspense>;
}
