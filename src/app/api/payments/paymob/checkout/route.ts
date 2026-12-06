import { NextRequest, NextResponse } from 'next/server';
import { requireUser } from '@/lib/api/guard';
import { createAdminClient } from '@/lib/supabase/admin';
import { createPaymobCheckout, paymobConfig } from '@/lib/payments/paymob';
import { normalizePhone } from '@/lib/notify';
import { appUrl } from '@/lib/app-url';

/** يبدأ دفع أونلاين: ينشئ طلب اشتراك (السعر بيتحسب في قاعدة البيانات) ويرجع رابط صفحة الدفع */
export async function POST(req: NextRequest) {
  const ctx = await requireUser(['parent', 'specialist']);
  if (ctx instanceof NextResponse) return ctx;
  if (!paymobConfig().ready) return NextResponse.json({ error: 'الدفع الأونلاين غير متاح حالياً' }, { status: 503 });
  const admin = createAdminClient();
  if (!admin) return NextResponse.json({ error: 'إعداد السيرفر ناقص' }, { status: 503 });

  const b = await req.json().catch(() => ({}));
  const cycle = b.billing_cycle === 'yearly' ? 'yearly' : 'monthly';
  const phone = normalizePhone(b.phone);
  if (!phone) return NextResponse.json({ error: 'اكتب رقم موبايل صحيح' }, { status: 400 });
  if (typeof b.plan_id !== 'string') return NextResponse.json({ error: 'اختر باقة' }, { status: 400 });

  // نحفظ الرقم في الحساب (مفيد للتذكير على واتساب)
  await ctx.supabase.from('profiles').update({ phone: `+${phone}` }).eq('id', ctx.user.id);

  // نلغي أي طلب أونلاين قديم معلّق لنفس المستخدم
  await admin
    .from('subscriptions')
    .update({ status: 'cancelled', admin_note: 'طلب دفع لم يكتمل' })
    .eq('user_id', ctx.user.id)
    .eq('status', 'pending')
    .eq('payment_provider', 'paymob');

  const { data: sub, error } = await ctx.supabase
    .from('subscriptions')
    .insert({
      user_id: ctx.user.id,
      plan_id: b.plan_id,
      billing_cycle: cycle,
      currency: 'EGP',
      payment_method: 'دفع أونلاين (Paymob)',
      payment_provider: 'paymob',
      coupon_code: typeof b.coupon_code === 'string' ? b.coupon_code.slice(0, 40) : null,
    })
    .select('*')
    .single();
  if (error || !sub) return NextResponse.json({ error: error?.message || 'تعذر إنشاء الطلب' }, { status: 400 });
  if (Number(sub.amount) <= 0) {
    // الكوبون غطّى المبلغ كله → تفعيل مباشر من غير دفع
    await admin.from('subscriptions').update({ status: 'active', admin_note: 'مجاني بكوبون' }).eq('id', sub.id);
    return NextResponse.json({ url: `${appUrl(req)}/account?payment=success`, amount: 0 });
  }

  const { data: plan } = await admin.from('plans').select('name_ar').eq('id', sub.plan_id).maybeSingle();
  const base = appUrl(req);
  try {
    const { url, intentionId } = await createPaymobCheckout({
      amountEgp: Number(sub.amount),
      subscriptionId: sub.id,
      planName: plan?.name_ar || sub.plan_id,
      customer: { name: ctx.profile.full_name, email: ctx.user.email || '', phone: `+${phone}` },
      notificationUrl: `${base}/api/payments/paymob/webhook`,
      redirectionUrl: `${base}/api/payments/paymob/return`,
    });
    await admin.from('subscriptions').update({ provider_ref: intentionId }).eq('id', sub.id);
    return NextResponse.json({ url, amount: Number(sub.amount) });
  } catch (err) {
    console.error('paymob checkout error:', err instanceof Error ? err.message : err);
    await admin.from('subscriptions').update({ status: 'cancelled', admin_note: 'تعذر بدء الدفع' }).eq('id', sub.id);
    return NextResponse.json({ error: 'تعذر فتح صفحة الدفع، جرّب تاني أو استخدم التحويل اليدوي.' }, { status: 502 });
  }
}
