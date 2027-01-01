import {beforeEach,afterEach,test,expect,jest} from '@jest/globals';
import {render,screen,waitFor,fireEvent} from '@testing-library/react-native';
import { signInWithPhoneNumber } from '@react-native-firebase/auth';
import Identity from '../screen-enabled.native';
import DisabledIdentity from '../screen.native';
const mockAuth:{currentUser:{uid:string;getIdToken:()=>Promise<string>}|null}={currentUser:null};
let mockListener:(()=>void)|undefined;
jest.mock('@react-native-firebase/auth',()=>({
 getAuth:()=>mockAuth,
 onAuthStateChanged:(_auth:unknown,callback:()=>void)=>{mockListener=callback;callback();return ()=>{mockListener=undefined;};},
 signOut:async()=>{mockAuth.currentUser=null;mockListener?.();},
 signInWithPhoneNumber:jest.fn(),
}));
jest.mock('expo-router',()=>({Link:'Text', useFocusEffect: (effect: () => void) =>
  jest.requireActual<typeof import('react')>('react').useEffect(effect, [effect]) }));
jest.mock('expo-crypto', () => ({ randomUUID: () => 'test-profile-command' }));
const originalFetch=globalThis.fetch;
test('profile edits use the verified account, tag and language and render confirmed data', async () => {
  let saved = false;
  const user = { userId: 'alice', displayName: 'Alice', locale: 'bn', memberships: [], capabilities: ['profile:rename'], profileTag: 'first' };
  jest.mocked(globalThis.fetch).mockImplementation(async (path, init) => {
    if (init?.method === 'PATCH') {
      expect(String(path)).toBe('https://api.palito.test/api/v1/me');
      expect(init.headers).toMatchObject({ 'If-Match': 'first', 'Idempotency-Key': 'test-profile-command',
        Authorization: 'Bearer synthetic-token' });
      expect(JSON.parse(String(init.body))).toEqual({ displayName: 'Asha', locale: 'en' });
      saved = true;
    }
    return { ok: true, json: async () => saved
      ? { ...user, profileTag: 'second', displayName: 'Asha', locale: 'en' } : user } as Response;
  });
  await render(<Identity />);
  await fireEvent.press(await screen.findByText(/Profile & language/));
  await fireEvent.changeText(screen.getByLabelText(/Display name/), 'Asha');
  await fireEvent.press(screen.getByText('English'));
  await fireEvent.press(screen.getByText(/Save profile/));
  await screen.findByText('Welcome · Asha');
  expect(saved).toBe(true);
});
beforeEach(()=>{process.env.EXPO_PUBLIC_FIREBASE_NATIVE_ENABLED='true';process.env.EXPO_PUBLIC_PALITO_API_ORIGIN='https://api.palito.test';mockAuth.currentUser={uid:'alice',getIdToken:async()=>'synthetic-token'};Object.defineProperty(globalThis,'fetch',{configurable:true,writable:true,value:jest.fn(async()=>({ok:true,json:async()=>({displayName:'Alice',memberships:[]})}))});});
afterEach(()=>{Object.defineProperty(globalThis,'fetch',{configurable:true,writable:true,value:originalFetch});delete process.env.EXPO_PUBLIC_FIREBASE_NATIVE_ENABLED;delete process.env.EXPO_PUBLIC_PALITO_API_ORIGIN;});
test('SDK session restores profile after component remount and SDK sign-out clears it',async()=>{
 const view=await render(<Identity/>);await waitFor(()=>expect(screen.getByText('স্বাগতম · Alice')).toBeTruthy());
 await view.unmount();await render(<Identity/>);await waitFor(()=>expect(screen.getByText('স্বাগতম · Alice')).toBeTruthy());
 await fireEvent.press(screen.getByText('সাইন আউট · Sign out'));await waitFor(()=>expect(screen.queryByText('স্বাগতম · Alice')).toBeNull());expect(mockAuth.currentUser).toBeNull();
});
test('disabled native route does not initialize Firebase or expose cached profile',async()=>{
 process.env.EXPO_PUBLIC_FIREBASE_NATIVE_ENABLED='false';await render(<DisabledIdentity/>);expect(screen.getByText(/Sign-in is unavailable in this version/)).toBeTruthy();expect(globalThis.fetch).not.toHaveBeenCalled();
});

