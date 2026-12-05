import { NextRequest, NextResponse } from 'next/server';
import { cronGuard } from '@/lib/cron/auth';
import { createAdminClient } from '@/lib/supabase/admin';
import { alreadySent, emailLayout, logMessage, sendEmail, sendWhatsAppTemplate } from '@/lib/notify';
import { computeStreak, dayKey } from '@/lib/progress/streak';
import { appUrl } from '@/lib/app-url';

export const maxDuration = 60;

/** يومياً 5 العصر بتوقيت القاهرة: إنهاء الاشتراكات المنتهية + تذكير التجديد + تذكير التمرين */
export async function GET(req: NextRequest) {
  const denied = cronGuard(req);
  if (denied) return denied;
  const admin = createAdminClient();
  if (!admin) return NextResponse.json({ error: 'SUPABASE_SERVICE_ROLE_KEY missing' }, { status: 503 });
  const base = appUrl(req);
  const now = new Date();
  const report = { expired: 0, renewalReminders: 0, practiceInapp: 0, practiceWhatsapp: 0, errors: [] as string[] };

  // 1) الاشتراكات اللي مدتها خلصت
  const { data: expired } = await admin
    .from('subscriptions')
    .update({ status: 'expired' })
    .eq('status', 'active')
    .lt('expires_at', now.toISOString())
    .select('id, user_id');
  report.expired = expired?.length || 0;
  for (const s of expired || []) {
    await admin.from('notifications').insert({ user_id: s.user_id, type: 'subscription', title: 'انتهى اشتراكك', body: 'جدّد دلوقتي عشان طفلك يكمل تدريبه من غير انقطاع.', link: '/pricing' });
  }

  // 2) تذكير التجديد قبل الانتهاء بـ 3 أيام وبيوم
  const in3 = new Date(now.getTime() + 3 * 86400000).toISOString();
  const { data: ending } = await admin
    .from('subscriptions')
    .select('id, user_id, plan_id, expires_at, plans(name_ar), profiles(full_name, email, phone, notify_email, notify_whatsapp)')
    .eq('status', 'active')
    .gt('expires_at', now.toISOString())
    .lte('expires_at', in3);
  for (const s of (ending || []) as Array<Record<string, unknown>>) {
    const userId = String(s.user_id);
    const daysLeft = Math.ceil((new Date(String(s.expires_at)).getTime() - now.getTime()) / 86400000);
    const kind = daysLeft <= 1 ? 'renew_1d' : 'renew_3d';
    if (await alreadySent(userId, kind, String(s.id), 24 * 10)) continue;
    const plan = (s.plans as { name_ar?: string } | null)?.name_ar || '';
    const p = (s.profiles || {}) as { full_name?: string; email?: string; phone?: string; notify_email?: boolean; notify_whatsapp?: boolean };
    const date = new Date(String(s.expires_at)).toLocaleDateString('ar-EG');
    await admin.from('notifications').insert({ user_id: userId, type: 'subscription', title: `اشتراكك بينتهي ${daysLeft <= 1 ? 'بكرة' : `خلال ${daysLeft} أيام`}`, body: `باقة ${plan} — جدّد عشان التدريب ميقفش.`, link: '/pricing' });
    await logMessage(userId, 'inapp', kind, String(s.id), { ok: true });
    if (p.email && p.notify_email !== false) {
      const r = await sendEmail(p.email, 'اشتراكك في نُطق قرب ينتهي', emailLayout(`أهلاً ${p.full_name || ''}`, `<p>باقة <b>${plan}</b> هتنتهي يوم ${date}. جدّدها دلوقتي في دقيقة عشان طفلك يكمل تدريبه.</p>`, { label: 'تجديد الاشتراك', url: `${base}/pricing` }));
      if (r.error !== 'email_not_configured') await logMessage(userId, 'email', kind, String(s.id), r);
    }
    if (p.phone && p.notify_whatsapp && process.env.WHATSAPP_TEMPLATE_RENEWAL) {
      const r = await sendWhatsAppTemplate(p.phone, process.env.WHATSAPP_TEMPLATE_RENEWAL, [plan, date]);
      await logMessage(userId, 'whatsapp', kind, String(s.id), r);
    }
    report.renewalReminders++;
  }

  // 3) تذكير التمرين اليومي لأولياء الأمور اللي أطفالهم متدربوش النهارده
  const today = dayKey(now);
  const since = new Date(now.getTime() - 60 * 86400000).toISOString();
  const { data: parents } = await admin.from('profiles').select('id, full_name, phone, notify_whatsapp').eq('role', 'parent').eq('is_suspended', false).limit(2000);
  for (const parent of parents || []) {
    const { data: kids } = await admin.from('children').select('id, name').eq('parent_id', parent.id);
    if (!kids?.length) continue;
    const { data: results } = await admin
      .from('session_results')
      .select('child_id, completed_at, accuracy_percentage')
      .in('child_id', kids.map((k) => k.id))
      .gte('completed_at', since);
    const all = results || [];
    if (all.some((r) => dayKey(r.completed_at) === today)) continue; // اتدرب النهارده
    if (await alreadySent(parent.id, 'daily_practice', today)) continue;

    // أطول سلسلة عند أي طفل
    let best = { name: kids[0].name, streak: 0 };
    for (const k of kids) {
      const st = computeStreak(all.filter((r) => r.child_id === k.id)).current;
      if (st > best.streak) best = { name: k.name, streak: st };
    }
    await admin.from('notifications').insert({
      user_id: parent.id,
      type: 'reminder',
      title: best.streak > 0 ? `🔥 حافظ على سلسلة ${best.name} (${best.streak} أيام)` : `وقت تمرين ${best.name} 🎯`,
      body: 'جلسة قصيرة 10 دقايق النهارده بتفرق جداً.',
      link: '/sessions',
    });
    await logMessage(parent.id, 'inapp', 'daily_practice', today, { ok: true });
    report.practiceInapp++;

    if (parent.phone && parent.notify_whatsapp && process.env.WHATSAPP_TEMPLATE_DAILY) {
      const { data: allowed } = await admin.rpc('user_has_feature', { p_user: parent.id, p_key: 'whatsapp_reminders' });
      if (allowed) {
        const r = await sendWhatsAppTemplate(parent.phone, process.env.WHATSAPP_TEMPLATE_DAILY, [best.name, String(best.streak)]);
        await logMessage(parent.id, 'whatsapp', 'daily_practice', today, r);
        if (r.ok) report.practiceWhatsapp++;
        else report.errors.push(r.error || 'wa');
      }
    }
  }

  return NextResponse.json({ ok: true, ...report, errors: report.errors.slice(0, 5) });
}
