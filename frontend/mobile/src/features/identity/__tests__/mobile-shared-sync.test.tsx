import { afterEach, beforeEach, expect, jest, test } from '@jest/globals';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import * as SecureStore from 'expo-secure-store';
import {
  clearMobileSessionToken,
  resetMobileSessionMemoryForTests,
  saveMobileSessionToken,
} from '@/lib/mobile-session';
import Identity from '../screen-enabled.native';
import StaffIdentity from '../staff-enabled.native';
import { MobileSessionProvider } from '../../mobile-session-provider';
import CareScreen from '../../care/screen-enabled.native';
import { AiAssistantModal } from '../../ai/ai-assistant-modal.native';
import { FinanceSelectionModal } from '../../finance/finance-selection-modal.native';

const mockSecureBag = new Map<string, string>();
jest.mock('expo-secure-store', () => ({
  getItemAsync: jest.fn(async (key: string) => mockSecureBag.get(key) ?? null),
  setItemAsync: jest.fn(async (key: string, value: string) => {
    mockSecureBag.set(key, value);
  }),
  deleteItemAsync: jest.fn(async (key: string) => {
    mockSecureBag.delete(key);
  }),
}));

const mockRouterReplace = jest.fn();
const mockRouterPush = jest.fn();
jest.mock('expo-router', () => ({
  Link: 'Text',
  router: { push: (...args: unknown[]) => mockRouterPush(...args), replace: (...args: unknown[]) => mockRouterReplace(...args) },
  useRouter: () => ({ push: mockRouterPush, replace: mockRouterReplace }),
  useFocusEffect: (effect: () => void) =>
    jest.requireActual<typeof import('react')>('react').useEffect(effect, [effect]),
}));

jest.mock('expo-crypto', () => ({ randomUUID: () => 'mobile-sync-test-key' }));

const originalFetch = globalThis.fetch;

beforeEach(() => {
  jest.clearAllMocks();
  mockSecureBag.clear();
  resetMobileSessionMemoryForTests();
  process.env.EXPO_PUBLIC_MOBILE_AUTH_ENABLED = 'true';
  process.env.EXPO_PUBLIC_PALITO_API_ORIGIN = 'https://api.palito.test';
  process.env.EXPO_PUBLIC_FIREBASE_API_KEY = 'synthetic-api-key';
});

afterEach(async () => {
  await clearMobileSessionToken();
  Object.defineProperty(globalThis, 'fetch', {
    configurable: true,
    writable: true,
    value: originalFetch,
  });
  delete process.env.EXPO_PUBLIC_MOBILE_AUTH_ENABLED;
  delete process.env.EXPO_PUBLIC_FIREBASE_NATIVE_ENABLED;
  delete process.env.EXPO_PUBLIC_PALITO_API_ORIGIN;
  delete process.env.EXPO_PUBLIC_FIREBASE_API_KEY;
});

