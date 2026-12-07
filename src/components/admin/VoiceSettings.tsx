'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AudioLines, Play, Square, Save, CheckCircle2, Loader2, Ear, ImageIcon, Link2, KeyRound, Eye, EyeOff } from 'lucide-react';
import { resetVoiceCache, speak, stopSpeaking } from '@/lib/voice/tts';
import ModelPicker from './ModelPicker';
import { VOICE_MODEL_NOTES, VOICE_RECOMMENDED } from '@/lib/ai/voice-presets';

type VProvider = 'browser' | 'gemini' | 'openai' | 'elevenlabs';

interface Config {
  settings: {
    voice_provider: VProvider;
    voice_model: string;
    voice_name: string;
    voice_same_as_text: boolean;
    audio_ai_provider: 'auto' | 'gemini' | 'openai';
    image_provider: 'auto' | 'gemini' | 'openai' | 'none';
    image_model: string;
    text_provider: string;
    realtime_provider: 'auto' | 'gemini' | 'openai' | 'off';
    realtime_model_gemini: string;
    realtime_model_openai: string;
    realtime_voice_gemini: string;
    realtime_voice_openai: string;
    realtime_max_minutes: number;
  };
  keys: { gemini: boolean; openai: boolean; elevenlabs: boolean };
  catalog: Record<'gemini' | 'openai' | 'elevenlabs', { models: string[]; voices: Array<{ id: string; label: string; preview?: string }> }>;
}

const PROVIDERS: Array<{ id: VProvider; name: string; note: string }> = [
  { id: 'browser', name: 'صوت المتصفح', note: 'مجاني، جودته بتختلف من جهاز لجهاز' },
  { id: 'gemini', name: 'Google Gemini TTS', note: 'أصوات طبيعية وعربي كويس، سعر منخفض' },
  { id: 'openai', name: 'OpenAI TTS ⭐ موصى به', note: 'الأرخص والأوضح للأطفال، وبيلتزم باللهجة (gpt-4o-mini-tts + صوت Coral)' },
  { id: 'elevenlabs', name: 'ElevenLabs', note: 'أكثر صوت بشري واقعي، بس الأغلى' },
];

const SAMPLE = 'أهلاً يا بطل! أنا سارة، يلا نتعلم حرف الراء مع بعض. قول ورايا: رَ رُ رِ، شاطر جداً!';