test('a failed session check can be retried without a new SMS or exposing a cached account', async () => {
  jest.mocked(globalThis.fetch).mockRejectedValueOnce(new Error('Offline'));
  await render(<Identity />);
  const retry = await screen.findByText(/Retry connection/);
  expect(screen.queryByLabelText('Mobile number or Email')).toBeNull();
  expect(screen.queryByText('Account security')).toBeNull();
  await fireEvent.press(retry);
  await screen.findByText('স্বাগতম · Alice');
  expect(screen.getByText('Account security')).toBeTruthy();
  expect(screen.queryByText(/Retry connection/)).toBeNull();
  expect(globalThis.fetch).toHaveBeenCalledTimes(2);
});

test.each(['login', 'signup', 'activate'] as const)('phone %s uses the correct account flow', async (mode) => {
  mockAuth.currentUser = null;
  const user = { uid: 'alice', getIdToken: async () => 'synthetic-token' };
  const confirmation = {
    confirm: jest.fn(async () => {
      mockAuth.currentUser = user;
      mockListener?.();
      return { user };
    }),
  } as unknown as Awaited<ReturnType<typeof signInWithPhoneNumber>>;
  jest.mocked(signInWithPhoneNumber).mockResolvedValueOnce(confirmation);

  await render(<Identity />);
  expect(screen.queryByText('Account security')).toBeNull();
  expect(screen.queryByLabelText('Name')).toBeNull();
  if (mode === 'signup') {
    await fireEvent.press(screen.getByText(/নতুন ব্যবহারকারী\? অ্যাকাউন্ট তৈরি করুন|Create account/));
    await fireEvent.changeText(screen.getByLabelText('Name'), 'Alice');
  }
  if (mode === 'activate') {
    await fireEvent.press(screen.getByText(/অ্যাক্টিভেশন কোড আছে\?|Activate existing account/));
    await fireEvent.changeText(screen.getByLabelText('Activation code'), 'a'.repeat(64));
  }
  await fireEvent.changeText(screen.getByLabelText('Mobile number or Email'), '০১৭০০-০০০০০১');
  await fireEvent(screen.getByLabelText('SMS consent'), 'valueChange', true);
  await fireEvent.press(screen.getByText(/Send code/));
  await fireEvent.changeText(await screen.findByLabelText('Code'), '৯৮৭৬৫৪');
  expect(screen.queryByLabelText('Mobile number or Email')).toBeNull();
  expect(screen.queryByText(/নতুন ব্যবহারকারী\? অ্যাকাউন্ট তৈরি করুন|Create account/)).toBeNull();
  expect(screen.getByText('কোড পাঠানো হয়েছে · Code sent to +8801700000001')).toBeTruthy();
  expect(jest.mocked(signInWithPhoneNumber).mock.lastCall?.[1]).toBe('+8801700000001');
  await fireEvent.press(screen.getByText(/Verify$/));

  await screen.findByText('স্বাগতম · Alice');
  expect(confirmation.confirm).toHaveBeenCalledWith('987654');
  const requests = jest.mocked(globalThis.fetch).mock.calls;
  const signup = requests.filter(([url]) => String(url).endsWith('/onboarding'));
  expect(signup).toHaveLength(mode === 'signup' ? 1 : 0);
  const activations = requests.filter(([url]) => String(url).endsWith('/onboarding/activate'));
  expect(activations).toHaveLength(mode === 'activate' ? 1 : 0);
  if (mode === 'activate') expect(JSON.parse(String(activations[0]?.[1]?.body))).toEqual({
    activationCode: 'a'.repeat(64), idToken: 'synthetic-token',
  });
  expect(requests.some(([url]) => String(url).endsWith('/me'))).toBe(true);
});
