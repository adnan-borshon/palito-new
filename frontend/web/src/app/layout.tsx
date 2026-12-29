import type { Metadata, Viewport } from 'next';
import localFont from 'next/font/local';
import type { ReactNode } from 'react';
import { WorkspaceSessionProvider } from '@/features/workspace-session';
import './globals.css';

const anekBangla = localFont({
  src: [
    { path: '../../../shared/assets/fonts/AnekBangla-Regular.woff2', weight: '400' },
    { path: '../../../shared/assets/fonts/AnekBangla-Medium.woff2', weight: '500' },
    { path: '../../../shared/assets/fonts/AnekBangla-SemiBold.woff2', weight: '600' },
    { path: '../../../shared/assets/fonts/AnekBangla-Bold.woff2', weight: '700' },
  ],
  variable: '--font-anek-bangla',
  display: 'swap',
  preload: false,
  adjustFontFallback: false,
});

const plusJakartaSans = localFont({
  src: [
    { path: '../../../shared/assets/fonts/PlusJakartaSans-Regular.woff2', weight: '400' },
    { path: '../../../shared/assets/fonts/PlusJakartaSans-SemiBold.woff2', weight: '600' },
    { path: '../../../shared/assets/fonts/PlusJakartaSans-Bold.woff2', weight: '700' },
  ],
  variable: '--font-plus-jakarta-sans',
  display: 'swap',
  preload: false,
  adjustFontFallback: false,
});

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
    <html lang="bn" className={`${anekBangla.variable} ${plusJakartaSans.variable}`}>
      <body>
        <WorkspaceSessionProvider>{children}</WorkspaceSessionProvider>
      </body>
    </html>
  );
}
