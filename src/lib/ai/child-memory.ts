import type { AuthedContext } from '@/lib/api/guard';

/** آخر 3 ذكريات لسارة عن الطفل، عشان تبدأ المكالمة الجاية منها بطبيعية */
export async function memoryBlock(ctx: AuthedContext, childId: string | undefined, name: string): Promise<string> {
  if (!childId) return '';
  const { data } = await ctx.supabase.from('child_memories').select('summary, worked_on, struggles, next_time, created_at').eq('child_id', childId).order('created_at', { ascending: false }).limit(3);
  const rows = (data as Array<{ summary: string; worked_on: string[]; struggles: string[]; next_time: string | null; created_at: string }>) || [];
  if (!rows.length) return '';
  const ago = (d: string) => {
    const days = Math.floor((Date.now() - new Date(d).getTime()) / 86_400_000);
    return days <= 0 ? 'النهارده' : days === 1 ? 'امبارح' : `من ${days} أيام`;
  };
  const lines = rows.map((r) => `- (${ago(r.created_at)}) ${r.summary}${r.struggles?.length ? ` | كان صعب عليه: ${r.struggles.join('، ')}` : ''}${r.next_time ? ` | المرة الجاية: ${r.next_time}` : ''}`);
  return `

ذاكرتك عن ${name} من المكالمات اللي فاتت (إنتي اللي كنتي معاه):
${lines.join('\n')}
- ابدئي المكالمة بإنك تفتكري حاجة واحدة منها بطبيعية ودفء (مثال: «فاكر امبارح قولنا صاروخ؟ يلا نشوف بقيت بطل فيها!»)، وكمّلي على اللي كان صعب عليه بالتدريج.
- ماتقريش الذاكرة دي للطفل كأنها تقرير، ولو مش متأكدة من حاجة ماتقولهاش.`;
}
