import { NextRequest, NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { verifyTransactionHmac } from '@/lib/payments/paymob';
import { emailLayout, logMessage, sendEmail } from '@/lib/notify';
import { appUrl } from '@/lib/app-url';

/**
 * Paymob بيبعت هنا نتيجة كل عملية دفع. ده المصدر الوحيد اللي بيفعّل الاشتراك
 * (بعد التحقق من التوقيع HMAC والمبلغ) — مش رابط الرجوع ولا المتصفح.
 */
export async function POST(req: NextRequest) {
  const hmac = req.nextUrl.searchParams.get('hmac') || '';
  const body = await req.json().catch(() => null);
  const obj = body?.obj as Record<string, unknown> | undefined;
  if (!obj || body?.type !== 'TRANSACTION') return NextResponse.json({ ok: true }); // أنواع تانية بنتجاهلها
  if (!verifyTransactionHmac(obj, hmac)) return NextResponse.json({ error: 'bad signature' }, { status: 401 });

  const admin = createAdminClient();
  if (!admin) return NextResponse.json({ error: 'not configured' }, { status: 503 });

  const order = (obj.order || {}) as Record<string, unknown>;
  const subId = String(order.merchant_order_id || (obj.special_reference as string) || '');
  if (!/^[0-9a-f-]{36}$/i.test(subId)) return NextResponse.json({ ok: true });

  const { data: sub } = await admin.from('subscriptions').select('*').eq('id', subId).maybeSingle();
  if (!sub || sub.status === 'active') return NextResponse.json({ ok: true }); // مكرر أو مش موجود

  const success = obj.success === true && obj.pending === false && obj.is_voided !== true && obj.is_refunded !== true;
  const paidCents = Number(obj.amount_cents);
  const expectedCents = Math.round(Number(sub.amount) * 100);

  if (!success || paidCents < expectedCents) {
    await admin
      .from('subscriptions')
      .update({ status: 'cancelled', admin_note: success ? 'المبلغ المدفوع أقل من المطلوب' : 'فشلت عملية الدفع', provider_ref: String(obj.id) })
      .eq('id', subId)
      .eq('status', 'pending');
    return NextResponse.json({ ok: true });
  }

  // تجديد: لو عنده اشتراك نشط لسه مخلصش، المدة الجديدة تبدأ بعده
  const { data: current } = await admin
    .from('subscriptions')
    .select('expires_at')
    .eq('user_id', sub.user_id)
    .eq('status', 'active')
    .gt('expires_at', new Date().toISOString())
    .order('expires_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  const start = current?.expires_at ? new Date(current.expires_at) : new Date();
  const end = new Date(start);
  if (sub.billing_cycle === 'yearly') end.setFullYear(end.getFullYear() + 1);
  else end.setMonth(end.getMonth() + 1);

  await admin
    .from('subscriptions')
    .update({
      status: 'active',
      paid_at: new Date().toISOString(),
      provider_ref: String(obj.id),
      starts_at: start.toISOString(),
      expires_at: end.toISOString(),
      admin_note: 'تم الدفع أونلاين',
    })
    .eq('id', subId)
    .eq('status', 'pending');

  const { data: plan } = await admin.from('plans').select('name_ar').eq('id', sub.plan_id).maybeSingle();
  await admin.from('notifications').insert({
    user_id: sub.user_id,
    type: 'subscription',
    title: 'تم تفعيل اشتراكك 🎉',
    body: `باقة ${plan?.name_ar || ''} مفعلة حتى ${end.toLocaleDateString('ar-EG')}`,
    link: '/account',
  });

  const { data: profile } = await admin.from('profiles').select('email, full_name, notify_email').eq('id', sub.user_id).maybeSingle();
  if (profile?.email) {
    const r = await sendEmail(
      profile.email,
      'تم تفعيل اشتراكك في نُطق',
      emailLayout(
        `أهلاً ${profile.full_name} 🎉`,
        `<p>تم استلام دفعتك بنجاح (${Number(sub.amount).toLocaleString('ar-EG')} ج.م) وتفعيل باقة <b>${plan?.name_ar || ''}</b> حتى ${end.toLocaleDateString('ar-EG')}.</p>`,
        { label: 'افتح حسابي', url: `${appUrl(req)}/account` }
      )
    );
    if (r.error !== 'email_not_configured') await logMessage(sub.user_id, 'email', 'payment_receipt', subId, r);
  }
  return NextResponse.json({ ok: true });
}
