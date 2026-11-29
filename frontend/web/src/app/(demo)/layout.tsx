import type { ReactNode } from 'react';
import { WebAppProvider } from '@/providers/web-provider.tsx';

export default function DemoLayout({ children }: { children: ReactNode }) {
  return <WebAppProvider>{children}</WebAppProvider>;
}
