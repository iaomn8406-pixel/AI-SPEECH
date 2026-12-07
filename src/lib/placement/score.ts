/**
 * تحديد المستوى من غير ذكاء اصطناعي: إجابات ولي الأمر + مهام الطفل (فهم واختيار صور) + العينة الصوتية
 * ← مستويات من 1 لـ 5، نقاط قوة واحتياجات، علامات خطر، وأقسام الفيديوهات اللي تناسبه.
 * القيم دي تقريبية للتوجيه داخل المنصة، مش تشخيص.
 */
import type { SpecializationSlug } from '@/types/models';

export type Answers = Record<string, string | string[]>;
export interface TaskResult {
  id: string;
  skill: 'comprehension' | 'function' | 'negation' | 'phonology';
  correct: boolean;
}
export interface VoiceResult {
  word: string;
  correct: boolean;
}

export interface PlacementScore {
  levels: Record<'speech_level' | 'comprehension_level' | 'communication_level' | 'pronunciation_level' | 'reading_level' | 'writing_level' | 'social_level', number>;
  strengths: string[];
  needs: string[];
  red_flags: string[];
  focus_categories: string[];
  specializations: SpecializationSlug[];
  summary: string;
}

const pick = (a: Answers, id: string) => (typeof a[id] === 'string' ? (a[id] as string) : '');
const clamp = (n: number) => Math.min(5, Math.max(1, Math.round(n)));

export function scorePlacement(input: { answers: Answers; tasks: TaskResult[]; voice: VoiceResult[]; ageYears: number; childName: string }): PlacementScore {
  const { answers, tasks, voice, ageYears, childName } = input;

  const wordsMap: Record<string, number> = { 'لسه مبيتكلمش': 1, 'أقل من 10 كلمات': 1, 'من 10 لـ 50 كلمة': 2, 'كلمات كتير بس مفردة': 2, 'جمل قصيرة (كلمتين-3)': 3, 'جمل كاملة': 4 };
  const clarityMap: Record<string, number> = { 'تقريباً لا': 1, 'أحياناً': 2, 'غالباً': 3, 'دايماً': 4 };
  const underMap: Record<string, number> = { 'نادراً': 1, 'أحياناً': 2, 'دايماً': 4, 'وبينفّذ طلبين ورا بعض': 5 };
  const socialMap: Record<string, number> = { 'بيبص في العين ويلعب عادي': 4, 'تواصله قليل': 2, 'بيفضّل يلعب لوحده': 2, 'مش بيرد لما نناديه باسمه': 1 };
  const readMap: Record<string, number> = { 'لسه مبدأش': 1, 'يعرف الحروف': 2, 'بيقرا كلمات بصعوبة': 2, 'بيخلط بين الحروف المتشابهة': 2, 'بيقرا كويس': 4 };

  const words = pick(answers, 'words');
  const speech = wordsMap[words] ?? 3;
  const letters = Array.isArray(answers.letters) ? (answers.letters as string[]).filter((x) => x !== 'مفيش مشكلة واضحة') : [];
  const voiceRatio = voice.length ? voice.filter((v) => v.correct).length / voice.length : null;
  let pron = clarityMap[pick(answers, 'clarity')] ?? 3;
  pron -= Math.min(2, Math.floor(letters.length / 3));
  if (voiceRatio !== null) pron = (pron + (1 + voiceRatio * 4)) / 2;

  const compTasks = tasks.filter((t) => t.skill !== 'phonology');
  const compRatio = compTasks.length ? compTasks.filter((t) => t.correct).length / compTasks.length : null;
  let comp = underMap[pick(answers, 'understanding')] ?? 3;
  if (compRatio !== null) comp = (comp + (1 + compRatio * 4)) / 2;

  const social = socialMap[pick(answers, 'social')] ?? 3;
  const attention = pick(answers, 'attention');
  const communication = (social + (attention === 'أقل من 5 دقايق' ? 2 : attention === '5-10 دقايق' ? 3 : 4)) / 2;
  const phono = tasks.filter((t) => t.skill === 'phonology');
  let reading = ageYears >= 5 ? readMap[pick(answers, 'reading')] ?? 2 : 1;
  if (phono.length && ageYears >= 5) reading = (reading + (phono.every((t) => t.correct) ? 4 : 2)) / 2;

  const levels = {
    speech_level: clamp(speech),
    comprehension_level: clamp(comp),
    communication_level: clamp(communication),
    pronunciation_level: clamp(pron),
    reading_level: clamp(reading),
    writing_level: clamp(reading),
    social_level: clamp(social),
  };

  const strengths: string[] = [];
  const needs: string[] = [];
  if (levels.comprehension_level >= 4) strengths.push('فهمه للكلام والطلبات كويس');
  else needs.push('فهم الكلمات والطلبات البسيطة');
  if (levels.speech_level >= 4) strengths.push('بيعبّر بجمل');
  else if (levels.speech_level <= 2) needs.push('زيادة عدد الكلمات وتكوين أول جمل');
  else needs.push('تطويل الجمل وتنويع الكلمات');
  if (letters.length || levels.pronunciation_level <= 3) needs.push(letters.length ? `نطق الحروف: ${letters.slice(0, 6).join('، ')}` : 'وضوح النطق');
  else strengths.push('نطقه واضح');
  if (levels.social_level >= 4) strengths.push('تواصله الاجتماعي كويس');
  else needs.push('التواصل البصري واللعب مع غيره');
  const fluency = pick(answers, 'fluency');
  if (fluency && fluency !== 'لا') needs.push('الطلاقة وتقليل التكرار في أول الكلام');
  if (ageYears >= 5 && levels.reading_level <= 2) needs.push('الوعي الصوتي ومهارات القراءة');
  if (attention === 'أقل من 5 دقايق') needs.push('مدة التركيز في النشاط');
  if (!strengths.length) strengths.push('بيتجاوب مع التدريب واللعب');

  const red_flags: string[] = [];
  const hearing = pick(answers, 'hearing');
  if (hearing === 'متعملش فحص' && levels.speech_level <= 3) red_flags.push('اعمل له فحص سمع: أي تأخر كلام لازم يبدأ بفحص السمع.');
  if (hearing === 'عنده التهابات أذن متكررة' || hearing === 'فيه ضعف سمع معروف') red_flags.push('متابعة السمع مع طبيب أنف وأذن مهمة جداً لتطور الكلام.');
  if (pick(answers, 'social') === 'مش بيرد لما نناديه باسمه') red_flags.push('عدم الرد على اسمه علامة تستاهل تقييم عند أخصائي نمو أو تخاطب.');
  if (ageYears >= 2 && (words === 'لسه مبيتكلمش' || words === 'أقل من 10 كلمات')) red_flags.push(`في سن ${childName} المفروض يكون عنده كلمات أكتر: يستاهل تقييم عند أخصائي تخاطب.`);
  if (fluency === 'كتير') red_flags.push('التهتهة المتكررة تستاهل تقييم عند أخصائي تخاطب لو مستمرة أكتر من 6 شهور.');

  const cats = new Set<string>();
  const specs = new Set<SpecializationSlug>();
  if (letters.length || levels.pronunciation_level <= 3) {
    cats.add(letters.some((l) => ['ر', 'س', 'ش', 'ص', 'ز'].includes(l)) ? 'cat-r-sound' : 'cat-tongue');
    specs.add('articulation');
  }
  if (levels.speech_level <= 2 || levels.comprehension_level <= 2) {
    cats.add('cat-early-words');
    specs.add('speech-language');
  }
  if (fluency && fluency !== 'لا') cats.add('cat-stuttering');
  if (ageYears >= 5 && levels.reading_level <= 2) {
    cats.add('cat-reading');
    specs.add('dyslexia-reading');
  }
  if (levels.social_level <= 2) {
    cats.add('cat-behavior');
    specs.add('social-communication');
  }
  if (attention === 'أقل من 5 دقايق') {
    cats.add('cat-behavior');
    specs.add('behavioral-emotional');
  }
  if (!specs.size) specs.add('speech-language');
  if (!cats.size) cats.add('cat-early-words');

  const summary = `${childName} عنده نقاط قوة في: ${strengths.slice(0, 2).join(' و')}. محتاج نركز معاه على: ${needs.slice(0, 3).join('، ') || 'تنمية مهاراته بالتدريج'}. الخطة دي مبدئية للتدريب في البيت، ومش بديل عن تقييم أخصائي${red_flags.length ? '، وفيه نقاط مهم تعرضها على متخصص.' : '.'}`;

  return { levels, strengths, needs, red_flags, focus_categories: [...cats], specializations: [...specs], summary };
}

