'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import Navbar from '@/components/layout/Navbar';
import Footer from '@/components/layout/Footer';
import MobileNav from '@/components/layout/MobileNav';
import AdminNav from '@/components/admin/AdminNav';
import { AppStore } from '@/lib/store/app-store';
import { Brain, Upload, FileText, Loader2, Trash2, RefreshCw, Search, CheckCircle2, AlertTriangle, Power, Plus } from 'lucide-react';

interface Doc {
  id: string;
  title: string;
  source_type: 'file' | 'text';
  file_path: string | null;
  mime: string | null;
  status: 'pending' | 'processing' | 'ready' | 'error';
  error: string | null;
  char_count: number;
  chunk_count: number;
  processed_chunks: number;
  page_count: number;
  next_page: number;
  extract_mode: 'auto' | 'ai';
  is_active: boolean;
  created_at: string;
}
interface Hit {
  title: string;
  content: string;
  similarity: number;
}

const ACCEPT: Record<string, string> = {
  pdf: 'application/pdf',
  txt: 'text/plain',
  md: 'text/markdown',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
};
const sb = () => AppStore.supabase!;

/** الأدمن: مكتبة المعرفة اللي الذكاء الاصطناعي بيتعلم منها (كتب، ملفات، نصوص) */
export default function KnowledgePage() {
  const [docs, setDocs] = useState<Doc[] | null>(null);
  const [progress, setProgress] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  const [mode, setMode] = useState<'auto' | 'ai'>('auto');
  const [uploading, setUploading] = useState(false);
  const [pasteOpen, setPasteOpen] = useState(false);
  const [pTitle, setPTitle] = useState('');
  const [pText, setPText] = useState('');
  const [q, setQ] = useState('');
  const [hits, setHits] = useState<Hit[] | null>(null);
  const [searching, setSearching] = useState(false);
  const running = useRef(new Set<string>());
  const fileRef = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    const { data } = await sb()
      .from('knowledge_docs')
      .select('id,title,source_type,file_path,mime,status,error,char_count,chunk_count,processed_chunks,page_count,next_page,extract_mode,is_active,created_at')
      .order('created_at', { ascending: false });
    setDocs((data as Doc[]) || []);
    return (data as Doc[]) || [];
  }, []);

  /** بنكرر خطوات المعالجة لحد ما المصدر يخلص */
  const process = useCallback(
    async (id: string) => {
      if (running.current.has(id)) return;
      running.current.add(id);
      try {
        for (let guard = 0; guard < 2000; guard++) {
          const res = await fetch('/api/admin/knowledge/process', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ id }),
          });
          const d = await res.json().catch(() => ({}));
          if (!res.ok || d.status === 'error') {
            setProgress((p) => ({ ...p, [id]: '' }));
            break;
          }
          if (d.status === 'ready') {
            setProgress((p) => ({ ...p, [id]: '' }));
            break;
          }
          const label = d.stage === 'extract' ? `بيقرا الملف: ${d.done}/${d.total} صفحة` : `بيتعلم: ${d.done}/${d.total} مقطع`;
          setProgress((p) => ({ ...p, [id]: label }));
        }
      } finally {
        running.current.delete(id);
        load();
      }
    },
    [load]
  );

  useEffect(() => {
    load().then((list) => list.filter((d) => d.status === 'pending' || d.status === 'processing').forEach((d) => process(d.id)));
  }, [load, process]);

  const upload = async (files: FileList | null) => {
    if (!files?.length) return;
    setUploading(true);
    setError('');
    for (const f of Array.from(files)) {
      const ext = f.name.split('.').pop()?.toLowerCase() || '';
      const mime = ACCEPT[ext];
      if (!mime) {
        setError(`«${f.name}» نوعه مش مدعوم (PDF أو Word أو TXT بس)`);
        continue;
      }
      if (f.size > 50 * 1024 * 1024) {
        setError(`«${f.name}» أكبر من 50 ميجا: قسّمه لأجزاء`);
        continue;
      }
      const path = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
      const up = await sb().storage.from('knowledge').upload(path, f, { contentType: mime });
      if (up.error) {
        setError(`تعذر رفع «${f.name}»: ${up.error.message}`);
        continue;
      }
      const res = await fetch('/api/admin/knowledge', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: 'file', title: f.name.replace(/\.[^.]+$/, ''), path, mime, mode }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) setError(d.error || 'تعذر الإضافة');
      else process(d.doc.id);
    }
    setUploading(false);
    if (fileRef.current) fileRef.current.value = '';
    load();
  };

  const addText = async () => {
    setError('');
    const res = await fetch('/api/admin/knowledge', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: 'text', title: pTitle, text: pText }),
    });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) return setError(d.error || 'تعذر الإضافة');
    setPTitle('');
    setPText('');
    setPasteOpen(false);
    load();
    process(d.doc.id);
  };

  const remove = async (d: Doc) => {
    if (!confirm(`حذف «${d.title}» من مكتبة المعرفة؟ الذكاء الاصطناعي مش هيرجع له تاني.`)) return;
    await sb().from('knowledge_docs').delete().eq('id', d.id);
    if (d.file_path) await sb().storage.from('knowledge').remove([d.file_path]);
    load();
  };

  const retry = async (d: Doc) => {
    await sb().from('knowledge_docs').update({ status: 'pending', error: null }).eq('id', d.id);
    process(d.id);
  };

  const reindex = async () => {
    if (!confirm('إعادة تعليم المكتبة كلها؟ استخدمها لو غيّرت مزود الذكاء الاصطناعي.')) return;
    const res = await fetch('/api/admin/knowledge/reindex', { method: 'POST' });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) return setError(d.error || 'فشل');
    const list = await load();
    list.filter((x) => x.status === 'pending').forEach((x) => process(x.id));
  };

  const search = async () => {
    if (!q.trim()) return;
    setSearching(true);
    setHits(null);
    const res = await fetch('/api/admin/knowledge/search', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ q }) });
    const d = await res.json().catch(() => ({}));
    setSearching(false);
    if (!res.ok) return setError(d.error || 'فشل البحث');
    setHits(d.hits || []);
  };

  const ready = (docs || []).filter((d) => d.status === 'ready' && d.is_active);
  const totalChunks = ready.reduce((a, d) => a + d.chunk_count, 0);

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      <Navbar />
      <main className="flex-1 max-w-7xl w-full mx-auto p-4 sm:p-6 lg:p-8 space-y-6 pb-24 lg:pb-8">
        <AdminNav />

        <div className="bg-gradient-to-l from-violet-900 via-indigo-900 to-slate-900 text-white rounded-3xl p-6 sm:p-8 space-y-3">
          <h1 className="text-2xl font-black flex items-center gap-2">
            <Brain className="w-6 h-6" /> مكتبة المعرفة
          </h1>
          <p className="text-sm text-indigo-100 max-w-3xl leading-relaxed">
            ارفع كتب ومراجع وملفات أو الصق كلام، والذكاء الاصطناعي هيقراها ويتعلم منها. مع كل سؤال (من ولي أمر أو أخصائي أو في بناء جلسة أو كتاب أو مكالمة) بيدوّر في المكتبة ويجاوب من أقرب الفقرات ويذكر المصدر.
          </p>
          <p className="text-xs font-bold text-indigo-200">
            {ready.length.toLocaleString('ar-EG')} مصدر جاهز • {totalChunks.toLocaleString('ar-EG')} فقرة متعلَّمة
          </p>
        </div>

        {error && (
          <p className="text-sm font-bold text-rose-600 flex items-center gap-1.5">
            <AlertTriangle className="w-4 h-4 shrink-0" /> {error}
          </p>
        )}

        <section className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="bg-white rounded-3xl border border-gray-200 p-5 space-y-3">
            <h2 className="font-black text-gray-900 flex items-center gap-2">
              <Upload className="w-5 h-5 text-indigo-600" /> رفع كتب وملفات
            </h2>
            <p className="text-xs text-gray-500">PDF أو Word أو TXT، لحد 50 ميجا للملف، وتقدر ترفع كذا ملف مرة واحدة.</p>
            <fieldset className="space-y-2">
              <legend className="text-xs font-bold text-gray-700 mb-1">طريقة قراءة الملف</legend>
              <label className="flex items-start gap-2 text-xs text-gray-700 cursor-pointer">
                <input type="radio" name="mode" checked={mode === 'auto'} onChange={() => setMode('auto')} className="mt-0.5 accent-indigo-600" />
                <span>
                  <b>عادية (سريعة ومجانية)</b>: مناسبة لملفات Word والـ PDF الإنجليزي. لو الملف ممسوح ضوئياً بتتحول لوحدها للقراءة بالذكاء الاصطناعي.
                </span>
              </label>
              <label className="flex items-start gap-2 text-xs text-gray-700 cursor-pointer">
                <input type="radio" name="mode" checked={mode === 'ai'} onChange={() => setMode('ai')} className="mt-0.5 accent-indigo-600" />
                <span>
                  <b>بالذكاء الاصطناعي (أدق للكتب العربية)</b>: الـ PDF العربي ساعات بيطلع نصه مقلوب بالقراءة العادية. دي أبطأ وبتكلف سنتات قليلة، ومحتاجة مفتاح Gemini، ولحد 18 ميجا للملف.
                </span>
              </label>
            </fieldset>
            <input ref={fileRef} type="file" multiple accept=".pdf,.docx,.txt,.md" onChange={(e) => upload(e.target.files)} className="hidden" id="kfile" />
            <label
              htmlFor="kfile"
              className={`w-full py-3 rounded-xl text-sm font-black flex items-center justify-center gap-2 cursor-pointer ${uploading ? 'bg-gray-200 text-gray-500' : 'bg-indigo-600 text-white hover:bg-indigo-700'}`}
            >
              {uploading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />} اختار الملفات
            </label>
          </div>

          <div className="bg-white rounded-3xl border border-gray-200 p-5 space-y-3">
            <h2 className="font-black text-gray-900 flex items-center gap-2">
              <FileText className="w-5 h-5 text-emerald-600" /> لصق كلام أو برومبتات
            </h2>
            <p className="text-xs text-gray-500">انسخ أي محتوى (ملخص كتاب، بروتوكول علاج، أسئلة متكررة وإجاباتها، طريقة شغل العيادة) والذكاء الاصطناعي هيتعلم منه.</p>
            {pasteOpen ? (
              <div className="space-y-2">
                <input value={pTitle} onChange={(e) => setPTitle(e.target.value)} placeholder="اسم المصدر (مثلاً: بروتوكول علاج حرف الراء)" className="w-full px-3 py-2.5 rounded-xl border border-gray-200 bg-gray-50 text-sm" />
                <textarea value={pText} onChange={(e) => setPText(e.target.value)} rows={7} placeholder="الصق الكلام هنا..." className="w-full px-3 py-2.5 rounded-xl border border-gray-200 bg-gray-50 text-sm leading-relaxed" />
                <div className="flex gap-2">
                  <button type="button" onClick={addText} disabled={!pTitle.trim() || pText.trim().length < 50} className="flex-1 py-2.5 rounded-xl bg-emerald-600 text-white text-sm font-black disabled:opacity-50">
                    إضافة للمكتبة
                  </button>
                  <button type="button" onClick={() => setPasteOpen(false)} className="px-4 py-2.5 rounded-xl border text-sm font-bold">
                    إلغاء
                  </button>
                </div>
              </div>
            ) : (
              <button type="button" onClick={() => setPasteOpen(true)} className="w-full py-3 rounded-xl bg-emerald-600 text-white text-sm font-black flex items-center justify-center gap-2">
                <Plus className="w-4 h-4" /> إضافة نص
              </button>
            )}
          </div>
        </section>

        {/* تجربة البحث */}
        <section className="bg-white rounded-3xl border border-gray-200 p-5 space-y-3">
          <h2 className="font-black text-gray-900 flex items-center gap-2">
            <Search className="w-5 h-5 text-violet-600" /> جرّب: الذكاء الاصطناعي هيلاقي إيه؟
          </h2>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              search();
            }}
            className="flex gap-2"
          >
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="اكتب سؤال زي ما ولي الأمر هيسأله..." className="flex-1 min-w-0 px-3 py-2.5 rounded-xl border border-gray-200 bg-gray-50 text-sm" />
            <button type="submit" disabled={searching || !q.trim()} className="px-4 rounded-xl bg-violet-600 text-white text-sm font-bold disabled:opacity-50 shrink-0">
              {searching ? <Loader2 className="w-4 h-4 animate-spin" /> : 'بحث'}
            </button>
          </form>
          {hits && (
            <div className="space-y-2">
              {hits.length === 0 ? (
                <p className="text-xs text-gray-500">مفيش فقرات قريبة من السؤال ده في المكتبة.</p>
              ) : (
                hits.map((h, i) => (
                  <div key={i} className="p-3 rounded-2xl bg-slate-50 border border-gray-100 space-y-1">
                    <p className="text-[11px] font-black text-violet-700 flex justify-between gap-2">
                      <span className="truncate">{h.title}</span>
                      <span className="shrink-0">تشابه {Math.round(h.similarity * 100)}%</span>
                    </p>
                    <p className="text-xs text-gray-700 leading-relaxed line-clamp-4 whitespace-pre-wrap">{h.content}</p>
                  </div>
                ))
              )}
            </div>
          )}
        </section>

        {/* المصادر */}
        <section className="bg-white rounded-3xl border border-gray-200 overflow-hidden">
          <div className="p-4 border-b flex items-center justify-between gap-3">
            <h2 className="font-black text-gray-900">المصادر ({(docs || []).length.toLocaleString('ar-EG')})</h2>
            <button type="button" onClick={reindex} className="px-3 py-2 rounded-xl border text-xs font-bold text-gray-700 flex items-center gap-1.5">
              <RefreshCw className="w-3.5 h-3.5" /> إعادة تعليم الكل
            </button>
          </div>
          {docs === null ? (
            <Loader2 className="w-6 h-6 animate-spin text-indigo-600 mx-auto my-8" />
          ) : docs.length === 0 ? (
            <p className="p-8 text-center text-sm text-gray-500">لسه مفيش مصادر. ارفع أول كتاب أو الصق كلام.</p>
          ) : (
            <ul className="divide-y">
              {docs.map((d) => (
                <li key={d.id} className="p-4 flex flex-col sm:flex-row sm:items-center gap-3">
                  <div className="flex-1 min-w-0 space-y-1">
                    <p className="font-black text-sm text-gray-900 break-words">{d.title}</p>
                    <p className="text-[11px] text-gray-500">
                      {d.source_type === 'file' ? (d.mime?.includes('pdf') ? 'PDF' : d.mime?.includes('word') ? 'Word' : 'ملف نصي') : 'نص ملصوق'}
                      {d.page_count ? ` • ${d.page_count.toLocaleString('ar-EG')} صفحة` : ''}
                      {d.char_count ? ` • ${Math.round(d.char_count / 1000).toLocaleString('ar-EG')} ألف حرف` : ''}
                      {d.extract_mode === 'ai' ? ' • قراءة بالذكاء الاصطناعي' : ''}
                    </p>
                    {progress[d.id] ? (
                      <p className="text-xs font-bold text-indigo-700 flex items-center gap-1.5">
                        <Loader2 className="w-3.5 h-3.5 animate-spin" /> {progress[d.id]}
                      </p>
                    ) : d.status === 'ready' ? (
                      <p className="text-xs font-bold text-emerald-700 flex items-center gap-1.5">
                        <CheckCircle2 className="w-3.5 h-3.5" /> اتعلّمه ({d.chunk_count.toLocaleString('ar-EG')} فقرة)
                      </p>
                    ) : d.status === 'error' ? (
                      <p className="text-xs font-bold text-rose-600 flex items-start gap-1.5">
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" /> {d.error}
                      </p>
                    ) : (
                      <p className="text-xs font-bold text-amber-700">في الانتظار...</p>
                    )}
                  </div>
                  <div className="flex gap-2 shrink-0">
                    {d.status === 'error' && (
                      <button type="button" onClick={() => retry(d)} className="px-3 py-2 rounded-xl border text-xs font-bold flex items-center gap-1">
                        <RefreshCw className="w-3.5 h-3.5" /> إعادة
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={async () => {
                        await sb().from('knowledge_docs').update({ is_active: !d.is_active }).eq('id', d.id);
                        load();
                      }}
                      aria-pressed={d.is_active}
                      className={`px-3 py-2 rounded-xl text-xs font-bold flex items-center gap-1 border ${d.is_active ? 'border-emerald-200 text-emerald-700 bg-emerald-50' : 'border-gray-200 text-gray-500'}`}
                    >
                      <Power className="w-3.5 h-3.5" /> {d.is_active ? 'شغّال' : 'موقوف'}
                    </button>
                    <button type="button" onClick={() => remove(d)} aria-label="حذف" className="px-3 py-2 rounded-xl border border-rose-200 text-rose-600">
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </main>
      <Footer />
      <MobileNav />
    </div>
  );
}
