import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import { WorkspaceSessionProvider } from '@/features/workspace-session';
import { activeFontClassNames, activeFontStyle } from '@/lib/fonts';
import './globals.css';

export const metadata: Metadata = {
  title: 'পালিতো · Palito — Livestock Care',
  description:
    'Manage livestock records, veterinary care, and farm activity in Palito.',
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#0F602D',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="bn" className={activeFontClassNames} style={activeFontStyle}>
      <body>
        <WorkspaceSessionProvider>{children}</WorkspaceSessionProvider>
      </body>
    </html>
  );
}
