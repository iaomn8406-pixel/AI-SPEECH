'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { PhoneCall, PhoneOff, Mic, MicOff, MessageSquare, HelpCircle, Send, Loader2, X, Download, Check, ImageIcon } from 'lucide-react';
import { AppStore } from '@/lib/store/app-store';
import { VoiceLoop, type LoopState } from '@/lib/voice/loop';
import { MicListener, micErrorMessage } from '@/lib/voice/mic';
import { createRealtimeCall, type RealtimeCall, type RealtimeState } from '@/lib/voice/realtime';
import { downloadFile } from '@/lib/download';
import ApiKeyNoticeModal from '@/components/common/ApiKeyNoticeModal';
import MascotAvatar from '@/components/child/MascotAvatar';

interface LiveCallSessionProps {
  onEndCall: () => void;
  sessionTopic?: string;
}

interface CallMessage {
  id: string;
  sender: 'specialist' | 'child';
  text: string;
  image?: { url: string | null; caption: string; loading?: boolean; failed?: boolean };
}

const STATE_LABEL: Record<LoopState, string> = {
  idle: 'جاهزة',
  listening: 'سارة بتسمعك... اتكلم براحتك',
  'user-speaking': 'بسمعك 👂',
  thinking: 'سارة بتفكر...',
  speaking: 'سارة بتتكلم — قاطعها في أي وقت',
};

