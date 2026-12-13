import { NextRequest, NextResponse } from 'next/server';
import { aiChat, getAIConfig, getPlatformSettings } from '@/lib/ai/server-config';
import { dailyCap, logUsage, requireUser } from '@/lib/api/guard';
import { parseModelJson } from '@/lib/ai/json';
import { normalizeStudent } from '@/lib/practice/settings';

/**
 * بعد ما مكالمة الطفل مع سارة تخلص: ملخص قصير بيتحفظ في «ذاكرة سارة»
 * (اتدربوا على إيه، إيه اللي كان صعب، يكمّلوا على إيه المرة الجاية).
 * الكلام بيتقري من شات المكالمة المحفوظ نفسه (بصلاحيات المستخدم).
 */
export async function POST(req: NextRequest) {
  const ctx = await requireUser();
  if (ctx instanceof NextResponse) return ctx;
  const s = await getPlatformSettings();
  if (!normalizeStudent(s.student_features).call_memory) return NextResponse.json({ ok: false, reason: 'off' });

  const body = await req.json().catch(() => ({}));
  const childId = String(body.childId || '');
  const since = typeof body.since === 'string' && !Number.isNaN(Date.parse(body.since)) ? body.since : new Date(Date.now() - 60 * 60_000).toISOString();
  const kind = body.kind === 'guided' ? 'guided' : 'call';
  const minutes = Math.max(0, Math.min(120, Math.round(Number(body.minutes) || 0)));
  const results = (Array.isArray(body.results) ? body.results : [])
    .slice(0, 30)
    .map((r: { word?: unknown; correct?: unknown }) => ({ word: String(r.word || '').slice(0, 40), correct: Boolean(r.correct) }))
    .filter((r: { word: string }) => r.word);

  const { data: child } = await ctx.supabase.from('children').select('id, name, gender, primary_issue').eq('id', childId).maybeSingle();
  if (!child) return NextResponse.json({ error: 'الطفل مش موجود' }, { status: 404 });

  const { data: msgs } = await ctx.supabase
    .from('child_call_messages')
    .select('sender, kind, text, caption, created_at')
    .eq('child_id', childId)
    .gte('created_at', since)
    .order('created_at')
    .limit(200);
  const list = (msgs as Array<{ sender: string; kind: string; text: string | null; caption: string | null }>) || [];
  const childTurns = list.filter((m) => m.sender === 'child').length;
  if (childTurns < 2 && !results.length) return NextResponse.json({ ok: false, reason: 'too_short' });

  const capped = await dailyCap(ctx, 'call_memory', 20);
  if (capped) return capped;

  const mouthSounds = [...new Set(list.filter((m) => m.kind === 'mouth').map((m) => (m.text || '').split('|')[0]).filter(Boolean))];
  const struggledWords = results.filter((r: { correct: boolean }) => !r.correct).map((r: { word: string }) => r.word);
  const goodWords = results.filter((r: { correct: boolean }) => r.correct).map((r: { word: string }) => r.word);

  // بديل من غير AI
  let mem: { summary: string; worked_on: string[]; struggles: string[]; next_time: string } = {
    summary: `${kind === 'guided' ? 'جلسة منظمة' : 'مكالمة'} ${minutes ? `${minutes} دقيقة` : ''}: اتكلم ${childTurns} مرة${goodWords.length ? `، قال صح: ${goodWords.slice(0, 5).join('، ')}` : ''}${mouthSounds.length ? `، اتدربنا في المراية على: ${mouthSounds.join('، ')}` : ''}.`,
    worked_on: [...new Set<string>([...mouthSounds, ...goodWords.slice(0, 4)])].slice(0, 6),
    struggles: (struggledWords as string[]).slice(0, 5),
    next_time: struggledWords.length ? `نكمّل على ${struggledWords.slice(0, 3).join('، ')}` : '',
  };

  const cfg = await getAIConfig();
  if (cfg) {
    const transcript = list
      .map((m) => `${m.sender === 'child' ? 'الطفل' : 'سارة'}: ${m.kind === 'image' ? `[صورة: ${m.caption || ''}]` : m.kind === 'mouth' ? `[مراية حرف ${(m.text || '').split('|')[0]}]` : m.text || ''}`)
      .join('\n')
      .slice(-6000);
    const prompt = `ده شات مكالمة بين أخصائية التخاطب سارة والطفل ${child.name} (${child.gender === 'female' ? 'بنت' : 'ولد'}، مشكلته: ${child.primary_issue || 'تأخر كلام'}).
${results.length ? `نتايج الكلمات: ${JSON.stringify(results)}` : ''}
«${transcript}»

اكتبي ذاكرة قصيرة لنفسك عشان تكمّلي منها المكالمة الجاية. حقائق من الشات بس، من غير اختراع. أرجعي JSON فقط:
{"summary":"جملتين بالكتير: اتعمل إيه وإزاي كان أداؤه ومزاجه","worked_on":["حرف أو كلمة اتدربوا عليها"],"struggles":["حاجة كانت صعبة"],"next_time":"نبدأ بإيه المرة الجاية (جملة)"}`;
    try {
      const out = await aiChat(cfg, [{ role: 'user', content: prompt }], { temperature: 0.2, maxTokens: 500, json: true, knowledge: 'child' });
      const j = parseModelJson<typeof mem>(out.content);
      if (j?.summary) {
        mem = {
          summary: String(j.summary).slice(0, 1200),
          worked_on: (Array.isArray(j.worked_on) ? j.worked_on : []).map(String).slice(0, 8),
          struggles: (Array.isArray(j.struggles) ? j.struggles : []).map(String).slice(0, 8),
          next_time: String(j.next_time || '').slice(0, 380),
        };
      }
      await logUsage(ctx, 'call_memory', { provider: cfg.provider, model: cfg.model, tokens: out.tokens, childId });
    } catch (err) {
      console.error('call memory ai:', err instanceof Error ? err.message : err);
    }
  }

  const { error } = await ctx.supabase.from('child_memories').insert({
    child_id: childId,
    kind,
    summary: mem.summary.slice(0, 1500) || 'مكالمة قصيرة',
    worked_on: mem.worked_on.map((x) => x.slice(0, 60)),
    struggles: mem.struggles.map((x) => x.slice(0, 60)),
    next_time: mem.next_time || null,
    minutes,
  });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true, memory: mem });
}
