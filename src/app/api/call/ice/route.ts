import { NextResponse } from 'next/server';
import { requireUser } from '@/lib/api/guard';

/**
 * خوادم الاتصال لمكالمة الفيديو.
 * - STUN مجاني من جوجل بيكفي لأغلب شبكات الواي فاي.
 * - TURN (metered.ca) بيخلي المكالمة تشتغل حتى على شبكات الموبايل الصعبة.
 *
 * أسهل طريقة: METERED_APP_NAME + METERED_API_KEY → بنجيب بيانات مؤقتة من metered تلقائياً.
 * أو يدوي: TURN_URLS + TURN_USERNAME + TURN_CREDENTIAL.
 */
export async function GET() {
  const ctx = await requireUser();
  if (ctx instanceof NextResponse) return ctx;
  const servers: RTCIceServer[] = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }];

  const app = (process.env.METERED_APP_NAME || '').trim().replace(/^https?:\/\//, '').replace(/\.metered\.live.*$/, '');
  const key = (process.env.METERED_API_KEY || '').trim();
  if (app && key) {
    try {
      const res = await fetch(`https://${app}.metered.live/api/v1/turn/credentials?apiKey=${encodeURIComponent(key)}`, { cache: 'no-store' });
      if (res.ok) {
        const list = (await res.json()) as RTCIceServer[];
        if (Array.isArray(list) && list.length) return NextResponse.json({ iceServers: [...servers, ...list] });
      } else {
        console.error('metered TURN error', res.status);
      }
    } catch (err) {
      console.error('metered TURN fetch failed', err instanceof Error ? err.message : err);
    }
  }

  const turn = (process.env.TURN_URLS || '').split(',').map((s) => s.trim()).filter(Boolean);
  if (turn.length && process.env.TURN_USERNAME && process.env.TURN_CREDENTIAL) {
    servers.push({ urls: turn, username: process.env.TURN_USERNAME, credential: process.env.TURN_CREDENTIAL });
  }
  return NextResponse.json({ iceServers: servers });
}
