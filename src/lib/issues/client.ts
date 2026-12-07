'use client';

/**
 * تسجيل المشاكل من عند العميل: آخر حاجات عملها (breadcrumbs) + الخطأ + الجهاز،
 * وبيتبعت لـ /api/issues عشان يظهر للأدمن في «المشاكل».
 */
export type IssueKind = 'error' | 'api' | 'report';

interface Crumb {
  t: number;
  type: 'nav' | 'click' | 'api' | 'note';
  text: string;
}

const crumbs: Crumb[] = [];
const sentThisSession = new Set<string>();
type Listener = () => void;
const popupListeners = new Set<Listener>();
let lastPopup = 0;

export function addCrumb(type: Crumb['type'], text: string) {
  crumbs.push({ t: Date.now(), type, text: text.slice(0, 140) });
  if (crumbs.length > 20) crumbs.shift();
}

export function getCrumbs() {
  return crumbs.map((c) => ({ ...c, ago: Math.round((Date.now() - c.t) / 1000) }));
}

/** طلب عرض البوب أب الودّي (مرة كل دقيقة بالكتير) */
export function onPlatformProblem(fn: Listener) {
  popupListeners.add(fn);
  return () => popupListeners.delete(fn);
}
function showPopup() {
  if (Date.now() - lastPopup < 60_000) return;
  lastPopup = Date.now();
  popupListeners.forEach((fn) => fn());
}

/** أخطاء مش من المنصة (العميل رفض المايك، النت فاصل...) — مابنزعجش العميل ببوب أب «مشكلة عندنا» */
export function isUserSideError(msg: string) {
  return /NotAllowedError|Permission denied|PermissionDismissed|NotFoundError: Requested device|Failed to fetch|NetworkError|Load failed|AbortError|The user aborted/i.test(msg);
}

export async function reportIssue(input: {
  kind: IssueKind;
  title: string;
  message?: string;
  details?: Record<string, unknown>;
  popup?: boolean;
}) {
  try {
    const page = window.location.pathname + window.location.search;
    const fp = `${input.kind}|${input.title.slice(0, 120)}|${window.location.pathname}`;
    if (input.kind !== 'report') {
      if (sentThisSession.has(fp)) {
        if (input.popup) showPopup();
        return;
      }
      sentThisSession.add(fp);
    }
    const body = JSON.stringify({
      kind: input.kind,
      title: input.title.slice(0, 300),
      message: (input.message || '').slice(0, 4000),
      page,
      details: {
        ...input.details,
        crumbs: getCrumbs(),
        screen: `${window.innerWidth}x${window.innerHeight}`,
        online: navigator.onLine,
        theme: document.documentElement.classList.contains('dark') ? 'dark' : 'light',
        lang: navigator.language,
      },
    });
    await fetch('/api/issues', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, keepalive: true });
  } catch {
    /* مانعملش loop لو التبليغ نفسه فشل */
  }
  if (input.popup) showPopup();
}
