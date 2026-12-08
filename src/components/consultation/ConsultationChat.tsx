'use client';

import React, { useState, useEffect, useRef } from 'react';
import { Bot, Send, Sparkles, User, ArrowLeft, Loader2, PlayCircle, HelpCircle, Mic, PhoneCall, PhoneOff, Square, Video } from 'lucide-react';
import LiveCallSession from '@/components/session/LiveCallSession';
import { VoiceLoop, type LoopState } from '@/lib/voice/loop';
import { MicListener, recordOneUtterance, blobToBase64, micErrorMessage } from '@/lib/voice/mic';
import { ConsultationMessage, Child } from '@/types/models';
import { AppStore as DemoStore } from '@/lib/store/app-store';
import SpeechAudioButton from '@/components/common/SpeechAudioButton';
import ApiKeyNoticeModal from '@/components/common/ApiKeyNoticeModal';

export default function ConsultationChat() {
  const [messages, setMessages] = useState<ConsultationMessage[]>([]);
  const [inputText, setInputText] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [children, setChildren] = useState<Child[]>([]);
  const [activeChild, setActiveChild] = useState<Child | null>(null);
  const [errorText, setErrorText] = useState('');
  const [showUpgrade, setShowUpgrade] = useState(false);
  const [videoCall, setVideoCall] = useState(false);
  const [quota, setQuota] = useState(() => DemoStore.checkFeature('ai_consultation'));
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const [voiceState, setVoiceState] = useState<LoopState | null>(null);
  const [dictating, setDictating] = useState(false);
  const loopRef = useRef<VoiceLoop | null>(null);
  const dictRef = useRef<{ stop: () => void } | null>(null);

  useEffect(() => () => loopRef.current?.stop(), []);

  useEffect(() => {
    setChildren(DemoStore.getChildren());
    setActiveChild(DemoStore.getActiveChild());
    setMessages(DemoStore.getConsultationMessages());
    setQuota(DemoStore.checkFeature('ai_consultation'));
  }, []);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages, isLoading]);

  const handleChildSelect = (childId: string) => {
    DemoStore.setActiveChildId(childId);
    const child = children.find(c => c.id === childId) || null;
    setActiveChild(child);
  };

  const handleSendMessage = async (textToSend?: string, voice = false): Promise<string | null> => {
    const text = (textToSend || inputText).trim();
    if (!text || (isLoading && !voice)) return null;
    setErrorText('');

    if (!DemoStore.canUse('ai_consultation')) {
      setShowUpgrade(true);
      return null;
    }

    setInputText('');
    const optimistic: ConsultationMessage = {
      id: `tmp-${Date.now()}`,
      sender: 'user',
      content: text,
      timestamp: new Date().toISOString(),
    };
    setMessages(prev => [...prev, optimistic]);
    setIsLoading(true);

    try {
      const res = await fetch('/api/ai/consultation', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ childId: activeChild?.id, message: text, voice }),
      });
      const data = await res.json().catch(() => ({}));

      if (!res.ok) {
        setMessages(prev => prev.filter(m => m.id !== optimistic.id));
        setInputText(text);
        if (res.status === 402 || res.status === 429) setShowUpgrade(true);
        setErrorText(data.error || 'تعذر الوصول للمستشار الآن، حاول بعد قليل.');
        return null;
      }

      const assistant: ConsultationMessage = {
        id: `a-${Date.now()}`,
        sender: 'assistant',
        content: data.message,
        timestamp: new Date().toISOString(),
        suggested_action: data.suggestedAction,
      };
      DemoStore.pushConsultationMessages(optimistic, assistant);
      DemoStore.noteServerUsage('ai_consultation');
      setQuota(DemoStore.checkFeature('ai_consultation'));
      setMessages(prev => [...prev, assistant]);
      return data.message as string;
    } catch {
      setMessages(prev => prev.filter(m => m.id !== optimistic.id));
      setInputText(text);
      setErrorText('تعذر الاتصال بالإنترنت. حاول مرة أخرى.');
      return null;
    } finally {
      setIsLoading(false);
    }
  };

  // إملاء: يسجل سؤالك بالصوت ويكتبه
  const toggleDictation = async () => {
    if (dictating) {
      dictRef.current?.stop();
      return;
    }
    setErrorText('');
    const status = DemoStore.getAIStatus();
    if (!status.audio || !MicListener.isSupported()) {
      setErrorText('الكتابة بالصوت غير متاحة حالياً على هذا الجهاز، اكتب سؤالك.');
      return;
    }
    setDictating(true);
    try {
      const rec = recordOneUtterance({ timeoutMs: 8000 });
      dictRef.current = rec;
      const { wav } = await rec.promise;
      if (!wav) return;
      const res = await fetch('/api/ai/transcribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ audio: await blobToBase64(wav) }),
      });
      const data = await res.json();
      if (data.text) setInputText((t) => (t ? `${t} ${data.text}` : data.text));
    } catch (err) {
      setErrorText(micErrorMessage(err));
    } finally {
      setDictating(false);
      dictRef.current = null;
    }
  };

  // محادثة صوتية كاملة مع المستشار (تقدر تقاطعه وهو بيتكلم)
  const toggleVoiceMode = async () => {
    if (loopRef.current) {
      loopRef.current.stop();
      loopRef.current = null;
      setVoiceState(null);
      return;
    }
    if (!MicListener.isSupported()) {
      setErrorText('المايكروفون غير مدعوم على هذا الجهاز.');
      return;
    }
    const loop = new VoiceLoop({
      serverSTT: DemoStore.getAIStatus().audio,
      onUserText: (t) => handleSendMessage(t, true),
      onState: setVoiceState,
      onError: setErrorText,
    });
    try {
      await loop.start();
      loopRef.current = loop;
      loop.say(`أهلاً بيك! احكيلي عن ${activeChild?.name || 'طفلك'}، وأنا سامعك.`);
    } catch (err) {
      setErrorText(micErrorMessage(err));
    }
  };

  // جاي من زرار سارة العايم (?call=voice أو ?call=video): نبدأ المكالمة على طول
  const autoCallDone = useRef(false);
  useEffect(() => {
    if (autoCallDone.current) return;
    const kind = new URLSearchParams(window.location.search).get('call');
    if (kind !== 'voice' && kind !== 'video') return;
    const t = setTimeout(() => {
      autoCallDone.current = true;
      window.history.replaceState(null, '', window.location.pathname);
      if (children.length === 0) return setErrorText('ضيف طفلك الأول من «إضافة طفل» عشان تبدأ المكالمة مع سارة.');
      if (kind === 'video') setVideoCall(true);
      else void toggleVoiceMode();
    }, 700);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [children]);

  const formatTime = (iso: string) => {
    const d = new Date(iso);
    return isNaN(d.getTime()) ? iso : d.toLocaleString('ar-EG', { hour: '2-digit', minute: '2-digit', day: 'numeric', month: 'short' });
  };

  const quickPrompts = [
    'طفلي عنده تأخر في الكلام ومش بيتكلم غير كلمات مفردة',
    'عنده لدغة في حرف الراء ومش عارف ينطقها كويس',
    'بيخلط بين الحروف المتشابهة في القراءة زي الباء والتاء',
    'صعب عليه يقعد في نشاط واحد وبيتشتت بسرعة',
  ];

  if (videoCall) return <LiveCallSession mode="parent" sessionTopic="استشارة ولي الأمر" onEndCall={() => setVideoCall(false)} />;

  return (
    <div className="flex flex-col h-[calc(100dvh-11rem)] lg:h-[calc(100dvh-9rem)] min-h-[420px] max-w-4xl mx-auto bg-white rounded-3xl shadow-xl border border-indigo-100 overflow-hidden">
      
      {/* Consultation Header */}
      <div className="bg-gradient-to-r from-indigo-700 via-purple-700 to-indigo-800 text-white p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-md shrink-0">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-white/20 backdrop-blur-md flex items-center justify-center text-yellow-300">
            <Bot className="w-7 h-7" />
          </div>
          <div>
            <h2 className="font-extrabold text-base sm:text-lg flex items-center gap-2">
              <span>المستشار الذكي لأولياء الأمور</span>
              <span className="text-[10px] bg-yellow-400 text-purple-950 px-2 py-0.5 rounded-full font-black">AI Live</span>
            </h2>
            <p className="text-xs text-indigo-200">
              تحليل سريري لغوي، خطط مخصصة، واقتراح جلسات مباشرة لحالة طفلك
            </p>
          </div>
        </div>

        {/* Child Selector */}
        {children.length > 0 && activeChild && (
          <div className="flex items-center gap-2 bg-white/10 px-3 py-1.5 rounded-xl border border-white/20">
            <span className="text-xs font-semibold text-indigo-100">مناقشة حالة:</span>
            <select
              value={activeChild.id}
              onChange={(e) => handleChildSelect(e.target.value)}
              className="bg-transparent text-white text-xs font-bold focus:outline-hidden cursor-pointer"
            >
              {children.map(c => (
                <option key={c.id} value={c.id} className="text-gray-900 font-bold">
                  {c.avatar} {c.name}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {/* Messages Scroll Area */}
      <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4 bg-slate-50/50">
        
        {/* Medical Advisory Banner */}
        <div className="p-3 bg-amber-50 border border-amber-200 rounded-2xl text-[11px] sm:text-xs text-amber-900 flex items-start gap-2.5">
          <HelpCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
          <span>
            <strong>تنبيه طبي توجيهي:</strong> الاستشارة الذكية أداة تأهيلية واستكشافية لمساعدة ولي الأمر وربطه بالجلسات والتمارين المناسبة، ولا تُعد تشخيصاً طبياً مستقلاً عن الفحص السريري المباشر.
          </span>
        </div>

        {children.length === 0 && (
          <div className="p-4 bg-white border border-indigo-100 rounded-2xl text-sm text-gray-700 text-center space-y-2">
            <p>أضف ملف طفلك أولاً حتى يعرف المستشار حالته ويقترح جلسات مناسبة.</p>
            <a href="/parent/children/new" className="inline-block px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-bold">إضافة طفل</a>
          </div>
        )}

        {messages.length === 0 && children.length > 0 && (
          <div className="p-4 bg-white border border-indigo-100 rounded-2xl text-sm text-gray-700 leading-relaxed">
            أهلاً بك! أنا المستشار الذكي لنُطق. احكيلي عن {activeChild?.name || 'طفلك'}: إيه اللي بتلاحظه في كلامه أو نطقه أو قراءته؟ وأنا هقترح عليك خطوات وجلسات مناسبة.
          </div>
        )}

        {messages.map((msg) => {
          const isUser = msg.sender === 'user';
          // Clean all asterisks completely as requested
          const cleanContent = msg.content.replace(/\*\*(.*?)\*\*/g, '$1').replace(/\*/g, '');

          return (
            <div
              key={msg.id}
              className={`flex items-start gap-3 ${isUser ? 'flex-row-reverse' : 'flex-row'}`}
            >
              {/* Avatar Icon */}
              <div
                className={`w-9 h-9 rounded-2xl flex items-center justify-center shrink-0 shadow-xs ${
                  isUser
                    ? 'bg-indigo-600 text-white'
                    : 'bg-gradient-to-tr from-purple-600 to-pink-500 text-yellow-200'
                }`}
              >
                {isUser ? <User className="w-5 h-5" /> : <Bot className="w-5 h-5" />}
              </div>

              {/* Message Bubble */}
              <div
                className={`max-w-[85%] sm:max-w-[75%] p-4 rounded-3xl text-sm leading-relaxed ${
                  isUser
                    ? 'bg-indigo-600 text-white rounded-tr-xs shadow-md shadow-indigo-100'
                    : 'bg-white text-gray-800 border border-indigo-100/70 rounded-tl-xs shadow-sm'
                }`}
              >
                <div className="whitespace-pre-wrap">{cleanContent}</div>

                {/* Suggested Session CTA button if AI generated a link */}
                {msg.suggested_action && (
                  <div className="mt-4 pt-3 border-t border-gray-100">
                    <a
                      href={`/sessions/${msg.suggested_action.target_id || 'sess-sl-101'}`}
                      className="inline-flex items-center gap-2 px-4 py-2 bg-gradient-to-r from-emerald-600 to-teal-600 text-white rounded-xl text-xs font-black shadow-md hover:brightness-105 active:scale-95 transition-all"
                    >
                      <PlayCircle className="w-4 h-4" />
                      <span>{msg.suggested_action.label_ar}</span>
                      <ArrowLeft className="w-3.5 h-3.5" />
                    </a>
                  </div>
                )}
                
                <div className="flex items-center justify-between mt-2 pt-1 border-t border-gray-50/50">
                  <span className={`text-[10px] ${isUser ? 'text-indigo-200' : 'text-gray-400'}`}>
                    {formatTime(msg.timestamp)}
                  </span>
                  {!isUser && (
                    <SpeechAudioButton text={cleanContent} size="sm" title="الاستماع للإجابة صوتياً" />
                  )}
                </div>
              </div>
            </div>
          );
        })}

        {isLoading && (
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-2xl bg-purple-600 text-white flex items-center justify-center">
              <Bot className="w-5 h-5" />
            </div>
            <div className="bg-white p-4 rounded-3xl border border-indigo-100 text-xs font-bold text-gray-500 flex items-center gap-2 shadow-xs">
              <Loader2 className="w-4 h-4 animate-spin text-indigo-600" />
              <span>جاري تحليل استفساركم وصياغة التوجيه الأنسب...</span>
            </div>
          </div>
        )}

        <div ref={messagesEndRef} />
      </div>

      {/* Quick Questions Pills */}
      <div className="px-4 py-2 bg-white border-t border-gray-100 overflow-x-auto flex items-center gap-2 shrink-0">
        <span className="text-[11px] font-bold text-gray-400 shrink-0">أسئلة شائعة:</span>
        {quickPrompts.map((q, idx) => (
          <button
            key={idx}
            disabled={children.length === 0 || isLoading}
            onClick={() => handleSendMessage(q)}
            className="text-xs bg-indigo-50/70 hover:bg-indigo-100 text-indigo-700 px-3 py-1.5 rounded-full whitespace-nowrap font-medium transition-colors cursor-pointer shrink-0"
          >
            {q}
          </button>
        ))}
      </div>

      {/* Message Input Box */}
      <div className="p-3 sm:p-4 bg-white border-t border-indigo-100 shrink-0 space-y-2">
        {errorText && <p className="text-xs text-rose-600 font-bold">{errorText}</p>}
        {quota.limit !== null && (
          <p className="text-[11px] text-gray-400">
            الرسائل المتبقية اليوم: {Math.max(0, (quota.limit || 0) - quota.used)} من {quota.limit} •{' '}
            <a href="/pricing" className="text-indigo-600 font-bold">ترقية الباقة</a>
          </p>
        )}
        {voiceState && (
          <div className="flex items-center justify-between gap-3 p-3 rounded-2xl bg-gradient-to-l from-indigo-600 to-purple-600 text-white">
            <span className="text-sm font-bold flex items-center gap-2" aria-live="polite">
              <span className={`w-2.5 h-2.5 rounded-full ${voiceState === 'speaking' ? 'bg-pink-300 animate-ping' : voiceState === 'thinking' ? 'bg-amber-300 animate-pulse' : 'bg-emerald-300 animate-pulse'}`} />
              {voiceState === 'speaking' ? 'المستشار بيتكلم — اتكلم في أي وقت لمقاطعته' : voiceState === 'thinking' ? 'بيفكر...' : voiceState === 'user-speaking' ? 'سامعك...' : 'اتكلم، أنا سامعك'}
            </span>
            <button type="button" onClick={toggleVoiceMode} className="px-3 py-1.5 rounded-xl bg-white/20 text-xs font-bold flex items-center gap-1 shrink-0">
              <PhoneOff className="w-3.5 h-3.5" /> إنهاء
            </button>
          </div>
        )}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleSendMessage();
          }}
          className="flex items-center gap-2"
        >
          <button
            type="button"
            onClick={toggleVoiceMode}
            title="محادثة صوتية"
            aria-label="محادثة صوتية"
            disabled={children.length === 0}
            className={`p-3 rounded-2xl shrink-0 transition-all disabled:opacity-40 ${voiceState ? 'bg-rose-500 text-white' : 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100'}`}
          >
            <PhoneCall className="w-5 h-5" />
          </button>
          <button
            type="button"
            onClick={() => {
              loopRef.current?.stop();
              loopRef.current = null;
              setVoiceState(null);
              setVideoCall(true);
            }}
            title="مكالمة فيديو مع سارة"
            aria-label="مكالمة فيديو مع سارة"
            disabled={children.length === 0}
            className="p-3 rounded-2xl shrink-0 transition-all disabled:opacity-40 bg-pink-50 text-pink-700 hover:bg-pink-100"
          >
            <Video className="w-5 h-5" />
          </button>
          <button
            type="button"
            onClick={toggleDictation}
            title="اكتب بصوتك"
            aria-label="اكتب بصوتك"
            disabled={Boolean(voiceState) || children.length === 0}
            className={`p-3 rounded-2xl shrink-0 transition-all disabled:opacity-40 ${dictating ? 'bg-rose-500 text-white animate-pulse' : 'bg-indigo-50 text-indigo-700 hover:bg-indigo-100'}`}
          >
            {dictating ? <Square className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
          </button>
          <input
            type="text"
            value={inputText}
            onChange={(e) => setInputText(e.target.value)}
            placeholder={`اكتب ما تلاحظه على ${activeChild?.name || 'طفلك'}، سلوكياته، أو أسئلتك...`}
            className="flex-1 min-w-0 px-4 py-3 bg-gray-50 border border-gray-200 rounded-2xl text-sm focus:outline-hidden focus:border-indigo-500 focus:bg-white text-gray-900 transition-all"
          />
          <button
            type="submit"
            disabled={!inputText.trim() || isLoading || children.length === 0}
            className="p-3 bg-gradient-to-r from-indigo-600 to-purple-600 disabled:opacity-50 text-white rounded-2xl shadow-md hover:brightness-105 active:scale-95 transition-all cursor-pointer"
          >
            <Send className="w-5 h-5 rotate-180" />
          </button>
        </form>
      </div>
      <ApiKeyNoticeModal
        isOpen={showUpgrade}
        onClose={() => setShowUpgrade(false)}
        featureName="المستشار الذكي"
        featureKey="ai_consultation"
      />
    </div>
  );
}
