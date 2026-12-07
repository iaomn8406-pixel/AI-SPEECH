import type { AuthedContext } from '@/lib/api/guard';

/**
 * «مين اللي بيكلمك»: بيانات المستخدم وأطفاله ونتيجة تحديد المستوى بتتبعت مع كل طلب للذكاء الاصطناعي،
 * عشان يناديه باسمه ويفهم حالته من غير ما يشرح من الأول. كل القراءة هنا بصلاحيات المستخدم نفسه (RLS)،
 * يعني مستحيل بيانات حد تاني توصل للـ AI بتاعه.
 */
const cache = new WeakMap<AuthedContext, Promise<string>>();

function ageText(dob: string) {
  const months = Math.floor((Date.now() - new Date(dob).getTime()) / (30.44 * 86400000));
  if (months < 24) return `${Math.max(1, months)} شهر`;
  const y = Math.floor(months / 12);
  const m = months % 12;
  return m >= 6 ? `${y} سنين ونص` : `${y} سنين`;
}

type ChildRow = {
  id: string;
  name: string;
  gender: string;
  date_of_birth: string;
  dialect: string;
  primary_language: string;
  primary_issue: string;
  speech_level: number;
  comprehension_level: number;
  pronunciation_level: number;
  reading_level: number;
  social_level: number;
};

async function build(ctx: AuthedContext): Promise<string> {
  const sb = ctx.supabase;
  const role = ctx.profile.role;
  const [{ data: prof }, { data: plan }] = await Promise.all([
    sb.from('profiles').select('full_name, specialization, clinic_name').eq('id', ctx.user.id).maybeSingle(),
    sb.rpc('my_plan_id'),
  ]);
  const name = (prof?.full_name || ctx.profile.full_name || '').trim();
  const lines: string[] = [];
  const roleAr = role === 'admin' ? 'مدير المنصة' : role === 'specialist' ? 'أخصائي/ة' : 'ولي أمر';
  lines.push(`- الاسم: ${name || 'غير مسجل'} — ${roleAr}${typeof plan === 'string' ? ` (الباقة: ${plan})` : ''}`);
  if (role === 'specialist' && prof?.specialization) lines.push(`- التخصص: ${prof.specialization}${prof.clinic_name ? ` — ${prof.clinic_name}` : ''}`);

  if (role !== 'admin') {
    // ولي الأمر بيشوف أطفاله، والأخصائي بيشوف الأطفال المرتبطين بيه (RLS بيحدد)
    const { data: kids } = await sb
      .from('children')
      .select('id, name, gender, date_of_birth, dialect, primary_language, primary_issue, speech_level, comprehension_level, pronunciation_level, reading_level, social_level')
      .order('created_at', { ascending: true })
      .limit(role === 'specialist' ? 15 : 6);
    const children = (kids as ChildRow[]) || [];
    if (children.length) {
      const ids = children.map((c) => c.id);
      const { data: plans } = await sb.from('child_plans').select('child_id, summary, plan').in('child_id', ids).eq('is_active', true);
      const planBy = new Map(((plans as Array<{ child_id: string; summary: string; plan: { needs?: string[]; red_flags?: string[] } }>) || []).map((p) => [p.child_id, p]));
      lines.push(role === 'specialist' ? '- الأطفال اللي بيتابعهم:' : '- أطفاله:');
      for (const c of children) {
        const p = planBy.get(c.id);
        const bits = [
          `${c.name} (${c.gender === 'female' ? 'بنت' : 'ولد'}، ${ageText(c.date_of_birth)}، ${c.dialect || c.primary_language})`,
          c.primary_issue ? `المشكلة: ${c.primary_issue}` : '',
          `المستويات من 5: كلام ${c.speech_level}، فهم ${c.comprehension_level}، نطق ${c.pronunciation_level}، قراءة ${c.reading_level}، اجتماعي ${c.social_level}`,
          p?.summary ? `نتيجة تحديد المستوى: ${p.summary.slice(0, 280)}` : 'لسه متعملوش تحديد مستوى',
          p?.plan?.needs?.length ? `محتاج يتدرب على: ${p.plan.needs.slice(0, 4).join('، ')}` : '',
          p?.plan?.red_flags?.length ? `تنبيهات: ${p.plan.red_flags.slice(0, 2).join('، ')}` : '',
        ].filter(Boolean);
        lines.push(`  • ${bits.join(' — ')}`);
      }
    } else if (role === 'parent') {
      lines.push('- لسه مضافش بيانات طفله في المنصة.');
    }
  }

  return `\n\n# مين اللي بتكلمه (بيانات حقيقية من حسابه — استخدمها بطبيعية)
${lines.join('\n').slice(0, 3500)}
- ناده باسمه، واعتبر إنك عارفه وعارف أطفاله: ماتطلبش منه يعيد معلومات موجودة هنا (السن، المشكلة، المستوى).
- اسأل بس عن الحاجة الناقصة أو المش واضحة، أو لو كلامه فيه تفاصيل جديدة أو بيتعارض مع البيانات دي (وقتها صدّق كلامه هو).
- لو بيتكلم عن طفل معيّن وعنده أكتر من طفل، استنتج مين من الاسم أو السياق، ولو مش واضح اسأل سؤال قصير.`;
}

export function userContextBlock(ctx: AuthedContext): Promise<string> {
  let p = cache.get(ctx);
  if (!p) {
    p = build(ctx).catch(() => '');
    cache.set(ctx, p);
  }
  return p;
}

/** لمكالمة الطفل: مستواه واللي محتاج يتدرب عليه (من غير بيانات ولي الأمر) */
export async function childFocusBlock(ctx: AuthedContext, child: { id: string; name: string; speech_level: number; comprehension_level: number; pronunciation_level: number }): Promise<string> {
  try {
    const { data } = await ctx.supabase.from('child_plans').select('plan').eq('child_id', child.id).eq('is_active', true).maybeSingle();
    const needs = (data?.plan as { needs?: string[] } | undefined)?.needs || [];
    return `

# مستوى ${child.name} (من تحديد المستوى)
- كلام ${child.speech_level}/5، فهم ${child.comprehension_level}/5، نطق ${child.pronunciation_level}/5 — كلّميه على قد مستواه بالظبط${child.comprehension_level <= 2 ? ' (كلمات مفردة وجمل من 2-3 كلمات بس)' : ''}.
${needs.length ? `- ركّزي التدريب على: ${needs.slice(0, 3).join('، ')}.` : ''}`;
  } catch {
    return '';
  }
}
