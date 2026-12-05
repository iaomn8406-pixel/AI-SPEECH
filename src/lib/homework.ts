'use client';

import { AppStore } from '@/lib/store/app-store';
import type { Homework } from '@/types/models';

/** يرسم صور الواجب واحدة واحدة ويحفظها (عشان منعديش حد وقت السيرفر) */
export async function fillHomeworkImages(hw: Homework, onProgress?: (done: number, total: number) => void): Promise<Homework> {
  let current = hw;
  const pending = hw.items.filter((i) => !i.image_url && i.image_prompt);
  let done = 0;
  for (const item of pending) {
    try {
      const res = await fetch('/api/ai/image', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt: item.image_prompt }),
      });
      const d = await res.json();
      if (!res.ok || !d.url) break; // مفيش مزود صور — الواجب يشتغل من غير صور
      current = { ...current, items: current.items.map((i) => (i.id === item.id ? { ...i, image_url: d.url } : i)) };
      await AppStore.updateHomework(current.id, { items: current.items });
    } catch {
      break;
    } finally {
      onProgress?.(++done, pending.length);
    }
  }
  return current;
}
