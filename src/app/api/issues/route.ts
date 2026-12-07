import { NextRequest, NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { createServerSupabaseClient } from '@/lib/supabase/server';

/**
 * استقبال المشاكل من عند العملاء (أخطاء تلقائية أو بلاغ يدوي).
 * الكتابة بالـ service role بس، والقراية للأدمن بس (RLS) — العميل مايقدرش يقرا أي مشكلة.
 */
const hits = new Map<string, { n: number; t: number }>();
function limited(key: string) {
  const now = Date.now();
  const h = hits.get(key);
  if (!h || now - h.t > 60_000) {
    hits.set(key, { n: 1, t: now });
    if (hits.size > 5000) hits.clear();
    return false;
  }
  h.n += 1;
  return h.n > 20; // أقصى 20 بلاغ في الدقيقة من نفس الجهاز
}

const clean = (v: unknown, n: number) => (typeof v === 'string' ? v.trim().slice(0, n) : '');

function deviceOf(ua: string) {
  if (/ipad|tablet|(android(?!.*mobile))/i.test(ua)) return 'تابلت';
  if (/mobi|iphone|android/i.test(ua)) return 'موبايل';
  return 'كمبيوتر';
}
function browserOf(ua: string) {
  const m = ua.match(/(Edg|SamsungBrowser|OPR|CriOS|Chrome|FxiOS|Firefox)\/(\d+)/);
  const safari = !m && /safari/i.test(ua) ? ua.match(/Version\/(\d+)/) : null;
  const name = m ? `${m[1]} ${m[2]}` : safari ? `Safari ${safari[1]}` : 'متصفح';
  const os = /iphone|ipad/i.test(ua) ? 'iOS' : /android/i.test(ua) ? 'Android' : /windows/i.test(ua) ? 'Windows' : /mac os/i.test(ua) ? 'macOS' : /linux/i.test(ua) ? 'Linux' : '';
  return os ? `${name} • ${os}` : name;
}

export async function POST(req: NextRequest) {
  const raw = await req.text().catch(() => '');
  if (!raw || raw.length > 40_000) return new NextResponse(null, { status: 204 });
  let b: Record<string, unknown>;
  try {
    b = JSON.parse(raw);
  } catch {
    return new NextResponse(null, { status: 204 });
  }

  const ip = (req.headers.get('x-forwarded-for') || '').split(',')[0].trim() || 'local';
  if (limited(ip)) return new NextResponse(null, { status: 204 });

  const kind = ['error', 'api', 'report'].includes(b.kind as string) ? (b.kind as string) : 'error';
  const title = clean(b.title, 300);
  if (!title) return new NextResponse(null, { status: 204 });
  const page = clean(b.page, 300) || null;
  const ua = req.headers.get('user-agent') || '';

  const admin = createAdminClient();
  if (!admin) return new NextResponse(null, { status: 204 });

  let userId: string | null = null;
  try {
    const sb = await createServerSupabaseClient();
    const { data } = (await sb?.auth.getClaims()) || { data: null };
    const sub = data?.claims?.sub;
    if (typeof sub === 'string') userId = sub;
  } catch {
    /* زائر */
  }

  const details = {
    ...(typeof b.details === 'object' && b.details ? (b.details as Record<string, unknown>) : {}),
    device: deviceOf(ua),
    browser: browserOf(ua),
    user_agent: ua.slice(0, 300),
    country: req.headers.get('x-vercel-ip-country') || null,
    app_version: process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) || null,
  };
  const pathOnly = (page || '').split('?')[0].replace(/[0-9a-f]{8}-[0-9a-f-]{27,}/gi, ':id');
  const fingerprint = `${kind}|${title.slice(0, 120)}|${pathOnly}`.slice(0, 200);

  // نفس المشكلة لسه مفتوحة؟ نزوّد العداد بدل ما نكررها (البلاغات اليدوية كل واحد لوحده)
  if (kind !== 'report') {
    const { data: open } = await admin
      .from('issues')
      .select('id, occurrences, details')
      .eq('fingerprint', fingerprint)
      .in('status', ['new', 'investigating'])
      .order('last_seen_at', { ascending: false })
      .limit(1)
      .maybeSingle();
    if (open) {
      const prev = (open.details as Record<string, unknown>) || {};
      const users = new Set<string>(Array.isArray(prev.affected_users) ? (prev.affected_users as string[]) : []);
      if (userId) users.add(userId);
      await admin
        .from('issues')
        .update({
          occurrences: (open.occurrences || 1) + 1,
          last_seen_at: new Date().toISOString(),
          details: { ...details, affected_users: [...users].slice(0, 50) },
          ...(userId ? { user_id: userId } : {}),
        })
        .eq('id', open.id);
      return new NextResponse(null, { status: 204 });
    }
  }

  await admin.from('issues').insert({
    user_id: userId,
    kind,
    title,
    message: clean(b.message, 4000) || null,
    details: { ...details, affected_users: userId ? [userId] : [] },
    page,
    fingerprint,
  });
  return new NextResponse(null, { status: 204 });
}
