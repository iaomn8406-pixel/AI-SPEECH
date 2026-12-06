'use client';

import React, { useEffect, useState } from 'react';
import { GraduationCap, Plus, Trash2, Loader2, Eye, EyeOff, ChevronDown, Users, X } from 'lucide-react';
import { AppStore } from '@/lib/store/app-store';
import { deleteCourse, deleteLesson, getCourse, getCourses, getMyEnrollments, saveCourse, saveLesson, setEnrollmentStatus } from '@/lib/market';
import { isValidVideoUrl } from '@/lib/video-url';
import type { Course, CourseLesson, Enrollment } from '@/types/models';

/** الأخصائي: يعمل كورسات (فيديوهات بلينكات) ويبيعها */
export default function CoursesTab({ onLocked }: { onLocked: () => void }) {
  const me = AppStore.getProfile()!;
  const [courses, setCourses] = useState<Course[] | null>(null);
  const [enrollments, setEnrollments] = useState<Enrollment[]>([]);
  const [openId, setOpenId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const quota = AppStore.checkFeature('spec_courses');

  const load = () => {
    getCourses(me.id).then(setCourses);
    getMyEnrollments().then((e) => setEnrollments(e.filter((x) => x.specialist_id === me.id)));
  };
  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const startCreate = () => {
    const ent = AppStore.getEntitlement('spec_courses');
    if (!ent.allowed || (ent.limit !== null && (courses?.length || 0) >= ent.limit)) return onLocked();
    setCreating(true);
  };

  return (
    <div className="space-y-5">
      <div className="bg-white rounded-3xl border border-gray-200 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3" data-reveal>
        <div>
          <h2 className="font-black text-gray-900 flex items-center gap-2">
            <GraduationCap className="w-5 h-5 text-indigo-600" /> كورساتي
          </h2>
          <p className="text-xs text-gray-500 mt-1">
            ارفع فيديوهات الكورس على يوتيوب (غير مدرجة Unlisted) أو درايف وحط اللينكات. الدروس المدفوعة بتتفتح للمشترك بعد تأكيد الدفع.
            {quota.limit !== null && ` • حد باقتك: ${quota.limit} كورس`}
          </p>
        </div>
        <button type="button" onClick={startCreate} className="px-5 py-2.5 rounded-xl bg-indigo-600 text-white text-sm font-bold flex items-center gap-1.5 justify-center">
          <Plus className="w-4 h-4" /> كورس جديد
        </button>
      </div>

      {creating && <CourseForm onClose={() => setCreating(false)} onSaved={(c) => (setCreating(false), setOpenId(c.id), load())} />}

      {courses === null ? (
        <Loader2 className="w-6 h-6 animate-spin text-indigo-600 mx-auto" />
      ) : courses.length === 0 ? (
        <p className="text-sm text-gray-500 bg-white rounded-3xl p-8 text-center border border-dashed">لسه معملتش كورسات.</p>
      ) : (
        courses.map((c) => (
          <CourseCard
            key={c.id}
            course={c}
            open={openId === c.id}
            onToggle={() => setOpenId(openId === c.id ? null : c.id)}
            enrollments={enrollments.filter((e) => e.course_id === c.id)}
            onChanged={load}
          />
        ))
      )}
    </div>
  );
}

function CourseForm({ course, onClose, onSaved }: { course?: Course; onClose: () => void; onSaved: (c: Course) => void }) {
  const [f, setF] = useState({ title: course?.title || '', description: course?.description || '', price_egp: course?.price_egp ?? 200, cover_emoji: course?.cover_emoji || '🎓' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      onSaved(await saveCourse({ ...f, id: course?.id, is_published: course?.is_published ?? false }));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'خطأ');
    } finally {
      setBusy(false);
    }
  };
  const input = 'w-full px-3 py-2.5 rounded-xl border border-gray-200 bg-gray-50 text-sm';
  return (
    <form onSubmit={submit} className="bg-white rounded-3xl border border-indigo-200 p-5 space-y-3 animate-pop-in">
      <div className="flex items-center justify-between">
        <h3 className="font-black">{course ? 'تعديل الكورس' : 'كورس جديد'}</h3>
        <button type="button" onClick={onClose} aria-label="إغلاق">
          <X className="w-5 h-5" />
        </button>
      </div>
      <div className="grid grid-cols-[64px_1fr] gap-2">
        <input value={f.cover_emoji} onChange={(e) => setF({ ...f, cover_emoji: e.target.value.slice(0, 4) })} className={`${input} text-center text-2xl`} />
        <input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} required minLength={3} placeholder="عنوان الكورس" className={input} />
      </div>
      <textarea value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} rows={3} placeholder="الكورس ده لمين وهيتعلم فيه إيه" className={input} />
      <label className="block text-xs font-bold text-gray-600 space-y-1">
        السعر (ج.م) — 0 = مجاني
        <input type="number" min={0} value={f.price_egp} onChange={(e) => setF({ ...f, price_egp: Number(e.target.value) })} className={input} />
      </label>
      {error && <p className="text-xs font-bold text-rose-600">{error}</p>}
      <button type="submit" disabled={busy} className="px-5 py-2.5 rounded-xl bg-indigo-600 text-white text-sm font-bold disabled:opacity-60">
        حفظ
      </button>
    </form>
  );
}

