'use client';

import { useEffect } from 'react';

/** لو الـ layout نفسه وقع (نادر جداً) */
export default function GlobalError({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    const e = error instanceof Error ? error : new Error(String(error));
    fetch('/api/issues', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      keepalive: true,
      body: JSON.stringify({
        kind: 'error',
        title: `المنصة كلها وقعت: ${e.message}`.slice(0, 200),
        message: e.stack || '',
        page: window.location.pathname,
        details: { where: 'global-error', screen: `${window.innerWidth}x${window.innerHeight}` },
      }),
    }).catch(() => {});
  }, [error]);

  return (
    <html lang="ar" dir="rtl">
      <body style={{ fontFamily: 'Cairo, system-ui, sans-serif', background: '#f8fafc', margin: 0 }}>
        <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24 }}>
          <div style={{ maxWidth: 420, background: '#fff', borderRadius: 24, padding: 32, textAlign: 'center', boxShadow: '0 20px 50px rgba(15,23,42,.12)' }}>
            <h1 style={{ fontSize: 20, fontWeight: 900, color: '#0f172a', margin: '0 0 8px' }}>حصل حاجة مش مظبوطة عندنا</h1>
            <p style={{ fontSize: 14, color: '#475569', lineHeight: 1.8, margin: '0 0 20px' }}>المشكلة وصلت لفريقنا تلقائياً وهنحلّها في أسرع وقت.</p>
            <button type="button" onClick={() => retry()} style={{ background: '#0E8478', color: '#fff', border: 0, borderRadius: 16, padding: '12px 28px', fontWeight: 700, fontSize: 14, cursor: 'pointer' }}>
              جرّب تاني
            </button>
          </div>
        </div>
      </body>
    </html>
  );
}
