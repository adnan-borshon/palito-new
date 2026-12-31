import { createHash } from 'node:crypto';
import { deleteApp, initializeApp } from 'firebase-admin/app';
import { getAuth, type Auth, type CreateRequest, type UserRecord } from 'firebase-admin/auth';
import type { PrismaClient } from '../generated/prisma/client.js';
import { loadConfig } from '../platform/config.js';
import { dateOnly } from '../platform/data-contracts.js';
import { assertSyntheticSeedAllowed } from './synthetic.js';

const sampleId = (number: number) => `a0110000-0000-4000-8000-${String(number).padStart(12, '0')}`;
const sha256Hex = (value: string) => createHash('sha256').update(value, 'utf8').digest('hex');

const farmers = [
  {
    id: sampleId(1),
    uid: 'palito-local-farmer',
    displayName: 'মো. করিম উদ্দিন',
    phoneNumber: '+8801714829310',
    farm: 'শাপলা ডেইরি খামার · Shapla Dairy Farm',
    district: 'Dhaka',
    address: 'House 14, Dairy Farm Road, Savar, Dhaka',
    areaAcres: '2.500',
    animal: 'Shapla',
    tag: 'DH-2401',
    breed: 'Holstein Friesian Cross',
    birthDate: '2022-03-15',
    weightKg: '345.000',
    estimateMinor: 12500000n,
  },
  {
    id: sampleId(2),
    uid: 'palito-local-other-farmer',
    displayName: 'আব্দুল মালেক',
    phoneNumber: '+8801827641950',
    farm: 'দোয়েল এগ্রো ফার্ম · Doyel Agro Farm',
    district: 'Gazipur',
    address: 'Board Bazar, Sadar, Gazipur',
    areaAcres: '1.800',
    animal: 'Doyel',
    tag: 'GZ-2402',
    breed: 'Sahiwal Cross',
    birthDate: '2022-08-10',
    weightKg: '295.000',
    estimateMinor: 9800000n,
  },
];

const staff = [
  { userId: sampleId(10), orgId: sampleId(20), uid: 'palito-local-vet', displayName: 'ডা. রাইসা রহমান', email: 'vet@palito.example', role: 'VET', kind: 'CLINIC', organization: 'Palito Vet Clinic, Savar' },
  { userId: sampleId(11), orgId: sampleId(21), uid: 'palito-local-bank', displayName: 'তানভীর আহমেদ', email: 'bank@palito.example', role: 'BANK_STAFF', kind: 'BANK', organization: 'Krishi Unnayan Bank Ltd.' },
  { userId: sampleId(12), orgId: sampleId(22), uid: 'palito-local-insurer', displayName: 'মাহমুদুল হাসান', email: 'insurer@palito.example', role: 'INSURER_STAFF', kind: 'INSURER', organization: 'Sabuj Livestock Insurance' },
  { userId: sampleId(13), orgId: sampleId(23), uid: 'palito-local-admin', displayName: 'রাফিউজ্জামান চৌধুরী', email: 'admin@palito.example', role: 'ADMIN', kind: 'PLATFORM', organization: 'Palito Operations' },
  { userId: sampleId(14), orgId: sampleId(21), uid: 'palito-local-bank-2', displayName: 'নুসরাত জাহান', email: 'bank2@palito.example', role: 'BANK_STAFF', kind: 'BANK', organization: 'Krishi Unnayan Bank Ltd.' },
  { userId: sampleId(15), orgId: sampleId(22), uid: 'palito-local-insurer-2', displayName: 'ফারজানা আক্তার', email: 'insurer2@palito.example', role: 'INSURER_STAFF', kind: 'INSURER', organization: 'Sabuj Livestock Insurance' },
  { userId: sampleId(16), orgId: sampleId(23), uid: 'palito-local-admin-2', displayName: 'তাসনিম ইসলাম', email: 'admin2@palito.example', role: 'ADMIN', kind: 'PLATFORM', organization: 'Palito Operations' },
] as const;

