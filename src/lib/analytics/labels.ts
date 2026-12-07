/** أسماء عربية لمصادر الزيارات والأجهزة والصفحات */
const SOURCES: Record<string, string> = {
  direct: 'دخول مباشر (كتب الرابط أو من المفضلة)',
  google: 'جوجل',
  facebook: 'فيسبوك',
  instagram: 'إنستجرام',
  'x / twitter': 'X (تويتر)',
  whatsapp: 'واتساب',
  tiktok: 'تيك توك',
  youtube: 'يوتيوب',
  bing: 'Bing',
  linkedin: 'لينكدإن',
  snapchat: 'سناب شات',
};
export const sourceLabel = (s: string) => SOURCES[s] || s;

export const deviceLabel = (d: string) => ({ mobile: 'موبايل', tablet: 'تابلت', desktop: 'كمبيوتر' })[d] || 'مش معروف';

const PAGES: Record<string, string> = {
  '/': 'الرئيسية',
  '/login': 'تسجيل الدخول',
  '/register': 'إنشاء حساب',
  '/pricing': 'الباقات',
  '/parent': 'لوحة ولي الأمر',
  '/parent/assessment': 'تحديد المستوى',
  '/parent/consultation': 'المستشار الذكي',
  '/parent/progress': 'تقارير التقدم',
  '/parent/children': 'ملفات الأطفال',
  '/parent/children/new': 'إضافة طفل',
  '/sessions': 'مكتبة الجلسات',
  '/specialists': 'دليل الأخصائيين',
  '/specialist': 'لوحة الأخصائي',
  '/videos': 'الفيديوهات',
  '/courses': 'الكورسات',
  '/books': 'الكتب',
  '/bookings': 'الحجوزات',
  '/messages': 'الرسائل',
  '/account': 'حسابي',
};
export function pageLabel(path: string) {
  if (PAGES[path]) return PAGES[path];
  const base = '/' + path.split('/').filter(Boolean).slice(0, 1).join('/');
  if (path.startsWith('/sessions/')) return 'جلسة';
  if (path.startsWith('/books/')) return 'قراءة كتاب';
  if (path.startsWith('/specialists/')) return 'صفحة أخصائي';
  if (path.startsWith('/courses/')) return 'كورس';
  if (path.startsWith('/call/')) return 'مكالمة فيديو';
  if (path.startsWith('/homework/')) return 'واجب';
  return PAGES[base] || path;
}
