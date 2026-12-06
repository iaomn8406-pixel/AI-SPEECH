import React from 'react';
import PageGate from '@/components/site/PageGate';

export default function BooksLayout({ children }: { children: React.ReactNode }) {
  return <PageGate page="books">{children}</PageGate>;
}
