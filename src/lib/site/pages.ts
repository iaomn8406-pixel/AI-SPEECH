/** الصفحات اللي الأدمن يقدر يظهرها أو يخفيها من «إعدادات الصفحات» */
export const TOGGLEABLE_PAGES = [
  { key: 'books', href: '/books', label: 'مكتبة الكتب', defaultOn: false },
  { key: 'sessions', href: '/sessions', label: 'الجلسات', defaultOn: true },
  { key: 'videos', href: '/videos', label: 'الفيديوهات', defaultOn: true },
  { key: 'specialists', href: '/specialists', label: 'دليل الأخصائيين', defaultOn: true },
  { key: 'courses', href: '/courses', label: 'الكورسات', defaultOn: true },
  { key: 'pricing', href: '/pricing', label: 'الباقات والأسعار', defaultOn: true },
] as const;

export type PageKey = (typeof TOGGLEABLE_PAGES)[number]['key'];

/** الصفحة ظاهرة؟ (الصفحات الجديدة زي الكتب مقفولة لحد ما الأدمن يفعّلها) */
export function pageEnabled(visibility: Record<string, boolean> | undefined, key: PageKey): boolean {
  const v = visibility?.[key];
  if (typeof v === 'boolean') return v;
  return TOGGLEABLE_PAGES.find((p) => p.key === key)?.defaultOn ?? true;
}

/** المفتاح اللي يخص رابط معين (لفلترة القوايم) */
export function pageKeyForHref(href: string): PageKey | null {
  const p = TOGGLEABLE_PAGES.find((x) => href === x.href || href.startsWith(`${x.href}/`));
  return p ? p.key : null;
}
