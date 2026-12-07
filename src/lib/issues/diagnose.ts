/**
 * تشخيص مبدئي للمشكلة بقواعد ثابتة: «يعني إيه» + «الحل المتوقع».
 * ده للأدمن بس (العميل مابيشوفش أي سبب).
 */
export interface IssueLike {
  kind: string;
  title: string;
  message: string | null;
  page: string | null;
  details: Record<string, unknown>;
}

export interface Diagnosis {
  area: string;
  meaning: string;
  fix: string;
  userSide?: boolean;
}

export function diagnose(i: IssueLike): Diagnosis {
  const t = `${i.title}\n${i.message || ''}`;
  const status = Number(i.details?.status) || 0;
  const endpoint = String(i.details?.endpoint || '');

  if (i.kind === 'report')
    return { area: 'بلاغ من العميل', meaning: 'العميل كتب المشكلة بنفسه. اقرا كلامه وبص على «آخر حاجات عملها» عشان تعرف كان فين.', fix: 'جرّب نفس الخطوات من حساب تجريبي، ولو اتكررت ابعت التقرير للمطوّر.' };

  if (/NotAllowedError|Permission denied|PermissionDismissed/i.test(t))
    return { area: 'صلاحيات المايك/الكاميرا', meaning: 'العميل (أو المتصفح) رفض إذن المايك أو الكاميرا.', fix: 'مش عطل في المنصة. لو بتتكرر كتير: وضّح للعميل إزاي يسمح للمايك من إعدادات المتصفح.', userSide: true };
  if (/NotFoundError: Requested device|NotReadableError|Could not start (audio|video) source/i.test(t))
    return { area: 'جهاز العميل', meaning: 'المايك/الكاميرا مش موجودة أو برنامج تاني ماسكها.', fix: 'مش عطل في المنصة. العميل يقفل البرامج التانية (زووم/واتساب) أو يجرّب جهاز تاني.', userSide: true };
  if (/Failed to fetch|NetworkError|Load failed|ERR_INTERNET/i.test(t))
    return { area: 'اتصال الإنترنت', meaning: 'الطلب ماوصلش للسيرفر خالص (النت فصل أو ضعيف).', fix: 'غالباً من نت العميل. لو كتير من عملاء مختلفين في نفس الوقت: اتأكد إن الموقع/Supabase شغالين.', userSide: true };
  if (/ChunkLoadError|Loading chunk|Failed to fetch dynamically imported module|Importing a module script failed/i.test(t))
    return { area: 'تحديث المنصة', meaning: 'العميل كان فاتح نسخة قديمة من الموقع وإحنا نزلنا تحديث، فملف ناقص.', fix: 'بتتحل لوحدها لما العميل يعمل Refresh. مفيش حاجة تتعمل.' };
  if (/Hydration|hydrat|did not match/i.test(t))
    return { area: 'عرض الصفحة', meaning: 'الصفحة اترسمت على السيرفر بشكل مختلف عن المتصفح (غالباً تاريخ/وقت أو إضافة في المتصفح بتغيّر الصفحة).', fix: 'لو على صفحة واحدة بس: ابعتها للمطوّر. لو متفرقة: غالباً إضافة ترجمة في متصفح العميل.' };

  if (i.kind === 'api') {
    const table = String(i.details?.table || '');
    if (/42501|row-level security|permission denied/i.test(t))
      return { area: `صلاحيات قاعدة البيانات${table ? ` (${table})` : ''}`, meaning: 'العميل حاول يقرا/يكتب حاجة القواعد (RLS) مانعاه منها.', fix: 'لو المفروض مسموحله: سياسة RLS ناقصة في supabase/schema.sql — ابعت التقرير للمطوّر. لو مش مسموحله: الزرار نفسه مايظهرش له.' };
    if (/42P01|does not exist|PGRST20[0-9]|Could not find the (table|function)|schema cache/i.test(t))
      return { area: 'قاعدة البيانات مش متحدثة', meaning: 'الكود بيطلب جدول/دالة مش موجودة في قاعدة البيانات.', fix: 'شغّل ملف supabase/schema.sql كامل في SQL Editor في Supabase. غالباً دي بتحلها فوراً.' };
    if (/23505|duplicate key/i.test(t)) return { area: 'بيانات مكررة', meaning: 'العميل حاول يضيف حاجة موجودة قبل كده.', fix: 'لو العميل مش غلطان: الواجهة لازم تمنع التكرار أو تعرض رسالة واضحة — ابعت للمطوّر.' };
    if (/23514|check constraint|violates/i.test(t)) return { area: 'بيانات مش صالحة', meaning: 'العميل بعت قيمة مرفوضة من قاعدة البيانات (طويلة أو ناقصة).', fix: 'الواجهة محتاجة تتحقق من البيانات قبل الإرسال — ابعت للمطوّر.' };
    if (/\/api\/ai\//.test(endpoint) && status >= 500)
      return { area: 'الذكاء الاصطناعي', meaning: 'مزود الـ AI (OpenAI/Gemini) رجّع خطأ أو مفتاحه مش شغال/الرصيد خلص.', fix: 'من «الذكاء الاصطناعي» في لوحة الإدارة: اتأكد إن المفتاح صح والرصيد موجود والموديل مكتوب صح. الرسالة تحت فيها رد المزود.' };
    if (status === 504 || /timeout|timed out/i.test(t)) return { area: 'بطء السيرفر', meaning: 'الطلب أخد وقت أطول من المسموح.', fix: 'لو على AI: موديل أسرع أو رد أقصر. غير كده: ابعت للمطوّر.' };
    if (status >= 500) return { area: 'السيرفر', meaning: `السيرفر وقع وهو بينفذ ${endpoint || 'الطلب'}.`, fix: 'شوف Logs في Vercel في نفس التوقيت، وابعت التقرير للمطوّر.' };
  }

  if (/Cannot read properties of (undefined|null)|undefined is not an object|is not a function|is null/i.test(t))
    return { area: 'كود الصفحة', meaning: 'الصفحة حاولت تستخدم بيانات لسه ماوصلتش أو ناقصة.', fix: 'عطل في الكود — ابعت التقرير (فيه السطر بالظبط في «التفاصيل التقنية») للمطوّر.' };
  if (/QuotaExceeded|localStorage|sessionStorage/i.test(t)) return { area: 'تخزين المتصفح', meaning: 'متصفح العميل قافل التخزين (وضع التصفح الخفي غالباً).', fix: 'غالباً مش محتاجة حاجة.', userSide: true };
  if (/AudioContext|play\(\) failed|NotSupportedError/i.test(t)) return { area: 'الصوت', meaning: 'المتصفح منع تشغيل الصوت قبل ما العميل يدوس على الصفحة، أو الصيغة مش مدعومة.', fix: 'لو على iPhone/Safari: ابعت للمطوّر عشان يشغّل الصوت بعد ضغطة العميل.' };

  return { area: 'غير معروف', meaning: 'خطأ في المتصفح مش متصنف.', fix: 'ابعت التقرير كامل للمطوّر (Claude) وهو هيعرف من التفاصيل التقنية.' };
}
