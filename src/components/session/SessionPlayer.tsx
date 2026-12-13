'use client';

import React, { useState, useEffect, useRef } from 'react';
import { Session, SessionActivity } from '@/types/models';
import { AppStore as DemoStore } from '@/lib/store/app-store';
import { analyzeChildSpeech } from '@/lib/ai/speech';
import { computeBadges, computeStreak, type Badge } from '@/lib/progress/streak';
import { speak, unlockAudio } from '@/lib/voice/tts';
import { MicListener, recordOneUtterance, blobToBase64, micErrorMessage } from '@/lib/voice/mic';
import MascotAvatar from '@/components/child/MascotAvatar';
import ActivityRenderer, { SpokenFeedbackState } from './ActivityRenderer';
import CelebrationModal from './CelebrationModal';
import SaraPopup, { type SaraPopupData } from '@/components/avatar/SaraPopup';
import LiveCallSession from './LiveCallSession';
import InteractiveReadingTrainer from '@/components/reading/InteractiveReadingTrainer';
import { awardStars, studentSettings } from '@/lib/practice/api';
import MirrorView from '@/components/kids/MirrorView';
import { MOUTH_GUIDE } from '@/lib/practice/words';

/** الحرف اللي بنوريه في المراية: أول حرف في الكلمة ليه شرح */
function mirrorSound(target: string): string | null {
  const clean = target.replace(/[ً-ْٰ]/g, '');
  for (const ch of clean) if (MOUTH_GUIDE[ch]) return ch;
  return null;
}
import ApiKeyNoticeModal from '@/components/common/ApiKeyNoticeModal';
import { ArrowRight, RotateCcw, Volume2, Sparkles, X, PhoneCall, BookOpen, Layers, VolumeX, AlertTriangle } from 'lucide-react';
import Link from 'next/link';

interface SessionPlayerProps {
  session: Session;
}