export default function VoiceSettings() {
  const [cfg, setCfg] = useState<Config | null>(null);
  const [provider, setProvider] = useState<VProvider>('browser');
  const [sameAsText, setSameAsText] = useState(false);
  const [model, setModel] = useState('');
  const [voice, setVoice] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [showKey, setShowKey] = useState(false);
  const [audioAI, setAudioAI] = useState<'auto' | 'gemini' | 'openai'>('auto');
  const [imageProvider, setImageProvider] = useState<'auto' | 'gemini' | 'openai' | 'none'>('auto');
  const [imageModel, setImageModel] = useState('');
  const [sample, setSample] = useState(SAMPLE);
  const [rt, setRt] = useState({
    realtime_provider: 'auto' as Config['settings']['realtime_provider'],
    realtime_model_gemini: '',
    realtime_model_openai: '',
    realtime_voice_gemini: 'Kore',
    realtime_voice_openai: 'marin',
    realtime_max_minutes: 10,
  });
  const [playing, setPlaying] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const load = useCallback(async (withEleven = false) => {
    const res = await fetch(`/api/admin/voice-config${withEleven ? '?eleven=1' : ''}`);
    if (!res.ok) return;
    const data: Config = await res.json();
    setCfg(data);
    return data;
  }, []);

  useEffect(() => {
    load(true).then((d) => {
      if (!d) return;
      const s = d.settings;
      setProvider(s.voice_provider);
      setSameAsText(s.voice_same_as_text);
      setModel(s.voice_model);
      setVoice(s.voice_name);
      setAudioAI(s.audio_ai_provider);
      setImageProvider(s.image_provider);
      setImageModel(s.image_model);
      setRt({
        realtime_provider: s.realtime_provider,
        realtime_model_gemini: s.realtime_model_gemini,
        realtime_model_openai: s.realtime_model_openai,
        realtime_voice_gemini: s.realtime_voice_gemini,
        realtime_voice_openai: s.realtime_voice_openai,
        realtime_max_minutes: s.realtime_max_minutes,
      });
    });
  }, [load]);

  const textProviderHasTTS = cfg ? ['gemini', 'openai'].includes(cfg.settings.text_provider) : false;
  const effective: VProvider = sameAsText ? (textProviderHasTTS ? (cfg!.settings.text_provider as VProvider) : 'browser') : provider;
  const catalog = effective !== 'browser' && cfg ? cfg.catalog[effective] : null;
  const hasStoredKey = effective !== 'browser' && cfg ? cfg.keys[effective] : false;
  const effModel = model && catalog?.models.includes(model) ? model : catalog?.models[0] || '';
  const effVoice = voice || catalog?.voices[0]?.id || '';

  const stopPreview = () => {
    audioRef.current?.pause();
    stopSpeaking();
    setPlaying(false);
  };

  const preview = async () => {
    if (playing) return stopPreview();
    setMsg(null);
    if (effective === 'browser') {
      setPlaying(true);
      speak(sample, { preferServer: false, onEnd: () => setPlaying(false) });
      return;
    }
    setBusy(true);
    try {
      const res = await fetch('/api/admin/voice-preview', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ provider: effective, model: effModel, voice: effVoice, apiKey: apiKey.trim() || undefined, text: sample }),
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        throw new Error(d.error || 'فشل توليد الصوت');
      }
      const url = URL.createObjectURL(await res.blob());
      const a = audioRef.current || new Audio();
      audioRef.current = a;
      a.src = url;
      a.onended = () => setPlaying(false);
      await a.play();
      setPlaying(true);
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : 'خطأ' });
    } finally {
      setBusy(false);
    }
  };

  const save = async () => {
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch('/api/admin/voice-config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          voice_provider: sameAsText ? cfg?.settings.voice_provider || 'browser' : provider,
          voice_same_as_text: sameAsText,
          voice_model: effModel,
          voice_name: effVoice,
          apiKey: !sameAsText && apiKey.trim() ? apiKey.trim() : undefined,
          audio_ai_provider: audioAI,
          image_provider: imageProvider,
          image_model: imageModel.trim(),
          ...rt,
        }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(d.error || 'تعذر الحفظ');
      setApiKey('');
      resetVoiceCache();
      await load(true);
      setMsg({ ok: true, text: 'تم اعتماد الإعدادات — هتتطبق على كل المستخدمين فوراً ✓' });
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : 'خطأ' });
    } finally {
      setBusy(false);
    }
  };

  if (!cfg) {
    return (
      <div className="bg-white rounded-3xl p-8 border border-gray-200 flex justify-center">
        <Loader2 className="w-6 h-6 animate-spin text-indigo-600" />
      </div>
    );
  }

  const select = 'w-full px-3 py-2.5 rounded-xl border border-gray-200 bg-gray-50 text-sm';

  return (
    <div className="bg-white rounded-3xl p-5 sm:p-8 border border-gray-200 shadow-sm space-y-6">
      <div>
        <h3 className="text-lg font-black text-gray-900 flex items-center gap-2">
          <AudioLines className="w-5 h-5 text-pink-600" /> الصوت (صوت الأخصائية وسماع الطفل)
        </h3>
        <p className="text-xs text-gray-500 mt-1">مزود الصوت منفصل عن مزود الكتابة. جرّب الصوت واسمعه قبل ما تعتمده.</p>
      </div>

      {/* Same as text */}
      <label className={`flex items-start gap-3 p-4 rounded-2xl border cursor-pointer ${sameAsText ? 'border-indigo-400 bg-indigo-50/60' : 'border-gray-200'}`}>
        <input
          type="checkbox"
          checked={sameAsText}
          disabled={!textProviderHasTTS}
          onChange={(e) => setSameAsText(e.target.checked)}
          className="mt-1 w-5 h-5 accent-indigo-600"
        />
        <span>
          <span className="font-black text-sm text-gray-900 flex items-center gap-1.5">
            <Link2 className="w-4 h-4" /> استخدم نفس مزود ومفتاح الكتابة للصوت
          </span>
          <span className="block text-xs text-gray-500 mt-0.5">
            {textProviderHasTTS
              ? `مزود الكتابة الحالي: ${cfg.settings.text_provider} — مش هتحتاج تكتب المفتاح تاني.`
              : `مزود الكتابة الحالي (${cfg.settings.text_provider}) مفيهوش صوت، اختر مزود صوت منفصل.`}
          </span>
        </span>
      </label>

      {!sameAsText && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {PROVIDERS.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => {
                setProvider(p.id);
                setModel('');
                setVoice('');
                setApiKey('');
              }}
              className={`p-4 rounded-2xl border-2 text-right transition-all ${provider === p.id ? 'border-pink-500 bg-pink-50/60' : 'border-gray-200 hover:border-gray-300'}`}
            >
              <span className="flex items-center justify-between">
                <span className="font-black text-sm">{p.name}</span>
                {p.id !== 'browser' && cfg.keys[p.id] && <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full">مفتاح محفوظ</span>}
              </span>
              <span className="block text-[11px] text-gray-500 mt-1">{p.note}</span>
            </button>
          ))}
        </div>
      )}

      {effective !== 'browser' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {!sameAsText && (
            <label className="md:col-span-2 space-y-1">
              <span className="text-xs font-bold text-gray-700 flex items-center gap-1">
                <KeyRound className="w-3.5 h-3.5" /> مفتاح {PROVIDERS.find((p) => p.id === effective)?.name} {hasStoredKey && '(محفوظ — اكتب مفتاح جديد لو عايز تغيّره)'}
              </span>
              <div className="relative">
                <input
                  type={showKey ? 'text' : 'password'}
                  dir="ltr"
                  value={apiKey}
                  onChange={(e) => setApiKey(e.target.value)}
                  placeholder={hasStoredKey ? '••••••••' : 'الصق المفتاح هنا'}
                  className="w-full px-4 py-2.5 pl-10 rounded-xl border border-gray-200 bg-gray-50 text-sm font-mono"
                />
                <button type="button" onClick={() => setShowKey(!showKey)} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" aria-label="إظهار المفتاح">
                  {showKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </label>
          )}
          <label className="space-y-1">
            <span className="text-xs font-bold text-gray-700">الموديل</span>
            <select value={effModel} onChange={(e) => setModel(e.target.value)} className={select} dir="ltr">
              {catalog?.models.map((m) => (
                <option key={m} value={m}>
                  {m}
                  {VOICE_MODEL_NOTES[m] ? ` — ${VOICE_MODEL_NOTES[m]}` : ''}
                </option>
              ))}
            </select>
            {VOICE_RECOMMENDED[effective].model !== effModel && (
              <button type="button" onClick={() => setModel(VOICE_RECOMMENDED[effective].model)} className="text-[11px] font-bold text-indigo-600">
                ⭐ استخدم الموصى به: {VOICE_RECOMMENDED[effective].model}
              </button>
            )}
          </label>
          <label className="space-y-1">
            <span className="text-xs font-bold text-gray-700">الصوت</span>
            {catalog && catalog.voices.length > 0 ? (
              <select value={effVoice} onChange={(e) => setVoice(e.target.value)} className={select}>
                {catalog.voices.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.id === VOICE_RECOMMENDED[effective as 'openai' | 'gemini' | 'elevenlabs']?.voice ? '⭐ ' : ''}
                    {v.label}
                  </option>
                ))}
              </select>
            ) : (
              <input
                value={voice}
                onChange={(e) => setVoice(e.target.value)}
                dir="ltr"
                placeholder="Voice ID من حساب ElevenLabs"
                className={select}
              />
            )}
            {effective === 'elevenlabs' && !hasStoredKey && (
              <span className="text-[11px] text-gray-500">احفظ المفتاح الأول عشان قائمة أصواتك تظهر هنا، أو الصق Voice ID.</span>
            )}
          </label>
        </div>
      )}

      {/* Preview */}
      <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-3">
        <span className="text-xs font-bold text-gray-700">جملة التجربة</span>
        <textarea value={sample} onChange={(e) => setSample(e.target.value)} rows={2} className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-white text-sm" />
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={preview}
            disabled={busy}
            className="px-5 py-2.5 rounded-xl bg-pink-600 hover:bg-pink-700 text-white font-bold text-sm flex items-center gap-2 disabled:opacity-60"
          >
            {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : playing ? <Square className="w-4 h-4" /> : <Play className="w-4 h-4" />}
            {playing ? 'إيقاف' : 'استمع للصوت'}
          </button>
        </div>
      </div>

      {/* Listening & images */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="p-4 rounded-2xl border border-gray-200 space-y-2">
          <span className="font-black text-sm flex items-center gap-1.5">
            <Ear className="w-4 h-4 text-emerald-600" /> سماع الطفل وتقييم نطقه
          </span>
          <select value={audioAI} onChange={(e) => setAudioAI(e.target.value as typeof audioAI)} className={select}>
            <option value="auto">تلقائي (أي مزود متاح)</option>
            <option value="gemini">Gemini — بيحكم على النطق من الصوت نفسه (الأدق)</option>
            <option value="openai">OpenAI — تفريغ الكلام ثم تقييم</option>
          </select>
          <p className="text-[11px] text-gray-500">
            متاح: Gemini {cfg.keys.gemini ? '✓' : '✗'} • OpenAI {cfg.keys.openai ? '✓' : '✗'}. لو مفيش مفتاح منهم، المنصة بتستخدم التعرّف على الكلام من المتصفح.
          </p>
        </div>
        <div className="p-4 rounded-2xl border border-gray-200 space-y-2">
          <span className="font-black text-sm flex items-center gap-1.5">
            <ImageIcon className="w-4 h-4 text-indigo-600" /> الصور التوضيحية (المكالمة والجلسات)
          </span>
          <select value={imageProvider} onChange={(e) => setImageProvider(e.target.value as typeof imageProvider)} className={select}>
            <option value="auto">تلقائي</option>
            <option value="gemini">Gemini</option>
            <option value="openai">OpenAI</option>
            <option value="none">إيقاف الصور</option>
          </select>
          {(imageProvider === 'gemini' || imageProvider === 'openai') && (
            <ModelPicker provider={imageProvider} kind="image" value={imageModel} onChange={setImageModel} />
          )}
          {imageProvider === 'auto' && <p className="text-[11px] text-gray-500">تلقائي = الموديل المرشح عند أول مزود ليه مفتاح. اختار مزود عشان تحدد الموديل بنفسك.</p>}
        </div>
      </div>

      {/* Realtime */}
      <div className="p-4 rounded-2xl border border-amber-200 bg-amber-50/40 space-y-3">
        <span className="font-black text-sm">⚡ المكالمة اللحظية (صوت ↔ صوت مباشر، أسرع رد ومقاطعة طبيعية)</span>
        <p className="text-[11px] text-gray-600">
          بتشتغل بـ Gemini Live أو OpenAI Realtime. لو فشلت لأي سبب، المكالمة بتكمّل تلقائياً بالطريقة العادية (الصوت اللي فوق).
        </p>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <label className="space-y-1">
            <span className="text-xs font-bold text-gray-700">المزود</span>
            <select value={rt.realtime_provider} onChange={(e) => setRt({ ...rt, realtime_provider: e.target.value as typeof rt.realtime_provider })} className={select}>
              <option value="auto">تلقائي (Gemini أولاً)</option>
              <option value="gemini">Gemini Live</option>
              <option value="openai">OpenAI Realtime</option>
              <option value="off">إيقاف (المكالمة العادية بس)</option>
            </select>
          </label>
          <label className="space-y-1">
            <span className="text-xs font-bold text-gray-700">أقصى مدة للمكالمة (دقيقة)</span>
            <input type="number" min={1} max={30} value={rt.realtime_max_minutes} onChange={(e) => setRt({ ...rt, realtime_max_minutes: Number(e.target.value) })} className={select} />
          </label>
          <span className="text-[11px] text-gray-500 self-end">الدقايق اليومية لكل باقة بتتحدد من صفحة الباقات (ميزة «المكالمة اللحظية»).</span>
          <label className="space-y-1 md:col-span-2">
            <span className="text-xs font-bold text-gray-700">موديل Gemini Live</span>
            <ModelPicker provider="gemini" kind="realtime" value={rt.realtime_model_gemini} onChange={(v) => setRt({ ...rt, realtime_model_gemini: v })} />
          </label>
          <label className="space-y-1">
            <span className="text-xs font-bold text-gray-700">صوت Gemini Live</span>
            <select value={rt.realtime_voice_gemini} onChange={(e) => setRt({ ...rt, realtime_voice_gemini: e.target.value })} className={select}>
              {cfg.catalog.gemini.voices.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.label}
                </option>
              ))}
            </select>
          </label>
          <label className="space-y-1 md:col-span-2">
            <span className="text-xs font-bold text-gray-700">موديل OpenAI Realtime</span>
            <ModelPicker provider="openai" kind="realtime" value={rt.realtime_model_openai} onChange={(v) => setRt({ ...rt, realtime_model_openai: v })} />
          </label>
          <label className="space-y-1">
            <span className="text-xs font-bold text-gray-700">صوت OpenAI Realtime</span>
            <select value={rt.realtime_voice_openai} onChange={(e) => setRt({ ...rt, realtime_voice_openai: e.target.value })} className={select}>
              {['marin', 'cedar', 'shimmer', 'coral', 'sage', 'alloy', 'ash', 'ballad', 'echo', 'verse'].map((v) => (
                <option key={v}>{v}</option>
              ))}
            </select>
          </label>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <button type="button" onClick={save} disabled={busy} className="px-6 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-black text-sm flex items-center gap-2 disabled:opacity-60">
          <Save className="w-4 h-4" /> اعتماد الصوت والإعدادات
        </button>
        {msg && (
          <span className={`text-xs font-bold flex items-center gap-1 ${msg.ok ? 'text-emerald-700' : 'text-rose-600'}`}>
            {msg.ok && <CheckCircle2 className="w-4 h-4" />} {msg.text}
          </span>
        )}
      </div>
    </div>
  );
}
