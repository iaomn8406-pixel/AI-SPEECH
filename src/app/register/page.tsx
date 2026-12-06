'use client';

import React, { useState } from 'react';
import Navbar from '@/components/layout/Navbar';
import Footer from '@/components/layout/Footer';
import MobileNav from '@/components/layout/MobileNav';
import BrandLogo from '@/components/common/BrandLogo';
import { AppStore } from '@/lib/store/app-store';
import { createClient } from '@/lib/supabase/client';
import { translateAuthError } from '@/lib/auth-errors';
import { 
  Sparkles, 
  Mail, 
  Lock, 
  User, 
  ArrowLeft, 
  Stethoscope, 
  Ticket, 
  CheckCircle2, 
  AlertCircle, 
  Building2, 
  HeartHandshake,
  UserCheck
} from 'lucide-react';

export default function RegisterPage() {
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [role, setRole] = useState<'parent' | 'specialist'>('parent');
  
  // Parent registration mode: with specialist invitation code, or independent family
  const [parentRegMode, setParentRegMode] = useState<'with_code' | 'independent'>('with_code');
  const [promoCode, setPromoCode] = useState('');
  const [promoVerified, setPromoVerified] = useState<{ valid: boolean; specialistName?: string } | null>(null);

  // Specialist specific fields
  const [specialization, setSpecialization] = useState('أخصائي تخاطب وتعديل سلوك');
  const [clinicName, setClinicName] = useState('');

  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const [emailSent, setEmailSent] = useState(false);
  const promoTimer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const refCode = React.useRef('');

  // رابط دعوة الأخصائي: /register?code=DR-XXXX-1234
  React.useEffect(() => {
    const sp = new URLSearchParams(window.location.search);
    // رابط دعوة من صديق: /register?ref=N1234567 (بيتحفظ لو المستخدم لف في الموقع قبل التسجيل)
    const ref = sp.get('ref') || sessionStorage.getItem('nutq_ref') || '';
    if (ref) {
      refCode.current = ref.toUpperCase().slice(0, 20);
      try {
        sessionStorage.setItem('nutq_ref', refCode.current);
      } catch {
        /* ignore */
      }
    }
    const code = sp.get('code');
    if (code) {
      setRole('parent');
      setParentRegMode('with_code');
      handlePromoChange(code.toUpperCase());
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handlePromoChange = (val: string) => {
    setPromoCode(val);
    setErrorMsg('');
    if (promoTimer.current) clearTimeout(promoTimer.current);
    if (val.trim().length < 4) {
      setPromoVerified(null);
      return;
    }
    promoTimer.current = setTimeout(async () => {
      const name = await AppStore.checkPromoCode(val);
      setPromoVerified(name ? { valid: true, specialistName: name } : { valid: false });
    }, 400);
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    const supabase = createClient();
    if (!supabase) {
      setErrorMsg('قاعدة البيانات غير مربوطة بعد. راجع إعداد متغيرات Supabase.');
      return;
    }
    if (fullName.trim().length < 3) {
      setErrorMsg('اكتب الاسم بالكامل.');
      return;
    }
    if (password.length < 8 || !/[0-9]/.test(password) || !/[^0-9]/.test(password)) {
      setErrorMsg('كلمة المرور لازم تكون 8 أحرف على الأقل وفيها حروف وأرقام.');
      return;
    }
    if (password !== confirmPassword) {
      setErrorMsg('كلمتا المرور غير متطابقتين.');
      return;
    }

    setIsLoading(true);
    let linkedCode = '';
    if (role === 'parent' && parentRegMode === 'with_code') {
      const name = await AppStore.checkPromoCode(promoCode);
      if (!name) {
        setErrorMsg('كود الأخصائي غير صحيح. تأكد منه أو اختر "تسجيل فردي مستقل".');
        setIsLoading(false);
        return;
      }
      linkedCode = promoCode.trim().toUpperCase();
    }

    const cleanEmail = email.trim().toLowerCase();
    const { data, error } = await supabase.auth.signUp({
      email: cleanEmail,
      password,
      options: {
        emailRedirectTo: `${window.location.origin}/auth/callback?next=${role === 'specialist' ? '/specialist' : '/parent'}`,
        data: {
          full_name: fullName.trim(),
          role,
          promo_code: linkedCode || undefined,
          specialization: role === 'specialist' ? specialization.trim() : undefined,
          clinic_name: role === 'specialist' ? clinicName.trim() : undefined,
          latin_name: cleanEmail.split('@')[0],
          ref: refCode.current || undefined,
        },
      },
    });

    if (error) {
      setErrorMsg(translateAuthError(error.message));
      setIsLoading(false);
      return;
    }

    // Supabase بيرجع user بدون identities لو الإيميل مسجل قبل كده
    if (data.user && data.user.identities && data.user.identities.length === 0) {
      setErrorMsg('هذا البريد مسجل بالفعل. سجّل الدخول أو استعد كلمة المرور.');
      setIsLoading(false);
      return;
    }

    if (data.session) {
      await fetch('/api/auth/bootstrap', { method: 'POST' }).catch(() => null);
      await AppStore.hydrate(true);
      window.location.href = AppStore.isAdmin() ? '/admin' : role === 'parent' ? '/parent/children/new?welcome=1' : '/specialist';
      return;
    }

    setIsLoading(false);
    setEmailSent(true);
  };

  if (emailSent) {
    return (
      <div className="min-h-screen flex flex-col bg-slate-50">
        <Navbar />
        <main className="flex-1 flex items-center justify-center p-4">
          <div className="max-w-md w-full bg-white rounded-3xl p-6 sm:p-8 border border-gray-200 shadow-xl text-center space-y-4">
            <div className="w-14 h-14 mx-auto rounded-2xl bg-emerald-100 text-emerald-700 flex items-center justify-center">
              <Mail className="w-7 h-7" />
            </div>
            <h1 className="text-xl font-black text-gray-900">تأكيد البريد الإلكتروني</h1>
            <p className="text-sm text-gray-600 leading-relaxed">
              أرسلنا رسالة تأكيد إلى <span dir="ltr" className="font-bold">{email}</span>. افتح الرسالة واضغط على رابط التفعيل،
              ثم سجّل الدخول. (لو مش لاقيها شوف مجلد Spam)
            </p>
            <a href="/login" className="inline-block px-6 py-2.5 rounded-xl bg-indigo-600 text-white font-bold text-sm">
              الذهاب لتسجيل الدخول
            </a>
          </div>
        </main>
        <Footer />
        <MobileNav />
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      <Navbar />

      <main className="flex-1 flex items-center justify-center p-4 sm:p-6 lg:p-8">
        <div className="max-w-md w-full bg-white rounded-3xl p-6 sm:p-8 border border-gray-200 shadow-xl space-y-6">
          
          <div className="text-center space-y-2">
            <div className="flex justify-center mb-1">
              <BrandLogo size="md" showSlogan={false} />
            </div>
            <h1 className="text-xl sm:text-2xl font-black text-gray-900">إنشاء حساب جديد</h1>
            <p className="text-xs text-gray-500">انضم لمنصة نُطق لتأهيل الكلام والنطق بالذكاء الاصطناعي</p>
          </div>

          <form onSubmit={handleRegister} className="space-y-4">
            
            {/* Account Type Selector */}
            <div className="grid grid-cols-2 gap-2 p-1 bg-gray-100 rounded-2xl">
              <button
                type="button"
                onClick={() => {
                  setRole('parent');
                  setErrorMsg('');
                }}
                className={`py-2 text-xs font-black rounded-xl transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                  role === 'parent' ? 'bg-white text-indigo-700 shadow-xs' : 'text-gray-500'
                }`}
              >
                <User className="w-3.5 h-3.5" />
                <span>ولي أمر (Parent)</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setRole('specialist');
                  setErrorMsg('');
                }}
                className={`py-2 text-xs font-black rounded-xl transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                  role === 'specialist' ? 'bg-white text-emerald-700 shadow-xs' : 'text-gray-500'
                }`}
              >
                <Stethoscope className="w-3.5 h-3.5" />
                <span>أخصائي (Specialist)</span>
              </button>
            </div>

            {/* Parent Mode Options: Doctor Invitation Code OR Independent Registration */}
            {role === 'parent' && (
              <div className="space-y-3 pt-1">
                {parentRegMode === 'with_code' ? (
                  <div className="p-3.5 bg-gradient-to-br from-indigo-50/80 to-purple-50/50 rounded-2xl border border-indigo-100 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <label className="text-xs font-black text-indigo-950 flex items-center gap-1.5">
                        <Ticket className="w-3.5 h-3.5 text-indigo-600" />
                        <span>كود دعوة الطبيب / الأخصائي:</span>
                      </label>
                      <span className="text-[10px] font-bold text-indigo-600 bg-white px-2 py-0.5 rounded-full border border-indigo-100">
                        متابعة عيادية
                      </span>
                    </div>

                    <input
                      type="text"
                      required
                      value={promoCode}
                      onChange={(e) => handlePromoChange(e.target.value)}
                      placeholder="أدخل كود الأخصائي (مثال: DR-AMAL-1234)"
                      className="w-full px-3.5 py-2.5 bg-white border border-indigo-200 rounded-xl text-xs sm:text-sm font-mono text-gray-900 uppercase focus:outline-hidden focus:border-indigo-600"
                    />

                    {promoVerified?.valid && (
                      <div className="p-2 bg-emerald-50 text-emerald-900 border border-emerald-200 rounded-xl text-[11px] font-bold flex items-center gap-1.5 animate-fade-in">
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                        <span>تم التحقق: أنت تسجل مع ({promoVerified.specialistName}) ✓</span>
                      </div>
                    )}

                    {promoVerified && !promoVerified.valid && promoCode.length >= 4 && (
                      <p className="text-[11px] text-rose-600 font-bold flex items-center gap-1">
                        <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                        <span>كود غير موجود! تأكد من الكود أو اختر التسجيل المستقل.</span>
                      </p>
                    )}

                    <div className="pt-1 text-center">
                      <button
                        type="button"
                        onClick={() => {
                          setParentRegMode('independent');
                          setPromoCode('');
                          setErrorMsg('');
                        }}
                        className="text-xs text-indigo-600 hover:text-indigo-800 font-black underline cursor-pointer"
                      >
                        لست تابعاً لطبيب؟ اضغط هنا للتسجيل الفردي المستقل
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="p-3.5 bg-emerald-50/70 rounded-2xl border border-emerald-200 space-y-2 animate-fade-in">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-black text-emerald-950 flex items-center gap-1.5">
                        <UserCheck className="w-4 h-4 text-emerald-600" />
                        <span>تسجيل فردي مستقل (تدريب منزلي ذكي)</span>
                      </span>
                      <span className="text-[10px] font-bold text-emerald-700 bg-white px-2 py-0.5 rounded-full border border-emerald-100">
                        مفعل
                      </span>
                    </div>
                    <p className="text-[11px] text-emerald-800 leading-relaxed">
                      رائع! ستتولى أنت الإشراف المباشر على طفلك بالمنزل باستخدام أخصائية الذكاء الاصطناعي وجلسات النطق التفاعلية ومدرب القراءة دون الحاجة لعيادة.
                    </p>
                    <div className="pt-1 text-center">
                      <button
                        type="button"
                        onClick={() => {
                          setParentRegMode('with_code');
                          setErrorMsg('');
                        }}
                        className="text-xs text-emerald-700 hover:text-emerald-900 font-bold underline cursor-pointer"
                      >
                        معي كود من طبيب؟ العودة لإدخال كود الدعوة
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Specialist Profile Details */}
            {role === 'specialist' && (
              <div className="space-y-3 p-3.5 bg-emerald-50/50 rounded-2xl border border-emerald-100 animate-fade-in">
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">التخصص الدقيق</label>
                  <input
                    type="text"
                    required
                    value={specialization}
                    onChange={(e) => setSpecialization(e.target.value)}
                    placeholder="استشاري تخاطب، عسر قراءة، تعديل سلوك..."
                    className="w-full px-3.5 py-2 bg-white border border-gray-200 rounded-xl text-xs text-gray-900 focus:outline-hidden focus:border-emerald-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">اسم العيادة أو المركز (اختياري)</label>
                  <input
                    type="text"
                    value={clinicName}
                    onChange={(e) => setClinicName(e.target.value)}
                    placeholder="عيادة الأمل للتخاطب..."
                    className="w-full px-3.5 py-2 bg-white border border-gray-200 rounded-xl text-xs text-gray-900 focus:outline-hidden focus:border-emerald-600"
                  />
                </div>
                <p className="text-[10px] text-gray-500">
                  ✨ سيتم إنشاء كود دعوة تلقائي لحسابك في لوحتك فور التسجيل لتدعو به طلابك وأطفال عيادتك.
                </p>
              </div>
            )}

            {errorMsg && (
              <div className="p-3 bg-rose-50 text-rose-800 border border-rose-200 rounded-xl text-xs font-bold leading-relaxed flex items-start gap-2">
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                <span>{errorMsg}</span>
              </div>
            )}

            <div>
              <label className="block text-xs font-bold text-gray-700 mb-1">الاسم الكامل</label>
              <div className="relative">
                <User className="w-4 h-4 text-gray-400 absolute right-3.5 top-3.5" />
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="الاسم الثلاثي..."
                  className="w-full pr-10 pl-4 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-xs sm:text-sm focus:outline-hidden focus:border-indigo-500 text-gray-900"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-gray-700 mb-1">البريد الإلكتروني</label>
              <div className="relative">
                <Mail className="w-4 h-4 text-gray-400 absolute right-3.5 top-3.5" />
                <input
                  type="email"
                  required
                  dir="ltr"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@example.com"
                  className="w-full pr-10 pl-4 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-xs sm:text-sm focus:outline-hidden focus:border-indigo-500 text-gray-900"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-gray-700 mb-1">كلمة المرور</label>
              <div className="relative">
                <Lock className="w-4 h-4 text-gray-400 absolute right-3.5 top-3.5" />
                <input
                  type="password"
                  required
                  dir="ltr"
                  autoComplete="new-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full pr-10 pl-4 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-xs sm:text-sm focus:outline-hidden focus:border-indigo-500 text-gray-900"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-gray-700 mb-1">تأكيد كلمة المرور</label>
              <div className="relative">
                <Lock className="w-4 h-4 text-gray-400 absolute right-3.5 top-3.5" />
                <input
                  type="password"
                  required
                  dir="ltr"
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full pr-10 pl-4 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-xs sm:text-sm focus:outline-hidden focus:border-indigo-500 text-gray-900 text-right"
                />
              </div>
              <p className="text-[10px] text-gray-400 mt-1">8 أحرف على الأقل وتحتوي على حروف وأرقام.</p>
            </div>

            <button
              type="submit"
              disabled={isLoading}
              className="w-full py-3 bg-gradient-to-r from-indigo-600 via-purple-600 to-pink-600 text-white font-black text-sm rounded-xl shadow-md hover:brightness-105 active:scale-95 transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
            >
              <span>{isLoading ? 'جاري إنشاء الحساب...' : 'إنشاء الحساب والبدء فوراً'}</span>
              <ArrowLeft className="w-4 h-4" />
            </button>
          </form>

          <p className="text-center text-xs text-gray-500">
            لديك حساب بالفعل؟{' '}
            <a href="/login" className="font-bold text-indigo-600 hover:underline">
              تسجيل الدخول
            </a>
          </p>
        </div>
      </main>

      <Footer />
      <MobileNav />
    </div>
  );
}