const sampleContent = [
  {
    id: sampleId(60),
    slug: 'fmd-prevention-guide',
    titleBn: 'খুরারোগ (FMD) প্রতিরোধ ও টিকা সূচি',
    titleEn: 'Foot-and-Mouth Disease (FMD) Prevention & Vaccination',
    bodyBn: 'প্রতি ৬ মাস পরপর সুস্থ গবাদিপশুকে খুরারোগের টিকা দিন। নতুন পশু খামারে আনলে ১৪ দিন আলাদা রাখুন এবং জ্বর বা লালা ঝরার লক্ষণ দেখলে দ্রুত পশুচিকিৎসকের পরামর্শ নিন।',
    bodyEn: 'Vaccinate healthy cattle and buffalo against FMD every 6 months. Quarantine newly purchased animals for 14 days and contact a verified veterinarian immediately if fever or salivation appears.',
    category: 'HEALTH',
  },
  {
    id: sampleId(61),
    slug: 'dairy-cow-balanced-nutrition',
    titleBn: 'দুগ্ধবতী গাভীর সুষম খাদ্য ও পানি ব্যবস্থাপনা',
    titleEn: 'Balanced Dairy Nutrition & Hydration Guide',
    bodyBn: 'প্রতিদিন পর্যাপ্ত পরিষ্কার পানি, সবুজ ঘাস ও মিনারেল প্রিমিক্স সরবরাহ করলে দুধের উৎপাদন ও রোগ প্রতিরোধ ক্ষমতা বাড়ে। গরমের সময় ওরাল ইলেকট্রোলাইট সহায়ক।',
    bodyEn: 'Consistent access to clean drinking water, green fodder, and mineral premix improves milk yield and immunity. Provide oral electrolytes during heat stress.',
    category: 'NUTRITION',
  },
  {
    id: sampleId(62),
    slug: 'health-passport-credit-insurance',
    titleBn: 'ডিজিটাল স্বাস্থ্য পাসপোর্ট দিয়ে কৃষি ঋণ ও পশুবীমা',
    titleEn: 'Using Digital Health Passports for Livestock Credit & Insurance',
    bodyBn: 'নিয়মিত টিকা, ওজন পরিমাপ এবং পশুচিকিৎসকের চেকআপ রেকর্ড হালনাগাদ থাকলে ব্যাংক মূল্যায়ন ও পশুবীমা অনুমোদন দ্রুত সম্পন্ন হয়। অনুমোদিত মূল্যের সর্বোচ্চ ৭০% পর্যন্ত ঋণ কোট পাওয়া যায়।',
    bodyEn: 'Keeping vaccinations, weight logs, and verified veterinary records up to date speeds up bank collateral valuation (up to 70% LTV) and livestock insurance approval.',
    category: 'FINANCE',
  },
] as const;

const sampleProducts = [
  {
    id: sampleId(70),
    sku: 'PAL-ELEC-500',
    nameBn: 'ভেট ওরাল ইলেকট্রোলাইট পাউডার (৫০০ গ্রাম)',
    nameEn: 'Vet Oral Electrolyte Powder (500g)',
    category: 'SUPPLEMENT',
    requiresPrescription: false,
    matchedMedicineName: null,
    unitPriceMinor: 25000n,
    stockQuantity: 40,
  },
  {
    id: sampleId(71),
    sku: 'PAL-MIN-1KG',
    nameBn: 'ডেইরি মিনারেল ও ক্যালসিয়াম প্রিমিক্স (১ কেজি)',
    nameEn: 'Dairy Mineral & Calcium Premix (1kg)',
    category: 'FEED',
    requiresPrescription: false,
    matchedMedicineName: null,
    unitPriceMinor: 48000n,
    stockQuantity: 35,
  },
  {
    id: sampleId(72),
    sku: 'PAL-KETO-RX',
    nameBn: 'কিটোপ্রোফেন বোলাস (প্রেসক্রিপশন প্রয়োজন)',
    nameEn: 'Ketoprofen Bolus Pack (Prescription Required)',
    category: 'MEDICINE',
    requiresPrescription: true,
    matchedMedicineName: 'Ketoprofen Bolus',
    unitPriceMinor: 32000n,
    stockQuantity: 25,
  },
] as const;

export const LOCAL_SAMPLE_COLLAR_ID = sampleId(90);
export const LOCAL_SAMPLE_COLLAR_SECRET = 'palito-local-collar-secret-01';

