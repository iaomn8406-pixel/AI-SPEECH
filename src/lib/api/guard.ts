import { NextResponse } from 'next/server';
import type { SupabaseClient, User } from '@supabase/supabase-js';
import { createServerSupabaseClient } from '@/lib/supabase/server';

export type AppRole = 'parent' | 'specialist' | 'admin';

export interface AuthedContext {
  supabase: SupabaseClient;
  user: User;
  profile: { id: string; role: AppRole; full_name: string; is_suspended: boolean };
}

/** يتحقق من تسجيل الدخول (والدور لو مطلوب). يرجّع NextResponse جاهز في حالة الرفض. */
export async function requireUser(roles?: AppRole[]): Promise<AuthedContext | NextResponse> {
  const supabase = await createServerSupabaseClient();
  if (!supabase) {
    return NextResponse.json({ error: 'قاعدة البيانات غير مهيأة بعد (Supabase).' }, { status: 503 });
  }
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: 'يجب تسجيل الدخول أولاً.' }, { status: 401 });
  }
  const { data: profile } = await supabase
    .from('profiles')
    .select('id, role, full_name, is_suspended')
    .eq('id', user.id)
    .maybeSingle();
  if (!profile || profile.is_suspended) {
    return NextResponse.json({ error: 'الحساب موقوف أو غير موجود.' }, { status: 403 });
  }
  if (roles && !roles.includes(profile.role as AppRole)) {
    return NextResponse.json({ error: 'غير مصرح لك بهذا الإجراء.' }, { status: 403 });
  }
  return { supabase, user, profile: profile as AuthedContext['profile'] };
}

/** يتحقق من صلاحية الميزة في باقة المستخدم ومن الحد المسموح خلال الفترة. */
export async function checkFeature(
  ctx: AuthedContext,
  featureKey: string,
  period: 'day' | 'week' | 'month' = 'day'
): Promise<NextResponse | null> {
  const { data } = await ctx.supabase.rpc('my_entitlements');
  const ent = (data as Array<{ feature_key: string; allowed: boolean; limit_value: number | null }> | null)?.find(
    (e) => e.feature_key === featureKey
  );
  if (!ent || !ent.allowed) {
    return NextResponse.json(
      { error: 'هذه الميزة غير متاحة في باقتك الحالية.', code: 'feature_locked', feature: featureKey },
      { status: 402 }
    );
  }
  if (ent.limit_value !== null && ent.limit_value !== undefined) {
    const since = new Date();
    if (period === 'day') since.setHours(0, 0, 0, 0);
    if (period === 'week') since.setDate(since.getDate() - 7);
    if (period === 'month') {
      since.setDate(1);
      since.setHours(0, 0, 0, 0);
    }
    const { count } = await ctx.supabase
      .from('usage_logs')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', ctx.user.id)
      .eq('task_type', featureKey)
      .gte('created_at', since.toISOString());
    if ((count ?? 0) >= ent.limit_value) {
      return NextResponse.json(
        { error: `وصلت للحد المسموح في باقتك (${ent.limit_value}). قم بالترقية للاستمرار.`, code: 'limit_reached', feature: featureKey },
        { status: 429 }
      );
    }
  }
  return null;
}

export async function logUsage(
  ctx: AuthedContext,
  taskType: string,
  info: { provider?: string; model?: string; tokens?: number; childId?: string | null } = {}
) {
  await ctx.supabase.from('usage_logs').insert({
    user_id: ctx.user.id,
    task_type: taskType,
    provider: info.provider || '',
    model: info.model || '',
    tokens_used: info.tokens || 0,
    child_id: info.childId || null,
  });
}

/** هل الميزة متاحة في الباقة (بدون حساب الحد) */
export async function featureAllowed(ctx: AuthedContext, featureKey: string): Promise<boolean> {
  if (ctx.profile.role === 'admin') return true;
  const { data } = await ctx.supabase.rpc('my_entitlements');
  return Boolean((data as Array<{ feature_key: string; allowed: boolean }> | null)?.find((e) => e.feature_key === featureKey)?.allowed);
}

/** حد يومي بسيط لحماية الرصيد من الإساءة */
export async function dailyCap(ctx: AuthedContext, taskType: string, cap: number): Promise<NextResponse | null> {
  if (ctx.profile.role === 'admin') return null;
  const since = new Date();
  since.setHours(0, 0, 0, 0);
  const { count } = await ctx.supabase
    .from('usage_logs')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', ctx.user.id)
    .eq('task_type', taskType)
    .gte('created_at', since.toISOString());
  if ((count ?? 0) >= cap) {
    return NextResponse.json({ error: 'وصلت للحد اليومي، جرّب بكرة.', code: 'limit_reached' }, { status: 429 });
  }
  return null;
}

/** يقرأ ملف صوت WAV مبعوت base64 (حد أقصى ~3 ميجا) */
export function decodeAudio(b64: unknown): Buffer | null {
  if (typeof b64 !== 'string' || b64.length < 100 || b64.length > 4_000_000) return null;
  try {
    return Buffer.from(b64.replace(/^data:[^,]+,/, ''), 'base64');
  } catch {
    return null;
  }
}
