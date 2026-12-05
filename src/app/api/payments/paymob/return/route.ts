import { NextRequest, NextResponse } from 'next/server';
import { verifyRedirectHmac } from '@/lib/payments/paymob';
import { appUrl } from '@/lib/app-url';

/** بعد الدفع Paymob بيرجع المستخدم هنا — التفعيل نفسه بيحصل في الـ webhook */
export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams;
  const valid = verifyRedirectHmac(q);
  const ok = valid && q.get('success') === 'true' && q.get('pending') !== 'true';
  return NextResponse.redirect(`${appUrl(req)}/account?payment=${ok ? 'success' : valid ? 'failed' : 'unknown'}`);
}
