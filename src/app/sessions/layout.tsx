'use client';

import React from 'react';
import AuthGuard from '@/components/auth/AuthGuard';
import PageGate from '@/components/site/PageGate';

export default function SessionsLayout({ children }: { children: React.ReactNode }) {
  return (
    <AuthGuard>
      <PageGate page="sessions">{children}</PageGate>
    </AuthGuard>
  );
}