function CourseCard({ course, open, onToggle, enrollments, onChanged }: { course: Course; open: boolean; onToggle: () => void; enrollments: Enrollment[]; onChanged: () => void }) {
  const [lessons, setLessons] = useState<CourseLesson[] | null>(null);
  const [editing, setEditing] = useState(false);
  const [l, setL] = useState({ title: '', video_url: '', description: '', is_free_preview: false });
  const [error, setError] = useState('');

  useEffect(() => {
    if (open) getCourse(course.id).then((d) => setLessons(d.lessons));
  }, [open, course.id]);

  const addLesson = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isValidVideoUrl(l.video_url)) return setError('لينك الفيديو مش صحيح');
    setError('');
    await saveLesson({ ...l, course_id: course.id, sort_order: (lessons?.length || 0) + 1 });
    setL({ title: '', video_url: '', description: '', is_free_preview: false });
    getCourse(course.id).then((d) => setLessons(d.lessons));
  };

  const togglePublish = async () => {
    if (!course.is_published && (lessons?.length || 0) === 0) return alert('ضيف درس واحد على الأقل قبل النشر');
    await saveCourse({ ...course, is_published: !course.is_published });
    onChanged();
  };

  const active = enrollments.filter((e) => e.status === 'active').length;
  const input = 'w-full px-3 py-2 rounded-xl border border-gray-200 bg-gray-50 text-sm';

  return (
    <div className="bg-white rounded-3xl border border-gray-200 overflow-hidden" data-reveal>
      <button type="button" onClick={onToggle} className="w-full p-4 sm:p-5 flex items-center gap-4 text-right">
        <span className="w-12 h-12 rounded-2xl bg-indigo-50 flex items-center justify-center text-2xl shrink-0">{course.cover_emoji}</span>
        <span className="min-w-0 flex-1">
          <span className="block font-black text-gray-900 truncate">{course.title}</span>
          <span className="block text-xs text-gray-500">
            {course.price_egp > 0 ? `${course.price_egp} ج.م` : 'مجاني'} • {course.is_published ? 'منشور' : 'مسودة'} • <Users className="w-3 h-3 inline" /> {active} مشترك
            {course.is_hidden && ' • أخفته الإدارة'}
          </span>
        </span>
        <ChevronDown className={`w-5 h-5 text-gray-400 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <div className="px-4 sm:px-5 pb-5 space-y-4 border-t border-gray-100 pt-4 animate-fade-in">
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={togglePublish} className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 ${course.is_published ? 'bg-slate-100' : 'bg-emerald-600 text-white'}`}>
              {course.is_published ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />} {course.is_published ? 'إلغاء النشر' : 'نشر الكورس'}
            </button>
            <button type="button" onClick={() => setEditing(!editing)} className="px-4 py-2 rounded-xl bg-slate-100 text-xs font-bold">
              تعديل البيانات
            </button>
            <button type="button" onClick={async () => confirm('حذف الكورس نهائياً؟') && (await deleteCourse(course.id), onChanged())} className="px-4 py-2 rounded-xl bg-rose-50 text-rose-600 text-xs font-bold">
              حذف
            </button>
          </div>
          {editing && <CourseForm course={course} onClose={() => setEditing(false)} onSaved={() => (setEditing(false), onChanged())} />}

          <div className="space-y-2">
            <p className="text-xs font-black text-gray-700">الدروس</p>
            {(lessons || []).map((x, i) => (
              <div key={x.id} className="flex items-center justify-between gap-2 p-3 rounded-2xl bg-slate-50">
                <span className="text-sm min-w-0 truncate">
                  {i + 1}. {x.title} {x.is_free_preview && <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 px-1.5 rounded">مجاني</span>}
                </span>
                <button type="button" aria-label="حذف" onClick={async () => (await deleteLesson(x.id), getCourse(course.id).then((d) => setLessons(d.lessons)))} className="p-1.5 text-gray-400 hover:text-rose-600">
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
            <form onSubmit={addLesson} className="grid grid-cols-1 sm:grid-cols-2 gap-2 p-3 rounded-2xl border border-dashed border-gray-200">
              <input value={l.title} onChange={(e) => setL({ ...l, title: e.target.value })} required placeholder="عنوان الدرس" className={input} />
              <input value={l.video_url} onChange={(e) => setL({ ...l, video_url: e.target.value })} required dir="ltr" placeholder="https://youtube.com/..." className={input} />
              <input value={l.description} onChange={(e) => setL({ ...l, description: e.target.value })} placeholder="وصف قصير (اختياري)" className={`${input} sm:col-span-2`} />
              <label className="flex items-center gap-2 text-xs font-bold text-gray-700">
                <input type="checkbox" checked={l.is_free_preview} onChange={(e) => setL({ ...l, is_free_preview: e.target.checked })} className="w-4 h-4 accent-emerald-600" />
                درس مجاني للتجربة
              </label>
              <button type="submit" className="px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-bold">
                إضافة الدرس
              </button>
              {error && <p className="text-xs font-bold text-rose-600 sm:col-span-2">{error}</p>}
            </form>
          </div>

          {enrollments.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs font-black text-gray-700">المشتركين</p>
              {enrollments.map((e) => (
                <div key={e.id} className="flex items-center justify-between gap-2 text-sm p-2 rounded-xl bg-slate-50">
                  <span>
                    {e.user_name} • {e.status === 'active' ? '✅ مفعّل' : e.status === 'pending' ? '⏳ بانتظار تأكيد الدفع' : e.status}
                  </span>
                  {e.status === 'pending' && (
                    <button type="button" onClick={async () => (await setEnrollmentStatus(e.id, 'rejected'), onChanged())} className="text-xs font-bold text-rose-600">
                      رفض
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
