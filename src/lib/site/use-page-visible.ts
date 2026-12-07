'use client';

import { useEffect, useMemo, useSyncExternalStore } from 'react';
import { AppStore } from '@/lib/store/app-store';
import { useStoreVersion } from '@/lib/store/use-store';
import { pageEnabled, writePageCache, type PageKey } from './pages';

const CACHE_KEY = 'nutq-pages';
const noop = () => () => {};
const readRaw = () => {
  try {
    return localStorage.getItem(CACHE_KEY);
  } catch {
    return null;
  }
};

/**
 * حالة ظهور الصفحات من غير ما صفحة مخفية تبان ولو لثانية:
 * قبل ما الإعدادات توصل بنعتبر الصفحة «مش معروفة» (مش ظاهرة)، إلا لو آخر زيارة قالت إنها ظاهرة.
 * على السيرفر وأول رسم مفيش كاش (null) عشان مايحصلش اختلاف بين السيرفر والمتصفح.
 */
export function usePageVisibility(): (key: PageKey) => boolean | null {
  const { ready } = useStoreVersion();
  const raw = useSyncExternalStore(noop, readRaw, () => null);
  const cache = useMemo<Record<string, boolean> | null>(() => {
    try {
      return raw ? (JSON.parse(raw) as Record<string, boolean>) : null;
    } catch {
      return null;
    }
  }, [raw]);

  const settings = ready ? AppStore.getSettings().page_visibility : undefined;
  useEffect(() => {
    if (ready) writePageCache(settings);
  }, [ready, settings]);

  return (key: PageKey) => {
    if (ready) return pageEnabled(settings, key);
    return cache ? cache[key] === true : null;
  };
}
