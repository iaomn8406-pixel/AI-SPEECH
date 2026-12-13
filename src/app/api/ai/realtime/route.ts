import { NextRequest, NextResponse } from 'next/server';
import { featureAllowed, logUsage, requireUser } from '@/lib/api/guard';
import { getCustomInstructions, getPlatformSettings, getProviderKey } from '@/lib/ai/server-config';
import { clinicalKnowledge } from '@/lib/ai/knowledge';
import { knowledgeContext } from '@/lib/ai/knowledge/rag';
import { childFocusBlock, userContextBlock } from '@/lib/ai/user-context';
import { childRealtimePrompt, parentConsultantPrompt } from '@/lib/ai/prompts';
import { PREBUILT_SESSIONS } from '@/lib/demo/prebuilt-curriculum';
import type { Child, ChildGoal, SessionResult } from '@/types/models';
import { memoryBlock } from '@/lib/ai/child-memory';
import { GUIDED_TOOLS, guidedInstructions, parseAgenda } from '@/lib/ai/guided-session';
import { normalizeStudent } from '@/lib/practice/settings';

const TOOLS = [
  {
    name: 'show_image',
    description: 'Show the child a clear illustration to explain a word or concept they did not understand.',
    parameters: {
      type: 'object',
      properties: {
        prompt: { type: 'string', description: 'English description of ONE simple, child-friendly picture' },
        caption: { type: 'string', description: 'Arabic name of the thing in the picture' },
      },
      required: ['prompt', 'caption'],
    },
  },
  { name: 'dismiss_image', description: 'Hide the picture (or the mirror) after the child understood or answered.', parameters: { type: 'object', properties: {} } },
  {
    name: 'show_mouth',
    description: 'Mirror mode: show the child their own camera like a mirror next to a card explaining how to place the tongue and lips for an Arabic letter they mispronounced.',
    parameters: {
      type: 'object',
      properties: {
        sound: { type: 'string', description: 'The single Arabic letter to practice, e.g. ر' },
        word: { type: 'string', description: 'Arabic practice word containing the letter' },
      },
      required: ['sound'],
    },
  },
];

const EXPRESS_TOOL = {
  name: 'express',
  description:
    'Change your animated face/body on the video call. Call it often and naturally while talking: clap when the child says something right, laugh/happy when they laugh, sad when they do not answer or seem upset (then encourage), nod/encourage while listening, thinking while a parent explains a problem, surprised, wave at hello/goodbye, shake for a gentle "not quite".',
  parameters: {
    type: 'object',
    properties: {
      emotion: { type: 'string', enum: ['happy', 'clap', 'laugh', 'sad', 'thinking', 'surprised', 'encourage', 'nod', 'wave', 'shake'] },
    },
    required: ['emotion'],
  },
};

const AVATAR_RULES = `

إنتي ظاهرة في مكالمة فيديو كبنت محجبة حقيقية، وتعابير وشك وحركاتك بتظهر للطفل.
- استخدمي الأداة express كتير وبطبيعية عشان تعابيرك تبان: clap لما ينطق صح، laugh أو happy لما يضحك أو يفرح، sad لو ماجاوبش أو باين عليه الزعل وبعدها شجعيه، nod أو encourage وانتي بتسمعي، thinking لما حد يحكيلك مشكلة وانتي بتفكري في الحل، surprised للمفاجأة، wave في التحية والوداع، shake لـ"قربت، جرب تاني".
- ماتقوليش أبداً إنك بتستدعي أداة؛ التعبير بيظهر على وشك لوحده.`;

const CAMERA_RULES = `
- الكاميرا مفتوحة وبيوصلك صور من قدامها. اتفاعلي مع اللي بتشوفيه بلطف (لو ماسك حاجة، لو بيضحك، لو مش باصص للشاشة نادي عليه).
- ممنوع تعلقي على شكل جسمه أو ملامحه أو هدومه أو بيته أو أي حد تاني في الصورة، وماتطلبيش منه يوريكي أي حاجة شخصية.`;

