/* eslint-disable @typescript-eslint/no-require-imports -- Metro evaluates each feature on its first visit in the native Hermes bundle. */
export const featureComponents = {
  get common() {
    return (require('./common') as typeof import('./common')).default;
  },
  get farmer() {
    return (require('./farmer') as typeof import('./farmer')).default;
  },
  get vet() {
    return (require('./vet') as typeof import('./vet')).default;
  },
  get bank() {
    return (require('./finance') as typeof import('./finance')).BankFeature;
  },
  get insurer() {
    return (require('./finance') as typeof import('./finance')).InsurerFeature;
  },
  get admin() {
    return (require('./admin') as typeof import('./admin')).default;
  },
};
