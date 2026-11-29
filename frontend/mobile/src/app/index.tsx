import { Redirect } from 'expo-router';
import { LoadingState } from '@/components/ui';
import { routeFor } from '@/navigation';
import { useDemoNavigation } from '@/providers/demo';

export default function EntryRoute() {
  const { ready, role, onboarded } = useDemoNavigation();
  if (!ready) return <LoadingState />;
  if (role) return <Redirect href={routeFor(role)} />;
  return <Redirect href={onboarded ? '/login' : '/welcome'} />;
}
