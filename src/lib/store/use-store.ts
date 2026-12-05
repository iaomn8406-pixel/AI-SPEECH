'use client';

import { useEffect, useState } from 'react';
import { AppStore } from './app-store';

const EVENTS = [
  'store-ready',
  'auth-changed',
  'child-changed',
  'session-completed',
  'videos-updated',
  'posts-updated',
  'follow-changed',
  'notifications-updated',
  'plans-updated',
];

/** يعيد رسم المكون مع أي تغيير في البيانات، ويضمن إن البيانات اتحملت */
export function useStoreVersion(): { ready: boolean; version: number } {
  const [version, setVersion] = useState(0);
  const [ready, setReady] = useState(AppStore.isReady());

  useEffect(() => {
    let alive = true;
    AppStore.hydrate().then(() => {
      if (alive) {
        setReady(true);
        setVersion((v) => v + 1);
      }
    });
    const bump = () => setVersion((v) => v + 1);
    EVENTS.forEach((e) => window.addEventListener(e, bump));
    return () => {
      alive = false;
      EVENTS.forEach((e) => window.removeEventListener(e, bump));
    };
  }, []);

  return { ready, version };
}
