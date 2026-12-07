import { NextResponse, type NextRequest } from 'next/server';
import { createServerClient } from '@supabase/ssr';

// الصفحات اللي محتاجة تسجيل دخول، والدور المطلوب لكل منها
const PROTECTED: Array<{ prefix: string; roles?: Array<'parent' | 'specialist' | 'admin'> }> = [
  { prefix: '/admin', roles: ['admin'] },
  { prefix: '/specialist', roles: ['specialist', 'admin'] },
  { prefix: '/parent', roles: ['parent', 'admin'] },
  { prefix: '/sessions' },
  { prefix: '/videos' },
  { prefix: '/account' },
  { prefix: '/homework' },
  { prefix: '/bookings' },
  { prefix: '/call' },
  { prefix: '/messages' },
];

export async function proxy(request: NextRequest) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  // لو Supabase مش متظبط، الواجهة نفسها هتعرض رسالة الإعداد
  if (!url || !anonKey || url.includes('your-project-id')) return NextResponse.next();

  // الصفحات العامة (الرئيسية، الأخصائيين، الباقات...) مالهاش أي فحص، فمش محتاجين نستنى Supabase فيها.
  // تجديد الجلسة بيحصل من المتصفح نفسه، والصفحات المحمية تحت لسه بتتحقق بالكامل.
  const publicPath = request.nextUrl.pathname;
  if (!PROTECTED.some((r) => publicPath === r.prefix || publicPath.startsWith(r.prefix + '/'))) return NextResponse.next();

  let response = NextResponse.next({ request });
  const supabase = createServerClient(url, anonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
      },
    },
  });

  // getClaims() بيتحقق من توقيع التوكن (مش مجرد قراءة كوكي): محلياً لو المشروع على مفاتيح التوقيع الجديدة
  // (أسرع بكتير من getUser)، ولو المشروع على المفتاح القديم بيرجع يسأل سيرفر Supabase زي getUser بالظبط.
  const { data: claimsData } = await supabase.auth.getClaims();
  const userId = typeof claimsData?.claims?.sub === 'string' ? claimsData.claims.sub : null;
  const user = userId ? { id: userId } : null;

  const path = request.nextUrl.pathname;
  const rule = PROTECTED.find((r) => path === r.prefix || path.startsWith(r.prefix + '/'));
  if (!rule) return response;

  // لوحة الإدارة: أي حد مش أدمن يشوف "الصفحة غير موجودة" — من غير أي تلميح إن في لوحة
  const isAdminArea = rule.prefix === '/admin';
  const notFound = () => NextResponse.rewrite(new URL('/__not-found', request.url), { status: 404 });

  if (!user) {
    if (isAdminArea) return notFound();
    const login = request.nextUrl.clone();
    login.pathname = '/login';
    login.search = `?next=${encodeURIComponent(path + request.nextUrl.search)}`;
    return NextResponse.redirect(login);
  }

  if (rule.roles) {
    const { data: profile } = await supabase
      .from('profiles')
      .select('role, is_suspended')
      .eq('id', user.id)
      .maybeSingle();
    const role = profile?.role as 'parent' | 'specialist' | 'admin' | undefined;
    if (!role || profile?.is_suspended || !rule.roles.includes(role)) {
      if (isAdminArea) return notFound();
      const home = request.nextUrl.clone();
      home.pathname = role === 'specialist' ? '/specialist' : role === 'admin' ? '/admin' : role === 'parent' ? '/parent' : '/login';
      home.search = '';
      if (home.pathname === path) home.pathname = '/';
      return NextResponse.redirect(home);
    }
  }

  return response;
}

export const config = {
  // الـ API مش في قايمة الصفحات المحمية فوق، وكل route فيها بيتحقق من المستخدم بنفسه (requireUser)،
  // فمرورها على الـ proxy كان بيضيف طلب شبكة من غير أي فحص. وملفات الأفاتار والفيديو مش محتاجاه.
  matcher: ['/((?!_next/static|_next/image|favicon|icon|images|avatar|api/|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|mp4|json)$).*)'],
};
