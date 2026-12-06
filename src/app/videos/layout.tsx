'use client';

import React from 'react';
import AuthGuard from '@/components/auth/AuthGuard';
import PageGate from '@/components/site/PageGate';

export default function VideosLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <AuthGuard>
      <PageGate page="videos">{children}</PageGate>
    </AuthGuard>
  );
}
