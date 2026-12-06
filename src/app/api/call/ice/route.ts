import { NextResponse } from 'next/server';
import { requireUser } from '@/lib/api/guard';

/**
 * خوادم الاتصال لمكالمة الفيديو. STUN مجاني بيكفي لأغلب الشبكات،
 * ولو حطيت TURN (مثلاً من metered.ca) المكالمة هتشتغل حتى على شبكات الموبايل الصعبة.
 */
export async function GET() {
  const ctx = await requireUser();
  if (ctx instanceof NextResponse) return ctx;
  const servers: RTCIceServer[] = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }];
  const turn = (process.env.TURN_URLS || '').split(',').map((s) => s.trim()).filter(Boolean);
  if (turn.length && process.env.TURN_USERNAME && process.env.TURN_CREDENTIAL) {
    servers.push({ urls: turn, username: process.env.TURN_USERNAME, credential: process.env.TURN_CREDENTIAL });
  }
  return NextResponse.json({ iceServers: servers });
}