/** أنشطة يومية جاهزة لكل احتياج (للخطة من غير ذكاء اصطناعي) */
export const DAILY_ACTIVITIES: Record<SpecializationSlug, string[]> = {
  'speech-language': ['اوصف اللي بتعملوه سوا بجمل قصيرة وسيب له فرصة يرد (10 دقايق)', 'اقروا كتاب صور واسأله: فين...؟ ده إيه؟', 'لما يقول كلمة، كررها وزوّد عليها كلمة (عربية ← عربية حمرا)'],
  articulation: ['تمرين الحرف المستهدف لوحده 10 مرات مع المراية', 'العب لعبة الكلمات اللي فيها الحرف (أول وآخر الكلمة)', 'لما يغلط، قول الكلمة صح ببطء من غير ما تقول «غلط»'],
  'dyslexia-reading': ['لعبة تقطيع الكلمة لأصوات (س-م-ك-ة)', 'اقرا كلمات مشكولة قصيرة سوا كل يوم', 'العب «إيه الكلمة اللي بتبدأ بصوت...؟»'],
  'social-communication': ['لعبة الدور: أنا مرة وانت مرة', 'لعب تخيلي قصير (مطبخ، دكتور) مع وصف المشاعر', 'تمرين التحية والوداع بالنظر في العين'],
  'behavioral-emotional': ['نشاط قصير 5 دقايق وكبّره تدريجياً', 'سمّي شعوره قبل ما تصحح سلوكه', 'امدح السلوك الكويس فوراً ومحدد'],
};
