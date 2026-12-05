import { NextResponse, connection } from 'next/server';
import { paymobConfig } from '@/lib/payments/paymob';
import { getPlatformSettings } from '@/lib/ai/server-config';

/** طرق الدفع المتاحة (بدون أي مفاتيح) */
export async function GET() {
  await connection();
  const s = await getPlatformSettings();
  return NextResponse.json({
    online: paymobConfig().ready && s.online_payment_enabled !== false,
    manual: s.manual_payment_enabled !== false,
  });
}
