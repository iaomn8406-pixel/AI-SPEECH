import { NextRequest, NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { createServerSupabaseClient } from '@/lib/supabase/server';

const BOT = /bot|crawl|spider|slurp|preview|facebookexternalhit|whatsapp|telegram|headless|lighthouse/i;

/** مصدر الزيارة من utm_source أو الموقع اللي جه منه */
function sourceOf(utm: string, refHost: string): string {
  if (utm) return utm.toLowerCase().slice(0, 60);
  if (!refHost) return 'direct';
  const h = refHost.replace(/^www\./, '').replace(/^m\./, '').replace(/^l\./, '').replace(/^lm\./, '');
  if (/google\./.test(h)) return 'google';
  if (/(facebook|fb)\.com$|fb\.me$/.test(h)) return 'facebook';
  if (/instagram\.com$/.test(h)) return 'instagram';
  if (/(t\.co|twitter\.com|x\.com)$/.test(h)) return 'x / twitter';
  if (/(whatsapp\.com|wa\.me)$/.test(h)) return 'whatsapp';
  if (/tiktok\.com$/.test(h)) return 'tiktok';
  if (/(youtube\.com|youtu\.be)$/.test(h)) return 'youtube';
  if (/bing\.com$/.test(h)) return 'bing';
  if (/linkedin\.com$|lnkd\.in$/.test(h)) return 'linkedin';
  if (/snapchat\.com$/.test(h)) return 'snapchat';
  return h.slice(0, 60);
}

function deviceOf(ua: string): 'mobile' | 'tablet' | 'desktop' {
  if (/ipad|tablet|(android(?!.*mobile))/i.test(ua)) return 'tablet';
  if (/mobi|iphone|android/i.test(ua)) return 'mobile';
  return 'desktop';
}
function browserOf(ua: string) {
  if (/edg\//i.test(ua)) return 'Edge';
  if (/samsungbrowser/i.test(ua)) return 'Samsung';
  if (/opr\//i.test(ua)) return 'Opera';
  if (/chrome|crios/i.test(ua)) return 'Chrome';
  if (/firefox|fxios/i.test(ua)) return 'Firefox';
  if (/safari/i.test(ua)) return 'Safari';
  return 'Other';
}
function osOf(ua: string) {
  if (/iphone|ipad|ios/i.test(ua)) return 'iOS';
  if (/android/i.test(ua)) return 'Android';
  if (/windows/i.test(ua)) return 'Windows';
  if (/mac os/i.test(ua)) return 'macOS';
  if (/linux/i.test(ua)) return 'Linux';
  return 'Other';
}
const clean = (v: unknown, n: number) => (typeof v === 'string' ? v.trim().slice(0, n) : '');

/** تسجيل زيارة صفحة (من غير أي بيانات شخصية، الزائر برقم عشوائي) */
export async function POST(req: NextRequest) {
  const ua = req.headers.get('user-agent') || '';
  if (BOT.test(ua)) return new NextResponse(null, { status: 204 });
  const b = await req.json().catch(() => ({}));
  const visitor = clean(b.visitor_id, 64);
  const path = clean(b.path, 300);
  if (visitor.length < 8 || !path.startsWith('/') || path.startsWith('/admin') || path.startsWith('/api')) return new NextResponse(null, { status: 204 });

  const admin = createAdminClient();
  if (!admin) return new NextResponse(null, { status: 204 });

  // لو مسجل دخول بنربط الزيارة بحسابه (التحقق من التوكن نفسه، مش مجرد كوكي)
  let userId: string | null = null;
  try {
    const sb = await createServerSupabaseClient();
    const { data } = (await sb?.auth.getClaims()) || { data: null };
    const sub = data?.claims?.sub;
    if (typeof sub === 'string') userId = sub;
  } catch {
    /* زائر */
  }

  let refHost = '';
  try {
    const r = clean(b.referrer, 500);
    if (r) {
      const u = new URL(r);
      const self = req.headers.get('host') || '';
      refHost = u.host === self ? '' : u.host.toLowerCase();
    }
  } catch {
    /* رابط مش صالح */
  }

  await admin.from('page_views').insert({
    visitor_id: visitor,
    session_id: clean(b.session_id, 64) || null,
    user_id: userId,
    path,
    source: sourceOf(clean(b.utm_source, 60), refHost),
    medium: clean(b.utm_medium, 60) || null,
    campaign: clean(b.utm_campaign, 120) || null,
    referrer_host: refHost || null,
    device: deviceOf(ua),
    browser: browserOf(ua),
    os: osOf(ua),
    country: (req.headers.get('x-vercel-ip-country') || '').slice(0, 8) || null,
  });
  return new NextResponse(null, { status: 204 });
}
