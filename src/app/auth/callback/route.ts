import { NextResponse, type NextRequest } from 'next/server';
import type { EmailOtpType } from '@supabase/supabase-js';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { promoteIfAdminEmail } from '@/lib/auth/bootstrap';

/** رابط تأكيد البريد / استعادة كلمة المرور بيرجع هنا */
export async function GET(request: NextRequest) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get('code');
  const tokenHash = searchParams.get('token_hash');
  const type = searchParams.get('type') as EmailOtpType | null;
  const rawNext = searchParams.get('next') || '/';
  const next = rawNext.startsWith('/') && !rawNext.startsWith('//') ? rawNext : '/';

  const supabase = await createServerSupabaseClient();
  if (!supabase) return NextResponse.redirect(`${origin}/login`);

  let ok = false;
  if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    ok = !error;
  } else if (tokenHash && type) {
    const { error } = await supabase.auth.verifyOtp({ type, token_hash: tokenHash });
    ok = !error;
  }

  if (!ok) return NextResponse.redirect(`${origin}/login?error=link_expired`);
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (await promoteIfAdminEmail(user)) return NextResponse.redirect(`${origin}/admin`);
  const target = type === 'recovery' ? '/reset-password' : next;
  return NextResponse.redirect(`${origin}${target}`);
}
