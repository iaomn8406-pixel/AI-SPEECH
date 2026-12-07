'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { RefreshCw, AlertTriangle, CheckCircle2 } from 'lucide-react';
import { MODEL_PRESETS, type ModelKind, type ModelProvider } from '@/lib/ai/model-presets';

const CUSTOM = '__custom__';
const cache = new Map<string, { live: string[] | null; reason?: string }>();

/**
 * اختيار الموديل من قايمة بدل الكتابة: المرشحة أولاً، وبعدها كل الموديلات المتاحة فعلاً في حسابك
 * عند المزود، وفي الآخر «موديل تاني» لو عايز تكتب اسم بنفسك.
 */
export default function ModelPicker({
  provider,
  kind,
  value,
  onChange,
  className = '',
}: {
  provider: ModelProvider;
  kind: ModelKind;
  value: string;
  onChange: (v: string) => void;
  className?: string;
}) {
  const ck = `${provider}:${kind}`;
  // النتيجة متخزنة لكل (مزود + استخدام)، والـ state بس عشان نعيد الرسم لما توصل
  const [, setVersion] = useState(0);
  const state = cache.get(ck) || null;
  const [refreshing, setRefreshing] = useState(false);
  const [typing, setTyping] = useState(false);
  const presets = MODEL_PRESETS[provider]?.[kind] || [];

  const fetchList = useCallback(
    () =>
      fetch(`/api/admin/ai-models?provider=${provider}&kind=${kind}`)
        .then((res) => res.json())
        .then((d) => cache.set(ck, { live: Array.isArray(d.live) ? (d.live as string[]) : null, reason: d.reason || d.error }))
        .catch(() => cache.set(ck, { live: null, reason: 'error' }))
        .then(() => setVersion((n) => n + 1)),
    [ck, provider, kind]
  );

  // أول مرة: بنجيب القايمة من حساب المزود (التحميل ظاهر لأن الكاش لسه فاضي)
  useEffect(() => {
    if (!cache.has(ck)) void fetchList();
  }, [ck, fetchList]);

  const refresh = async () => {
    setRefreshing(true);
    await fetchList();
    setRefreshing(false);
  };
  const loading = refreshing || !state;

  const live = state?.live || [];
  const others = live.filter((id) => !presets.some((p) => p.id === id));
  const known = presets.some((p) => p.id === value) || live.includes(value);
  const showInput = typing || (!!value && !known && !loading);
  const missing = !!value && state?.live && !state.live.includes(value);
  const base = 'w-full px-3 py-2.5 rounded-xl border border-gray-200 bg-gray-50 text-sm';

  return (
    <div className={`space-y-1.5 ${className}`}>
      <div className="flex gap-2">
        <select
          value={showInput ? CUSTOM : value}
          onChange={(e) => {
            if (e.target.value === CUSTOM) {
              setTyping(true);
              return;
            }
            setTyping(false);
            onChange(e.target.value);
          }}
          className={`${base} min-w-0`}
          dir="ltr"
        >
          {!value && <option value="">— اختار موديل —</option>}
          {presets.length > 0 && (
            <optgroup label="المرشحة">
              {presets.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.id} — {p.note}
                </option>
              ))}
            </optgroup>
          )}
          {others.length > 0 && (
            <optgroup label={`كل الموديلات المتاحة في حسابك (${others.length})`}>
              {others.map((id) => (
                <option key={id} value={id}>
                  {id}
                </option>
              ))}
            </optgroup>
          )}
          <option value={CUSTOM}>✏️ موديل تاني (هكتبه بنفسي)</option>
        </select>
        <button
          type="button"
          onClick={refresh}
          disabled={loading}
          aria-label="تحديث قايمة الموديلات من حسابك"
          title="تحديث القايمة من حسابك"
          className="px-3 rounded-xl border border-gray-200 bg-white text-gray-600 hover:bg-gray-50 shrink-0 disabled:opacity-50"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
        </button>
      </div>

      {showInput && (
        <input
          value={value}
          onChange={(e) => onChange(e.target.value.trim())}
          placeholder="اكتب اسم الموديل بالظبط"
          className={`${base} font-mono`}
          dir="ltr"
          autoFocus={typing}
        />
      )}

      {state?.live && !missing && value && (
        <p className="text-[11px] font-bold text-emerald-700 flex items-center gap-1">
          <CheckCircle2 className="w-3.5 h-3.5" /> الموديل ده متاح في حسابك
        </p>
      )}
      {missing && (
        <p className="text-[11px] font-bold text-amber-700 flex items-center gap-1">
          <AlertTriangle className="w-3.5 h-3.5 shrink-0" /> الموديل ده مش ظاهر في حسابك (ممكن يكون اتقفل أو اسمه غلط). اختار واحد من القايمة.
        </p>
      )}
      {state && !state.live && state.reason === 'no_key' && (
        <p className="text-[11px] text-gray-500">احفظ مفتاح المزود الأول عشان تظهر كل الموديلات المتاحة في حسابك.</p>
      )}
      {state && !state.live && state.reason && state.reason !== 'no_key' && (
        <p className="text-[11px] text-gray-500">تعذر جلب القايمة من المزود دلوقتي، فظاهر المرشحة بس.</p>
      )}
    </div>
  );
}
