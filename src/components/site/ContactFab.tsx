'use client';

import React, { useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import Link from 'next/link';
import { Phone, X, Send, Mic, Video } from 'lucide-react';
import { AppStore } from '@/lib/store/app-store';
import { useStoreVersion } from '@/lib/store/use-store';
import { DEFAULT_CONTACT, DEFAULT_WA_GREETING, DEFAULT_WA_MESSAGES, telHref } from '@/lib/site/contact';
import { toWhatsAppNumber } from '@/lib/payments/manual';
import { guideFor } from '@/lib/guides/pages';
import { WhatsAppIcon } from './BrandIcons';

/** صفحات مايظهرش فيها (الطفل بيتدرب أو في مكالمة، ولوحة الإدارة) */
const HIDDEN = /^\/(admin|call\/|sessions\/[^/]+|homework\/|login|register|forgot-password|reset-password)/;

/**
 * زراير واتساب والاتصال العايمة تحت على الشمال (فوق زرار «؟» لو موجود).
 * مابتظهرش غير لو الأدمن حاطط الرقم.
 */
export default function ContactFab() {
  useStoreVersion();
  const pathname = usePathname() || '/';
  const c = AppStore.getSettings().contact || DEFAULT_CONTACT;
  const wa = toWhatsAppNumber(c.whatsapp || '');
  const tel = telHref(c.phone || '');
  const [open, setOpen] = useState(false);
  const [closing, setClosing] = useState(false);
  const [text, setText] = useState('');
  const [openFor, setOpenFor] = useState(pathname);
  const fabRef = useRef<HTMLButtonElement>(null);

  if (openFor !== pathname) {
    setOpenFor(pathname);
    setOpen(false);
  }

  const close = () => {
    setClosing(true);
    setTimeout(() => {
      setOpen(false);
      setClosing(false);
      fabRef.current?.focus();
    }, 200);
  };

  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => e.key === 'Escape' && close();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [open]);

  const hasWa = wa.length >= 10;
  // زراير سارة: لأولياء الأمور والزوار (الزائر بيروح لتسجيل الدخول الأول)، مش للأخصائي، ومش جوه صفحة المستشار نفسها
  const role = AppStore.isLoggedIn() ? AppStore.getUserRole() : 'guest';
  const saraOk = role !== 'specialist' && !pathname.startsWith('/parent/consultation');
  const aiCall = c.ai_call && saraOk;
  const aiVideo = c.ai_video && saraOk;
  if ((!hasWa && !tel && !aiCall && !aiVideo) || HIDDEN.test(pathname)) return null;

  // لو في زرار «؟» بتاع دليل الصفحة، بنطلع فوقه
  const stacked = !!guideFor(pathname);
  const pos = stacked ? 'bottom-[calc(8.75rem+env(safe-area-inset-bottom))] lg:bottom-20' : 'bottom-[calc(5.25rem+env(safe-area-inset-bottom))] lg:bottom-6';
  const messages = c.whatsapp_messages.length ? c.whatsapp_messages : DEFAULT_WA_MESSAGES;
  const greeting = c.whatsapp_greeting.trim() || DEFAULT_WA_GREETING;

  const send = (msg: string) => {
    const m = msg.trim();
    window.open(`https://wa.me/${wa}${m ? `?text=${encodeURIComponent(m)}` : ''}`, '_blank', 'noopener,noreferrer');
    setText('');
    close();
  };

  return (
    <>
      <div className={`fixed z-[60] left-4 lg:left-6 ${pos} flex flex-col-reverse items-start gap-2.5`}>
        {hasWa && (
          <button
            ref={fabRef}
            type="button"
            onClick={() => (open ? close() : setOpen(true))}
            aria-label="كلّمنا على واتساب"
            aria-expanded={open}
            className="nutq-wa-fab relative w-14 h-14 rounded-full bg-[#25D366] text-white shadow-lg shadow-emerald-900/25 flex items-center justify-center hover:scale-105 active:scale-95 transition-transform"
          >
            {!open && <span className="nutq-wa-ring absolute inset-0 rounded-full bg-[#25D366]" aria-hidden />}
            <span className="relative">{open ? <X className="w-6 h-6" /> : <WhatsAppIcon className="w-7 h-7" />}</span>
          </button>
        )}
        {aiCall && !open && (
          <Link
            href="/parent/consultation?call=voice"
            aria-label="كلّم سارة (مكالمة صوتية بالذكاء الاصطناعي)"
            title="كلّم سارة"
            className="nutq-call-fab group w-12 h-12 rounded-full bg-gradient-to-br from-emerald-400 to-teal-600 text-white shadow-lg shadow-teal-900/20 flex items-center justify-center hover:scale-105 active:scale-95 transition-transform ml-1 relative"
          >
            <Mic className="w-5 h-5" />
            <span className="absolute -top-1 -right-1 text-[9px] font-black bg-white text-teal-700 rounded-full px-1 leading-4 shadow">AI</span>
          </Link>
        )}
        {aiVideo && !open && (
          <Link
            href="/parent/consultation?call=video"
            aria-label="فيديو كول مع سارة (بالذكاء الاصطناعي)"
            title="فيديو كول مع سارة"
            className="nutq-call-fab w-12 h-12 rounded-full bg-gradient-to-br from-pink-400 to-rose-600 text-white shadow-lg shadow-rose-900/20 flex items-center justify-center hover:scale-105 active:scale-95 transition-transform ml-1 relative"
          >
            <Video className="w-5 h-5" />
            <span className="absolute -top-1 -right-1 text-[9px] font-black bg-white text-rose-600 rounded-full px-1 leading-4 shadow">AI</span>
          </Link>
        )}
        {tel && !open && (
          <a
            href={tel}
            aria-label={`اتصل بينا ${c.phone}`}
            title="اتصل بينا"
            className="nutq-call-fab w-12 h-12 rounded-full bg-white/90 backdrop-blur-md border border-indigo-100 text-indigo-600 shadow-lg shadow-indigo-900/10 flex items-center justify-center hover:scale-105 active:scale-95 transition-transform ml-1"
          >
            <Phone className="w-5 h-5" />
          </a>
        )}
      </div>

      {open && hasWa && (
        <div className={`fixed inset-0 z-[110] lg:inset-auto lg:left-6 ${stacked ? 'lg:bottom-[9.25rem]' : 'lg:bottom-[5.75rem]'} pointer-events-none`} role="dialog" aria-modal="false" aria-labelledby="nutq-wa-title">
          <button type="button" tabIndex={-1} aria-hidden onClick={close} className={`lg:hidden absolute inset-0 bg-slate-950/40 backdrop-blur-[2px] pointer-events-auto ${closing ? 'nutq-fade-out' : 'nutq-fade-in'}`} />
          <section
            className={`pointer-events-auto absolute lg:static bottom-0 inset-x-0 lg:w-[360px] max-h-[85vh] overflow-y-auto bg-white rounded-t-3xl lg:rounded-3xl shadow-2xl border border-gray-100 overflow-hidden ${closing ? 'nutq-guide-out' : 'nutq-guide-in'}`}>
            <header className="bg-gradient-to-l from-[#128C7E] to-[#25D366] text-white p-4 flex items-center gap-3">
              <span className="relative w-11 h-11 rounded-full bg-white flex items-center justify-center shrink-0 overflow-hidden">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/brand/icon-128.png" alt="" className="w-8 h-8 object-contain" onError={(e) => (e.currentTarget.style.display = 'none')} />
                <span className="absolute bottom-0.5 right-0.5 w-3 h-3 rounded-full bg-[#25D366] border-2 border-white" aria-hidden />
              </span>
              <div className="min-w-0 flex-1">
                <h2 id="nutq-wa-title" className="font-black leading-tight">
                  فريق نُطق
                </h2>
                <p className="text-xs text-white/85">بنرد عليك على واتساب في أسرع وقت</p>
              </div>
              <button type="button" onClick={close} aria-label="إغلاق" className="w-9 h-9 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center shrink-0">
                <X className="w-4 h-4" />
              </button>
            </header>

            <div className="p-4 space-y-3 bg-[#efeae2] dark:bg-[#0b141a]">
              <div className="nutq-wa-bubble max-w-[88%] bg-white rounded-2xl rounded-tr-sm px-3.5 py-2.5 text-sm text-gray-800 leading-relaxed shadow-sm">{greeting}</div>
              <div className="flex flex-col items-end gap-1.5">
                {messages.slice(0, 6).map((m, i) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => send(m)}
                    className="nutq-guide-step max-w-[92%] text-right text-sm font-bold px-3.5 py-2 rounded-2xl rounded-tl-sm bg-[#d9fdd3] text-[#0b5e4f] border border-[#b9eab0] hover:bg-[#c8f7c0] dark:bg-[#005c4b] dark:text-white dark:border-transparent dark:hover:bg-[#06705c] transition-colors"
                    style={{ animationDelay: `${250 + i * 60}ms` }}
                  >
                    {m}
                  </button>
                ))}
              </div>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                send(text);
              }}
              className="p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] flex items-center gap-2 border-t border-gray-100 bg-white"
            >
              <input
                value={text}
                onChange={(e) => setText(e.target.value)}
                maxLength={500}
                placeholder="أو اكتب رسالتك..."
                aria-label="رسالتك"
                className="flex-1 min-w-0 px-4 py-2.5 rounded-full bg-gray-100 border border-transparent text-sm focus:outline-none focus:ring-2 focus:ring-[#25D366]"
              />
              <button type="submit" aria-label="ابعت على واتساب" className="w-11 h-11 rounded-full bg-[#25D366] text-white flex items-center justify-center shrink-0 hover:bg-[#1ebe5b]">
                <Send className="w-5 h-5 rotate-180" />
              </button>
            </form>
          </section>
        </div>
      )}
    </>
  );
}
