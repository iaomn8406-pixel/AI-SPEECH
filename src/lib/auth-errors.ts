export function translateAuthError(msg: string): string {
  const m = msg.toLowerCase();
  if (m.includes('invalid login')) return 'البريد الإلكتروني أو كلمة المرور غير صحيحة.';
  if (m.includes('email not confirmed')) return 'لم يتم تأكيد بريدك الإلكتروني بعد. افتح رسالة التأكيد في بريدك.';
  if (m.includes('already registered') || m.includes('already been registered')) return 'هذا البريد مسجل بالفعل. سجّل الدخول أو استعد كلمة المرور.';
  if (m.includes('password should be') || m.includes('weak')) return 'كلمة المرور ضعيفة. استخدم 8 أحرف على الأقل مع أرقام.';
  if (m.includes('rate limit') || m.includes('too many')) return 'محاولات كثيرة. انتظر دقيقة ثم حاول مرة أخرى.';
  if (m.includes('fetch')) return 'تعذر الاتصال بالخادم. تأكد من الإنترنت.';
  return msg;
}

export function safeNext(raw: string | null): string | null {
  if (!raw || !raw.startsWith('/') || raw.startsWith('//')) return null;
  return raw;
}

