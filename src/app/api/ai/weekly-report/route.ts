import { NextRequest, NextResponse } from 'next/server';
import { aiChat, getAIConfig, getPlatformSettings } from '@/lib/ai/server-config';
import { dailyCap, logUsage, requireUser } from '@/lib/api/guard';
import { parseModelJson } from '@/lib/ai/json';
import { normalizeParent } from '@/lib/parent/settings';
import type { Child } from '@/types/models';

const DAY = 86_400_000;

/** بداية الأسبوع (السبت) بتوقيت القاهرة */
function weekStart(d = new Date()): string {
  const cairo = new Date(d.toLocaleString('en-US', { timeZone: 'Africa/Cairo' }));
  const diff = (cairo.getDay() + 1) % 7; // السبت = 0
  cairo.setDate(cairo.getDate() - diff);
  return `${cairo.getFullYear()}-${String(cairo.getMonth() + 1).padStart(2, '0')}-${String(cairo.getDate()).padStart(2, '0')}`;
}

interface Row {
  item: string;
  sound: string | null;
  correct: boolean;
  created_at: string;
}

function summarize(rows: Row[]) {
  const n = rows.length;
  const ok = rows.filter((r) => r.correct).length;
  const bySound = new Map<string, { n: number; ok: number }>();
  for (const r of rows) {
    if (!r.sound) continue;
    const x = bySound.get(r.sound) || { n: 0, ok: 0 };
    x.n++;
    if (r.correct) x.ok++;
    bySound.set(r.sound, x);
  }
  return {
    words: n,
    accuracy: n ? Math.round((ok / n) * 100) : null,
    sounds: [...bySound.entries()].map(([sound, x]) => ({ sound, attempts: x.n, accuracy: Math.round((x.ok / x.n) * 100) })).sort((a, b) => a.accuracy - b.accuracy),
    days: new Set(rows.map((r) => r.created_at.slice(0, 10))).size,
  };
}

/**
 * التقرير الأسبوعي الذكي: أرقام الأسبوع مقارنة بالأسبوع اللي فات + ملخص بالـ AI
 * + 3 أنشطة للبيت + ترشيح أخصائي لو فيه علامات قلق. بيتحفظ مرة واحدة كل أسبوع.
 */
