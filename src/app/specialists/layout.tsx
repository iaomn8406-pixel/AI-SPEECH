import React from 'react';
import PageGate from '@/components/site/PageGate';

export default function Layout({ children }: { children: React.ReactNode }) {
  return <PageGate page="specialists">{children}</PageGate>;
}