export default function SessionPlayer({ session }: SessionPlayerProps) {
  const [currentIdx, setCurrentIdx] = useState(0);
  const [mascotState, setMascotState] = useState<'idle' | 'speaking' | 'listening' | 'celebrating'>('idle');
  const [isListening, setIsListening] = useState(false);
  const [mirrorOn, setMirrorOn] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [correctAttempts, setCorrectAttempts] = useState(0); // Must reach 2 to pass!
  const [feedback, setFeedback] = useState<SpokenFeedbackState | null>(null);
  const [showCelebration, setShowCelebration] = useState(false);
  const [showLiveCall, setShowLiveCall] = useState(false);
  const [showApiKeyModal, setShowApiKeyModal] = useState(false);
  const [activeTab, setActiveTab] = useState<'activities' | 'reading'>('activities');
  const [score, setScore] = useState(0);
  const [attempts, setAttempts] = useState(0);
  const startedAtRef = useRef(Date.now());
  // refs عشان الإكمال بيتنادى من setTimeout وممكن يشوف قيم قديمة
  const scoreRef = useRef(0);
  const attemptsRef = useRef(0);
  useEffect(() => {
    scoreRef.current = score;
    attemptsRef.current = attempts;
  }, [score, attempts]);
  const [celebration, setCelebration] = useState<{ accuracy: number; streak: number; newBadges: Badge[] }>({ accuracy: 0, streak: 0, newBadges: [] });
  const [lockedFeature, setLockedFeature] = useState<{ key: string; name: string }>({ key: 'live_call', name: 'مكالمة الأخصائية الذكية' });
  const [hasInteracted, setHasInteracted] = useState(false);
  // سارة بتظهر تسقّف أو زعلانة وتقول "حاول تاني"
  const [saraPopup, setSaraPopup] = useState<SaraPopupData | null>(null);
  const afterPopupRef = useRef<(() => void) | null>(null);
  const lastSadRef = useRef(0);
  const lastActionRef = useRef(0);
  const showSara = (kind: SaraPopupData['kind'], text: string, say = false, after?: () => void) => {
    afterPopupRef.current = after || null;
    setSaraPopup({ kind, text, say, id: Date.now() });
  };
  const showTryAgain = (text = 'حاول تاني! 💪', say = false) => {
    if (Date.now() - lastSadRef.current < 12000) return;
    lastSadRef.current = Date.now();
    showSara('sad', text, say);
  };

  const activeChild = DemoStore.getActiveChild();
  const currentActivity: SessionActivity = session.activities[currentIdx] || session.activities[0];
  const speechCancelRef = useRef<(() => void) | null>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const recognitionRef = useRef<any>(null);
  const recorderRef = useRef<{ stop: () => void } | null>(null);
  const [micLevel, setMicLevel] = useState(0);
  const [isChecking, setIsChecking] = useState(false);

  // Play audio on activity load
  useEffect(() => {
    setFeedback(null);
    setCorrectAttempts(0);
    setMascotState('idle');

    // Attempt playback if user has already interacted
    if (hasInteracted) {
      playPrompt(currentActivity.instruction_ar);
    }

    return () => {
      if (speechCancelRef.current) speechCancelRef.current();
      recorderRef.current?.stop();
      if (recognitionRef.current) {
        try {
          recognitionRef.current.abort();
        } catch {
          // Ignore
        }
      }
    };
  }, [currentIdx, hasInteracted]);

  const unlockAudioAndPlay = () => {
    unlockAudio();
    setHasInteracted(true);
    playPrompt(currentActivity.instruction_ar);
  };

  const playPrompt = (text: string) => {
    if (speechCancelRef.current) speechCancelRef.current();
    setIsSpeaking(true);
    setMascotState('speaking');

    const controller = speak(text, {
      onEnd: () => {
        setIsSpeaking(false);
        setMascotState('idle');
      },
    });
    speechCancelRef.current = controller.cancel;
  };

  // Toggle child microphone listening
  const handleToggleMic = () => {
    setHasInteracted(true);

    // If speaking, interrupt (Barge-in!)
    if (speechCancelRef.current) {
      speechCancelRef.current();
      setIsSpeaking(false);
    }

    if (isListening) {
      recorderRef.current?.stop();
      if (recognitionRef.current) {
        try {
          recognitionRef.current.stop();
        } catch {
          // Ignore
        }
      }
      setIsListening(false);
      setMascotState('idle');
      return;
    }

    unlockAudio();

    // 1) الطريقة الأدق: تسجيل الصوت نفسه والحكم عليه بالذكاء الاصطناعي في السيرفر
    if (DemoStore.getAIStatus().audio && MicListener.isSupported()) {
      listenWithServerAI();
      return;
    }

    // 2) بديل: التعرف على الكلام من المتصفح (كروم/إيدج/سفاري)
    const windowWithSpeech = window as unknown as {
      SpeechRecognition?: any;
      webkitSpeechRecognition?: any;
    };
    const SpeechRec = windowWithSpeech.SpeechRecognition || windowWithSpeech.webkitSpeechRecognition;

    if (!SpeechRec) {
      setFeedback({
        text: '⚠️ متصفحك لا يدعم التعرف على الصوت المباشر أو المايك غير متوفر. يرجى استخدام متصفح حديث (مثل Chrome أو Edge) وتوصيل المايك.',
        status: 'mic_error',
        isCorrect: false,
      });
      playPrompt('المايكروفون غير متاح في متصفحك يا بطل، يرجى تفعيله للمتابعة.');
      return;
    }

    try {
      const recognition = new SpeechRec();
      recognitionRef.current = recognition;
      recognition.lang = 'ar-SA';
      recognition.interimResults = false;
      recognition.maxAlternatives = 1;

      setIsListening(true);
      setMascotState('listening');

      recognition.onresult = (event: any) => {
        setIsListening(false);
        if (event.results && event.results[0] && event.results[0][0]) {
          const spoken = event.results[0][0].transcript;
          processChildSpeechAttempt(spoken);
        } else {
          handleNoSpeechDetected();
        }
      };

      recognition.onerror = (event: any) => {
        setIsListening(false);
        setMascotState('idle');
        const errType = event?.error;

        if (errType === 'no-speech') {
          handleNoSpeechDetected();
        } else if (errType === 'not-allowed' || errType === 'permission-denied') {
          setFeedback({
            text: '⚠️ تم رفض إذن المايكروفون. يرجى السماح للمتصفح بالوصول للمايك من شريط العنوان أعلى الشاشة.',
            status: 'mic_error',
            isCorrect: false,
          });
          playPrompt('يرجى السماح بالمايكروفون للمتابعة يا بطل.');
        } else if (errType === 'audio-capture') {
          setFeedback({
            text: '⚠️ لم يتم العثور على مايكروفون موصول بالجهاز. تأكد من توصيل المايك وتحدث بوضوح.',
            status: 'mic_error',
            isCorrect: false,
          });
          playPrompt('المايك غير موصول بجهازك يا بطل، تأكد من توصيله.');
        } else {
          setFeedback({
            text: '⚠️ لم نتمكن من التقاط الصوت. تأكد من أن المايك يعمل وتحدث بصوت مرتفع وواضح.',
            status: 'mic_error',
            isCorrect: false,
          });
        }
      };

      recognition.onend = () => {
        setIsListening(false);
      };

      recognition.start();
    } catch (err) {
      setIsListening(false);
      setMascotState('idle');
      setFeedback({
        text: '⚠️ حدث خطأ في تشغيل المايكروفون. يرجى التأكد من توصيله والسماح به للمتابعة.',
        status: 'mic_error',
        isCorrect: false,
      });
    }
  };

  const listenWithServerAI = async () => {
    setIsListening(true);
    setMascotState('listening');
    setFeedback(null);
    const rec = recordOneUtterance({ timeoutMs: 7000, onLevel: setMicLevel });
    recorderRef.current = rec;
    let result: { wav: Blob | null; heard: boolean };
    try {
      result = await rec.promise;
    } catch (err) {
      setIsListening(false);
      setMascotState('idle');
      setFeedback({ text: `⚠️ ${micErrorMessage(err)}`, status: 'mic_error', isCorrect: false });
      return;
    } finally {
      recorderRef.current = null;
      setMicLevel(0);
    }
    setIsListening(false);
    if (!result.wav) {
      setMascotState('idle');
      handleNoSpeechDetected();
      return;
    }

    setIsChecking(true);
    setMascotState('listening');
    try {
      const target = currentActivity.expected_speech_target || currentActivity.prompt_content;
      const res = await fetch('/api/ai/pronunciation', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          audio: await blobToBase64(result.wav),
          target,
          childName: activeChild?.name,
          childId: activeChild?.id,
        }),
      });
      const v = await res.json();
      if (!res.ok) throw new Error(v.error || 'check_failed');
      if (!v.spoke) {
        handleNoSpeechDetected();
        return;
      }
      applySpeechResult({
        score: v.score,
        isMatch: v.correct,
        isUnclear: !v.correct && v.score >= 40,
        heard: v.heard,
        aiFeedback: v.feedback,
        target,
      });
    } catch {
      setFeedback({ text: '⚠️ تعذر تحليل الصوت الآن، جرب مرة تانية.', status: 'mic_error', isCorrect: false });
      setMascotState('idle');
    } finally {
      setIsChecking(false);
    }
  };

  const handleNoSpeechDetected = () => {
    setFeedback({
      text: 'لم نسمع صوتك يا بطل! لم يتم التقاط أي صوت.. اضغط على المايك وتحدث بوضوح.',
      status: 'unclear',
      isCorrect: false,
    });
    playPrompt('لم أسمعك يا بطل! افتح المايك وتحدث بصوت واضح.');
  };

  const processChildSpeechAttempt = (spoken: string) => {
    const target = currentActivity.expected_speech_target || currentActivity.prompt_content;
    const a = analyzeChildSpeech(spoken, target);
    if (!a.spokenText) return handleNoSpeechDetected();
    applySpeechResult({ score: a.similarityScore, isMatch: a.isMatch, isUnclear: a.isUnclear, heard: spoken, target });
  };

  const applySpeechResult = (r: { score: number; isMatch: boolean; isUnclear: boolean; heard: string; target: string; aiFeedback?: string }) => {
    setAttempts(prev => prev + 1);
    lastActionRef.current = Date.now();
    const target = r.target;
    const heardNote = r.heard ? ` (سمعتك بتقول: «${r.heard}»)` : '';
    const analysis = { similarityScore: r.score, isMatch: r.isMatch, isUnclear: !r.isMatch && r.isUnclear, isWrong: !r.isMatch && !r.isUnclear };

    // CLINICAL CRITERIA:
    // 1. If wrong (< 40% similarity)
    if (analysis.isWrong) {
      setCorrectAttempts(0);
      setFeedback({
        text: `${r.aiFeedback || `نطق غير دقيق (${analysis.similarityScore}%).. الكلمة المستهدفة هي «${target}»، اسمعني كويس وجرب تاني!`}${heardNote}`,
        status: 'wrong',
        isCorrect: false,
        score: analysis.similarityScore,
      });
      setMascotState('idle');
      // Speak correction
      playPrompt(r.aiFeedback || `نطق غير صحيح يا بطل، اسمع الكلمة جيداً: ${target}، وحاول مرة أخرى.`);
      showTryAgain();
      return;
    }

    // 2. If unclear (40% - 69% similarity)
    if (analysis.isUnclear) {
      setFeedback({
        text: `${r.aiFeedback || `الصوت مش واضح قوي يا بطل (${analysis.similarityScore}%).. عيد تاني بهدوء وركز في مخرج الحرف!`}${heardNote}`,
        status: 'unclear',
        isCorrect: false,
        score: analysis.similarityScore,
      });
      setMascotState('idle');
      playPrompt(r.aiFeedback || 'الصوت غير واضح يا بطل، أعد النطق بهدوء وركز في مخرج الحرف.');
      return;
    }

    // 3. If correct (>= 70% similarity) -> MUST PRONOUNCE IT TWICE!
    if (analysis.isMatch) {
      if (correctAttempts === 0) {
        // First successful repetition (1 of 2)
        setCorrectAttempts(1);
        setFeedback({
          text: `ممتاز يا بطل (${analysis.similarityScore}%)! نطقت صح.. باقي مرة كمان عشان نثبت نطق الحرف (1 من 2) 🌟`,
          status: 'correct',
          isCorrect: true,
          score: analysis.similarityScore,
        });
        setMascotState('celebrating');
        playPrompt(`أحسنت يا بطل! نطقك سليم، هيا كرر الكلمة مرة ثانية لتثبيت الحرف.`);
      } else {
        // Second successful repetition (2 of 2) -> MASTERED!
        setCorrectAttempts(2);
        setScore(prev => prev + 25);
        setMascotState('celebrating');
        setFeedback({
          text: `بطل حقيقي (2 من 2) 🏆! أتقنت نطق «${target}» مرتين بنجاح تام. اضغط على التالي للمتابعة.`,
          status: 'correct',
          isCorrect: true,
          score: analysis.similarityScore,
        });
        playPrompt(`رائع جداً يا بطل! أتقنت النطق مرتين بنجاح، هيا نكمل للنشاط التالي.`);

        // Auto advance after short celebration
        setTimeout(() => {
          handleAdvanceToNext();
        }, 2800);
      }
    }
  };

  const handleOptionAnswer = (isCorrect: boolean) => {
    setHasInteracted(true);
    lastActionRef.current = Date.now();
    setAttempts(prev => prev + 1);
    if (isCorrect) {
      setCorrectAttempts(2); // Option choices completed
      setScore(prev => prev + 25);
      setMascotState('celebrating');
      setFeedback({
        text: currentActivity.success_feedback_ar,
        status: 'correct',
        isCorrect: true,
      });
      playPrompt(currentActivity.success_feedback_ar);
      setTimeout(() => {
        handleAdvanceToNext();
      }, 2000);
    } else {
      setCorrectAttempts(0);
      setFeedback({
        text: currentActivity.encouragement_feedback_ar,
        status: 'wrong',
        isCorrect: false,
      });
      playPrompt(currentActivity.encouragement_feedback_ar);
      showTryAgain();
    }
  };

  const handleAdvanceToNext = () => {
    setHasInteracted(true);
    lastActionRef.current = Date.now();
    if (currentIdx < session.activities.length - 1) {
      setCurrentIdx(prev => prev + 1);
    } else {
      handleSessionCompleted();
    }
  };

  const handleSessionCompleted = async () => {
    setMascotState('celebrating');
    // نتيجة حقيقية: الإجابات الصحيحة ÷ عدد المحاولات
    const correct = Math.round(scoreRef.current / 25);
    const totalAttempts = Math.max(attemptsRef.current, correct, 1);
    const accuracy = Math.min(100, Math.round((correct / totalAttempts) * 100));
    const passed = accuracy >= 50;
    let celebrate = () => setShowCelebration(true);
    const popupDone = new Promise<void>((resolve) => {
      if (passed) showSara('clap', 'برافو عليك! خلّصت الجلسة 👏', true, resolve);
      else showSara('sad', 'قرّبت! حاول تاني وهتبقى أشطر 💪', true, resolve);
    });
    const reveal = () => popupDone.then(() => celebrate());
    if (!activeChild) {
      setCelebration({ accuracy, streak: 0, newBadges: [] });
      reveal();
      return;
    }
    celebrate = () => setShowCelebration(true);
    const before = new Set(computeBadges(DemoStore.getSessionResults(activeChild.id)).filter((b) => b.earned).map((b) => b.id));
    await DemoStore.addSessionResult({
      child_id: activeChild.id,
      session_id: session.id,
      session_title_ar: session.title_ar,
      score: Math.min(100, Math.round((correct / Math.max(session.activities.length, 1)) * 100)),
      max_score: 100,
      accuracy_percentage: accuracy,
      attempts_count: totalAttempts,
      duration_seconds: Math.round((Date.now() - startedAtRef.current) / 1000),
      skills_practiced: session.target_skills_ar,
      pronunciation_accuracy: accuracy,
      ai_summary: `أتم ${activeChild.name} الجلسة بـ ${correct} إجابة صحيحة من ${totalAttempts} محاولة (دقة ${accuracy}%).`,
    });
    // نجوم ركن البطل (نجمة زيادة لو الدقة عالية)
    const sCfg = studentSettings();
    if (sCfg.stars_session) awardStars(activeChild.id, 'session', sCfg.stars_session + (accuracy >= 90 ? 2 : 0), session.title_ar).catch(() => undefined);
    const results = DemoStore.getSessionResults(activeChild.id);
    setCelebration({
      accuracy,
      streak: computeStreak(results).current,
      newBadges: computeBadges(results).filter((b) => b.earned && !before.has(b.id)),
    });
    reveal();
  };

  useEffect(() => {
    if (!hasInteracted || showCelebration) return;
    const t = setInterval(() => {
      if (saraPopup || isSpeaking || isListening || isChecking) return;
      if (!lastActionRef.current) lastActionRef.current = Date.now();
      if (Date.now() - lastActionRef.current > 45000) {
        lastActionRef.current = Date.now();
        showTryAgain('يلا نكمّل؟ حاول تاني! 💪', true);
      }
    }, 5000);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasInteracted, showCelebration, saraPopup, isSpeaking, isListening, isChecking]);

  const progressPct = Math.round(((currentIdx + 1) / session.activities.length) * 100);

  // If live call mode is triggered
  if (showLiveCall) {
    return (
      <LiveCallSession
        onEndCall={() => setShowLiveCall(false)}
        sessionTopic={session.title_ar}
      />
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-b from-indigo-50/70 via-purple-50/40 to-white flex flex-col justify-between p-3 sm:p-6 lg:p-8 animate-fade-in">
      
      {/* Top Header Bar */}
      <div className="max-w-4xl w-full mx-auto flex flex-col sm:flex-row items-center justify-between bg-white/95 backdrop-blur-md px-4 py-3 rounded-2xl shadow-sm border border-indigo-100 gap-3">
        
        <div className="flex items-center justify-between w-full sm:w-auto gap-3">
          <Link
            href="/sessions"
            className="p-2 text-gray-500 hover:text-red-600 rounded-xl hover:bg-red-50 transition-colors flex items-center gap-1 text-xs font-bold"
            title="خروج من الجلسة"
          >
            <X className="w-5 h-5" />
            <span className="hidden sm:inline">إنهاء</span>
          </Link>

          {/* Live Call Button Trigger */}
          <button
            type="button"
            onClick={() => {
              if (!DemoStore.canUse('live_call')) {
                setLockedFeature({ key: 'live_call', name: 'مكالمة الأخصائية الذكية' });
                setShowApiKeyModal(true);
              } else {
                setShowLiveCall(true);
              }
            }}
            className="px-3.5 py-1.5 bg-gradient-to-r from-emerald-500 to-teal-600 hover:from-emerald-600 hover:to-teal-700 text-white font-black text-xs rounded-xl shadow-md flex items-center gap-1.5 active:scale-95 transition-all cursor-pointer"
          >
            <PhoneCall className="w-3.5 h-3.5 text-yellow-300 animate-pulse" />
            <span>مكالمة مباشرة مع الأخصائية 📞</span>
          </button>
        </div>

        {/* Title & Progress Bar */}
        <div className="flex-1 w-full sm:w-auto sm:mx-4">
          <div className="flex items-center justify-between text-xs font-bold text-gray-600 mb-1">
            <span className="truncate max-w-[180px] sm:max-w-xs">{session.title_ar}</span>
            <span className="text-indigo-600">
              النشاط {currentIdx + 1} من {session.activities.length}
            </span>
          </div>
          <div className="w-full bg-gray-100 h-2.5 rounded-full overflow-hidden">
            <div
              className="bg-gradient-to-r from-indigo-500 to-purple-600 h-full transition-all duration-300 rounded-full"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>

        {/* Score Counter */}
        <div className="flex items-center gap-1.5 px-3 py-1.5 bg-amber-50 text-amber-900 border border-amber-200 rounded-xl text-xs font-black shrink-0">
          <Sparkles className="w-4 h-4 text-amber-500" />
          <span>{score} نقطة</span>
        </div>
      </div>

      {/* Browser Autoplay Sound Unlock Notice (Solves PC silence on first load!) */}
      {!hasInteracted && (
        <div className="max-w-4xl w-full mx-auto my-3 p-4 sm:p-5 bg-gradient-to-l from-indigo-600 via-purple-600 to-pink-600 rounded-2xl text-white shadow-lg flex flex-col sm:flex-row sm:items-center gap-4 animate-bounce-once">
          <div className="flex items-start sm:items-center gap-3 flex-1 min-w-0">
            <div className="w-11 h-11 rounded-xl bg-white/20 flex items-center justify-center shrink-0">
              <Volume2 className="w-6 h-6 text-yellow-300 animate-pulse" />
            </div>
            <div className="min-w-0 space-y-1">
              <p className="font-black text-base sm:text-lg leading-snug text-balance">أهلاً يا بطل! 👋 جاهز نبدأ؟</p>
              <p className="text-xs sm:text-sm text-purple-100 leading-relaxed text-pretty">اضغط الزرار عشان تسمع صوت الأخصائية وتبدأ تنطق الكلمات معاها.</p>
            </div>
          </div>
          <button
            type="button"
            onClick={unlockAudioAndPlay}
            className="w-full sm:w-auto px-6 py-3 bg-yellow-400 hover:bg-yellow-300 text-purple-950 font-black text-sm rounded-xl shadow-md transition-all active:scale-95 shrink-0 cursor-pointer flex items-center justify-center gap-2"
          >
            <Volume2 className="w-4 h-4" /> ابدأ الجلسة
          </button>
        </div>
      )}

      {/* Mode Switcher Tabs (Activities vs Reading Mode) */}
      <div className="max-w-4xl w-full mx-auto flex items-center justify-center gap-2 my-2">
        <button
          type="button"
          onClick={() => setActiveTab('activities')}
          className={`px-4 py-2 rounded-xl text-xs font-black whitespace-nowrap transition-all cursor-pointer ${
            activeTab === 'activities'
              ? 'bg-indigo-600 text-white shadow-xs'
              : 'bg-white text-gray-600 border border-gray-200 hover:bg-gray-50'
          }`}
        >
          <span className="flex items-center gap-1.5">
            <Layers className="w-3.5 h-3.5" />
            <span className="sm:hidden">أنشطة النطق</span>
            <span className="hidden sm:inline">أنشطة التخاطب والنطق</span>
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('reading')}
          className={`px-4 py-2 rounded-xl text-xs font-black whitespace-nowrap transition-all cursor-pointer ${
            activeTab === 'reading'
              ? 'bg-indigo-600 text-white shadow-xs'
              : 'bg-white text-gray-600 border border-gray-200 hover:bg-gray-50'
          }`}
        >
          <span className="flex items-center gap-1.5">
            <BookOpen className="w-3.5 h-3.5 text-amber-500" />
            <span className="sm:hidden">تدريب القراءة</span>
            <span className="hidden sm:inline">تدريب القراءة وإضاءة الكلمات</span>
          </span>
        </button>
      </div>

      {/* Center Interactive Stage */}
      <main className="max-w-4xl w-full mx-auto my-auto py-2 flex flex-col items-center">
        {activeTab === 'reading' ? (
          <InteractiveReadingTrainer />
        ) : (
          <>
            {/* Animated Friendly Mascot */}
            <div className="mb-4">
              <MascotAvatar state={mascotState} size="md" />
            </div>

            {/* Core Activity Renderer with Repetition Tracking */}
            <ActivityRenderer
              activity={currentActivity}
              isListening={isListening}
              isSpeaking={isSpeaking}
              correctAttempts={correctAttempts}
              onSpeakPrompt={playPrompt}
              onToggleMic={handleToggleMic}
              onAnswerSelected={handleOptionAnswer}
              spokenFeedback={feedback}
            />

            {/* وضع المراية: الطفل يشوف بُقه وهو بينطق الحرف المستهدف */}
            {studentSettings().mirror && currentActivity.expected_speech_target && mirrorSound(currentActivity.expected_speech_target) && (
              <div className="mt-3 w-full flex flex-col items-center gap-3">
                <button
                  type="button"
                  onClick={() => setMirrorOn((v) => !v)}
                  aria-pressed={mirrorOn}
                  className={`px-4 py-2 rounded-2xl text-sm font-black flex items-center gap-1.5 shadow-sm transition-colors ${mirrorOn ? 'bg-pink-500 text-white' : 'bg-white text-pink-600 border border-pink-100 hover:bg-pink-50'}`}
                >
                  🪞 {mirrorOn ? 'قفل المراية' : 'وضع المراية'}
                </button>
                {mirrorOn && <MirrorView sound={mirrorSound(currentActivity.expected_speech_target)!} word={currentActivity.expected_speech_target} className="w-full max-w-2xl" />}
              </div>
            )}

            {(isListening || isChecking) && (
              <div className="mt-4 w-full max-w-sm bg-white rounded-2xl border border-indigo-100 shadow-sm px-4 py-3 flex items-center gap-3 animate-fade-in" role="status" aria-live="polite">
                {isChecking ? (
                  <>
                    <span className="w-5 h-5 border-[3px] border-indigo-600 border-t-transparent rounded-full animate-spin shrink-0" />
                    <span className="text-sm font-bold text-indigo-800">بسمع نطقك وبقيّمه...</span>
                  </>
                ) : (
                  <>
                    <span className="flex items-end gap-[3px] h-6 shrink-0" aria-hidden>
                      {[0.5, 0.8, 1, 0.8, 0.5].map((m, i) => (
                        <span
                          key={i}
                          className="w-1.5 rounded-full bg-gradient-to-t from-emerald-500 to-teal-300 transition-[height] duration-75"
                          style={{ height: `${Math.max(15, Math.min(100, micLevel * 100 * m + 15))}%` }}
                        />
                      ))}
                    </span>
                    <span className="text-sm font-bold text-emerald-800">اتكلم دلوقتي... هقف لوحدي لما تخلّص</span>
                  </>
                )}
              </div>
            )}
          </>
        )}
      </main>

      {/* Bottom Controls */}
      <footer className="max-w-4xl w-full mx-auto flex items-center justify-between pt-4">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setHasInteracted(true);
              playPrompt(currentActivity.instruction_ar);
            }}
            className="flex items-center gap-1.5 px-4 py-2 bg-white text-gray-700 hover:text-indigo-600 border border-gray-200 rounded-xl text-xs sm:text-sm font-bold shadow-2xs cursor-pointer hover:bg-gray-50"
          >
            <Volume2 className="w-4 h-4 text-indigo-500" />
            <span>اسمع بصوت المعلمة 🔊</span>
          </button>
        </div>

        <div className="flex items-center gap-3">
          {/* Repeat instruction button */}
          <button
            type="button"
            onClick={() => {
              setHasInteracted(true);
              const target = currentActivity.expected_speech_target || currentActivity.prompt_content;
              playPrompt(`اسمع نطق الحرف مرة أخرى يا بطل: ${target}`);
            }}
            className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold flex items-center gap-1"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>إعادة نموذج النطق</span>
          </button>

          {/* Next Button */}
          <button
            type="button"
            onClick={handleAdvanceToNext}
            className="flex items-center gap-1.5 px-6 py-2.5 bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-700 hover:to-purple-700 text-white rounded-xl text-xs sm:text-sm font-black shadow-md shadow-indigo-100 cursor-pointer active:scale-95"
          >
            <span>التالي</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </footer>

      <SaraPopup
        data={saraPopup}
        onDone={() => {
          setSaraPopup(null);
          const next = afterPopupRef.current;
          afterPopupRef.current = null;
          next?.();
        }}
      />

      {/* Celebration Modal when complete */}
      <CelebrationModal
        isOpen={showCelebration}
        score={score}
        accuracy={celebration.accuracy}
        streak={celebration.streak}
        newBadges={celebration.newBadges}
        sessionTitle={session.title_ar}
        onNext={() => {
          window.location.href = '/parent';
        }}
        onRetry={() => {
          setShowCelebration(false);
          setCurrentIdx(0);
          setScore(0);
          setAttempts(0);
          setCorrectAttempts(0);
          startedAtRef.current = Date.now();
        }}
      />

      {/* API Key Guard Modal */}
      <ApiKeyNoticeModal
        isOpen={showApiKeyModal}
        onClose={() => setShowApiKeyModal(false)}
        featureName={lockedFeature.name}
        featureKey={lockedFeature.key}
      />
    </div>
  );
}