export async function POST(req: NextRequest) {
  const ctx = await requireUser();
  if (ctx instanceof NextResponse) return ctx;
  const body = await req.json().catch(() => ({}));
  const s = await getPlatformSettings();
  const cfgP = normalizeParent(s.parent_features);
  if (!cfgP.weekly_report) return NextResponse.json({ error: 'التقرير الأسبوعي متوقف حالياً' }, { status: 403 });

  const { data: childRow } = await ctx.supabase.from('children').select('*').eq('id', String(body.childId || '')).maybeSingle();
  const child = childRow as Child | null;
  if (!child) return NextResponse.json({ error: 'الطفل مش موجود' }, { status: 404 });

  const week = weekStart();
  const force = body.force === true;
  const { data: existing } = await ctx.supabase.from('weekly_reports').select('*').eq('child_id', child.id).eq('week_start', week).maybeSingle();
  if (existing && !force) return NextResponse.json({ report: existing });
  // الأخصائي بيقرا بس، الحفظ للعيلة
  const isSpecialist = ctx.profile.role === 'specialist';
  if (isSpecialist && !existing) return NextResponse.json({ report: null });

  const capped = await dailyCap(ctx, 'weekly_report', 6);
  if (capped) return capped;

  const now = Date.now();
  const since = new Date(now - 14 * DAY).toISOString();
  const [practice, missions, sessions, stars, voice, plan, calls] = await Promise.all([
    ctx.supabase.from('practice_log').select('item, sound, correct, created_at').eq('child_id', child.id).gte('created_at', since).limit(2000),
    ctx.supabase.from('mission_days').select('day, score, completed_at').eq('child_id', child.id).gte('day', since.slice(0, 10)),
    ctx.supabase.from('session_results').select('accuracy_percentage, completed_at, session_title_ar').eq('child_id', child.id).gte('completed_at', since),
    ctx.supabase.from('star_events').select('amount, created_at').eq('child_id', child.id).gt('amount', 0).gte('created_at', since),
    ctx.supabase.from('voice_samples').select('word, score, created_at').eq('child_id', child.id).order('created_at').limit(200),
    ctx.supabase.from('child_plans').select('summary, assessment, plan').eq('child_id', child.id).eq('is_active', true).order('created_at', { ascending: false }).limit(1).maybeSingle(),
    ctx.supabase.from('child_call_messages').select('created_at').eq('child_id', child.id).eq('sender', 'child').gte('created_at', since).limit(1000),
  ]);

  const split = <T extends { created_at?: string; completed_at?: string | null; day?: string }>(list: T[] | null, key: (x: T) => string | null | undefined) => {
    const thisW: T[] = [];
    const lastW: T[] = [];
    for (const x of list || []) {
      const k = key(x);
      if (!k) continue;
      (new Date(k).getTime() >= now - 7 * DAY ? thisW : lastW).push(x);
    }
    return [thisW, lastW] as const;
  };
  const [pThis, pLast] = split(practice.data as Row[], (x) => x.created_at);
  const [mThis] = split(missions.data as Array<{ day: string; score: number; completed_at: string | null }>, (x) => x.completed_at);
  const [sThis, sLast] = split(sessions.data as Array<{ accuracy_percentage: number; completed_at: string; session_title_ar: string }>, (x) => x.completed_at);
  const [stThis] = split(stars.data as Array<{ amount: number; created_at: string }>, (x) => x.created_at);
  const [cThis] = split(calls.data as Array<{ created_at: string }>, (x) => x.created_at);

  const a = summarize(pThis);
  const b = summarize(pLast);
  const activeDays = new Set([...pThis.map((r) => r.created_at.slice(0, 10)), ...sThis.map((r) => r.completed_at.slice(0, 10)), ...mThis.map((m) => m.day)]).size;
  // صوتي قبل وبعد: أول تسجيل وآخر تسجيل لكل كلمة
  const vs = (voice.data as Array<{ word: string; score: number | null; created_at: string }>) || [];
  const voiceDelta = [...new Set(vs.map((v) => v.word))]
    .map((w) => {
      const l = vs.filter((v) => v.word === w && v.score != null);
      return l.length > 1 ? { word: w, first: l[0].score!, last: l[l.length - 1].score! } : null;
    })
    .filter(Boolean) as Array<{ word: string; first: number; last: number }>;

  const stats = {
    active_days: activeDays,
    missions_done: mThis.length,
    words: a.words,
    accuracy: a.accuracy,
    accuracy_last_week: b.accuracy,
    sessions: sThis.length,
    sessions_last_week: sLast.length,
    session_accuracy: sThis.length ? Math.round(sThis.reduce((x, r) => x + r.accuracy_percentage, 0) / sThis.length) : null,
    stars: stThis.reduce((x, r) => x + r.amount, 0),
    call_turns: cThis.length,
    weak_sounds: a.sounds.filter((x) => x.attempts >= 2 && x.accuracy < 70).slice(0, 4),
    strong_sounds: a.sounds.filter((x) => x.attempts >= 2 && x.accuracy >= 85).slice(-4),
    voice: voiceDelta.slice(0, 6),
  };

  // علامات تستاهل أخصائي (قواعد ثابتة + اللي اتقال في تحديد المستوى)
  const flags: string[] = [];
  const redFlags = ((plan.data?.assessment as { red_flags?: string[] } | undefined)?.red_flags || (plan.data?.plan as { red_flags?: string[] } | undefined)?.red_flags || []).slice(0, 3);
  flags.push(...redFlags);
  if (a.accuracy != null && b.accuracy != null && b.accuracy - a.accuracy >= 15) flags.push(`الدقة نزلت من ${b.accuracy}% لـ ${a.accuracy}% عن الأسبوع اللي فات`);
  if (stats.weak_sounds.length >= 3) flags.push(`فيه ${stats.weak_sounds.length} حروف لسه صعبة عليه رغم التدريب`);
  if (a.words >= 30 && (a.accuracy ?? 100) < 40) flags.push('بيتدرب كتير بس الدقة لسه قليلة');
  const refer = cfgP.referral && flags.length > 0 && !child.specialist_id;

  const girl = child.gender === 'female';
  let report: Record<string, unknown> = {
    headline: activeDays ? `${child.name} ${girl ? 'اتدربت' : 'اتدرب'} ${activeDays} أيام الأسبوع ده` : `${child.name} ${girl ? 'ماتدربتش' : 'ماتدربش'} الأسبوع ده`,
    wins: stats.strong_sounds.map((x) => `حرف «${x.sound}» بقى ممتاز (${x.accuracy}%)`),
    focus: stats.weak_sounds.map((x) => `حرف «${x.sound}» محتاج تدريب (${x.accuracy}%)`),
    home_activities: [
      'العبوا لعبة «لاقي الحاجة اللي بتبدأ بحرف…» في البيت أو الشارع',
      'اقروا قصة قصيرة سوا وخليه يكرر الكلمات اللي فيها الحرف الصعب',
      'خمس دقايق مهمة اليوم في ركن البطل كل يوم في نفس الميعاد',
    ],
    tip: activeDays < 4 ? 'التدريب القصير كل يوم أحسن بكتير من جلسة طويلة مرة في الأسبوع.' : 'استمروا كده! الاستمرار هو السر.',
  };

  const cfg = await getAIConfig();
  if (cfg && (a.words || sThis.length || mThis.length)) {
    const prompt = `أنت أخصائية تخاطب بتكتب تقرير أسبوعي قصير ودافئ لولي أمر طفل (${girl ? 'بنت' : 'ولد'}) اسمه ${child.name}، مشكلته: ${child.primary_issue || 'تأخر كلام'}.
أرقام الأسبوع (JSON): ${JSON.stringify(stats)}
${plan.data?.summary ? `ملخص خطته: ${String(plan.data.summary).slice(0, 600)}` : ''}
${flags.length ? `علامات تستاهل انتباه: ${flags.join(' | ')}` : ''}
اكتب بالعامية المصرية البسيطة، من غير مبالغة ومن غير تشخيص طبي، ومن غير أرقام مخترعة (استخدم الأرقام اللي فوق بس). أرجع JSON فقط:
{"headline":"جملة واحدة عن الأسبوع","wins":["إنجاز حقيقي من الأرقام"],"focus":["حاجة يركزوا عليها الأسبوع الجاي"],"home_activities":["3 أنشطة بيت بسيطة جداً ومحددة للحروف الضعيفة"],"tip":"نصيحة واحدة"${refer ? ',"referral_reason":"جملة لطيفة بتشرح ليه استشارة أخصائي هتفيد (من غير تخويف)"' : ''}}`;
    try {
      const out = await aiChat(cfg, [{ role: 'user', content: prompt }], { temperature: 0.4, maxTokens: 900, json: true, knowledge: 'parent', ctx });
      const j = parseModelJson(out.content);
      if (j && j.headline) report = { ...report, ...j };
      await logUsage(ctx, 'weekly_report', { provider: cfg.provider, model: cfg.model, tokens: out.tokens, childId: child.id });
    } catch (err) {
      console.error('weekly report ai:', err instanceof Error ? err.message : err);
    }
  }
  report.flags = flags;
  if (refer && !report.referral_reason) report.referral_reason = 'فيه شوية حاجات لاحظناها، ومتابعة مع أخصائي تخاطب هتساعد إن التحسن يبقى أسرع.';

  const row = { child_id: child.id, week_start: week, stats, report, refer };
  const { data: saved, error } = existing
    ? await ctx.supabase.from('weekly_reports').update({ stats, report, refer, created_at: new Date().toISOString() }).eq('id', existing.id).select('*').single()
    : await ctx.supabase.from('weekly_reports').insert(row).select('*').single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ report: saved });
}