test('mobile farmer Free Email OTP saves palito_otp token to expo-secure-store and restores profile', async () => {
  const farmerProfile = {
    userId: 'farmer-email-1',
    displayName: 'Rahim Mia',
    locale: 'bn',
    memberships: [],
    capabilities: ['profile:rename'],
    profileTag: 'tag-1',
    features: { aiChat: true, financeSandbox: true },
  };

  Object.defineProperty(globalThis, 'fetch', {
    configurable: true,
    writable: true,
    value: jest.fn(async (url: unknown, init?: RequestInit) => {
      const u = String(url);
      if (u.endsWith('/api/v1/auth/methods')) {
        return {
          ok: true,
          json: async () => ({
            emailOtp: true,
            emailProvider: 'console',
            telegramOtp: false,
            staffFreeMfa: true,
            firebasePhone: false,
          }),
        };
      }
      if (u.endsWith('/api/v1/auth/email-otp/request')) {
        expect(init?.headers).toMatchObject({ 'X-Palito-Client': 'mobile' });
        return {
          ok: true,
          json: async () => ({
            challengeId: 'chal-email-1',
            expiresInSeconds: 300,
            channel: 'email',
            maskedTarget: 'r***@palito.test',
          }),
        };
      }
      if (u.endsWith('/api/v1/auth/email-otp/verify')) {
        expect(init?.headers).toMatchObject({ 'X-Palito-Client': 'mobile' });
        return {
          ok: true,
          json: async () => ({
            sessionToken: 'palito_otp.mobile-shared-token-123',
            ...farmerProfile,
          }),
        };
      }
      if (u.endsWith('/api/v1/me')) {
        expect(init?.headers).toMatchObject({
          Authorization: 'Bearer palito_otp.mobile-shared-token-123',
        });
        return { ok: true, json: async () => farmerProfile };
      }
      return { ok: false, status: 404, json: async () => ({ message: 'Not found' }) };
    }),
  });

  await render(<Identity />);

  await fireEvent.changeText(
    await screen.findByLabelText('Mobile number or Email'),
    'rahim@palito.test',
  );
  await fireEvent.press(screen.getByText(/ইমেইলে কোড পাঠান|Send Email OTP/));

  await fireEvent.changeText(
    await screen.findByLabelText('Email OTP code'),
    '১২৩৪৫৬',
  );
  await fireEvent.press(screen.getByText(/যাচাই করে প্রবেশ করুন|Verify & Sign In/));

  await screen.findByText('স্বাগতম · Rahim Mia');
  expect(SecureStore.setItemAsync).toHaveBeenCalledWith(
    'palito_mobile_session_token_v1',
    'palito_otp.mobile-shared-token-123',
  );
});

test('mobile staff Free TOTP MFA exchanges Firebase REST token for palito_staff session in SecureStore', async () => {
  const staffProfile = {
    userId: 'staff-1',
    displayName: 'Bank Officer',
    locale: 'en',
    memberships: [{ role: 'BANK_STAFF' }],
    capabilities: [],
    profileTag: 'st-1',
    features: { financeSandbox: true },
  };
  Object.defineProperty(globalThis, 'fetch', {
    configurable: true,
    writable: true,
    value: jest.fn(async (url: unknown, init?: RequestInit) => {
      const u = String(url);
      if (u.includes('accounts:signInWithPassword')) {
        return {
          ok: true,
          json: async () => ({
            idToken: 'fb-rest-id-token',
            email: 'bank@palito.example',
            localId: 'staff-uid-1',
          }),
        };
      }
      if (u.endsWith('/api/v1/auth/staff-mfa/status')) {
        expect(init?.headers).toMatchObject({ 'X-Palito-Client': 'mobile' });
        return {
          ok: true,
          json: async () => ({
            totpEnrolled: true,
            emailOtpAvailable: true,
          }),
        };
      }
      if (u.endsWith('/api/v1/auth/staff-mfa/totp/verify')) {
        return {
          ok: true,
          json: async () => ({
            sessionToken: 'palito_staff.mobile-mfa-token-999',
            ...staffProfile,
          }),
        };
      }
      if (u.endsWith('/api/v1/me')) {
        return { ok: true, json: async () => staffProfile };
      }
      return { ok: false, status: 404, json: async () => ({ message: 'Not found' }) };
    }),
  });

  await render(<StaffIdentity />);
  await fireEvent.changeText(screen.getByLabelText('Staff Email'), 'bank@palito.example');
  await fireEvent.changeText(screen.getByLabelText('Staff Password'), 'PalitoLocalStaff#2026');
  await fireEvent.press(screen.getByText('Continue'));

  await fireEvent.changeText(
    await screen.findByLabelText('Staff verification code'),
    '654321',
  );
  await fireEvent.press(screen.getByText('Verify & Open Workspace'));

  await waitFor(() =>
    expect(SecureStore.setItemAsync).toHaveBeenCalledWith(
      'palito_mobile_session_token_v1',
      'palito_staff.mobile-mfa-token-999',
    ),
  );
  await waitFor(() => expect(mockRouterReplace).toHaveBeenCalledWith('/finance'));
});

