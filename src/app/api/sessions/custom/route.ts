import { NextRequest, NextResponse } from 'next/server';
import { checkFeature, logUsage, requireUser } from '@/lib/api/guard';
import { normalizeSession } from '@/lib/ai/session-normalize';
import type { SessionAudience, SpecializationSlug } from '@/types/models';

const SLUGS: SpecializationSlug[] = ['speech-language', 'articulation', 'dyslexia-reading', 'social-communication', 'behavioral-emotional'];
const ALLOWED: Record<string, SessionAudience[]> = {
  admin: ['students', 'specialists'],
  specialist: ['my_students', 'followers', 'subscribers'],
  parent: [],
};

/** حفظ أو تعديل جلسة معمولة بالـ AI مع تصنيفها وجمهورها (RLS في القاعدة بيتأكد تاني) */
export async function POST(req: NextRequest) {
  const ctx = await requireUser(['admin', 'specialist']);
  if (ctx instanceof NextResponse) return ctx;
  const b = await req.json().catch(() => ({}));
  const raw = b.session as Record<string, unknown> | undefined;
  if (!raw || typeof raw.id !== 'string' || !Array.isArray(raw.activities) || raw.activities.length === 0) {
    return NextResponse.json({ error: 'الجلسة ناقصة' }, { status: 400 });
  }
  const id = String(raw.id).slice(0, 80);
  if (!/^custom-[\w-]+$/.test(id)) return NextResponse.json({ error: 'معرّف غير صالح' }, { status: 400 });

  const allowed = ALLOWED[ctx.profile.role] || [];
  const audience = (Array.isArray(b.audience) ? b.audience : []).filter((a: unknown): a is SessionAudience => allowed.includes(a as SessionAudience));
  const slug: SpecializationSlug = SLUGS.includes(b.category) ? b.category : SLUGS.includes(raw.specialization_slug as SpecializationSlug) ? (raw.specialization_slug as SpecializationSlug) : 'speech-language';

  const { data: existing } = await ctx.supabase.from('custom_sessions').select('id, created_by').eq('id', id).maybeSingle();
  if (existing && existing.created_by !== ctx.user.id && ctx.profile.role !== 'admin') {
    return NextResponse.json({ error: 'الجلسة دي مش بتاعتك' }, { status: 403 });
  }
  // الحد الشهري للأخصائي بيتحسب على الجلسات الجديدة بس، مش التعديلات
  if (!existing && ctx.profile.role === 'specialist') {
    const blocked = await checkFeature(ctx, 'spec_session_builder', 'month');
    if (blocked) return blocked;
  }

  const session = { ...normalizeSession({ ...raw, specialization_slug: slug }, id), specialization_slug: slug, is_published: true, is_generated: true };
  const row = { data: session, audience, category: slug, is_public: false, updated_at: new Date().toISOString() };
  const { error } = existing
    ? await ctx.supabase.from('custom_sessions').update(row).eq('id', id)
    : await ctx.supabase.from('custom_sessions').insert({ id, ...row, created_by: ctx.user.id });
  if (error) {
    return NextResponse.json({ error: error.message.includes('row-level security') ? 'مش مسموح تنشر الجلسة للجمهور ده' : error.message }, { status: 400 });
  }
  if (!existing && ctx.profile.role === 'specialist') await logUsage(ctx, 'spec_session_builder');
  return NextResponse.json({ session: { ...session, audience, owner_id: existing?.created_by || ctx.user.id, is_shared: audience.length > 0 } });
}