export default function LiveCallSession({ onEndCall, sessionTopic = 'تأهيل النطق والتخاطب' }: LiveCallSessionProps) {
  const child = AppStore.getActiveChild();
  const name = child?.name || 'بطل';
  const status = AppStore.getAIStatus();
  const [allowed] = useState(() => AppStore.canUse('live_call'));
  const [started, setStarted] = useState(false);
  const [loopState, setLoopState] = useState<LoopState>('idle');
  const [level, setLevel] = useState(0);
  const [muted, setMuted] = useState(false);
  const [duration, setDuration] = useState(0);
  const [showChat, setShowChat] = useState(false);
  const [chatInput, setChatInput] = useState('');
  const [messages, setMessages] = useState<CallMessage[]>([]);
  const [overlay, setOverlay] = useState<CallMessage['image'] & { msgId: string } | null>(null);
  const [error, setError] = useState('');
  const [locked, setLocked] = useState(!allowed);

  const loopRef = useRef<VoiceLoop | null>(null);
  const rtRef = useRef<RealtimeCall | null>(null);
  const [isRealtime, setIsRealtime] = useState(false);
  const minuteTimer = useRef<ReturnType<typeof setInterval> | null>(null);
  const historyRef = useRef<Array<{ role: 'user' | 'assistant'; content: string }>>([]);
  const chatEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!started) return;
    const t = setInterval(() => setDuration((d) => d + 1), 1000);
    return () => clearInterval(t);
  }, [started]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages, showChat]);

  useEffect(
    () => () => {
      loopRef.current?.stop();
      rtRef.current?.stop();
      if (minuteTimer.current) clearInterval(minuteTimer.current);
    },
    []
  );

  const push = (m: CallMessage) => setMessages((prev) => [...prev, m]);

  const showImage = useCallback(async (prompt: string, caption: string) => {
    const id = `img-${Date.now()}`;
    const pending = { url: null, caption, loading: true };
    push({ id, sender: 'specialist', text: 'بص على الصورة دي 👇', image: pending });
    setOverlay({ ...pending, msgId: id });
    try {
      const res = await fetch('/api/ai/image', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt }),
      });
      const data = await res.json();
      if (!res.ok || !data.url) throw new Error();
      const img = { url: data.url as string, caption };
      setMessages((prev) => prev.map((m) => (m.id === id ? { ...m, image: img } : m)));
      setOverlay((o) => (o && o.msgId === id ? { ...img, msgId: id } : o));
    } catch {
      const img = { url: null, caption, failed: true };
      setMessages((prev) => prev.map((m) => (m.id === id ? { ...m, image: img } : m)));
      setOverlay((o) => (o && o.msgId === id ? { ...img, msgId: id } : o));
    }
  }, []);

  const askAgent = useCallback(
    async (text: string): Promise<string | null> => {
      if (text) {
        push({ id: `c-${Date.now()}`, sender: 'child', text });
        historyRef.current.push({ role: 'user', content: text });
      }
      const res = await fetch('/api/ai/agent', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: text, childId: child?.id, topic: sessionTopic, history: historyRef.current.slice(-12) }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 402) {
        setLocked(true);
        return null;
      }
      const reply = String(data.reply || 'ممكن تقولها تاني؟');
      historyRef.current.push({ role: 'assistant', content: reply });
      push({ id: `s-${Date.now()}`, sender: 'specialist', text: reply });
      if (data.dismiss_image) setOverlay(null);
      if (data.show_image && data.image_prompt) showImage(data.image_prompt, data.image_caption || '');
      return reply;
    },
    [child?.id, sessionTopic, showImage]
  );

  /** المكالمة اللحظية (Gemini Live / OpenAI Realtime) — لو فشلت نرجع للطريقة العادية */
  const tryRealtime = async (): Promise<boolean> => {
    if (!status.realtime || !AppStore.canUse('realtime_call')) return false;
    try {
      setLoopState('thinking');
      const res = await fetch('/api/ai/realtime', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ childId: child?.id, topic: sessionTopic, mode: 'child' }),
      });
      if (!res.ok) return false;
      const session = await res.json();
      const stateMap: Record<RealtimeState, LoopState> = {
        connecting: 'thinking',
        listening: 'listening',
        'user-speaking': 'user-speaking',
        speaking: 'speaking',
        closed: 'idle',
      };
      const call = createRealtimeCall(session, {
        onState: (st) => setLoopState(stateMap[st]),
        onLevel: setLevel,
        onError: setError,
        onTranscript: (role, text) => push({ id: `${role}-${Date.now()}-${Math.random()}`, sender: role === 'user' ? 'child' : 'specialist', text }),
        onTool: (name, args) => {
          if (name === 'show_image' && args.prompt) showImage(String(args.prompt), String(args.caption || ''));
          if (name === 'dismiss_image') setOverlay(null);
        },
      });
      await call.start();
      rtRef.current = call;
      setIsRealtime(true);
      // كل دقيقة بتتحسب من رصيد الباقة، والمكالمة بتقفل لما الدقايق تخلص
      let minutes = 1;
      AppStore.logUsage('realtime_call', child?.id);
      minuteTimer.current = setInterval(() => {
        if (minutes >= (session.maxMinutes || 10)) {
          setError('خلصت دقايق المكالمة اللحظية — تقدر تكمّل بالمكالمة العادية.');
          call.stop();
          rtRef.current = null;
          setIsRealtime(false);
          if (minuteTimer.current) clearInterval(minuteTimer.current);
          return;
        }
        minutes++;
        AppStore.logUsage('realtime_call', child?.id);
      }, 60000);
      return true;
    } catch (err) {
      console.warn('realtime failed, falling back', err);
      rtRef.current?.stop();
      rtRef.current = null;
      return false;
    }
  };

  const startCall = async () => {
    setError('');
    if (!MicListener.isSupported()) {
      setError('الجهاز أو المتصفح ده مش بيدعم المايكروفون. جرّب كروم أو سفاري.');
      return;
    }
    if (await tryRealtime()) {
      setStarted(true);
      AppStore.logUsage('live_call', child?.id);
      return;
    }
    const loop = new VoiceLoop({
      serverSTT: status.audio,
      onUserText: askAgent,
      onState: setLoopState,
      onLevel: setLevel,
      onError: setError,
    });
    try {
      await loop.start();
    } catch (err) {
      setError(micErrorMessage(err));
      return;
    }
    loopRef.current = loop;
    setStarted(true);
    AppStore.logUsage('live_call', child?.id);
    // أول تحية من سارة
    setLoopState('thinking');
    const greeting = await askAgent('').catch(() => null);
    if (greeting) loop.say(greeting);
  };

  const endCall = () => {
    loopRef.current?.stop();
    rtRef.current?.stop();
    if (minuteTimer.current) clearInterval(minuteTimer.current);
    onEndCall();
  };

  const toggleMute = () => {
    const m = !muted;
    setMuted(m);
    loopRef.current?.setMuted(m);
    rtRef.current?.setMuted(m);
  };

  const sendText = (text: string) => {
    if (!text.trim()) return;
    if (rtRef.current) rtRef.current.sendText(text.trim());
    else loopRef.current?.sendText(text.trim());
  };

  const understood = () => {
    setOverlay(null);
    sendText('فهمت خلاص');
  };

  const fmt = (s: number) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
  const speaking = loopState === 'speaking';
  const listening = loopState === 'listening' || loopState === 'user-speaking';

  return (
    <div className="fixed inset-0 z-50 bg-gradient-to-b from-slate-950 via-indigo-950 to-slate-950 flex flex-col text-white animate-fade-in">
      {/* Top bar */}
      <div className="px-4 py-3 sm:px-6 sm:py-4 flex items-center justify-between border-b border-white/10 bg-black/30 backdrop-blur-md pt-[max(0.75rem,env(safe-area-inset-top))]">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-pink-500 to-orange-400 flex items-center justify-center shrink-0 text-xl">👩‍⚕️</div>
          <div className="min-w-0">
            <h3 className="font-black text-sm sm:text-base truncate">سارة — أخصائية التخاطب</h3>
            <p className="text-xs text-emerald-300 font-mono">
              {started ? `مكالمة جارية • ${fmt(duration)}` : 'جاهزة للاتصال'}
              {isRealtime && <span className="mr-2 text-amber-300 font-sans font-bold">⚡ لحظية</span>}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {started && (
            <button
              type="button"
              onClick={() => setShowChat((v) => !v)}
              aria-label="الشات"
              className={`p-2.5 rounded-xl border transition-all ${showChat ? 'bg-indigo-600 border-indigo-400' : 'bg-white/10 border-white/20 hover:bg-white/20'}`}
            >
              <MessageSquare className="w-5 h-5" />
            </button>
          )}
          <button type="button" onClick={endCall} aria-label="إنهاء" className="p-2.5 rounded-xl bg-white/10 border border-white/20 hover:bg-white/20">
            <X className="w-5 h-5" />
          </button>
        </div>
      </div>

      <div className="flex-1 min-h-0 flex">
        {/* Stage */}
        <div className="flex-1 flex flex-col items-center justify-center p-4 text-center relative">
          <div className="relative">
            <div
              className={`absolute inset-0 -m-6 rounded-full blur-2xl transition-all duration-300 ${
                speaking ? 'bg-pink-500/40 scale-110' : listening ? 'bg-emerald-400/25' : 'bg-indigo-500/20'
              }`}
              style={{ transform: `scale(${1 + (loopState === 'user-speaking' ? level * 0.6 : 0)})` }}
            />
            <MascotAvatar state={speaking ? 'speaking' : listening ? 'listening' : 'idle'} size="xl" />
          </div>

          <p className="mt-8 text-base sm:text-lg font-black min-h-[1.75rem]" aria-live="polite">
            {started ? STATE_LABEL[loopState] : `أهلاً ${name}! جاهز نتكلم مع سارة؟`}
          </p>
          {loopState === 'thinking' && <Loader2 className="w-5 h-5 animate-spin text-indigo-300 mt-2" />}
          {listening && (
            <div className="flex items-end gap-1 h-8 mt-3" aria-hidden>
              {[0.4, 0.7, 1, 0.7, 0.4].map((m, i) => (
                <span key={i} className="w-1.5 rounded-full bg-emerald-400 transition-[height] duration-75" style={{ height: `${Math.max(12, level * 100 * m)}%` }} />
              ))}
            </div>
          )}
          <p className="text-xs text-indigo-200/80 mt-3 max-w-sm">موضوع التدريب: {sessionTopic}</p>
          {error && <p className="mt-4 text-sm font-bold text-rose-300 max-w-sm">{error}</p>}

          {!started && (
            <button
              type="button"
              onClick={startCall}
              disabled={locked}
              className="mt-8 px-8 py-4 rounded-full bg-gradient-to-r from-emerald-500 to-teal-500 text-white font-black text-lg shadow-2xl shadow-emerald-900/50 flex items-center gap-3 active:scale-95 transition-transform animate-pulse-soft disabled:opacity-50"
            >
              <PhoneCall className="w-6 h-6" /> ابدأ المكالمة
            </button>
          )}
          {!started && !status.configured && (
            <p className="mt-4 text-xs text-amber-200 max-w-xs">المكالمة الذكية غير متاحة حالياً، جرّب لاحقاً.</p>
          )}

          {/* Image overlay */}
          {overlay && (
            <div className="absolute inset-0 z-10 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-4 animate-fade-in">
              <div className="bg-white text-slate-900 rounded-3xl p-4 sm:p-5 w-full max-w-md shadow-2xl animate-pop-in">
                <div className="aspect-square rounded-2xl overflow-hidden bg-gradient-to-br from-indigo-50 to-pink-50 flex items-center justify-center">
                  {overlay.loading ? (
                    <div className="flex flex-col items-center gap-3 text-indigo-700">
                      <Loader2 className="w-10 h-10 animate-spin" />
                      <span className="font-bold text-sm">سارة بترسملك صورة...</span>
                    </div>
                  ) : overlay.url ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={overlay.url} alt={overlay.caption} className="w-full h-full object-cover" />
                  ) : (
                    <div className="flex flex-col items-center gap-2 text-gray-500">
                      <ImageIcon className="w-12 h-12" />
                      <span className="text-sm font-bold">{overlay.caption || 'تعذر عرض الصورة'}</span>
                    </div>
                  )}
                </div>
                {overlay.caption && <p className="text-center font-black text-lg mt-3">{overlay.caption}</p>}
                <div className="grid grid-cols-2 gap-2 mt-3">
                  <button type="button" onClick={understood} className="py-3 rounded-2xl bg-emerald-600 text-white font-black flex items-center justify-center gap-1.5">
                    <Check className="w-5 h-5" /> فهمت!
                  </button>
                  {overlay.url ? (
                    <button
                      type="button"
                      onClick={() => downloadFile(overlay.url!, `nutq-${overlay.caption || 'image'}.png`)}
                      className="py-3 rounded-2xl bg-slate-100 font-bold flex items-center justify-center gap-1.5"
                    >
                      <Download className="w-5 h-5" /> تحميل
                    </button>
                  ) : (
                    <button type="button" onClick={() => setOverlay(null)} className="py-3 rounded-2xl bg-slate-100 font-bold">
                      إغلاق
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Chat panel */}
        {showChat && (
          <aside className="fixed inset-x-0 bottom-0 top-1/3 sm:static sm:inset-auto sm:w-96 bg-slate-900/95 sm:bg-black/30 border-t sm:border-t-0 sm:border-r border-white/10 flex flex-col z-20 rounded-t-3xl sm:rounded-none animate-slide-up">
            <div className="p-3 border-b border-white/10 flex items-center justify-between">
              <span className="font-bold text-sm">محادثة المكالمة</span>
              <button type="button" onClick={() => setShowChat(false)} aria-label="إغلاق الشات" className="p-1.5 rounded-lg hover:bg-white/10">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-3 space-y-3">
              {messages.map((m) => (
                <div key={m.id} className={`flex ${m.sender === 'child' ? 'justify-start' : 'justify-end'}`}>
                  <div className={`max-w-[85%] rounded-2xl px-3 py-2 text-sm ${m.sender === 'child' ? 'bg-indigo-600' : 'bg-white/10'}`}>
                    <p className="leading-relaxed">{m.text}</p>
                    {m.image && (
                      <div className="mt-2">
                        {m.image.loading ? (
                          <div className="w-48 h-48 rounded-xl bg-white/5 flex items-center justify-center">
                            <Loader2 className="w-6 h-6 animate-spin" />
                          </div>
                        ) : m.image.url ? (
                          <div className="space-y-1">
                            <button type="button" onClick={() => setOverlay({ ...m.image!, msgId: m.id })} className="block">
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img src={m.image.url} alt={m.image.caption} className="w-48 h-48 object-cover rounded-xl" />
                            </button>
                            <button
                              type="button"
                              onClick={() => downloadFile(m.image!.url!, `nutq-${m.image!.caption || 'image'}.png`)}
                              className="text-xs font-bold text-indigo-200 flex items-center gap-1"
                            >
                              <Download className="w-3.5 h-3.5" /> تحميل الصورة
                            </button>
                          </div>
                        ) : (
                          <p className="text-xs text-white/60">({m.image.caption || 'صورة'})</p>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              ))}
              <div ref={chatEndRef} />
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                sendText(chatInput);
                setChatInput('');
              }}
              className="p-3 border-t border-white/10 flex gap-2 pb-[max(0.75rem,env(safe-area-inset-bottom))]"
            >
              <input
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                placeholder="اكتب لسارة..."
                className="flex-1 px-3 py-2.5 rounded-xl bg-white/10 border border-white/10 text-sm placeholder:text-white/40 focus:outline-hidden focus:border-indigo-400"
              />
              <button type="submit" aria-label="إرسال" className="px-3 rounded-xl bg-indigo-600">
                <Send className="w-4 h-4 rotate-180" />
              </button>
            </form>
          </aside>
        )}
      </div>

      {/* Controls */}
      {started && (
        <div className="p-4 sm:p-6 flex items-center justify-center gap-4 sm:gap-6 border-t border-white/10 bg-black/30 pb-[max(1rem,env(safe-area-inset-bottom))]">
          <button
            type="button"
            onClick={toggleMute}
            aria-label={muted ? 'تشغيل المايك' : 'كتم المايك'}
            className={`w-14 h-14 rounded-full flex items-center justify-center transition-all ${muted ? 'bg-rose-600' : 'bg-white/15 hover:bg-white/25'}`}
          >
            {muted ? <MicOff className="w-6 h-6" /> : <Mic className="w-6 h-6" />}
          </button>
          <button
            type="button"
            onClick={() => sendText('أنا مش فاهم، ممكن تفهميني بصورة؟')}
            className="h-14 px-5 rounded-full bg-amber-400 text-slate-950 font-black flex items-center gap-2 active:scale-95 transition-transform"
          >
            <HelpCircle className="w-5 h-5" /> <span className="text-sm">مش فاهم</span>
          </button>
          <button type="button" onClick={endCall} aria-label="إنهاء المكالمة" className="w-16 h-16 rounded-full bg-rose-600 hover:bg-rose-500 flex items-center justify-center shadow-lg shadow-rose-900/50 active:scale-95 transition-transform">
            <PhoneOff className="w-7 h-7" />
          </button>
        </div>
      )}

      <ApiKeyNoticeModal
        isOpen={locked}
        onClose={() => {
          setLocked(false);
          if (!allowed) onEndCall();
        }}
        featureName="مكالمة الأخصائية الذكية"
        featureKey="live_call"
      />
    </div>
  );
}
