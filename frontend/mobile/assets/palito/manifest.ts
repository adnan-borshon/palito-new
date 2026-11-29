/** Bundled original assets. Provenance and geometry: docs/design-system.md. */
export const palitoImages = {
  mark: require('./images/palito-mark.png'),
  onboarding: require('../../../shared/assets/images/onboarding-orbit.webp'),
  cow: require('./images/cow.jpg'),
  farmerAvatar: require('./images/farmer-avatar.png'),
  vetAvatar1: require('../../../shared/assets/images/vet-avatar-1.webp'),
  vetAvatar2: require('./images/vet-avatar-2.jpg'),
  vetAvatar3: require('./images/vet-avatar-3.jpg'),
  vetAvatar4: require('./images/vet-avatar-4.jpg'),
  vetAvatar5: require('./images/vet-avatar-5.jpg'),
  vetConsultation: require('./images/vet-consultation.png'),
  medication: require('./images/medication.png'),
  diseaseAwareness: require('./images/disease-awareness.png'),
  support: require('./images/support.png'),
  articleFarm: require('../../../shared/assets/images/article-farm.webp'),
  articleCattle: require('./images/article-cattle.jpg'),
  articleAuthor: require('./images/article-author.png'),
} as const;

export type PalitoImageName = keyof typeof palitoImages;
