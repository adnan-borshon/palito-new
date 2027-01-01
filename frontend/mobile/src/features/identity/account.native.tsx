import {lazy,Suspense} from 'react';
import {Text, View} from 'react-native';
import { isMobileAuthEnabled } from '@/lib/mobile-session';
const Enabled=lazy(()=>import('./account-enabled.native'));
export default function ConfiguredIdentity(){
 if(!isMobileAuthEnabled())return <View style={{ padding: 24, gap: 16 }}><Text>Native sign-in is not configured for this build.</Text></View>;
 return <Suspense fallback={<Text>Loading secure sign-in…</Text>}><Enabled/></Suspense>;
}
