'use client';

import React, { Suspense, useEffect, useRef, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { Mic, MicOff, Video, VideoOff, PhoneOff, Loader2, UserRound, RefreshCw } from 'lucide-react';
import { AppStore } from '@/lib/store/app-store';
import { getMyBookings } from '@/lib/market';
import type { Booking } from '@/types/models';
import SessionNoteRecorder from '@/components/specialist/SessionNoteRecorder';

type Status = 'loading' | 'waiting' | 'connecting' | 'connected' | 'ended' | 'error';

/**
 * غرفة جلسة الفيديو بين الأخصائي وولي الأمر:
 * WebRTC مباشر بين الطرفين، والتعارف بيتم عن طريق Supabase Realtime على قناة سرية خاصة بالحجز.
 */
function CallRoom() {
  const params = useParams();
  const id = String(params?.id || '');
  const [booking, setBooking] = useState<Booking | null>(null);
  const [status, setStatus] = useState<Status>('loading');
  const [error, setError] = useState('');
  const [micOn, setMicOn] = useState(true);
  const [camOn, setCamOn] = useState(true);
  const [elapsed, setElapsed] = useState(0);
  const localRef = useRef<HTMLVideoElement>(null);
  const remoteRef = useRef<HTMLVideoElement>(null);
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chRef = useRef<RealtimeChannel | null>(null);
  const me = AppStore.getProfile();

  useEffect(() => {
    let cancelled = false;
    const start = async () => {
      const list = await getMyBookings();
      const b = list.find((x) => x.id === id) || null;
      if (cancelled) return;
      setBooking(b);
      if (!b) return setStatus('error'), setError('الحجز غير موجود');
      if (b.status !== 'confirmed') return setStatus('error'), setError('الجلسة دي مش مؤكدة.');

      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 1280 } }, audio: { echoCancellation: true, noiseSuppression: true } });
      } catch {
        try {
          stream = await navigator.mediaDevices.getUserMedia({ audio: true });
          setCamOn(false);
        } catch {
          setStatus('error');
          setError('اسمح للمتصفح بالكاميرا والمايك من علامة القفل جنب العنوان، وبعدين اعمل تحديث.');
          return;
        }
      }
      if (cancelled) return stream.getTracks().forEach((t) => t.stop());
      streamRef.current = stream;
      if (localRef.current) localRef.current.srcObject = stream;

      const { iceServers } = await fetch('/api/call/ice').then((r) => r.json()).catch(() => ({ iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] }));
      const sb = AppStore.supabase!;
      const myId = me!.id;
      let pc: RTCPeerConnection | null = null;

      const newPc = () => {
        pc?.close();
        pc = new RTCPeerConnection({ iceServers });
        pcRef.current = pc;
        stream.getTracks().forEach((t) => pc!.addTrack(t, stream));
        pc.ontrack = (e) => {
          if (remoteRef.current) remoteRef.current.srcObject = e.streams[0];
          setStatus('connected');
        };
        pc.onicecandidate = (e) => e.candidate && ch.send({ type: 'broadcast', event: 'signal', payload: { from: myId, kind: 'ice', data: e.candidate.toJSON() } });
        pc.onconnectionstatechange = () => {
          if (pc?.connectionState === 'failed') setStatus('error'), setError('الاتصال فشل — جرّب "إعادة الاتصال". لو بيتكرر، شبكة الموبايل ممكن تحتاج خادم TURN.');
          if (pc?.connectionState === 'disconnected') setStatus('waiting');
        };
        return pc;
      };

      const ch = sb.channel(`call-${b.id}-${b.room_key}`, { config: { broadcast: { self: false } } });
      chRef.current = ch;
      ch.on('broadcast', { event: 'signal' }, async ({ payload }) => {
        if (!payload || payload.from === myId) return;
        try {
          if (payload.kind === 'hello') {
            // الطرف الأصغر في الـ id هو اللي بيبدأ العرض — عشان العرضين ميتقابلوش
            if (!payload.reply) ch.send({ type: 'broadcast', event: 'signal', payload: { from: myId, kind: 'hello', reply: true } });
            if (myId < payload.from) {
              setStatus('connecting');
              const p = newPc();
              const offer = await p.createOffer();
              await p.setLocalDescription(offer);
              ch.send({ type: 'broadcast', event: 'signal', payload: { from: myId, kind: 'offer', data: offer } });
            }
          } else if (payload.kind === 'offer') {
            setStatus('connecting');
            const p = newPc();
            await p.setRemoteDescription(payload.data);
            const answer = await p.createAnswer();
            await p.setLocalDescription(answer);
            ch.send({ type: 'broadcast', event: 'signal', payload: { from: myId, kind: 'answer', data: answer } });
          } else if (payload.kind === 'answer') {
            await pcRef.current?.setRemoteDescription(payload.data);
          } else if (payload.kind === 'ice') {
            await pcRef.current?.addIceCandidate(payload.data).catch(() => undefined);
          } else if (payload.kind === 'bye') {
            pcRef.current?.close();
            pcRef.current = null;
            if (remoteRef.current) remoteRef.current.srcObject = null;
            setStatus('waiting');
          }
        } catch (e) {
          console.warn('signal error', e);
        }
      });
      ch.subscribe((s) => {
        if (s === 'SUBSCRIBED') {
          setStatus('waiting');
          ch.send({ type: 'broadcast', event: 'signal', payload: { from: myId, kind: 'hello' } });
        }
      });
    };
    start();
    return () => {
      cancelled = true;
      chRef.current?.send({ type: 'broadcast', event: 'signal', payload: { from: me?.id, kind: 'bye' } });
      pcRef.current?.close();
      streamRef.current?.getTracks().forEach((t) => t.stop());
      if (chRef.current) AppStore.supabase?.removeChannel(chRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  useEffect(() => {
    if (status !== 'connected') return;
    const t = setInterval(() => setElapsed((e) => e + 1), 1000);
    return () => clearInterval(t);
  }, [status]);

  const toggleMic = () => {
    streamRef.current?.getAudioTracks().forEach((t) => (t.enabled = !micOn));
    setMicOn(!micOn);
  };
  const toggleCam = () => {
    streamRef.current?.getVideoTracks().forEach((t) => (t.enabled = !camOn));
    setCamOn(!camOn);
  };
  const reconnect = () => {
    setError('');
    setStatus('waiting');
    chRef.current?.send({ type: 'broadcast', event: 'signal', payload: { from: me?.id, kind: 'hello' } });
  };
  const leave = () => {
    chRef.current?.send({ type: 'broadcast', event: 'signal', payload: { from: me?.id, kind: 'bye' } });
    pcRef.current?.close();
    streamRef.current?.getTracks().forEach((t) => t.stop());
    setStatus('ended');
  };

  const other = booking ? (me?.id === booking.specialist_id ? booking.parent_name : booking.specialist_name) : '';
  const fmt = (s: number) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;

  if (status === 'ended') {
    // الأخصائي: يكتب ملاحظات الجلسة بالـ AI فوراً وهي لسه في دماغه
    const noteChild = me?.role === 'specialist' && booking?.child_id ? AppStore.getChildren().find((c) => c.id === booking.child_id) : null;
    return (
      <div className="min-h-screen bg-slate-950 text-white flex flex-col items-center justify-center gap-4 p-4 text-center">
        <p className="text-xl font-black">انتهت الجلسة</p>
        <p className="text-sm text-slate-400">المدة: {fmt(elapsed)}</p>
        {noteChild && (
          <div className="w-full max-w-2xl text-right text-slate-900 bg-slate-50 rounded-3xl p-2 sm:p-3">
            <p className="px-3 pt-2 text-sm font-black text-slate-800">احكي الجلسة بصوتك والـ AI يكتبلك تقرير منظم ويبعته لولي الأمر</p>
            <SessionNoteRecorder child={noteChild} onLocked={() => undefined} />
          </div>
        )}
        <Link href={me?.role === 'specialist' ? '/specialist?tab=bookings' : '/bookings'} className="px-6 py-3 rounded-2xl bg-emerald-600 font-bold">
          رجوع
        </Link>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 bg-slate-950 text-white flex flex-col">
      <header className="px-4 py-3 flex items-center justify-between bg-black/40 pt-[max(0.75rem,env(safe-area-inset-top))]">
        <div className="min-w-0">
          <p className="font-black truncate">جلسة مع {other}</p>
          <p className="text-xs text-emerald-300">
            {status === 'connected' ? `متصل • ${fmt(elapsed)}` : status === 'waiting' ? `في انتظار ${other || 'الطرف التاني'}...` : status === 'connecting' ? 'جاري الاتصال...' : status === 'loading' ? 'جاري التحضير...' : ''}
          </p>
        </div>
        {booking?.child_name && <span className="text-xs bg-white/10 px-3 py-1 rounded-full shrink-0">الطفل: {booking.child_name}</span>}
      </header>

      <div className="flex-1 relative min-h-0">
        <video ref={remoteRef} autoPlay playsInline className="absolute inset-0 w-full h-full object-cover bg-slate-900" />
        {status !== 'connected' && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 text-center p-6">
            {status === 'error' ? (
              <>
                <p className="text-rose-300 font-bold max-w-sm">{error}</p>
                {booking?.status === 'confirmed' && (
                  <button type="button" onClick={reconnect} className="px-5 py-2.5 rounded-xl bg-white/15 font-bold flex items-center gap-2">
                    <RefreshCw className="w-4 h-4" /> إعادة الاتصال
                  </button>
                )}
              </>
            ) : (
              <>
                <div className="w-24 h-24 rounded-full bg-white/10 flex items-center justify-center animate-pulse">
                  <UserRound className="w-12 h-12 text-white/60" />
                </div>
                <Loader2 className="w-6 h-6 animate-spin text-emerald-400" />
              </>
            )}
          </div>
        )}
        <video
          ref={localRef}
          autoPlay
          playsInline
          muted
          className={`absolute bottom-4 left-4 w-28 h-40 sm:w-40 sm:h-28 object-cover rounded-2xl border-2 border-white/30 shadow-2xl bg-slate-800 [transform:scaleX(-1)] ${camOn ? '' : 'opacity-30'}`}
        />
      </div>

      <footer className="py-4 flex items-center justify-center gap-4 bg-black/40 pb-[max(1rem,env(safe-area-inset-bottom))]">
        <button type="button" onClick={toggleMic} aria-label="المايك" className={`w-14 h-14 rounded-full flex items-center justify-center ${micOn ? 'bg-white/15' : 'bg-rose-600'}`}>
          {micOn ? <Mic className="w-6 h-6" /> : <MicOff className="w-6 h-6" />}
        </button>
        <button type="button" onClick={toggleCam} aria-label="الكاميرا" className={`w-14 h-14 rounded-full flex items-center justify-center ${camOn ? 'bg-white/15' : 'bg-rose-600'}`}>
          {camOn ? <Video className="w-6 h-6" /> : <VideoOff className="w-6 h-6" />}
        </button>
        <button type="button" onClick={leave} aria-label="إنهاء" className="w-16 h-16 rounded-full bg-rose-600 flex items-center justify-center shadow-lg">
          <PhoneOff className="w-7 h-7" />
        </button>
      </footer>
    </div>
  );
}

export default function Page() {
  return (
    <Suspense fallback={<div className="min-h-screen" />}>
      <CallRoom />
    </Suspense>
  );
}
