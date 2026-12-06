'use client';

import React, { useState, useEffect } from 'react';
import Navbar from '@/components/layout/Navbar';
import AdminNav from '@/components/admin/AdminNav';
import SessionBuilder, { AUDIENCE_LABELS } from '@/components/admin/SessionBuilder';
import Footer from '@/components/layout/Footer';
import MobileNav from '@/components/layout/MobileNav';
import { PREBUILT_SPECIALIZATIONS, PREBUILT_LEARNING_PATHS } from '@/lib/demo/prebuilt-curriculum';
import { AppStore as DemoStore } from '@/lib/store/app-store';
import { Session, SpecializationSlug } from '@/types/models';
import { 
  Layers, 
  Sparkles, 
  Plus, 
  BookOpen, 
  Clock, 
  PlayCircle, 
  CheckCircle2, 
  Loader2,
  Trash2,
  Bot,
  Pencil,
  Eye
} from 'lucide-react';

export default function AdminCurriculumPage() {
  const [sessions, setSessions] = useState<Session[]>([]);
  const [selectedSpec, setSelectedSpec] = useState<SpecializationSlug>('speech-language');
  const [isGenerating, setIsGenerating] = useState(false);
  const [showGenModal, setShowGenModal] = useState(false);
  const [editing, setEditing] = useState<Session | null>(null);

  // Form states for AI generation
  const [genSkill, setGenSkill] = useState('');
  const [genAge, setGenAge] = useState(5);
  const [genTarget, setGenTarget] = useState('');

  useEffect(() => {
    setSessions(DemoStore.getSessions());
  }, []);

  const handleGenerateSession = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsGenerating(true);

    try {
      const res = await fetch('/api/ai/generate-session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          specializationSlug: selectedSpec,
          targetSkill: genSkill || 'نطق وتسمية الأشياء',
          age: genAge,
          childName: genTarget || 'البطل الصغير',
          isPublic: true,
        }),
      });

      if (res.ok) {
        const data = await res.json();
        if (data.session) {
          DemoStore.rememberGeneratedSession(data.session);
          setSessions(DemoStore.getSessions());
          setShowGenModal(false);
          setGenSkill('');
        }
      }
    } catch {
      // Handled
    } finally {
      setIsGenerating(false);
    }
  };

  const filtered = sessions.filter(s => s.specialization_slug === selectedSpec);

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      <Navbar />

      <main className="flex-1 max-w-7xl w-full mx-auto p-4 sm:p-6 lg:p-8 space-y-6">
        <AdminNav />

        {/* Header */}
        <div className="bg-gradient-to-r from-purple-900 via-indigo-900 to-slate-900 text-white p-6 sm:p-8 rounded-3xl shadow-xl flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
          <div>
            <div className="inline-flex items-center gap-2 bg-purple-500/20 text-purple-300 border border-purple-500/30 px-3 py-1 rounded-full text-xs font-bold mb-2">
              <Layers className="w-3.5 h-3.5" />
              <span>إدارة المناهج والجلسات (Curriculum CMS)</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-black">المحتوى التعليمي ومسارات التدريب</h1>
            <p className="text-xs sm:text-sm text-purple-100/80 mt-1 max-w-xl">
              تصفح التخصصات، إنشاء مسارات وجلسات جديدة يدوياً أو توليدها تلقائياً بالذكاء الاصطناعي.
            </p>
          </div>

          <button
            onClick={() => setShowGenModal(true)}
            className="px-5 py-3 bg-gradient-to-r from-indigo-500 to-pink-500 hover:from-indigo-600 hover:to-pink-600 text-white font-extrabold text-xs sm:text-sm rounded-xl shadow-md transition-all flex items-center gap-2 cursor-pointer active:scale-95"
          >
            <Bot className="w-4 h-4 text-yellow-300" />
            <span>بناء جلسة بالذكاء الاصطناعي</span>
          </button>
        </div>

        {/* Specialization Switcher Tabs */}
        <div className="flex items-center gap-2 overflow-x-auto pb-2">
          {PREBUILT_SPECIALIZATIONS.map((spec) => (
            <button
              key={spec.slug}
              onClick={() => setSelectedSpec(spec.slug)}
              className={`px-4 py-2.5 rounded-2xl text-xs font-black whitespace-nowrap transition-all cursor-pointer ${
                selectedSpec === spec.slug
                  ? 'bg-indigo-600 text-white shadow-md'
                  : 'bg-white text-gray-700 hover:bg-gray-100 border border-gray-200'
              }`}
            >
              {spec.title_ar}
            </button>
          ))}
        </div>

        {/* Sessions in current Specialization */}
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-extrabold text-gray-900">
              الجلسات المتاحة في هذا التخصص ({filtered.length})
            </h3>
            <span className="text-xs text-gray-500">جاهزة للاستخدام والتجربة الفورية</span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {filtered.map((s) => (
              <div
                key={s.id}
                className="bg-white rounded-3xl p-6 border border-gray-200 shadow-xs flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-center justify-between mb-3">
                    <span className="text-[10px] font-black bg-indigo-50 text-indigo-700 px-2.5 py-0.5 rounded-full">
                      {s.difficulty}
                    </span>
                    <span className="text-xs text-gray-400 font-bold flex items-center gap-1">
                      <Clock className="w-3.5 h-3.5" />
                      {s.duration_minutes} د
                    </span>
                  </div>

                  <h4 className="font-black text-base text-gray-900 mb-2">{s.title_ar}</h4>
                  <p className="text-xs text-gray-600 leading-relaxed mb-3 line-clamp-2">{s.description_ar}</p>
                  {s.is_generated && s.audience && (
                    <p className="text-[11px] font-bold text-emerald-700 mb-3 flex flex-wrap items-center gap-1">
                      <Eye className="w-3.5 h-3.5" />
                      {s.audience.length ? s.audience.map((a) => AUDIENCE_LABELS[a]).join(' • ') : 'مسودة (مش ظاهرة لحد)'}
                    </p>
                  )}

                  <div className="space-y-1 mb-4">
                    <p className="text-[11px] font-bold text-gray-500">الأنشطة المضمنة ({s.activities.length}):</p>
                    <ul className="text-[11px] text-gray-700 space-y-0.5">
                      {s.activities.map((a, i) => (
                        <li key={a.id} className="truncate">
                          • {a.title_ar} ({a.type})
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>

                {s.is_generated && s.audience && (
                  <div className="flex gap-2 mb-2">
                    <button
                      type="button"
                      onClick={() => {
                        setEditing(s);
                        setShowGenModal(true);
                      }}
                      className="flex-1 py-2 rounded-xl border border-gray-200 text-xs font-bold text-gray-700 hover:bg-gray-50 flex items-center justify-center gap-1.5"
                    >
                      <Pencil className="w-3.5 h-3.5" /> تعديل بالشات
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        if (!confirm(`حذف جلسة «${s.title_ar}»؟ مش هتظهر لحد تاني.`)) return;
                        await DemoStore.deleteGeneratedSession(s.id);
                        setSessions(DemoStore.getSessions());
                      }}
                      aria-label="حذف الجلسة"
                      className="px-3 py-2 rounded-xl border border-rose-200 text-rose-600 hover:bg-rose-50"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
                <a
                  href={`/sessions/${s.id}`}
                  className="w-full py-2.5 bg-gray-100 hover:bg-indigo-600 hover:text-white text-gray-800 font-bold text-xs rounded-xl text-center transition-colors flex items-center justify-center gap-1.5"
                >
                  <PlayCircle className="w-4 h-4" />
                  <span>معاينة وتجربة الجلسة</span>
                </a>
              </div>
            ))}
          </div>
        </div>

        {/* AI Session Generation Modal */}
        {showGenModal && (
          <SessionBuilder
            role="admin"
            initial={editing}
            onClose={() => {
              setShowGenModal(false);
              setEditing(null);
            }}
            onSaved={(sess) => {
              setSelectedSpec(sess.specialization_slug);
              setSessions(DemoStore.getSessions());
            }}
          />
        )}
      </main>

      <Footer />
      <MobileNav />
    </div>
  );
}