test('FinanceSelectionModal uses single batch /animals/collateral-eligibility without N+1 calls', async () => {
  await saveMobileSessionToken('palito_otp.batch-test-token');
  const onQuote = jest.fn();

  Object.defineProperty(globalThis, 'fetch', {
    configurable: true,
    writable: true,
    value: jest.fn(async (url: unknown) => {
      const u = String(url);
      if (u.includes('/api/v1/animals/collateral-eligibility?limit=50')) {
        return {
          ok: true,
          json: async () => ({
            items: [
              {
                animal: {
                  id: 'a-1',
                  name: 'Shapla',
                  tag: 'LOCAL-1',
                  species: 'cattle',
                  weightKg: '320',
                  status: 'ACTIVE',
                },
                eligibility: {
                  animalId: 'a-1',
                  animalStatus: 'ACTIVE',
                  farmerEstimatedValueMinor: '12000000',
                  eligible: true,
                  reason: 'ELIGIBLE',
                  hasLiveCollateralReservation: false,
                  latestApprovedValuation: {
                    id: 'val-1',
                    version: 1,
                    organizationId: 'bank-1',
                    assessedValueMinor: '10000000',
                    approvedValueMinor: '10000000',
                    maxLoanCap70Minor: '7000000',
                    currency: 'BDT',
                    expiresAt: '2027-01-01T00:00:00Z',
                  },
                },
              },
            ],
          }),
        };
      }
      return { ok: true, json: async () => ({ items: [] }) };
    }),
  });

  await render(
    <FinanceSelectionModal
      mode="collateral"
      locale="en"
      onClose={jest.fn()}
      onRequestValuation={jest.fn()}
      onRequestQuote={onQuote}
      onApplyPolicy={jest.fn()}
    />,
  );

  await screen.findByText('Shapla · LOCAL-1');
  await fireEvent.press(screen.getByText('Request Loan Quote'));
  expect(onQuote).toHaveBeenCalledWith(
    expect.objectContaining({ id: 'a-1', name: 'Shapla' }),
    'val-1',
    '7000000',
  );
  expect(jest.mocked(globalThis.fetch)).toHaveBeenCalledTimes(1);
});

test('AiAssistantModal loads shared threads and sends a message via Mobile Bearer token', async () => {
  await saveMobileSessionToken('palito_otp.ai-test-token');

  Object.defineProperty(globalThis, 'fetch', {
    configurable: true,
    writable: true,
    value: jest.fn(async (url: unknown, init?: RequestInit) => {
      const u = String(url);
      if (u.endsWith('/api/v1/ai/chat/threads')) {
        return {
          ok: true,
          json: async () => ({
            provider: 'grounded',
            model: 'palito-grounded-assistant',
            dailyLimit: 30,
            remainingToday: 29,
            items: [],
          }),
        };
      }
      if (u.includes('/api/v1/animals?limit=25')) {
        return { ok: true, json: async () => ({ items: [] }) };
      }
      if (u.endsWith('/api/v1/ai/chat/messages') && init?.method === 'POST') {
        expect(init.headers).toMatchObject({
          Authorization: 'Bearer palito_otp.ai-test-token',
        });
        return {
          ok: true,
          json: async () => ({
            threadId: 'thread-mobile-1',
            provider: 'grounded',
            model: 'palito-grounded-assistant',
            remainingToday: 28,
            suggestedActions: ['book_vet'],
            userMessage: {
              id: 'm1',
              sender: 'USER',
              content: 'My cow has mild fever',
              createdAt: '2026-12-30T00:00:00Z',
            },
            assistantMessage: {
              id: 'm2',
              sender: 'ASSISTANT',
              content: 'Keep her hydrated and book a verified veterinarian visit.',
              urgency: 'consult_vet',
              createdAt: '2026-12-30T00:00:01Z',
            },
          }),
        };
      }
      return { ok: true, json: async () => ({ items: [] }) };
    }),
  });

  await render(
    <AiAssistantModal
      visible
      onClose={jest.fn()}
      locale="en"
      profile={{
        userId: 'farmer-1',
        displayName: 'Rahim',
        locale: 'en',
        memberships: [],
        capabilities: [],
        profileTag: 't1',
        features: { aiChat: true },
      }}
    />,
  );

  await screen.findByText('Palito Farm Assistant');
  await fireEvent.changeText(
    screen.getByLabelText('Type your question'),
    'My cow has mild fever',
  );
  await fireEvent.press(screen.getByLabelText('Send'));

  await waitFor(() =>
    expect(
      screen.getByText(
        'Keep her hydrated and book a verified veterinarian visit.',
      ),
    ).toBeTruthy(),
  );
});

