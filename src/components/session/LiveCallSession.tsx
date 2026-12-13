'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { PhoneCall, PhoneOff, Mic, MicOff, MessageSquare, HelpCircle, Send, Loader2, X, Download, Check, ImageIcon, Video, VideoOff } from 'lucide-react';
import { AppStore } from '@/lib/store/app-store';
import { VoiceLoop, type LoopState } from '@/lib/voice/loop';
import { MicListener, micErrorMessage } from '@/lib/voice/mic';
import { createRealtimeCall, type RealtimeCall, type RealtimeState } from '@/lib/voice/realtime';
import { downloadFile } from '@/lib/download';
import ApiKeyNoticeModal from '@/components/common/ApiKeyNoticeModal';
import RealSaraAvatar from '@/components/avatar/RealSaraAvatar';
import { createSignals, express } from '@/lib/avatar/signals';
import { FaceTracker, captureFrame } from '@/lib/avatar/face-tracker';
import MirrorView from '@/components/kids/MirrorView';
import { awardStars, logPractice, studentSettings } from '@/lib/practice/api';
import { MOUTH_GUIDE } from '@/lib/practice/words';

interface LiveCallSessionProps {
  onEndCall: () => void;
  sessionTopic?: string;
  /** child = تدريب الطفل، parent = ولي الأمر بيستشير سارة في مشكلة */
  mode?: 'child' | 'parent';
  /** false = مكالمة صوتية بس (من غير ما نطلب الكاميرا) */
  camera?: boolean;
  /** جلسة منظمة: سارة بتمشي على الكلمات دي بالترتيب وبتسجّل نتيجة كل كلمة */
  agenda?: { words: Array<{ word: string; sound: string; emoji?: string }>; minutes: number };
}

interface CallMessage {
  id: string;
  sender: 'specialist' | 'child';
  text: string;
  image?: { url: string | null; caption: string; loading?: boolean; failed?: boolean };
  /** كارت المراية (الحرف والكلمة) */
  mouth?: { sound: string; word: string };
  /** من مكالمة قديمة (محفوظة) */
  old?: boolean;
  at?: string;
}

type Overlay =
  | ({ kind: 'image'; msgId: string } & NonNullable<CallMessage['image']>)
  | { kind: 'mouth'; msgId: string; sound: string; word: string };

const STATE_LABEL: Record<LoopState, string> = {
  idle: 'جاهزة',
  listening: 'سارة بتسمعك... اتكلم براحتك',
  'user-speaking': 'بسمعك 👂',
  thinking: 'سارة بتفكر...',
  speaking: 'سارة بتتكلم — قاطعها في أي وقت',
};

