import { NextRequest, NextResponse } from 'next/server';
import { cronGuard } from '@/lib/cron/auth';
import { createAdminClient } from '@/lib/supabase/admin';
import { alreadySent, emailLayout, emailReady, logMessage, sendEmail } from '@/lib/notify';
import { computeStreak, dayKey } from '@/lib/progress/streak';
import { appUrl } from '@/lib/app-url';

export const maxDuration = 60;

/** كل جمعة الصبح: تقرير أسبوعي على الإيميل لكل طفل */
export async function GET(req: NextRequest) {
  const denied = cronGuard(req);
  if (denied) return denied;
  const admin = createAdminClient();
  if (!admin) return NextResponse.json({ error: 'SUPABASE_SERVICE_ROLE_KEY missing' }, { status: 503 });
  if (!emailReady()) return NextResponse.json({ ok: true, skipped: 'email not configured' });
  const base = appUrl(req);
  const now = new Date();
  const weekAgo = new Date(now.getTime() - 7 * 86400000);
  const weekRef = dayKey(now);
  let sent = 0;

  const { data: parents } = await admin.from('profiles').select('id, full_name, email, notify_email').eq('role', 'parent').eq('is_suspended', false).eq('notify_email', true).limit(2000);
  for (const parent of parents || []) {
    const { data: allowed } = await admin.rpc('user_has_feature', { p_user: parent.id, p_key: 'weekly_report' });
    if (!allowed || !parent.email) continue;
    if (await alreadySent(parent.id, 'weekly_report', weekRef, 24 * 5)) continue;
    const { data: kids } = await admin.from('children').select('id, name, specialist_notes').eq('parent_id', parent.id);
    if (!kids?.length) continue;

    const blocks: string[] = [];
    for (const k of kids) {
      const [{ data: results }, { data: goals }] = await Promise.all([
        admin.from('session_results').select('session_title_ar, accuracy_percentage, duration_seconds, completed_at').eq('child_id', k.id).gte('completed_at', new Date(now.getTime() - 60 * 86400000).toISOString()),
        admin.from('child_goals').select('title_ar, progress_percentage, status').eq('child_id', k.id),
      ]);
      const all = results || [];
      const week = all.filter((r) => new Date(r.completed_at) >= weekAgo);
      const avg = week.length ? Math.round(week.reduce((a, r) => a + r.accuracy_percentage, 0) / week.length) : 0;
      const minutes = Math.round(week.reduce((a, r) => a + (r.duration_seconds || 0), 0) / 60);
      const streak = computeStreak(all).current;
      blocks.push(`<div style="border:1px solid #e2e8f0;border-radius:14px;padding:14px;margin:12px 0">
<h2 style="font-size:17px;margin:0 0 8px">${k.name}</h2>
<p style="margin:0">جلسات الأسبوع: <b>${week.length}</b> • دقائق التدريب: <b>${minutes}</b> • متوسط الدقة: <b>${avg}%</b> • السلسلة: <b>${streak} 🔥</b></p>
${week.length ? `<ul style="margin:8px 0;padding-right:18px">${week.slice(0, 6).map((r) => `<li>${r.session_title_ar} — ${r.accuracy_percentage}%</li>`).join('')}</ul>` : '<p style="color:#b45309">مفيش جلسات الأسبوع ده — جلسة واحدة يومياً بتفرق جداً.</p>'}
${(goals || []).length ? `<p style="margin:6px 0 0">الأهداف: ${(goals || []).map((g) => `${g.title_ar} (${g.progress_percentage}%)`).join(' • ')}</p>` : ''}
${k.specialist_notes ? `<p style="margin:6px 0 0;color:#047857">ملاحظة الأخصائي: ${k.specialist_notes}</p>` : ''}
<p style="margin:8px 0 0"><a href="${base}/parent/report?child=${k.id}" style="color:#4f46e5;font-weight:bold">التقرير الكامل (طباعة / PDF)</a></p>
</div>`);
    }
    const r = await sendEmail(parent.email, 'تقرير نُطق الأسبوعي 📊', emailLayout(`تقرير الأسبوع — ${parent.full_name || ''}`, blocks.join(''), { label: 'افتح لوحة المتابعة', url: `${base}/parent` }));
    await logMessage(parent.id, 'email', 'weekly_report', weekRef, r);
    if (r.ok) sent++;
  }
  return NextResponse.json({ ok: true, sent });
}
