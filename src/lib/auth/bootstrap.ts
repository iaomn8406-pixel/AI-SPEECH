import type { User } from '@supabase/supabase-js';
import { createAdminClient } from '@/lib/supabase/admin';

/**
 * أي إيميل مكتوب في متغير ADMIN_EMAILS بيتحول أدمن تلقائياً أول ما يسجل دخول
 * (من غير ما تحتاج تشغّل SQL). الإيميلات مفصولة بفاصلة.
 */
export function adminEmails(): string[] {
  return (process.env.ADMIN_EMAILS || '')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter((e) => e.includes('@'));
}

export async function promoteIfAdminEmail(user: User | null): Promise<boolean> {
  if (!user?.email) return false;
  if (!adminEmails().includes(user.email.toLowerCase())) return false;
  // لازم يكون الإيميل متأكد عشان محدش يسجل بإيميلك ويبقى أدمن
  if (!user.email_confirmed_at && !user.confirmed_at) return false;
  const admin = createAdminClient();
  if (!admin) return false;
  const { data } = await admin.from('profiles').select('role').eq('id', user.id).maybeSingle();
  if (data?.role === 'admin') return false;
  const { error } = await admin.from('profiles').update({ role: 'admin', is_suspended: false }).eq('id', user.id);
  return !error;
}
