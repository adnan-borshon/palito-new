import {lazy,Suspense} from 'react';
import {Text} from 'react-native';
import { isMobileAuthEnabled } from '@/lib/mobile-session';
const Enabled=lazy(()=>import('./staff-enabled.native'));
export default function ConfiguredIdentity(){
 if(!isMobileAuthEnabled())return <Text>Native sign-in is not configured for this build.</Text>;
 return <Suspense fallback={<Text>Loading secure sign-in…</Text>}><Enabled/></Suspense>;
}
