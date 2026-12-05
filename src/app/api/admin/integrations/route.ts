import { NextRequest, NextResponse } from 'next/server';
import { requireUser } from '@/lib/api/guard';
import { paymobConfig } from '@/lib/payments/paymob';
import { emailLayout, sendEmail, sendWhatsAppTemplate } from '@/lib/notify';
import { appUrl } from '@/lib/app-url';

const has = (k: string) => Boolean(process.env[k] && !String(process.env[k]).includes('your-'));

/** حالة الربط بالخدمات الخارجية — أسماء المتغيرات الناقصة بس، من غير أي قيم */
export async function GET(req: NextRequest) {
  const ctx = await requireUser(['admin']);
  if (ctx instanceof NextResponse) return ctx;
  const groups = {
    paymob: ['PAYMOB_SECRET_KEY', 'PAYMOB_PUBLIC_KEY', 'PAYMOB_HMAC_SECRET', 'PAYMOB_INTEGRATION_IDS'],
    email: ['RESEND_API_KEY', 'EMAIL_FROM'],
    whatsapp: ['WHATSAPP_TOKEN', 'WHATSAPP_PHONE_NUMBER_ID', 'WHATSAPP_TEMPLATE_DAILY', 'WHATSAPP_TEMPLATE_RENEWAL'],
    cron: ['CRON_SECRET'],
    core: ['SUPABASE_SERVICE_ROLE_KEY', 'NEXT_PUBLIC_APP_URL'],
  } as const;
  const status = Object.fromEntries(
    Object.entries(groups).map(([g, keys]) => [g, { ready: keys.every(has), missing: keys.filter((k) => !has(k)) }])
  );
  return NextResponse.json({
    status,
    paymobReady: paymobConfig().ready,
    webhookUrl: `${appUrl(req)}/api/payments/paymob/webhook`,
    returnUrl: `${appUrl(req)}/api/payments/paymob/return`,
  });
}

/** رسالة تجربة للأدمن نفسه */
export async function POST(req: NextRequest) {
  const ctx = await requireUser(['admin']);
  if (ctx instanceof NextResponse) return ctx;
  const { channel, phone } = await req.json().catch(() => ({}));
  if (channel === 'email') {
    const r = await sendEmail(ctx.user.email || '', 'تجربة إيميل نُطق ✅', emailLayout('الإيميل شغال!', '<p>لو وصلتك الرسالة دي يبقى ربط Resend سليم.</p>'));
    return NextResponse.json(r, { status: r.ok ? 200 : 400 });
  }
  if (channel === 'whatsapp') {
    const template = process.env.WHATSAPP_TEMPLATE_DAILY || 'hello_world';
    const r = await sendWhatsAppTemplate(String(phone || ''), template, template === 'hello_world' ? [] : ['البطل', '3'], template === 'hello_world' ? 'en_US' : undefined);
    return NextResponse.json(r, { status: r.ok ? 200 : 400 });
  }
  return NextResponse.json({ error: 'channel' }, { status: 400 });
}
