import { createClient, type SupabaseClient } from '@supabase/supabase-js';

/**
 * Service-role client — يتجاوز RLS. يُستخدم في السيرفر فقط (API routes)
 * لقراءة مفاتيح الـ AI من جدول ai_secrets. ممنوع استيراده من أي ملف 'use client'.
 */
export function createAdminClient(): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey || serviceKey.includes('your-service-role')) return null;
  return createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
