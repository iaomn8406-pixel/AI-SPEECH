import { NextRequest, NextResponse } from 'next/server';

/** Vercel Cron بيبعت Authorization: Bearer CRON_SECRET تلقائياً لو المتغير متظبط */
export function cronGuard(req: NextRequest): NextResponse | null {
  const secret = process.env.CRON_SECRET;
  if (!secret) return NextResponse.json({ error: 'CRON_SECRET not set' }, { status: 503 });
  if (req.headers.get('authorization') !== `Bearer ${secret}`) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  return null;
}
