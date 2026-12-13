'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import Navbar from '@/components/layout/Navbar';
import Sidebar from '@/components/layout/Sidebar';
import MobileNav from '@/components/layout/MobileNav';
import Footer from '@/components/layout/Footer';
import NoChildState from '@/components/parent/NoChildState';
import { AppStore } from '@/lib/store/app-store';
import { useStoreVersion } from '@/lib/store/use-store';
import { buildMission, cairoDay, placementWrongWords, recentPractice, soundStats, studentSettings, targetSounds, type PracticeRow } from '@/lib/practice/api';
import { WORD_BANK, type PracticeWord } from '@/lib/practice/words';
import { dayKey } from '@/lib/progress/streak';
import MissionPlayer from '@/components/kids/MissionPlayer';
import ChoiceGame from '@/components/kids/ChoiceGame';
import VoiceJournal from '@/components/kids/VoiceJournal';
import RewardsShop, { useKidStars } from '@/components/kids/RewardsShop';
import LiveCallSession from '@/components/session/LiveCallSession';
import SaraMemoryCard from '@/components/kids/SaraMemoryCard';
import { Star, Flame, Rocket, Mic, Video, Ear, Search, MessageCircleHeart, ScanFace, Gift, AudioLines, CheckCircle2, Sparkles, ChevronLeft, Target, ClipboardList } from 'lucide-react';
import { unlockAudio } from '@/lib/voice/tts';

type Open =
  | { k: 'mission'; words: PracticeWord[] }
  | { k: 'say'; words: PracticeWord[]; sound: string; mirror?: boolean }
  | { k: 'listen' }
  | { k: 'hunt' }
  | { k: 'call'; video: boolean }
  | { k: 'guided'; words: PracticeWord[] }
  | null;

