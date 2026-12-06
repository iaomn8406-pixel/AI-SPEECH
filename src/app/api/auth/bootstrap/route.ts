import { NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { promoteIfAdminEmail } from '@/lib/auth/bootstrap';

/** بيتنادى بعد تسجيل الدخول: لو الإيميل في ADMIN_EMAILS يتحول أدمن */
export async function POST() {
  const sb = await createServerSupabaseClient();
  if (!sb) return NextResponse.json({ promoted: false });
  const {
    data: { user },
  } = await sb.auth.getUser();
  return NextResponse.json({ promoted: await promoteIfAdminEmail(user) });
}