async function ensureAuthUser(auth: Auth, expected: CreateRequest & { uid: string }) {
  let user: UserRecord;
  try {
    user = await auth.getUser(expected.uid);
    const updates: { displayName?: string; phoneNumber?: string } = {};
    if (expected.displayName && user.displayName !== expected.displayName) {
      updates.displayName = expected.displayName;
    }
    if (expected.phoneNumber && user.phoneNumber !== expected.phoneNumber) {
      updates.phoneNumber = expected.phoneNumber;
    }
    if (Object.keys(updates).length > 0) {
      user = await auth.updateUser(expected.uid, updates);
    }
  } catch (error) {
    if ((error as { code?: string }).code !== 'auth/user-not-found') throw error;
    try {
      user = await auth.createUser(expected);
    } catch (createError) {
      if ((createError as { code?: string }).code !== 'auth/uid-already-exists') throw createError;
      user = await auth.getUser(expected.uid);
    }
  }
  if (user.disabled || user.phoneNumber !== expected.phoneNumber || user.email !== expected.email ||
    (expected.emailVerified && !user.emailVerified)) throw new Error('Local sample auth identity collision');
}

// The SDK uses the loopback Auth emulator from the process environment. Keep this
// command separate from integration fixtures and from any hosted startup path.
export async function seedLocalSample(prisma: PrismaClient) {
  assertSyntheticSeedAllowed(process.env);
  const config = loadConfig(process.env);
  if (config.AUTH_MODE !== 'emulator' || config.FIREBASE_PROJECT_ID !== 'demo-palito') {
    throw new Error('Local samples require the demo-palito Auth emulator');
  }
  const password = process.env.LOCAL_SAMPLE_STAFF_PASSWORD;
  if (!password || password.length < 12) throw new Error('Set a local sample staff password of at least 12 characters');

  const app = initializeApp({ projectId: config.FIREBASE_PROJECT_ID }, 'palito-local-sample');
  try {
    const auth = getAuth(app);
    for (const { uid, phoneNumber, displayName } of farmers) {
      await ensureAuthUser(auth, { uid, phoneNumber, displayName });
    }
    for (const { uid, email, displayName } of staff) {
      await ensureAuthUser(auth, { uid, email, emailVerified: true, password, displayName });
    }

    await prisma.$transaction(async tx => {
      for (const [index, farmer] of farmers.entries()) {
        const farmId = sampleId(30 + index);
        const animalId = sampleId(40 + index);
        const user = await tx.user.upsert({
          where: { id: farmer.id },
          create: { id: farmer.id, firebaseUid: farmer.uid, displayName: farmer.displayName, phoneE164: farmer.phoneNumber, status: 'ACTIVE' },
          update: { displayName: farmer.displayName, phoneE164: farmer.phoneNumber },
        });
        if (user.firebaseUid !== farmer.uid || user.phoneE164 !== farmer.phoneNumber) throw new Error('Local sample farmer identity collision');
        const farm = await tx.farm.upsert({
          where: { id: farmId },
          create: { id: farmId, ownerId: user.id, name: farmer.farm, district: farmer.district, address: farmer.address, areaAcres: farmer.areaAcres },
          update: { name: farmer.farm, district: farmer.district, address: farmer.address, areaAcres: farmer.areaAcres },
        });
        if (farm.ownerId !== user.id) throw new Error('Local sample farm ownership mismatch');
        const animal = await tx.animal.upsert({
          where: { id: animalId },
          create: {
            id: animalId, farmId, ownerId: user.id, tag: farmer.tag, name: farmer.animal,
            species: 'cattle', breed: farmer.breed, sex: 'female', birthDate: dateOnly(farmer.birthDate),
            weightKg: farmer.weightKg, estimateMinor: farmer.estimateMinor,
          },
          update: {
            tag: farmer.tag,
            breed: farmer.breed,
            birthDate: dateOnly(farmer.birthDate),
            weightKg: farmer.weightKg,
            estimateMinor: farmer.estimateMinor,
          },
        });
        if (animal.ownerId !== user.id || animal.farmId !== farmId) throw new Error('Local sample animal ownership mismatch');
        await tx.ownershipHistory.createMany({
          data: [{ id: sampleId(50 + index), animalId, toOwnerId: user.id, reason: 'Initial farm herd registration' }],
          skipDuplicates: true,
        });
      }

      for (const account of staff) {
        const user = await tx.user.upsert({
          where: { id: account.userId },
          create: { id: account.userId, firebaseUid: account.uid, displayName: account.displayName, emailNormalized: account.email, status: 'ACTIVE' },
          update: { displayName: account.displayName },
        });
        if (user.firebaseUid !== account.uid || user.emailNormalized !== account.email) throw new Error('Local sample staff identity collision');
        await tx.organization.upsert({
          where: { id: account.orgId },
          create: { id: account.orgId, kind: account.kind, name: account.organization, status: 'ACTIVE' },
          update: { name: account.organization },
        });
        await tx.membership.createMany({
          data: [{ organizationId: account.orgId, organizationKind: account.kind, userId: account.userId, role: account.role, status: 'ACTIVE' }],
          skipDuplicates: true,
        });
      }

      await tx.vetCredential.upsert({
        where: { userId: sampleId(10) },
        create: { userId: sampleId(10), registrationNumber: 'BVC-2024-4821', status: 'VERIFIED', reviewedById: sampleId(13), reviewedAt: new Date() },
        update: { registrationNumber: 'BVC-2024-4821' },
      });

      await tx.vetProfile.upsert({
        where: { vetId: sampleId(10) },
        create: {
          vetId: sampleId(10),
          district: 'Dhaka',
          species: ['cattle', 'goat', 'buffalo'],
          bio: 'DVM (BAU) · Dairy cattle reproduction, preventive vaccination, and clinical care across Savar & Dhaka.',
        },
        update: {
          district: 'Dhaka',
          species: ['cattle', 'goat', 'buffalo'],
          bio: 'DVM (BAU) · Dairy cattle reproduction, preventive vaccination, and clinical care across Savar & Dhaka.',
        },
      });

      // Seed authentic baseline health passport records (FMD & Anthrax vaccines + routine vet checkup)
      const now = Date.now();
      const ninetyDaysAgo = new Date(now - 90 * 86400_000);
      const thirtyDaysAgo = new Date(now - 30 * 86400_000);
      const ninetyDaysAhead = new Date(now + 90 * 86400_000);
      const sixMonthsAhead = new Date(now + 180 * 86400_000);

      for (const [index, farmer] of farmers.entries()) {
        const animalId = sampleId(40 + index);
        const fmdRecordId = sampleId(110 + index * 10);
        const anthraxRecordId = sampleId(111 + index * 10);
        const checkupRecordId = sampleId(112 + index * 10);

        await tx.healthRecord.upsert({
          where: { id: fmdRecordId },
          create: {
            id: fmdRecordId,
            animalId,
            authorId: sampleId(10),
            vetId: sampleId(10),
            source: 'VET',
            kind: 'vaccination',
            note: 'FMD (খুরারোগ) trivalent vaccine administered subcutaneously. No adverse reaction observed; booster scheduled in 6 months.',
            signedAt: ninetyDaysAgo,
            createdAt: ninetyDaysAgo,
          },
          update: {},
        });
        await tx.vaccineEntry.upsert({
          where: { recordId: fmdRecordId },
          create: {
            recordId: fmdRecordId,
            animalId,
            vaccine: 'FMD (খুরারোগ)',
            administeredOn: ninetyDaysAgo,
            nextDue: ninetyDaysAhead,
          },
          update: {},
        });

        await tx.healthRecord.upsert({
          where: { id: anthraxRecordId },
          create: {
            id: anthraxRecordId,
            animalId,
            authorId: sampleId(10),
            vetId: sampleId(10),
            source: 'VET',
            kind: 'vaccination',
            note: 'Anthrax (তড়কা) preventive annual vaccination completed. Animal temperature 101.4°F, normal appetite.',
            signedAt: thirtyDaysAgo,
            createdAt: thirtyDaysAgo,
          },
          update: {},
        });
        await tx.vaccineEntry.upsert({
          where: { recordId: anthraxRecordId },
          create: {
            recordId: anthraxRecordId,
            animalId,
            vaccine: 'Anthrax (তড়কা)',
            administeredOn: thirtyDaysAgo,
            nextDue: sixMonthsAhead,
          },
          update: {},
        });

        await tx.healthRecord.upsert({
          where: { id: checkupRecordId },
          create: {
            id: checkupRecordId,
            animalId,
            authorId: sampleId(10),
            vetId: sampleId(10),
            source: 'VET',
            kind: 'checkup',
            note: `Routine dairy health assessment for ${farmer.animal} (${farmer.tag}): BCS 3.5/5, clear mucous membranes, normal rumination, deworming up to date. Fit for dairy production and institutional valuation.`,
            signedAt: thirtyDaysAgo,
            createdAt: thirtyDaysAgo,
          },
          update: {},
        });
      }

      // Seed balanced opening wallet balance (৳15,000.00) for Farmer 1 so Wallet & Repayments work out of the box
      const existingOpeningTx = await tx.ledgerTransaction.findUnique({
        where: { idempotencyKey: 'palito-local-opening-wallet-farmer-1' },
      });
      if (!existingOpeningTx) {
        let clearing = await tx.ledgerAccount.findFirst({
          where: { accountKind: 'PROVIDER_CLEARING', ownerUserId: null, organizationId: null, currency: 'BDT' },
        });
        if (!clearing) {
          clearing = await tx.ledgerAccount.create({
            data: { accountKind: 'PROVIDER_CLEARING', ownerUserId: null, organizationId: null, currency: 'BDT' },
          });
        }
        let walletAcc = await tx.ledgerAccount.findFirst({
          where: { accountKind: 'USER_WALLET', ownerUserId: sampleId(1), organizationId: null, currency: 'BDT' },
        });
        if (!walletAcc) {
          walletAcc = await tx.ledgerAccount.create({
            data: { accountKind: 'USER_WALLET', ownerUserId: sampleId(1), organizationId: null, currency: 'BDT' },
          });
        }
        const openingTx = await tx.ledgerTransaction.create({
          data: {
            idempotencyKey: 'palito-local-opening-wallet-farmer-1',
            referenceKind: 'SANDBOX_TOPUP',
            referenceId: sampleId(1),
            currency: 'BDT',
            description: 'Opening Palito Wallet balance (BDT 15,000.00)',
          },
        });
        await tx.ledgerEntry.createMany({
          data: [
            { transactionId: openingTx.id, accountId: clearing.id, direction: 'DEBIT', amountMinor: 1500000n, currency: 'BDT' },
            { transactionId: openingTx.id, accountId: walletAcc.id, direction: 'CREDIT', amountMinor: 1500000n, currency: 'BDT' },
          ],
        });
      }

      // Ensure veterinarian has open urgent & scheduled 30-min slots
      const openUpcoming = await tx.vetSlot.count({
        where: { vetId: sampleId(10), status: 'OPEN', startsAt: { gt: new Date(now + 2 * 60_000) } },
      });
      if (openUpcoming === 0) {
        const baseSlot = Math.ceil((now + 8 * 60_000) / (5 * 60_000)) * (5 * 60_000);
        const offsetsMinutes = [0, 60, 120, 24 * 60];
        await tx.vetSlot.createMany({
          data: offsetsMinutes.map((mins) => {
            const start = new Date(baseSlot + mins * 60_000);
            const end = new Date(start.getTime() + 30 * 60_000);
            return { vetId: sampleId(10), startsAt: start, endsAt: end, status: 'OPEN' };
          }),
          skipDuplicates: true,
        });
      }

      // Default local area for Farmer 1 and Vet so Disease Alerts & Partnerships work immediately
      for (const userId of [sampleId(1), sampleId(10)]) {
        await tx.localArea.upsert({
          where: { userId },
          create: { userId, area: 'savar.dhaka', district: 'ঢাকা' },
          update: {},
        });
      }

      // Published bilingual Knowledge Hub guides
      for (const item of sampleContent) {
        await tx.educationalContent.upsert({
          where: { slug: item.slug },
          create: {
            id: item.id,
            slug: item.slug,
            titleBn: item.titleBn,
            titleEn: item.titleEn,
            bodyBn: item.bodyBn,
            bodyEn: item.bodyEn,
            category: item.category,
            status: 'PUBLISHED',
            authorId: sampleId(13),
            publishedById: sampleId(13),
            publishedAt: new Date(),
          },
          update: {},
        });
      }

      // Veterinary Pharmacy starter products
      for (const product of sampleProducts) {
        await tx.product.upsert({
          where: { sku: product.sku },
          create: {
            id: product.id,
            sku: product.sku,
            nameBn: product.nameBn,
            nameEn: product.nameEn,
            category: product.category,
            requiresPrescription: product.requiresPrescription,
            matchedMedicineName: product.matchedMedicineName,
            unitPriceMinor: product.unitPriceMinor,
            stockQuantity: product.stockQuantity,
          },
          update: {},
        });
      }

      // IoT Collar ready for pairing in Care -> Passport -> Animal sensor
      await tx.device.upsert({
        where: { serialNumber: 'PALITO-COLLAR-01' },
        create: {
          id: LOCAL_SAMPLE_COLLAR_ID,
          serialNumber: 'PALITO-COLLAR-01',
          secretHash: sha256Hex(LOCAL_SAMPLE_COLLAR_SECRET),
          telemetryProtocol: 'sandbox',
          firmwareVersion: 'iot-v1',
          status: 'ACTIVE',
        },
        update: {},
      });
    });
  } finally {
    await deleteApp(app);
  }
}