/** ركن البطل: مهمة اليوم، الألعاب، المراية، مكالمة سارة، صوتي قبل وبعد، والجوايز */
export default function KidsCornerPage() {
  const { ready, version } = useStoreVersion();
  const child = ready ? AppStore.getActiveChild() : null;
  const cfg = studentSettings();
  const [rows, setRows] = useState<PracticeRow[] | null>(null);
  const [mission, setMission] = useState<PracticeWord[]>([]);
  const [doneToday, setDoneToday] = useState<{ score: number } | null>(null);
  const [streak, setStreak] = useState(0);
  const [open, setOpen] = useState<Open>(null);
  const [pickSound, setPickSound] = useState<null | 'say' | 'mirror'>(null);
  const kid = useKidStars(child?.id);

  const load = useCallback(async () => {
    if (!child) return;
    const sb = AppStore.supabase;
    const [practice, wrong, md] = await Promise.all([
      recentPractice(child.id, 300),
      placementWrongWords(child.id),
      sb?.from('mission_days').select('day, score, completed_at').eq('child_id', child.id).order('day', { ascending: false }).limit(60),
    ]);
    setRows(practice);
    setMission(buildMission(practice, cfg.mission_size, wrong));
    const list = (md?.data as Array<{ day: string; score: number; completed_at: string | null }>) || [];
    const today = list.find((d) => d.day === cairoDay() && d.completed_at);
    setDoneToday(today ? { score: today.score } : null);
    const sessionDays = AppStore.getSessionResults(child.id).map((r) => dayKey(r.completed_at));
    const set = new Set([...list.filter((d) => d.completed_at).map((d) => d.day), ...sessionDays, ...practice.map((p) => dayKey(p.created_at))]);
    let n = 0;
    const d = new Date();
    if (!set.has(dayKey(d))) d.setDate(d.getDate() - 1);
    while (set.has(dayKey(d))) {
      n++;
      d.setDate(d.getDate() - 1);
    }
    setStreak(n);
  }, [child, cfg.mission_size]);

  useEffect(() => {
    const t = setTimeout(load, 0);
    return () => clearTimeout(t);
  }, [load, version]);

  if (!ready) return null;
  if (!child) return AppStore.getActiveChild() ? null : <NoChildState />;

  if (!cfg.enabled) {
    return (
      <Shell>
        <div className="bg-white rounded-3xl border border-gray-100 p-10 text-center space-y-2">
          <p className="text-5xl">🛠️</p>
          <p className="font-black text-gray-900">ركن البطل بيتجهز وهيرجع قريب</p>
        </div>
      </Shell>
    );
  }

  const sounds = targetSounds(rows || []);
  const stats = soundStats(rows || []).slice(0, 6);
  const close = () => {
    setOpen(null);
    load();
    kid.reload();
  };
  const startSay = (sound: string, mirror: boolean) => {
    setPickSound(null);
    const words = [...WORD_BANK[sound]].sort(() => Math.random() - 0.5).slice(0, Math.min(6, cfg.mission_size));
    setOpen({ k: 'say', words, sound, mirror });
  };

  return (
    <Shell>
      {/* البطل: الشخصية + النجوم + السلسلة */}
      <section className="relative overflow-hidden rounded-[2rem] text-white shadow-xl p-5 sm:p-7" style={{ background: 'linear-gradient(120deg,#0A5C54 0%,#0E8478 45%,#18A999 100%)' }}>
        <span aria-hidden className="absolute -top-16 -left-10 w-56 h-56 rounded-full bg-teal-200/25 blur-3xl" />
        <div className="relative flex flex-col sm:flex-row sm:items-center gap-5">
          <div className="relative w-24 h-24 sm:w-28 sm:h-28 rounded-[2rem] bg-white/95 flex items-center justify-center text-6xl sm:text-7xl shadow-lg shrink-0 nutq-bob">
            {child.avatar}
            {kid.equipped && <span className="absolute -top-5 left-1/2 -translate-x-1/2 text-4xl sm:text-5xl drop-shadow">{kid.equipped.emoji}</span>}
          </div>
          <div className="flex-1 min-w-0 space-y-1">
            <p className="text-xs font-black text-teal-100">ركن البطل</p>
            <h1 className="text-2xl sm:text-3xl font-black">أهلاً يا {child.name}! 👋</h1>
            <p className="text-sm text-white/90">{doneToday ? 'خلصت مهمة النهارده، برافو عليك! تقدر تلعب كمان وتجمع نجوم.' : 'يلا نخلّص مهمة النهارده ونجمع نجوم ⭐'}</p>
          </div>
          <div className="flex gap-2 shrink-0">
            <div className="rounded-2xl bg-white/15 border border-white/20 px-4 py-3 text-center min-w-[5.5rem]">
              <Star className="w-6 h-6 mx-auto fill-amber-300 text-amber-300" />
              <p className="text-2xl font-black leading-tight">{kid.stars === null ? '…' : kid.stars.toLocaleString('ar-EG')}</p>
              <p className="text-[11px] font-bold text-white/80">نجمة</p>
            </div>
            <div className="rounded-2xl bg-white/15 border border-white/20 px-4 py-3 text-center min-w-[5.5rem]">
              <Flame className={`w-6 h-6 mx-auto ${streak ? 'text-orange-300' : 'text-white/50'}`} />
              <p className="text-2xl font-black leading-tight">{streak.toLocaleString('ar-EG')}</p>
              <p className="text-[11px] font-bold text-white/80">يوم ورا بعض</p>
            </div>
          </div>
        </div>
      </section>

      {/* مهمة اليوم */}
      {cfg.missions && (
        <section className="bg-white rounded-3xl border border-gray-100 p-5 sm:p-6 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="font-black text-lg text-gray-900 flex items-center gap-2">
                <Rocket className="w-5 h-5 text-indigo-600" /> مهمة النهارده
              </h2>
              <p className="text-xs text-gray-500 mt-0.5">
                {mission.length.toLocaleString('ar-EG')} كلمات (حوالي 5 دقايق) • الكلمات اللي بيغلط فيها بترجعله لحد ما يتقنها
              </p>
            </div>
            {doneToday && (
              <span className="shrink-0 px-3 py-1.5 rounded-full bg-emerald-50 text-emerald-700 text-xs font-black flex items-center gap-1">
                <CheckCircle2 className="w-4 h-4" /> خلصت • {doneToday.score.toLocaleString('ar-EG')}%
              </span>
            )}
          </div>
          {rows === null ? (
            <div className="h-20 rounded-2xl bg-gray-50 animate-pulse" />
          ) : (
            <div className="flex flex-wrap gap-2">
              {mission.map((w) => (
                <span key={w.word} className="px-3 py-2 rounded-2xl bg-indigo-50 border border-indigo-100 text-sm font-bold text-gray-800 flex items-center gap-1.5">
                  <span className="text-xl">{w.emoji}</span> {w.word}
                </span>
              ))}
            </div>
          )}
          <button
            type="button"
            disabled={!mission.length}
            onClick={() => (unlockAudio(), setOpen({ k: 'mission', words: mission }))}
            className="w-full sm:w-auto px-7 py-3.5 rounded-2xl bg-gradient-to-l from-indigo-600 to-teal-500 text-white text-base font-black flex items-center justify-center gap-2 shadow-md active:scale-[0.98] transition-transform disabled:opacity-50"
          >
            {doneToday ? 'العب المهمة تاني' : 'ابدأ المهمة'} <ChevronLeft className="w-5 h-5" />
          </button>
        </section>
      )}

      {/* واجبات من الأخصائي (بتتعمل مع سارة) */}
      {AppStore.getHomework(child.id).filter((h) => h.status === 'assigned').length > 0 && (
        <section className="bg-white rounded-3xl border border-teal-100 p-5 sm:p-6 space-y-3">
          <h2 className="font-black text-lg text-gray-900 flex items-center gap-2">
            <ClipboardList className="w-5 h-5 text-teal-600" /> تدريب من الأخصائي
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {AppStore.getHomework(child.id)
              .filter((h) => h.status === 'assigned')
              .slice(0, 4)
              .map((h) => {
                const done = h.items.filter((i) => i.done).length;
                return (
                  <Link key={h.id} href={`/homework/${h.id}`} className="rounded-2xl border border-gray-100 bg-teal-50 p-4 flex items-center gap-3 hover:shadow-md transition-shadow">
                    <span className="w-11 h-11 rounded-2xl bg-teal-600 text-white flex items-center justify-center shrink-0">
                      <ClipboardList className="w-5 h-5" />
                    </span>
                    <span className="flex-1 min-w-0">
                      <span className="block font-black text-gray-900 truncate">{h.title}</span>
                      <span className="block text-xs text-gray-600">
                        {done.toLocaleString('ar-EG')} من {h.items.length.toLocaleString('ar-EG')} خلصت{h.due_date ? ` • لحد ${new Date(h.due_date).toLocaleDateString('ar-EG', { day: 'numeric', month: 'short' })}` : ''}
                      </span>
                    </span>
                    <ChevronLeft className="w-5 h-5 text-teal-700 shrink-0" />
                  </Link>
                );
              })}
          </div>
        </section>
      )}

      {/* جلسة منظمة مع سارة على خطته */}
      {cfg.guided_session && mission.length > 0 && (
        <button
          type="button"
          onClick={() => (unlockAudio(), setOpen({ k: 'guided', words: buildMission(rows || [], cfg.guided_words, [], `guided-${new Date().toDateString()}`) }))}
          className="w-full rounded-3xl p-5 sm:p-6 text-right text-white shadow-lg flex items-center gap-4 active:scale-[0.99] transition-transform"
          style={{ background: 'linear-gradient(120deg,#312E81 0%,#6D28D9 55%,#DB2777 100%)' }}
        >
          <span className="w-14 h-14 sm:w-16 sm:h-16 rounded-2xl bg-white/20 flex items-center justify-center shrink-0 text-3xl">👩‍🏫</span>
          <span className="flex-1 min-w-0">
            <span className="block text-[11px] font-black text-white/80">جلسة على خطتك</span>
            <span className="block font-black text-lg sm:text-xl">جلسة مع سارة ({cfg.guided_minutes.toLocaleString('ar-EG')} دقايق)</span>
            <span className="block text-xs text-white/85 mt-0.5">فيديو كول منظم: صور، مراية، وسارة بتسجّل كل كلمة قلتها صح</span>
          </span>
          <ChevronLeft className="w-6 h-6 shrink-0" />
        </button>
      )}

      {/* مكالمة سارة */}
      <section className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <button type="button" onClick={() => setOpen({ k: 'call', video: true })} className="group rounded-3xl p-5 text-right text-white shadow-lg flex items-center gap-4 active:scale-[0.98] transition-transform" style={{ background: 'linear-gradient(120deg,#BE185D,#EC4899)' }}>
          <span className="w-14 h-14 rounded-2xl bg-white/20 flex items-center justify-center shrink-0">
            <Video className="w-7 h-7" />
          </span>
          <span className="min-w-0">
            <span className="block font-black text-lg">فيديو كول مع سارة</span>
            <span className="block text-xs text-white/85">سارة بتشوفك وتوريك صور ومراية للحروف</span>
          </span>
        </button>
        <button type="button" onClick={() => setOpen({ k: 'call', video: false })} className="group rounded-3xl p-5 text-right text-white shadow-lg flex items-center gap-4 active:scale-[0.98] transition-transform" style={{ background: 'linear-gradient(120deg,#047857,#10B981)' }}>
          <span className="w-14 h-14 rounded-2xl bg-white/20 flex items-center justify-center shrink-0">
            <Mic className="w-7 h-7" />
          </span>
          <span className="min-w-0">
            <span className="block font-black text-lg">مكالمة صوتية مع سارة</span>
            <span className="block text-xs text-white/85">من غير كاميرا، صوت بس</span>
          </span>
        </button>
      </section>

      {/* الألعاب */}
      {cfg.games && (
        <section className="space-y-3">
          <h2 className="font-black text-lg text-gray-900 flex items-center gap-2">
            <Sparkles className="w-5 h-5 text-violet-600" /> العب واتعلم
          </h2>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            {[
              { k: 'listen', title: 'اسمع واختار', hint: 'سارة تقول كلمة وانت تختار صورتها', icon: Ear, bg: 'from-violet-500 to-indigo-600', on: () => setOpen({ k: 'listen' }) },
              { k: 'hunt', title: 'صيد الصوت', hint: 'أنهي صورة بتبدأ بالحرف؟', icon: Search, bg: 'from-sky-500 to-blue-600', on: () => setOpen({ k: 'hunt' }) },
              { k: 'say', title: 'قول وكسب', hint: 'اختار حرف وقول كلماته', icon: MessageCircleHeart, bg: 'from-amber-500 to-orange-600', on: () => setPickSound('say') },
              ...(cfg.mirror ? [{ k: 'mirror', title: 'وضع المراية', hint: 'شوف بُقك وانت بتنطق الحرف', icon: ScanFace, bg: 'from-pink-500 to-rose-600', on: () => setPickSound('mirror') }] : []),
            ].map((g) => (
              <button key={g.k} type="button" onClick={() => (unlockAudio(), g.on())} className={`rounded-3xl p-4 sm:p-5 text-right text-white bg-gradient-to-br ${g.bg} shadow-md flex flex-col gap-3 min-h-[9.5rem] active:scale-[0.98] transition-transform`}>
                <span className="w-12 h-12 rounded-2xl bg-white/20 flex items-center justify-center">
                  <g.icon className="w-6 h-6" />
                </span>
                <span>
                  <span className="block font-black text-base sm:text-lg leading-tight">{g.title}</span>
                  <span className="block text-[11px] sm:text-xs text-white/85 mt-1">{g.hint}</span>
                </span>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* تقدم الحروف */}
      {stats.length > 0 && (
        <section className="bg-white rounded-3xl border border-gray-100 p-5 sm:p-6 space-y-3">
          <h2 className="font-black text-lg text-gray-900 flex items-center gap-2">
            <Target className="w-5 h-5 text-teal-600" /> الحروف اللي بيتدرب عليها
          </h2>
          <div className="space-y-2.5">
            {stats.map((s) => (
              <div key={s.sound} className="flex items-center gap-3">
                <span className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-700 font-black text-xl flex items-center justify-center shrink-0">{s.sound}</span>
                <div className="flex-1 h-3 rounded-full bg-gray-100 overflow-hidden">
                  <div className={`h-full rounded-full ${s.accuracy >= 80 ? 'bg-emerald-500' : s.accuracy >= 50 ? 'bg-amber-400' : 'bg-rose-400'}`} style={{ width: `${Math.max(4, s.accuracy)}%` }} />
                </div>
                <span className="w-24 text-left text-xs font-bold text-gray-600 shrink-0">
                  {s.accuracy.toLocaleString('ar-EG')}% • {s.attempts.toLocaleString('ar-EG')} مرة
                </span>
              </div>
            ))}
          </div>
        </section>
      )}

      {cfg.call_memory && <SaraMemoryCard childId={child.id} childName={child.name} />}

      {/* صوتي قبل وبعد */}
      {cfg.voice_journal && (
        <section className="bg-white rounded-3xl border border-gray-100 p-5 sm:p-6 space-y-3">
          <h2 className="font-black text-lg text-gray-900 flex items-center gap-2">
            <AudioLines className="w-5 h-5 text-rose-500" /> صوتي قبل وبعد
          </h2>
          <VoiceJournal />
        </section>
      )}

      {/* الجوايز */}
      {cfg.rewards && kid.stars !== null && (
        <section className="bg-white rounded-3xl border border-gray-100 p-5 sm:p-6 space-y-3">
          <div className="flex items-center justify-between gap-3">
            <h2 className="font-black text-lg text-gray-900 flex items-center gap-2">
              <Gift className="w-5 h-5 text-amber-500" /> الجوايز
            </h2>
            <span className="px-3 py-1.5 rounded-full bg-amber-50 text-amber-700 text-sm font-black flex items-center gap-1">
              <Star className="w-4 h-4 fill-amber-400 text-amber-500" /> {kid.stars.toLocaleString('ar-EG')}
            </span>
          </div>
          <RewardsShop childId={child.id} stars={kid.stars} owned={kid.owned} rewards={kid.rewards} onChange={kid.reload} />
        </section>
      )}

      {/* اختيار الحرف */}
      {pickSound && (
        <div className="fixed inset-0 z-[95] flex items-end sm:items-center justify-center p-0 sm:p-4" role="dialog" aria-modal="true" aria-label="اختار الحرف">
          <button type="button" aria-label="إغلاق" onClick={() => setPickSound(null)} className="absolute inset-0 bg-slate-950/50 backdrop-blur-sm nutq-fade-in" />
          <div className="relative w-full sm:max-w-lg bg-white rounded-t-3xl sm:rounded-3xl p-5 sm:p-6 pb-[max(1.25rem,env(safe-area-inset-bottom))] nutq-sheet-in space-y-4">
            <h3 className="font-black text-lg text-gray-900">{pickSound === 'mirror' ? 'تتدرب على أنهي حرف في المراية؟' : 'عايز تقول كلمات أنهي حرف؟'}</h3>
            {sounds.length > 0 && (
              <div className="space-y-1.5">
                <p className="text-xs font-bold text-indigo-700">مقترحة ليك</p>
                <div className="flex flex-wrap gap-2">
                  {sounds.map((s) => (
                    <button key={s} type="button" onClick={() => startSay(s, pickSound === 'mirror')} className="w-14 h-14 rounded-2xl bg-indigo-600 text-white text-2xl font-black shadow active:scale-95">
                      {s}
                    </button>
                  ))}
                </div>
              </div>
            )}
            <div className="grid grid-cols-6 sm:grid-cols-7 gap-2">
              {Object.keys(WORD_BANK).map((s) => (
                <button key={s} type="button" onClick={() => startSay(s, pickSound === 'mirror')} className="aspect-square rounded-2xl bg-indigo-50 text-indigo-800 text-xl font-black hover:bg-indigo-100 active:scale-95">
                  {s}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {open?.k === 'mission' && <MissionPlayer words={open.words} title="مهمة النهارده 🚀" onClose={close} />}
      {open?.k === 'say' && <MissionPlayer words={open.words} title={`${open.mirror ? 'وضع المراية' : 'قول وكسب'} • حرف ${open.sound}`} source="game" starSource="game" startMirror={open.mirror} onClose={close} />}
      {open?.k === 'listen' && <ChoiceGame kind="listen" onClose={close} />}
      {open?.k === 'hunt' && <ChoiceGame kind="hunt" sounds={sounds} onClose={close} />}
      {open?.k === 'guided' && (
        <LiveCallSession
          mode="child"
          camera
          sessionTopic={`جلسة منظمة على حروف ${[...new Set(open.words.map((w) => w.sound))].join(' و')}`}
          agenda={{ words: open.words.map((w) => ({ word: w.word, sound: w.sound, emoji: w.emoji })), minutes: cfg.guided_minutes }}
          onEndCall={close}
        />
      )}
      {open?.k === 'call' && <LiveCallSession mode="child" camera={open.video} sessionTopic={`تدريب على حروف ${sounds.join(' و')}`} onEndCall={close} />}
    </Shell>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      <Navbar />
      <div className="flex-1 max-w-7xl w-full mx-auto flex">
        <Sidebar />
        <main className="flex-1 min-w-0 p-4 sm:p-6 lg:p-8 space-y-6 overflow-x-hidden pb-28 lg:pb-8">{children}</main>
      </div>
      <Footer />
      <MobileNav />
    </div>
  );
}
