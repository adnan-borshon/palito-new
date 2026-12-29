import type { ReactNode } from 'react';
import { PersistentWorkspaceShell } from '@/features/persistent-shell';

export default function WorkspaceGroupLayout({
  children,
}: {
  children: ReactNode;
}) {
  return <PersistentWorkspaceShell>{children}</PersistentWorkspaceShell>;
}
