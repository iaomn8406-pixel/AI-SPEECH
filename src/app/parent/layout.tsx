'use client';

import React from 'react';
import AuthGuard from '@/components/auth/AuthGuard';

export default function ParentLayout({ children }: { children: React.ReactNode }) {
  return <AuthGuard roles={['parent']}>{children}</AuthGuard>;
}
