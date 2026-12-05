'use client';

import React from 'react';
import AuthGuard from '@/components/auth/AuthGuard';

export default function HomeworkLayout({ children }: { children: React.ReactNode }) {
  return <AuthGuard>{children}</AuthGuard>;
}
