'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Users, Copy, Check, Loader2, UserPlus, X, KeyRound, Crown } from 'lucide-react';
import { AppStore } from '@/lib/store/app-store';
import { useStoreVersion } from '@/lib/store/use-store';
import { WhatsAppIcon } from '@/components/site/BrandIcons';

interface Member {
  user_id: string;
  full_name: string;
  relation: string;
  is_owner: boolean;
}

const RELATIONS = ['الأب', 'الأم', 'الجدة', 'الجد', 'الخالة/العمة', 'جليسة الأطفال'];

/**
 * العيلة: ولي الأمر يدعو الأب/الأم/الجدة يتابعوا نفس الطفل ويتدربوا معاه من حساباتهم.
 * الدعوة بكود صالح 7 أيام ومرة واحدة. فرد العيلة مايقدرش يمسح الطفل أو يعدّل بياناته.
 */
export default function FamilyCard() {
  const { version } = useStoreVersion();
  const me = AppStore.getProfile()?.id;
  const children = AppStore.getChildren();
  const enabled = AppStore.getSettings().parent_features?.caregivers !== false;
  const [childId, setChildId] = useState<string>(() => AppStore.getActiveChild()?.id || children[0]?.id || '');
  const [members, setMembers] = useState<Member[] | null>(null);
  const [relation, setRelation] = useState(RELATIONS[0]);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [joinCode, setJoinCode] = useState('');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const child = children.find((c) => c.id === childId);
  const owner = child?.parent_id === me;

  const load = useCallback(() => {
    if (!childId || !AppStore.supabase) return;
    AppStore.supabase.rpc('child_family', { p_child: childId }).then(({ data }) => setMembers((data as Member[]) || []));
  }, [childId]);
  useEffect(() => {
    const t = setTimeout(load, 0);
    return () => clearTimeout(t);
  }, [load, version]);

  if (!enabled) return null;

  const invite = async () => {
    setBusy(true);
    setMsg(null);
    const { data, error } = await AppStore.supabase!.rpc('create_caregiver_invite', { p_child: childId, p_relation: relation });
    setBusy(false);
    if (error) return setMsg({ ok: false, text: error.message.includes('أقصى') ? error.message : 'تعذر عمل الدعوة' });
    setCode(String(data));
  };

  const join = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    setBusy(true);
    const { error } = await AppStore.supabase!.rpc('accept_caregiver_invite', { p_code: joinCode.trim().toUpperCase() });
    setBusy(false);
    if (error) return setMsg({ ok: false, text: /غلط|انتهى|أصلاً|أولياء/.test(error.message) ? error.message : 'الكود مش صحيح' });
    setJoinCode('');
    setMsg({ ok: true, text: 'تمام! الطفل اتضاف لحسابك ✓' });
    await AppStore.hydrate(true);
  };

  const remove = async (m: Member) => {
    if (!confirm(m.user_id === me ? 'تخرج من متابعة الطفل ده؟' : `تشيل ${m.full_name || 'الفرد ده'} من متابعة ${child?.name}؟`)) return;
    await AppStore.supabase!.rpc('remove_caregiver', { p_child: childId, p_user: m.user_id });
    if (m.user_id === me) await AppStore.hydrate(true);
    load();
  };

  const shareText = `انضم معايا لمتابعة ${child?.name || 'طفلنا'} على منصة نُطق 💚\nسجّل حساب ولي أمر، وبعدين من «الإعدادات» ← «العيلة» اكتب الكود: ${code}`;

  return (
    <section className="bg-white rounded-3xl p-5 sm:p-6 border border-gray-200 shadow-sm space-y-4">
      <div>
        <h2 className="font-black text-lg text-gray-900 flex items-center gap-2">
          <Users className="w-5 h-5 text-indigo-600" /> العيلة
        </h2>
        <p className="text-xs text-gray-500 mt-1">ضيف الأب أو الأم أو الجدة يتابعوا نفس الطفل ويتدربوا معاه من موبايلاتهم. كل واحد بحسابه، ومحدش منهم يقدر يمسح الطفل.</p>
      </div>

      {children.length > 0 && (
        <>
          {children.length > 1 && (
            <select value={childId} onChange={(e) => (setChildId(e.target.value), setCode(''))} className="w-full sm:w-auto px-3 py-2.5 rounded-xl border border-gray-200 bg-gray-50 text-sm font-bold">
              {children.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.avatar} {c.name}
                </option>
              ))}
            </select>
          )}

          <div className="space-y-2">
            {members === null ? (
              <Loader2 className="w-5 h-5 animate-spin text-indigo-600" />
            ) : (
              members.map((m) => (
                <div key={m.user_id} className="flex items-center gap-3 p-3 rounded-2xl bg-slate-50 border border-gray-100">
                  <span className="w-9 h-9 rounded-full bg-indigo-100 text-indigo-700 font-black flex items-center justify-center shrink-0">{(m.full_name || '؟').slice(0, 1)}</span>
                  <span className="flex-1 min-w-0">
                    <span className="block text-sm font-black text-gray-900 truncate">
                      {m.full_name || 'بدون اسم'} {m.user_id === me && <span className="text-xs text-gray-500">(إنت)</span>}
                    </span>
                    <span className="block text-[11px] text-gray-500">{m.relation}</span>
                  </span>
                  {m.is_owner ? (
                    <Crown className="w-4 h-4 text-amber-500 shrink-0" aria-label="صاحب الحساب" />
                  ) : (owner || m.user_id === me) && (
                    <button type="button" onClick={() => remove(m)} aria-label={m.user_id === me ? 'خروج' : 'شيل'} className="p-2 rounded-lg text-rose-600 hover:bg-rose-50 shrink-0">
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>
              ))
            )}
          </div>

          {owner && (
            <div className="rounded-2xl border border-dashed border-indigo-200 p-4 space-y-3">
              {code ? (
                <>
                  <p className="text-sm font-bold text-gray-800">ابعت الكود ده لـ{relation} (صالح 7 أيام ولمرة واحدة):</p>
                  <div className="flex flex-wrap items-center gap-2">
                    <span dir="ltr" className="px-4 py-2.5 rounded-xl bg-indigo-50 text-indigo-800 font-mono font-black text-xl tracking-[0.25em]">
                      {code}
                    </span>
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          await navigator.clipboard.writeText(code);
                          setCopied(true);
                          setTimeout(() => setCopied(false), 1500);
                        } catch {
                          /* */
                        }
                      }}
                      className="px-3 py-2.5 rounded-xl bg-slate-100 text-sm font-bold flex items-center gap-1.5"
                    >
                      {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />} {copied ? 'اتنسخ' : 'نسخ'}
                    </button>
                    <a href={`https://wa.me/?text=${encodeURIComponent(shareText)}`} target="_blank" rel="noopener noreferrer" className="px-3 py-2.5 rounded-xl bg-[#25D366] text-white text-sm font-bold flex items-center gap-1.5">
                      <WhatsAppIcon className="w-4 h-4" /> ابعته واتساب
                    </a>
                  </div>
                </>
              ) : (
                <div className="flex flex-col sm:flex-row gap-2">
                  <select value={relation} onChange={(e) => setRelation(e.target.value)} className="px-3 py-2.5 rounded-xl border border-gray-200 bg-gray-50 text-sm font-bold">
                    {RELATIONS.map((r) => (
                      <option key={r}>{r}</option>
                    ))}
                  </select>
                  <button type="button" onClick={invite} disabled={busy} className="px-4 py-2.5 rounded-xl bg-indigo-600 text-white text-sm font-bold flex items-center justify-center gap-1.5 disabled:opacity-60">
                    {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <UserPlus className="w-4 h-4" />} ادعي فرد من العيلة
                  </button>
                </div>
              )}
            </div>
          )}
        </>
      )}

      <form onSubmit={join} className="rounded-2xl bg-slate-50 border border-gray-100 p-4 space-y-2">
        <p className="text-sm font-bold text-gray-800 flex items-center gap-1.5">
          <KeyRound className="w-4 h-4 text-indigo-600" /> عندك كود من ولي أمر تاني؟
        </p>
        <div className="flex gap-2">
          <input
            value={joinCode}
            onChange={(e) => setJoinCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8))}
            dir="ltr"
            placeholder="XXXXXXXX"
            aria-label="كود الدعوة"
            className="flex-1 min-w-0 px-3 py-2.5 rounded-xl border border-gray-200 bg-white text-sm font-mono tracking-widest text-center"
          />
          <button type="submit" disabled={joinCode.length !== 8 || busy} className="px-4 py-2.5 rounded-xl bg-indigo-600 text-white text-sm font-bold disabled:opacity-50">
            انضم
          </button>
        </div>
      </form>
      {msg && <p className={`text-sm font-bold ${msg.ok ? 'text-emerald-700' : 'text-rose-600'}`}>{msg.text}</p>}
    </section>
  );
}