test('AiAssistantModal is hidden for non-farmer roles (Vet/Bank/Insurer/Admin)', async () => {
  const { queryByText } = await render(
    <AiAssistantModal
      visible
      onClose={jest.fn()}
      locale="en"
      profile={{
        userId: 'vet-1',
        displayName: 'Dr. Raisa',
        locale: 'en',
        memberships: [{ organizationId: 'o1', role: 'VET' }],
        capabilities: [],
        profileTag: 't-vet',
        features: { aiChat: false },
      }}
    />,
  );
  expect(queryByText('Palito Farm Assistant')).toBeNull();
});

test('mobile farmer Phone OTP works in Expo Go when emulator bridge is enabled and redirects to /care', async () => {
  const farmerProfile = {
    userId: 'farmer-phone-1',
    displayName: 'Karim Uddin',
    locale: 'bn',
    memberships: [],
    capabilities: ['profile:rename'],
    profileTag: 'tag-phone-1',
    features: { aiChat: true, financeSandbox: true },
  };

  Object.defineProperty(globalThis, 'fetch', {
    configurable: true,
    writable: true,
    value: jest.fn(async (url: unknown, init?: RequestInit) => {
      const u = String(url);
      if (u.endsWith('/api/v1/auth/methods')) {
        return {
          ok: true,
          json: async () => ({
            phoneOtp: true,
            phoneOtpEmulatorBridge: true,
            emailOtp: true,
            staffFreeMfa: true,
          }),
        };
      }
      if (u.endsWith('/api/v1/auth/phone-otp/request')) {
        expect(init?.headers).toMatchObject({ 'X-Palito-Client': 'mobile' });
        expect(JSON.parse(String(init?.body))).toEqual({
          phoneNumber: '+8801714829310',
        });
        return {
          ok: true,
          json: async () => ({
            sessionInfo: 'emu-session-info-1',
            cooldownSeconds: 60,
          }),
        };
      }
      if (u.endsWith('/api/v1/auth/phone-otp/verify')) {
        expect(JSON.parse(String(init?.body))).toMatchObject({
          sessionInfo: 'emu-session-info-1',
          code: '123456',
          mode: 'login',
        });
        return {
          ok: true,
          json: async () => ({
            sessionToken: 'palito_otp.mobile-phone-token-888',
            ...farmerProfile,
          }),
        };
      }
      if (u.endsWith('/api/v1/me')) {
        expect(init?.headers).toMatchObject({
          Authorization: 'Bearer palito_otp.mobile-phone-token-888',
        });
        return { ok: true, json: async () => farmerProfile };
      }
      return { ok: false, status: 404, json: async () => ({ message: 'Not found' }) };
    }),
  });

  await render(<Identity />);

  // Unified auto-detect input recognizes Bangladesh phone number immediately
  await fireEvent.changeText(
    await screen.findByLabelText('Mobile number or Email'),
    '০১৭১৪-৮২৯৩১০',
  );
  await fireEvent(screen.getByLabelText('SMS consent'), 'valueChange', true);
  await fireEvent.press(screen.getByText(/Send code/));

  await fireEvent.changeText(await screen.findByLabelText('Code'), '১২৩৪৫৬');
  await fireEvent.press(screen.getByText(/Verify$/));

  await screen.findByText('স্বাগতম · Karim Uddin');
  expect(SecureStore.setItemAsync).toHaveBeenCalledWith(
    'palito_mobile_session_token_v1',
    'palito_otp.mobile-phone-token-888',
  );
  expect(mockRouterReplace).toHaveBeenCalledWith('/care');
});

