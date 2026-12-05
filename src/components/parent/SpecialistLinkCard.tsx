'use client';

import React, { useEffect, useState } from 'react';
import { Stethoscope, Link2, Unlink, CheckCircle2 } from 'lucide-react';
import { AppStore } from '@/lib/store/app-store';
import { useStoreVersion } from '@/lib/store/use-store';

/** ولي الأمر يربط أطفاله بأخصائي بكوده (الأخصائي يشوف التقدم ويكتب أهداف) */
export default function SpecialistLinkCard() {
  const { version } = useStoreVersion();
  const profile = AppStore.getProfile();
  const [linkedName, setLinkedName] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!profile?.linked_specialist_id) {
      setLinkedName(null);
      return;
    }
    AppStore.listSpecialists().then((list) => {
      setLinkedName(list.find((s) => s.id === profile.linked_specialist_id)?.full_name || 'أخصائي');
    });
  }, [profile?.linked_specialist_id, version]);

  const link = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!code.trim()) return;
    setBusy(true);
    setMsg(null);
    try {
      const name = await AppStore.linkSpecialist(code);
      setMsg({ ok: true, text: `تم الربط مع ${name} ✓ — هيقدر يتابع تقدم أطفالك.` });
      setCode('');
    } catch (err) {
      setMsg({ ok: false, text: err instanceof Error ? err.message : 'كود غير صحيح' });
    } finally {
      setBusy(false);
    }
  };

  const unlink = async () => {
    if (!confirm('فك الارتباط بالأخصائي؟ لن يستطيع متابعة أطفالك بعد ذلك.')) return;
    setBusy(true);
    await AppStore.unlinkSpecialist();
    setBusy(false);
    setMsg({ ok: true, text: 'تم فك الارتباط.' });
  };

  if (!profile || profile.role !== 'parent') return null;

  return (
    <div className="bg-white rounded-3xl p-5 sm:p-6 border border-emerald-100 shadow-sm space-y-4">
      <div className="flex items-center gap-3">
        <span className="w-10 h-10 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
          <Stethoscope className="w-5 h-5" />
        </span>
        <div>
          <h2 className="font-black text-gray-900">الأخصائي المتابع</h2>
          <p className="text-xs text-gray-500">اربط حسابك بأخصائي التخاطب الخاص بطفلك بكود العيادة</p>
        </div>
      </div>

      {linkedName ? (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3 rounded-2xl bg-emerald-50 border border-emerald-200">
          <span className="text-sm font-bold text-emerald-900 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4" /> مرتبط مع: {linkedName}
          </span>
          <button
            type="button"
            onClick={unlink}
            disabled={busy}
            className="px-3 py-1.5 rounded-xl text-xs font-bold text-rose-700 bg-white border border-rose-200 flex items-center gap-1 justify-center"
          >
            <Unlink className="w-3.5 h-3.5" /> فك الارتباط
          </button>
        </div>
      ) : (
        <form onSubmit={link} className="flex flex-col sm:flex-row gap-2">
          <input
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase())}
            placeholder="مثال: DR-AMAL-1234"
            dir="ltr"
            className="flex-1 px-4 py-2.5 rounded-xl border border-gray-200 bg-gray-50 font-mono text-sm uppercase"
          />
          <button
            type="submit"
            disabled={busy || !code.trim()}
            className="px-5 py-2.5 rounded-xl bg-emerald-600 text-white font-bold text-sm flex items-center gap-1.5 justify-center disabled:opacity-60"
          >
            <Link2 className="w-4 h-4" /> ربط
          </button>
        </form>
      )}
      {msg && <p className={`text-xs font-bold ${msg.ok ? 'text-emerald-700' : 'text-rose-600'}`}>{msg.text}</p>}
    </div>
  );
}
