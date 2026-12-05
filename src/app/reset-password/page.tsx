'use client';

import React, { useEffect, useState } from 'react';
import Navbar from '@/components/layout/Navbar';
import { Lock, AlertCircle, CheckCircle2 } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { translateAuthError } from '@/lib/auth-errors';

export default function ResetPasswordPage() {
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);
  const [hasSession, setHasSession] = useState<boolean | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const sb = createClient();
    if (!sb) return setHasSession(false);
    sb.auth.getUser().then(({ data }) => setHasSession(Boolean(data.user)));
  }, []);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (password.length < 8 || !/[0-9]/.test(password)) return setError('8 أحرف على الأقل وتحتوي على أرقام.');
    if (password !== confirm) return setError('كلمتا المرور غير متطابقتين.');
    const sb = createClient();
    if (!sb) return;
    setLoading(true);
    const { error: err } = await sb.auth.updateUser({ password });
    setLoading(false);
    if (err) return setError(translateAuthError(err.message));
    setDone(true);
  };

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      <Navbar />
      <main className="flex-1 flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-white rounded-3xl p-6 sm:p-8 border border-gray-200 shadow-xl space-y-5">
          <h1 className="text-2xl font-black text-gray-900 text-center">تعيين كلمة مرور جديدة</h1>
          {hasSession === false && (
            <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-900">
              الرابط منتهي أو غير صالح. اطلب رابط استعادة جديد من{' '}
              <a href="/forgot-password" className="font-bold underline">
                هنا
              </a>
              .
            </div>
          )}
          {done ? (
            <div className="space-y-4 text-center">
              <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-2xl text-sm text-emerald-900 flex gap-2 justify-center">
                <CheckCircle2 className="w-5 h-5 text-emerald-600" />
                <span>تم تغيير كلمة المرور بنجاح.</span>
              </div>
              <a href="/login" className="inline-block px-6 py-2.5 rounded-xl bg-indigo-600 text-white font-bold text-sm">
                متابعة
              </a>
            </div>
          ) : (
            <form onSubmit={submit} className="space-y-4">
              {error && (
                <div className="p-3 bg-red-50 border border-red-200 text-red-700 rounded-xl text-xs flex items-center gap-2">
                  <AlertCircle className="w-4 h-4" />
                  {error}
                </div>
              )}
              {[
                { v: password, set: setPassword, label: 'كلمة المرور الجديدة' },
                { v: confirm, set: setConfirm, label: 'تأكيد كلمة المرور' },
              ].map((f) => (
                <div key={f.label}>
                  <label className="block text-xs font-bold text-gray-700 mb-1">{f.label}</label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-gray-400 absolute right-3.5 top-3.5" />
                    <input
                      type="password"
                      required
                      dir="ltr"
                      autoComplete="new-password"
                      value={f.v}
                      onChange={(e) => f.set(e.target.value)}
                      className="w-full pr-10 pl-4 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-sm text-right focus:outline-hidden focus:border-indigo-500"
                    />
                  </div>
                </div>
              ))}
              <button
                type="submit"
                disabled={loading || hasSession === false}
                className="w-full py-3 bg-indigo-600 text-white font-extrabold text-sm rounded-xl disabled:opacity-60 cursor-pointer"
              >
                {loading ? 'جاري الحفظ...' : 'حفظ كلمة المرور'}
              </button>
            </form>
          )}
        </div>
      </main>
    </div>
  );
}