test('unified mobile login auto-switches staff email to password + Free MFA inside the same screen', async () => {
  const adminProfile = {
    userId: 'admin-unified-1',
    displayName: 'Platform Admin',
    locale: 'en',
    memberships: [{ role: 'ADMIN', organizationId: 'platform' }],
    capabilities: [],
    profileTag: 'adm-1',
    features: { financeSandbox: true },
  };
  Object.defineProperty(globalThis, 'fetch', {
    configurable: true,
    writable: true,
    value: jest.fn(async (url: unknown) => {
      const u = String(url);
      if (u.endsWith('/api/v1/auth/methods')) {
        return { ok: true, json: async () => ({ phoneOtp: true, emailOtp: true, staffFreeMfa: true }) };
      }
      if (u.endsWith('/api/v1/auth/email-otp/request')) {
        return { ok: false, status: 403, json: async () => ({ message: 'Staff must use password + MFA' }) };
      }
      if (u.includes('accounts:signInWithPassword')) {
        return { ok: true, json: async () => ({ idToken: 'staff-unified-id', email: 'admin@palito.example', localId: 'adm-1' }) };
      }
      if (u.endsWith('/api/v1/auth/staff-mfa/status')) {
        return { ok: true, json: async () => ({ totpEnrolled: true, emailOtpAvailable: true }) };
      }
      if (u.endsWith('/api/v1/auth/staff-mfa/totp/verify')) {
        return { ok: true, json: async () => ({ sessionToken: 'palito_staff.unified-token', ...adminProfile }) };
      }
      if (u.endsWith('/api/v1/me')) {
        return { ok: true, json: async () => adminProfile };
      }
      return { ok: false, status: 404, json: async () => ({ message: 'Not found' }) };
    }),
  });

  await render(<Identity />);
  await fireEvent.changeText(
    await screen.findByLabelText('Mobile number or Email'),
    'admin@palito.example',
  );
  // Trying email OTP on a staff email automatically reveals the Password field
  await fireEvent.press(screen.getByText(/ইমেইলে কোড পাঠান|Send Email OTP/));
  await fireEvent.changeText(
    await screen.findByLabelText('Password'),
    'PalitoLocalAdmin#2026',
  );
  await fireEvent.press(screen.getByText(/পাসওয়ার্ড দিয়ে এগিয়ে যান|Sign in with password/));
  await fireEvent.changeText(await screen.findByLabelText('Staff MFA code'), '654321');
  await fireEvent.press(screen.getByText(/যাচাই করে প্রবেশ করুন|Verify & Enter Workspace/));

  await waitFor(() => expect(mockRouterReplace).toHaveBeenCalledWith('/operations'));
});

test('mobile login never displays raw HTTP 404 or debug detected pills to end users', async () => {
  Object.defineProperty(globalThis, 'fetch', {
    configurable: true,
    writable: true,
    value: jest.fn(async (url: unknown) => {
      const u = String(url);
      if (u.endsWith('/api/v1/auth/methods')) {
        return { ok: true, json: async () => ({ phoneOtp: true, emailOtp: true }) };
      }
      if (u.endsWith('/api/v1/auth/phone-otp/request')) {
        return { ok: false, status: 404, json: async () => ({ message: 'Cannot POST /api/v1/auth/phone-otp/request' }) };
      }
      return { ok: false, status: 404, json: async () => ({ message: 'Not Found' }) };
    }),
  });

  await render(<Identity />);
  await fireEvent.changeText(
    await screen.findByLabelText('Mobile number or Email'),
    '01714829310',
  );
  // No noisy "detected" debug pill
  expect(screen.queryByText(/detected|শনাক্ত হয়েছে/i)).toBeNull();

  await fireEvent(screen.getByLabelText('SMS consent'), 'valueChange', true);
  await fireEvent.press(screen.getByText(/Send code/));

  const alert = await screen.findByRole('alert');
  expect(alert.props.children).not.toMatch(/HTTP 404|Cannot POST|start-palito/i);
});

