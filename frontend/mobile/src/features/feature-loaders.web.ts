import { lazy } from 'react';

export const featureComponents = {
  common: lazy(() => import('./common')),
  farmer: lazy(() => import('./farmer')),
  vet: lazy(() => import('./vet')),
  bank: lazy(() => import('./finance').then(({ BankFeature }) => ({ default: BankFeature }))),
  insurer: lazy(() => import('./finance').then(({ InsurerFeature }) => ({ default: InsurerFeature }))),
  admin: lazy(() => import('./admin')),
};
