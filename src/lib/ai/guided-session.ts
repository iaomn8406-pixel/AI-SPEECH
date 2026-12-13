/** جلسة منظمة مع سارة على خطة الطفل (الكلمات جاية من مهمة اليوم / الحروف المستهدفة) */
export interface GuidedAgenda {
  words: Array<{ word: string; sound: string }>;
  minutes: number;
}

export function parseAgenda(v: unknown): GuidedAgenda | null {
  if (!v || typeof v !== 'object') return null;
  const o = v as { words?: unknown; minutes?: unknown };
  const words = (Array.isArray(o.words) ? o.words : [])
    .slice(0, 12)
    .map((w) => ({ word: String((w as { word?: unknown })?.word || '').trim().slice(0, 40), sound: String((w as { sound?: unknown })?.sound || '').trim().slice(0, 2) }))
    .filter((w) => w.word);
  if (!words.length) return null;
  return { words, minutes: Math.min(25, Math.max(3, Math.round(Number(o.minutes) || 10))) };
}

export function guidedInstructions(a: GuidedAgenda, name: string, tools: boolean): string {
  const list = a.words.map((w, i) => `${i + 1}. ${w.word}${w.sound ? ` (حرف ${w.sound})` : ''}`).join('\n');
  const call = (t: string) => (tools ? `استدعي الأداة ${t}` : `حطي ${t} في الرد`);
  return `

ده مش كلام مفتوح: ده «جلسة منظمة» مع ${name} مدتها حوالي ${a.minutes} دقايق، وإنتي اللي بتقودي الخطة دي بالترتيب:
1) تحية دافية باسمه + سؤال تسخين صغير (نص دقيقة).
2) تدريب الكلمات دي واحدة واحدة:
${list}
   - لكل كلمة: اعرضي صورتها (show_image) واسأليه «ده إيه؟» أو قوليها واطلبي يكررها.
   - اسمعي نطقه كويس، وبعد ما يحاول ${call('word_result')} بالكلمة و correct=true لو نطق الحرف المستهدف صح، أو false لو لأ.
   - لو غلط: صححي بلطف، ولو غلط تاني اعرضي المراية (show_mouth) للحرف وجربوا مرة كمان، وبعدها كمّلي للكلمة اللي بعدها حتى لو لسه مش مظبوطة (ماتعلقيش على كلمة واحدة).
   - word_result مرة واحدة بس لكل كلمة (آخر محاولة).
3) لعبة صغيرة في الآخر (مثلاً: «قولي كلمة تانية فيها نفس الحرف») لو فيه وقت.
4) الختام: امدحيه وقوليله قال كام كلمة صح، وودّعيه، وبعدها ${call('session_complete')}.
- خلي الإيقاع سريع ومرح، وماتطوليش في الشرح.`;
}

export const GUIDED_TOOLS = [
  {
    name: 'word_result',
    description: 'Record the result of practicing one planned word in the guided session (call once per word, after the last attempt).',
    parameters: {
      type: 'object',
      properties: {
        word: { type: 'string', description: 'The Arabic practice word exactly as in the plan' },
        correct: { type: 'boolean', description: 'true if the child pronounced the target sound correctly' },
      },
      required: ['word', 'correct'],
    },
  },
  { name: 'session_complete', description: 'Call once after saying goodbye at the end of the guided session.', parameters: { type: 'object', properties: {} } },
];