test('mobile staff can accept a staff invitation in Expo Go without native Firebase', async () => {
  Object.defineProperty(globalThis, 'fetch', {
    configurable: true,
    writable: true,
    value: jest.fn(async (url: unknown, init?: RequestInit) => {
      const u = String(url);
      if (u.includes('accounts:signInWithPassword')) {
        return {
          ok: true,
          json: async () => ({
            idToken: 'staff-invite-id-token',
            email: 'newvet@palito.example',
            localId: 'vet-uid-new',
          }),
        };
      }
      if (u.endsWith('/api/v1/staff/invitations/accept')) {
        expect(JSON.parse(String(init?.body))).toEqual({
          idToken: 'staff-invite-id-token',
          invitationToken: 'invite-secret-token',
          displayName: 'Dr. Nabila',
          registrationNumber: 'BVC-9901',
        });
        return { ok: true, json: async () => ({ accepted: true }) };
      }
      return { ok: false, status: 404, json: async () => ({ message: 'Not found' }) };
    }),
  });

  await render(<StaffIdentity />);
  await fireEvent.press(screen.getByText('Accept Staff Invitation'));
  await fireEvent.changeText(screen.getByLabelText('Invited Staff Email'), 'newvet@palito.example');
  await fireEvent.changeText(screen.getByLabelText('Account Password'), 'PalitoLocalStaff#2026');
  await fireEvent.changeText(screen.getByLabelText('Staff Display Name'), 'Dr. Nabila');
  await fireEvent.changeText(screen.getByLabelText('Invitation Token'), 'invite-secret-token');
  await fireEvent.changeText(screen.getByLabelText('Vet Registration Number'), 'BVC-9901');
  await fireEvent.press(screen.getByText('Accept Staff Invitation'));

  await screen.findByText(/Invitation accepted!/);
});

test('Identity wrapped in MobileSessionProvider restores farmer session without infinite /me loop or session error', async () => {
  await saveMobileSessionToken('palito_otp.existing-farmer-token');
  let meCalls = 0;

  Object.defineProperty(globalThis, 'fetch', {
    configurable: true,
    writable: true,
    value: jest.fn(async (url: unknown) => {
      const u = String(url);
      if (u.endsWith('/api/v1/me')) {
        meCalls += 1;
        return {
          ok: true,
          // Return a brand-new object reference on every call like real fetch().json()
          json: async () => ({
            userId: 'farmer-loop-test',
            displayName: 'Karim Uddin',
            locale: 'bn',
            memberships: [],
            capabilities: ['profile:rename'],
            profileTag: 'v1',
            features: { voice: true, aiChat: true },
          }),
        };
      }
      return { ok: true, json: async () => ({ items: [], nextCursor: null }) };
    }),
  });

  await render(
    <MobileSessionProvider>
      <Identity />
    </MobileSessionProvider>,
  );

  await screen.findByText('স্বাগতম · Karim Uddin');
  // Let any runaway effects flush
  await new Promise((resolve) => setTimeout(resolve, 150));

  expect(screen.queryByText(/Unable to check your current session/i)).toBeNull();
  expect(screen.queryByText(/Checking sign-in/i)).toBeNull();
  expect(meCalls).toBeLessThanOrEqual(2);
});