/** يجهز مكالمة لحظية: بيرجع توكن مؤقت (المفتاح الحقيقي عمره ما بيوصل للمتصفح) */
export async function POST(req: NextRequest) {
  const ctx = await requireUser();
  if (ctx instanceof NextResponse) return ctx;
  const body = await req.json().catch(() => ({}));
  const mode = body.mode === 'parent' ? 'parent' : 'child';
  const featureKey = mode === 'parent' ? 'ai_consultation' : 'realtime_call';
  if (!(await featureAllowed(ctx, featureKey))) {
    return NextResponse.json({ error: 'الميزة غير متاحة في باقتك', code: 'feature_locked' }, { status: 402 });
  }

  // الدقائق المتبقية النهارده (كل دقيقة مكالمة بتتسجل في usage_logs)
  const s = await getPlatformSettings();
  const maxMinutes = Math.min(30, Math.max(1, Number(s.realtime_max_minutes) || 10));
  let remaining = maxMinutes;
  if (ctx.profile.role !== 'admin' && mode === 'child') {
    const { data: ent } = await ctx.supabase.rpc('my_entitlements');
    const limit = (ent as Array<{ feature_key: string; limit_value: number | null }> | null)?.find((e) => e.feature_key === 'realtime_call')?.limit_value;
    if (limit != null) {
      const since = new Date();
      since.setHours(0, 0, 0, 0);
      const { count } = await ctx.supabase
        .from('usage_logs')
        .select('id', { count: 'exact', head: true })
        .eq('user_id', ctx.user.id)
        .eq('task_type', 'realtime_call')
        .gte('created_at', since.toISOString());
      remaining = Math.min(maxMinutes, limit - (count ?? 0));
      if (remaining <= 0) return NextResponse.json({ error: 'خلصت دقايق المكالمة اللحظية النهارده', code: 'limit_reached' }, { status: 429 });
    }
  }

  let child: Child | null = null;
  if (typeof body.childId === 'string') {
    const { data } = await ctx.supabase.from('children').select('*').eq('id', body.childId).maybeSingle();
    child = data as Child | null;
  }
  const topic = typeof body.topic === 'string' ? body.topic.slice(0, 120) : 'تأهيل النطق والتخاطب';
  let instructions = childRealtimePrompt(child, topic);
  if (mode === 'parent' && child) {
    const [{ data: results }, { data: goals }] = await Promise.all([
      ctx.supabase.from('session_results').select('*').eq('child_id', child.id).order('completed_at', { ascending: false }).limit(10),
      ctx.supabase.from('child_goals').select('*').eq('child_id', child.id),
    ]);
    instructions =
      parentConsultantPrompt(child, (results as SessionResult[]) || [], (goals as ChildGoal[]) || [], PREBUILT_SESSIONS) +
      '\n\nده مكالمة صوتية مباشرة مع ولي الأمر: رد بجمل قصيرة وطبيعية، ولو قاطعك اسكت واسمعه. ابدأ بتحية قصيرة.';
  }

  const avatar = body.avatar !== false;
  const camera = Boolean(body.camera);
  if (avatar) {
    instructions += AVATAR_RULES + (camera ? CAMERA_RULES : '');
    if (mode === 'parent') instructions += '\n- في المكالمة دي اسمك "سارة" واتكلمي بصيغة المؤنث، ووانتي بتسمعي مشكلة ولي الأمر استخدمي thinking و nod.';
  }
  // نفس المرجعية العلمية اللي في الشات + تعليمات الأدمن
  instructions += clinicalKnowledge(mode === 'parent' ? 'parent' : 'child', await getCustomInstructions());
  // مين اللي في المكالمة: ولي الأمر (بياناته وأطفاله) — أما في مكالمة الطفل فاللي بيتكلم هو الطفل نفسه
  if (mode === 'parent') instructions += await userContextBlock(ctx);
  else if (child) instructions += await childFocusBlock(ctx, child);
  // مقتطفات من مكتبة المعرفة عن موضوع المكالمة ومشكلة الطفل
  instructions += await knowledgeContext(`${topic} ${child?.primary_issue || ''} ${mode === 'parent' ? 'نصائح لولي الأمر' : 'تدريب الطفل'}`, 4000);
  // ذاكرة سارة عن الطفل + الجلسة المنظمة (لو مطلوبة)
  const student = normalizeStudent(s.student_features);
  let agenda = null as ReturnType<typeof parseAgenda>;
  if (mode === 'child' && child) {
    if (student.call_memory) instructions += await memoryBlock(ctx, child.id, child.name);
    agenda = student.guided_session ? parseAgenda(body.agenda) : null;
    if (agenda) instructions += guidedInstructions(agenda, child.name, true);
  }
  const tools = [...(avatar ? [...TOOLS, EXPRESS_TOOL] : TOOLS), ...(agenda ? GUIDED_TOOLS : [])];

  const pref = String(s.realtime_provider || 'auto');
  if (pref === 'off') return NextResponse.json({ error: 'المكالمة اللحظية متوقفة', fallback: true }, { status: 503 });
  const order: Array<'gemini' | 'openai'> = pref === 'openai' ? ['openai', 'gemini'] : pref === 'gemini' ? ['gemini', 'openai'] : ['gemini', 'openai'];
  const errors: string[] = [];

  for (const provider of order) {
    const key = await getProviderKey(provider);
    if (!key) continue;
    try {
      if (provider === 'gemini') {
        const model = String(s.realtime_model_gemini || 'gemini-4-live');
        const now = Date.now();
        const res = await fetch('https://generativelanguage.googleapis.com/v1alpha/auth_tokens', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key.apiKey },
          body: JSON.stringify({
            uses: 1,
            expireTime: new Date(now + (remaining + 2) * 60000).toISOString(),
            newSessionExpireTime: new Date(now + 2 * 60000).toISOString(),
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data.name) throw new Error(data?.error?.message || `gemini token ${res.status}`);
        await logUsage(ctx, 'realtime_session', { provider, model, childId: child?.id });
        return NextResponse.json({
          provider,
          token: data.name,
          model,
          voice: String(s.realtime_voice_gemini || 'Kore'),
          instructions,
          tools,
          maxMinutes: remaining,
        });
      }
      const model = String(s.realtime_model_openai || 'gpt-realtime');
      const res = await fetch('https://api.openai.com/v1/realtime/client_secrets', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key.apiKey}` },
        body: JSON.stringify({
          expires_after: { anchor: 'created_at', seconds: 600 },
          session: {
            type: 'realtime',
            model,
            instructions,
            audio: {
              input: { transcription: { model: 'gpt-4o-mini-transcribe', language: 'ar' }, turn_detection: { type: 'semantic_vad', eagerness: 'medium' } },
              output: { voice: String(s.realtime_voice_openai || 'marin') },
            },
            tools: tools.map((t) => ({ type: 'function', ...t })),
          },
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.value) throw new Error(data?.error?.message || `openai token ${res.status}`);
      await logUsage(ctx, 'realtime_session', { provider, model, childId: child?.id });
      return NextResponse.json({ provider, token: data.value, model, instructions, maxMinutes: remaining });
    } catch (err) {
      errors.push(`${provider}: ${err instanceof Error ? err.message : err}`);
    }
  }
  console.error('realtime unavailable:', errors.join(' | '));
  return NextResponse.json({ error: 'المكالمة اللحظية غير متاحة حالياً', fallback: true }, { status: 503 });
}