export default function LiveCallSession({ onEndCall, sessionTopic = 'تأهيل النطق والتخاطب', mode = 'child', camera = true, agenda }: LiveCallSessionProps) {
  const child = AppStore.getActiveChild();
  const isParent = mode === 'parent';
  const name = isParent ? 'بيك' : child?.name || 'بطل';
  const status = AppStore.getAIStatus();
  const [allowed] = useState(() => AppStore.canUse(isParent ? 'ai_consultation' : 'live_call'));
  const [started, setStarted] = useState(false);
  const [loopState, setLoopState] = useState<LoopState>('idle');
  const [level, setLevel] = useState(0);
  const [muted, setMuted] = useState(false);
  const [duration, setDuration] = useState(0);
  // الجلسة المنظمة: نتيجة كل كلمة + شاشة الختام
  const [results, setResults] = useState<Record<string, boolean>>({});
  const resultsRef = useRef<Record<string, boolean>>({});
  const [finished, setFinished] = useState(false);
  const startedAtRef = useRef<string>('');
  const memorySaved = useRef(false);
  const wrapNudged = useRef(false);
  const agendaBody = agenda ? { words: agenda.words.map((w) => ({ word: w.word, sound: w.sound })), minutes: agenda.minutes } : undefined;
  const [showChat, setShowChat] = useState(false);
  const [chatInput, setChatInput] = useState('');
  const [messages, setMessages] = useState<CallMessage[]>([]);
  const [overlay, setOverlayState] = useState<Overlay | null>(null);
  const overlayRef = useRef<{ o: Overlay | null; at: number }>({ o: null, at: 0 });
  const setOverlay = useCallback((o: Overlay | null | ((prev: Overlay | null) => Overlay | null)) => {
    setOverlayState((prev) => {
      const next = typeof o === 'function' ? o(prev) : o;
      if (next?.msgId !== prev?.msgId) overlayRef.current = { o: next, at: Date.now() };
      else overlayRef.current.o = next;
      return next;
    });
  }, []);
  const [error, setError] = useState('');
  const [locked, setLocked] = useState(!allowed);

  const loopRef = useRef<VoiceLoop | null>(null);
  const rtRef = useRef<RealtimeCall | null>(null);
  const [isRealtime, setIsRealtime] = useState(false);
  const minuteTimer = useRef<ReturnType<typeof setInterval> | null>(null);
  const historyRef = useRef<Array<{ role: 'user' | 'assistant'; content: string }>>([]);
  const chatEndRef = useRef<HTMLDivElement>(null);

  // الشخصية + الكاميرا
  const signals = useRef(createSignals());
  const videoRef = useRef<HTMLVideoElement>(null);
  const camStream = useRef<MediaStream | null>(null);
  const tracker = useRef<FaceTracker | null>(null);
  const frameTimer = useRef<ReturnType<typeof setInterval> | null>(null);
  const [camOn, setCamOn] = useState(false);
  const smileSince = useRef(0);
  const lastSmileReact = useRef(0);
  const quietSince = useRef(0);
  const nudged = useRef(false);

  useEffect(() => {
    if (!started) return;
    const t = setInterval(() => setDuration((d) => d + 1), 1000);
    return () => clearInterval(t);
  }, [started]);

  // الجلسة المنظمة: لما الوقت يقرب يخلص نقول لسارة تختم
  useEffect(() => {
    if (!agenda || !started || finished || wrapNudged.current) return;
    if (duration >= agenda.minutes * 60 - 45) {
      wrapNudged.current = true;
      const note = '(الوقت قرب يخلص — اختمي الجلسة دلوقتي: امدحيه وقوليله النتيجة وودّعيه)';
      if (rtRef.current) rtRef.current.sendText(note, true);
      else loopRef.current?.sendText(note);
    }
  }, [agenda, started, finished, duration]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages, showChat]);

  useEffect(
    () => () => {
      loopRef.current?.stop();
      rtRef.current?.stop();
      if (minuteTimer.current) clearInterval(minuteTimer.current);
      stopCamera();
    },
     
    []
  );

  // حالة المكالمة → الشخصية، ولو الطفل سكت كتير سارة تزعل شوية وبعدين تشجعه
  useEffect(() => {
    const sig = signals.current;
    sig.speaking = loopState === 'speaking';
    sig.listening = loopState === 'listening' || loopState === 'user-speaking';
    if (loopState === 'listening') {
      quietSince.current = performance.now();
      nudged.current = false;
    } else {
      quietSince.current = 0;
    }
  }, [loopState]);

  useEffect(() => {
    if (!started) return;
    const t = setInterval(() => {
      if (!quietSince.current || nudged.current) return;
      const quiet = performance.now() - quietSince.current;
      if (quiet > 9000) {
        nudged.current = true;
        express(signals.current, 'sad', 2500);
        if (rtRef.current && !isParent) {
          setTimeout(() => rtRef.current?.sendText('(الطفل ساكت ومردش بقاله شوية — شجعيه بلطف وبسّطي السؤال)', true), 1800);
        }
      }
    }, 1000);
    return () => clearInterval(t);
  }, [started, isParent]);

  const startCamera = async (): Promise<boolean> => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } }, audio: false });
      camStream.current = stream;
      const v = videoRef.current;
      if (v) {
        v.srcObject = stream;
        await v.play().catch(() => undefined);
        const tr = new FaceTracker(v, (r) => {
          const sig = signals.current;
          sig.faceSeen = r.present;
          if (!r.present) return;
          sig.gazeX = r.x;
          sig.gazeY = r.y;
          // لو الطفل ابتسم سارة تبتسمله
          const now = performance.now();
          if (r.smile > 0.5) {
            if (!smileSince.current) smileSince.current = now;
            if (now - smileSince.current > 450 && now - lastSmileReact.current > 7000 && !sig.speaking) {
              lastSmileReact.current = now;
              express(sig, r.smile > 0.75 ? 'laugh' : 'happy', 2500);
            }
          } else smileSince.current = 0;
        });
        tracker.current = tr;
        tr.start().catch((e) => console.warn('face tracker unavailable', e));
        frameTimer.current = setInterval(() => {
          const f = videoRef.current && captureFrame(videoRef.current);
          if (f) rtRef.current?.sendVideoFrame(f);
        }, 1000);
      }
      setCamOn(true);
      return true;
    } catch {
      setCamOn(false);
      return false;
    }
  };

  function stopCamera() {
    tracker.current?.stop();
    tracker.current = null;
    if (frameTimer.current) clearInterval(frameTimer.current);
    frameTimer.current = null;
    camStream.current?.getTracks().forEach((t) => t.stop());
    camStream.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
    signals.current.faceSeen = false;
    setCamOn(false);
  }

  const toggleCamera = async () => {
    if (camOn) stopCamera();
    else if (!(await startCamera())) setError('مش قادرين نفتح الكاميرا — اسمح بالكاميرا من إعدادات المتصفح.');
  };

  /** بنحفظ شات مكالمة الطفل (الكلام والصور وكروت المراية) عشان يرجعله */
  const persist = useCallback(
    (m: CallMessage) => {
      if (isParent || !child?.id || !AppStore.supabase) return;
      const url = m.image?.url && /^https:\/\//.test(m.image.url) ? m.image.url.slice(0, 600) : null;
      AppStore.supabase
        .from('child_call_messages')
        .insert({
          child_id: child.id,
          sender: m.sender === 'child' ? 'child' : 'sara',
          kind: m.mouth ? 'mouth' : m.image ? 'image' : 'text',
          text: m.mouth ? `${m.mouth.sound}|${m.mouth.word}` : (m.text || '').slice(0, 2000),
          image_url: url,
          caption: (m.image?.caption || '').slice(0, 120) || null,
        })
        .then(() => undefined);
    },
    [isParent, child?.id]
  );

  const push = (m: CallMessage) => {
    setMessages((prev) => [...prev, m]);
    if (!m.image?.loading) persist(m);
    // الطفل جاوب وهو شايف الصورة/المراية: نشيلها بعد لحظة (فضلت معروضة لحد ما يرد)
    if (m.sender === 'child' && m.text.trim()) {
      const cur = overlayRef.current;
      const ready = cur.o && !(cur.o.kind === 'image' && cur.o.loading);
      if (ready && Date.now() - cur.at > 1500) {
        const id = cur.o!.msgId;
        setTimeout(() => setOverlay((o) => (o && o.msgId === id ? null : o)), 1400);
      }
    }
  };

  // شات المكالمات اللي فاتت (آخر 30 رسالة)
  const historyLoaded = useRef(false);
  useEffect(() => {
    if (!started || isParent || !child?.id || historyLoaded.current || !AppStore.supabase) return;
    historyLoaded.current = true;
    AppStore.supabase
      .from('child_call_messages')
      .select('id, sender, kind, text, image_url, caption, created_at')
      .eq('child_id', child.id)
      .order('created_at', { ascending: false })
      .limit(30)
      .then(({ data }) => {
        const old = ((data as Array<{ id: number; sender: string; kind: string; text: string | null; image_url: string | null; caption: string | null; created_at: string }>) || [])
          .reverse()
          .map<CallMessage>((r) => {
            const [sound, word] = r.kind === 'mouth' ? (r.text || '').split('|') : ['', ''];
            return {
              id: `old-${r.id}`,
              sender: r.sender === 'child' ? 'child' : 'specialist',
              text: r.kind === 'mouth' ? 'بص في المراية 🪞' : r.kind === 'image' ? 'بص على الصورة دي 👇' : r.text || '',
              image: r.kind === 'image' ? { url: r.image_url, caption: r.caption || '' } : undefined,
              mouth: r.kind === 'mouth' ? { sound, word: word || '' } : undefined,
              old: true,
              at: r.created_at,
            };
          });
        if (old.length) setMessages((prev) => [...old, ...prev]);
      });
  }, [started, isParent, child?.id]);

  /** سارة قيّمت كلمة من الخطة: نعلّمها، نسجّلها في التدريب، ونديله نجوم */
  const onWordResult = useCallback(
    (word: string, correct: boolean) => {
      if (!agenda || !child?.id) return;
      const w = agenda.words.find((x) => x.word === word.trim()) || agenda.words.find((x) => word.includes(x.word));
      if (!w || w.word in resultsRef.current) return;
      resultsRef.current = { ...resultsRef.current, [w.word]: correct };
      setResults(resultsRef.current);
      logPractice(child.id, [{ item: w.word, sound: w.sound, correct }], 'call');
      const cfg = studentSettings();
      awardStars(child.id, 'call', correct ? cfg.stars_correct : cfg.stars_try, w.word).catch(() => undefined);
      if (correct) express(signals.current, 'clap');
    },
    [agenda, child?.id]
  );

  const showMouth = useCallback(
    (sound: string, word: string) => {
      const snd = sound.trim().slice(0, 2);
      if (!snd) return;
      const id = `mouth-${Date.now()}`;
      const m: CallMessage = { id, sender: 'specialist', text: 'بص في المراية 🪞', mouth: { sound: snd, word } };
      push(m);
      setOverlay({ kind: 'mouth', msgId: id, sound: snd, word });
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [setOverlay]
  );

  const showImage = useCallback(async (prompt: string, caption: string) => {
    const id = `img-${Date.now()}`;
    const pending = { url: null, caption, loading: true };
    push({ id, sender: 'specialist', text: 'بص على الصورة دي 👇', image: pending });
    setOverlay({ kind: 'image', ...pending, msgId: id });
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
      setOverlay((o) => (o && o.msgId === id ? { kind: 'image', ...img, msgId: id } : o));
      persist({ id, sender: 'specialist', text: '', image: img });
    } catch {
      const img = { url: null, caption, failed: true };
      setMessages((prev) => prev.map((m) => (m.id === id ? { ...m, image: img } : m)));
      setOverlay((o) => (o && o.msgId === id ? { kind: 'image', ...img, msgId: id } : o));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [persist, setOverlay]);

  const askAgent = useCallback(
    async (text: string): Promise<string | null> => {
      if (text) {
        push({ id: `c-${Date.now()}`, sender: 'child', text });
        historyRef.current.push({ role: 'user', content: text });
      }
      const res = await fetch('/api/ai/agent', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: text, childId: child?.id, topic: sessionTopic, history: historyRef.current.slice(-12), agenda: agendaBody }),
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
      if (data.show_mouth && data.mouth_sound) showMouth(String(data.mouth_sound), String(data.mouth_word || ''));
      if (data.word_result?.word) onWordResult(String(data.word_result.word), Boolean(data.word_result.correct));
      if (data.session_complete && agenda) setTimeout(() => setFinished(true), 2500);
      return reply;
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [child?.id, sessionTopic, showImage, showMouth, onWordResult]
  );

  /** المكالمة اللحظية (Gemini Live / OpenAI Realtime) — لو فشلت نرجع للطريقة العادية */
  const tryRealtime = async (): Promise<boolean> => {
    if (!status.realtime || !AppStore.canUse(isParent ? 'ai_consultation' : 'realtime_call')) return false;
    try {
      setLoopState('thinking');
      const res = await fetch('/api/ai/realtime', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ childId: child?.id, topic: sessionTopic, mode, avatar: true, camera: Boolean(camStream.current), agenda: agendaBody }),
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
        onOutputLevel: (open, wide) => {
          signals.current.mouth = open;
          signals.current.wide = wide;
        },
        onError: setError,
        onTranscript: (role, text) => push({ id: `${role}-${Date.now()}-${Math.random()}`, sender: role === 'user' ? 'child' : 'specialist', text }),
        onTool: (name, args) => {
          if (name === 'show_image' && args.prompt) showImage(String(args.prompt), String(args.caption || ''));
          if (name === 'dismiss_image') setOverlay(null);
          if (name === 'show_mouth' && args.sound) showMouth(String(args.sound), String(args.word || ''));
          if (name === 'word_result' && args.word) onWordResult(String(args.word), args.correct === true || args.correct === 'true');
          if (name === 'session_complete' && agenda) setTimeout(() => setFinished(true), 2500);
          if (name === 'express' && args.emotion) express(signals.current, String(args.emotion));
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
    // الكاميرا اختيارية: لو الطفل رفضها المكالمة بتكمل عادي (وفي المكالمة الصوتية مابنطلبهاش)
    if (camera) await startCamera();
    startedAtRef.current = new Date(Date.now() - 2000).toISOString();
    if (await tryRealtime()) {
      setStarted(true);
      AppStore.logUsage(isParent ? 'ai_consultation' : 'live_call', child?.id);
      express(signals.current, 'wave');
      return;
    }
    if (isParent) {
      setLoopState('idle');
      setError('مكالمة الفيديو مع سارة مش متاحة دلوقتي — جرّب المحادثة الصوتية أو الكتابة.');
      stopCamera();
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
    express(signals.current, 'wave');
    AppStore.logUsage('live_call', child?.id);
    // أول تحية من سارة
    setLoopState('thinking');
    const greeting = await askAgent('').catch(() => null);
    if (greeting) loop.say(greeting);
  };

  /** ذاكرة سارة: ملخص المكالمة بيتحفظ عشان تكمّل منه المرة الجاية */
  const saveMemory = () => {
    if (memorySaved.current || isParent || !child?.id || !startedAtRef.current || !studentSettings().call_memory) return;
    memorySaved.current = true;
    fetch('/api/ai/call-memory', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      keepalive: true,
      body: JSON.stringify({
        childId: child.id,
        since: startedAtRef.current,
        kind: agenda ? 'guided' : 'call',
        minutes: Math.round(duration / 60),
        results: Object.entries(resultsRef.current).map(([word, correct]) => ({ word, correct })),
      }),
    }).catch(() => undefined);
  };

  const endCall = () => {
    saveMemory();
    stopCamera();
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
          {/* الجلسة المنظمة: الكلمات ونتيجتها */}
          {agenda && started && (
            <div className="absolute top-3 inset-x-3 z-[5] flex flex-wrap justify-center gap-1.5" aria-label="كلمات الجلسة">
              {agenda.words.map((w) => {
                const r = results[w.word];
                return (
                  <span
                    key={w.word}
                    className={`px-2.5 py-1 rounded-full text-xs font-black border transition-colors ${
                      r === true ? 'bg-emerald-500 border-emerald-400 text-white' : r === false ? 'bg-amber-400 border-amber-300 text-slate-900' : 'bg-white/10 border-white/20 text-white/80'
                    }`}
                  >
                    {w.emoji ? `${w.emoji} ` : ''}
                    {w.word} {r === true ? '✓' : r === false ? '↻' : ''}
                  </span>
                );
              })}
              <span className="px-2.5 py-1 rounded-full text-xs font-black bg-black/30 text-white/80">
                ⏱ {Math.max(0, agenda.minutes - Math.floor(duration / 60)).toLocaleString('ar-EG')} د
              </span>
            </div>
          )}
          {finished && agenda && (
            <div className="absolute inset-0 z-20 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-4 animate-fade-in">
              <div className="bg-white text-slate-900 rounded-[2rem] p-6 sm:p-8 w-full max-w-sm text-center space-y-4 animate-pop-in">
                <p className="text-6xl">{Object.values(results).filter(Boolean).length === agenda.words.length ? '🏆' : '🌟'}</p>
                <h2 className="text-2xl font-black">خلصنا الجلسة!</h2>
                <p className="font-bold text-gray-600">
                  قلت {Object.values(results).filter(Boolean).length.toLocaleString('ar-EG')} من {agenda.words.length.toLocaleString('ar-EG')} كلمات صح
                </p>
                <div className="flex flex-wrap justify-center gap-1.5">
                  {agenda.words.map((w) => (
                    <span key={w.word} className={`px-2.5 py-1 rounded-full text-sm font-bold ${results[w.word] ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'}`}>
                      {w.emoji} {w.word}
                    </span>
                  ))}
                </div>
                <p className="text-xs text-gray-500">سارة هتفتكر الجلسة دي وتكمّل منها المرة الجاية 💚</p>
                <button type="button" onClick={endCall} className="w-full py-4 rounded-2xl bg-indigo-600 text-white text-lg font-black">
                  تمام
                </button>
              </div>
            </div>
          )}
          <div className="relative w-full max-w-[min(19rem,40dvh)] sm:max-w-[min(24rem,48dvh)]">
            <div
              className={`absolute inset-0 -m-4 rounded-[2.5rem] blur-2xl transition-colors duration-300 ${
                speaking ? 'bg-pink-500/35' : listening ? 'bg-emerald-400/25' : 'bg-indigo-500/20'
              }`}
              aria-hidden
            />
            <div className="relative rounded-[2rem] overflow-hidden bg-gradient-to-b from-sky-100 via-indigo-50 to-pink-100 border border-white/20 shadow-2xl aspect-[4/5]">
              <RealSaraAvatar signals={signals} className="absolute inset-0 w-full h-full" />
              <span className="absolute top-3 right-3 px-2.5 py-1 rounded-full bg-black/45 backdrop-blur text-[11px] font-bold flex items-center gap-1.5">
                <span className={`w-2 h-2 rounded-full ${speaking ? 'bg-pink-400 animate-pulse' : listening ? 'bg-emerald-400' : 'bg-slate-300'}`} />
                سارة
              </span>
            </div>
            {/* كاميرا الطفل (صورة صغيرة في الركن) */}
            <div
              className={`absolute -bottom-3 -left-3 sm:-left-6 w-20 sm:w-28 aspect-[3/4] rounded-2xl overflow-hidden border-2 border-white/70 shadow-xl bg-slate-800 transition-opacity ${
                camOn ? 'opacity-100' : 'opacity-0 pointer-events-none'
              }`}
            >
              <video ref={videoRef} muted playsInline autoPlay className="w-full h-full object-cover -scale-x-100" />
              <div className="absolute bottom-0 inset-x-0 h-1 bg-black/30">
                <div className="h-full bg-emerald-400 transition-[width] duration-75" style={{ width: `${loopState === 'user-speaking' ? Math.round(level * 100) : 0}%` }} />
              </div>
            </div>
          </div>

          <p className="mt-8 text-base sm:text-lg font-black min-h-[1.75rem]" aria-live="polite">
            {started ? STATE_LABEL[loopState] : isParent ? 'سارة جاهزة تسمعك — احكيلها اللي قلقك' : `أهلاً ${name}! جاهز نتكلم مع سارة؟`}
          </p>
          {!started && <p className="text-xs text-indigo-200/80 mt-2 max-w-xs">هنطلب إذن الكاميرا عشان سارة تشوفك وتتفاعل معاك — تقدر ترفض وتكمّل بالصوت بس.</p>}
          {loopState === 'thinking' && <Loader2 className="w-5 h-5 animate-spin text-indigo-300 mt-2" />}
          {listening && (
            <div className="flex items-end gap-1 h-8 mt-3" aria-hidden>
              {[0.4, 0.7, 1, 0.7, 0.4].map((m, i) => (
                <span key={i} className="w-1.5 rounded-full bg-emerald-400 transition-[height] duration-75" style={{ height: `${Math.max(12, level * 100 * m)}%` }} />
              ))}
            </div>
          )}
          {!isParent && started && <p className="text-xs text-indigo-200/80 mt-3 max-w-sm">موضوع التدريب: {sessionTopic}</p>}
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

          {/* الصورة أو المراية: بتفضل قدام الطفل لحد ما يجاوب أو يدوس «فهمت» */}
          {overlay && (
            <div className="absolute inset-0 z-10 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 animate-fade-in overflow-y-auto">
              <div className={`bg-white text-slate-900 rounded-3xl p-3 sm:p-5 w-full shadow-2xl animate-pop-in my-auto ${overlay.kind === 'mouth' ? 'max-w-2xl' : 'max-w-md'}`}>
                {overlay.kind === 'mouth' ? (
                  <>
                    <p className="text-center font-black text-base sm:text-lg mb-3">🪞 بص على بُقك وقلّد سارة</p>
                    {camera ? (
                      <MirrorView sound={overlay.sound} word={overlay.word} stream={camOn ? camStream.current : null} />
                    ) : (
                      <div className="rounded-3xl bg-gradient-to-br from-amber-50 to-pink-50 border border-amber-100 p-5 text-center space-y-2">
                        <div className="text-7xl font-black text-indigo-700 leading-none">{overlay.sound}</div>
                        {overlay.word && <p className="text-xl font-black">{overlay.word}</p>}
                        {MOUTH_GUIDE[overlay.sound] && (
                          <>
                            <p className="text-sm font-bold text-gray-800">👄 {MOUTH_GUIDE[overlay.sound].tip}</p>
                            <p className="text-sm text-gray-600">{MOUTH_GUIDE[overlay.sound].like}</p>
                          </>
                        )}
                      </div>
                    )}
                  </>
                ) : (
                  <>
                    <div className="aspect-square max-h-[55dvh] mx-auto rounded-2xl overflow-hidden bg-gradient-to-br from-indigo-50 to-pink-50 flex items-center justify-center">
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
                  </>
                )}
                <p className="text-center text-[11px] text-gray-500 mt-2">{overlay.kind === 'mouth' ? 'قول الكلمة لسارة وهي هتسمعك' : 'جاوب سارة وهي هتشيل الصورة لوحدها'}</p>
                <div className="grid grid-cols-2 gap-2 mt-3">
                  <button type="button" onClick={understood} className="py-3 rounded-2xl bg-emerald-600 text-white font-black flex items-center justify-center gap-1.5">
                    <Check className="w-5 h-5" /> فهمت!
                  </button>
                  {overlay.kind === 'image' && overlay.url ? (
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
              {messages.map((m, idx) => (
                <React.Fragment key={m.id}>
                  {!m.old && idx > 0 && messages[idx - 1].old && (
                    <p className="text-center text-[11px] font-bold text-white/50 py-1">— المكالمة دي —</p>
                  )}
                  {m.old && idx === 0 && <p className="text-center text-[11px] font-bold text-white/50 py-1">من مكالماتك اللي فاتت</p>}
                  <div className={`flex ${m.sender === 'child' ? 'justify-start' : 'justify-end'} ${m.old ? 'opacity-70' : ''}`}>
                    <div className={`max-w-[85%] rounded-2xl px-3 py-2 text-sm ${m.sender === 'child' ? 'bg-indigo-600' : 'bg-white/10'}`}>
                      <p className="leading-relaxed">{m.text}</p>
                      {m.mouth && (
                        <button type="button" onClick={() => setOverlay({ kind: 'mouth', msgId: m.id, sound: m.mouth!.sound, word: m.mouth!.word })} className="mt-2 w-full rounded-xl bg-white/10 hover:bg-white/15 p-2 flex items-center gap-2 text-right">
                          <span className="w-10 h-10 rounded-lg bg-white text-indigo-700 text-2xl font-black flex items-center justify-center">{m.mouth.sound}</span>
                          <span className="text-xs font-bold">{m.mouth.word || 'وضع المراية'} • اضغط تفتحها</span>
                        </button>
                      )}
                      {m.image && (
                        <div className="mt-2">
                          {m.image.loading ? (
                            <div className="w-40 h-40 sm:w-48 sm:h-48 rounded-xl bg-white/5 flex items-center justify-center">
                              <Loader2 className="w-6 h-6 animate-spin" />
                            </div>
                          ) : m.image.url ? (
                            <div className="space-y-1">
                              <button type="button" onClick={() => setOverlay({ kind: 'image', ...m.image!, msgId: m.id })} className="block">
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img src={m.image.url} alt={m.image.caption} loading="lazy" className="w-40 h-40 sm:w-48 sm:h-48 object-cover rounded-xl" />
                              </button>
                              {m.image.caption && <p className="text-xs font-bold">{m.image.caption}</p>}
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
                </React.Fragment>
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
        <div className="p-4 sm:p-6 flex items-center justify-center gap-3 sm:gap-6 border-t border-white/10 bg-black/30 pb-[max(1rem,env(safe-area-inset-bottom))]">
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
            onClick={toggleCamera}
            aria-label={camOn ? 'قفل الكاميرا' : 'فتح الكاميرا'}
            className={`w-14 h-14 rounded-full flex items-center justify-center transition-all ${camOn ? 'bg-white/15 hover:bg-white/25' : 'bg-rose-600'}`}
          >
            {camOn ? <Video className="w-6 h-6" /> : <VideoOff className="w-6 h-6" />}
          </button>
          {!isParent && <button
            type="button"
            onClick={() => sendText('أنا مش فاهم، ممكن تفهميني بصورة؟')}
            className="h-14 px-5 rounded-full bg-amber-400 text-slate-950 font-black flex items-center gap-2 active:scale-95 transition-transform"
          >
            <HelpCircle className="w-5 h-5" /> <span className="text-sm">مش فاهم</span>
          </button>}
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