test('farmer Phone OTP login inside MobileSessionProvider routes cleanly to /care without /me storm', async () => {
  let meCalls = 0;

  Object.defineProperty(globalThis, 'fetch', {
    configurable: true,
    writable: true,
    value: jest.fn(async (url: unknown) => {
      const u = String(url);
      if (u.endsWith('/api/v1/auth/methods')) {
        return {
          ok: true,
          json: async () => ({ phoneOtp: true, emailOtp: true, staffFreeMfa: true }),
        };
      }
      if (u.endsWith('/api/v1/auth/phone-otp/request')) {
        return {
          ok: true,
          json: async () => ({ sessionInfo: 'sess-farmer-1', cooldownSeconds: 60 }),
        };
      }
      if (u.endsWith('/api/v1/auth/phone-otp/verify')) {
        return {
          ok: true,
          json: async () => ({
            sessionToken: 'palito_otp.phone-login-token',
            userId: 'farmer-phone-1',
            displayName: 'Karim Uddin',
            locale: 'bn',
            memberships: [],
            capabilities: ['profile:rename'],
            profileTag: 'v1',
            features: { voice: true, aiChat: true },
          }),
        };
      }
      if (u.endsWith('/api/v1/me')) {
        meCalls += 1;
        return {
          ok: true,
          json: async () => ({
            userId: 'farmer-phone-1',
            displayName: 'Karim Uddin',
            locale: 'bn',
            memberships: [],
            capabilities: ['profile:rename'],
            profileTag: 'v1',
            features: { voice: true, aiChat: true },
          }),
        };
      }
      return { ok: true, json: async () => ({ items: [], nextCursor: null }) };
    }),
  });

  await render(
    <MobileSessionProvider>
      <Identity />
    </MobileSessionProvider>,
  );

  await fireEvent.changeText(
    await screen.findByLabelText('Mobile number or Email'),
    '01700000101',
  );
  await fireEvent(screen.getByLabelText('SMS consent'), 'valueChange', true);
  await fireEvent.press(screen.getByText(/Send code/));
  await fireEvent.changeText(await screen.findByLabelText('Code'), '123456');
  await fireEvent.press(screen.getByText(/Verify/));

  await waitFor(() => expect(mockRouterReplace).toHaveBeenCalledWith('/care'));
  await new Promise((resolve) => setTimeout(resolve, 150));

  expect(screen.queryByText(/Unable to check your current session/i)).toBeNull();
  expect(meCalls).toBeLessThanOrEqual(3);
});

test('CareScreen inside MobileSessionProvider loads farmer dashboard cleanly and background sync does not flash Please wait', async () => {
  await saveMobileSessionToken('palito_otp.care-farmer-token');
  let meCalls = 0;

  Object.defineProperty(globalThis, 'fetch', {
    configurable: true,
    writable: true,
    value: jest.fn(async (url: unknown) => {
      const u = String(url);
      if (u.endsWith('/api/v1/me')) {
        meCalls += 1;
        return {
          ok: true,
          json: async () => ({
            userId: 'farmer-care-1',
            displayName: 'Karim Uddin',
            locale: 'en',
            memberships: [],
            capabilities: ['profile:rename'],
            profileTag: 'v1',
            features: { voice: false, aiChat: true },
          }),
        };
      }
      if (u.includes('/api/v1/sync/revisions')) {
        return {
          ok: true,
          json: async () => ({
            userId: 'farmer-care-1',
            access: 'farmer-scope',
            revision: 'rev-1',
          }),
        };
      }
      return { ok: true, json: async () => ({ items: [], nextCursor: null }) };
    }),
  });

  await render(
    <MobileSessionProvider>
      <CareScreen />
    </MobileSessionProvider>,
  );

  await screen.findByText('Farmer dashboard');
  await new Promise((resolve) => setTimeout(resolve, 150));

  expect(screen.queryByText(/Please wait|অপেক্ষা করুন/)).toBeNull();
  expect(meCalls).toBeLessThanOrEqual(4);
});
