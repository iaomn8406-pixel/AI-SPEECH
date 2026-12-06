'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Navbar from '@/components/layout/Navbar';
import Footer from '@/components/layout/Footer';
import MobileNav from '@/components/layout/MobileNav';
import AdminNav from '@/components/admin/AdminNav';
import IntegrationsPanel from '@/components/admin/IntegrationsPanel';
import MarketplacePanel from '@/components/admin/MarketplacePanel';
import { AppStore } from '@/lib/store/app-store';
import type { Plan, Subscription, EducationalVideo, SpecialistPost } from '@/types/models';
import {
  ShieldAlert,
  Users,
  Activity,
  Stethoscope,
  Sparkles,
  Search,
  Clock,
  Baby,
  RefreshCw,
  Crown,
  Cpu,
  CheckCircle2,
  XCircle,
  Ban,
  BadgeCheck,
  Video,
  MessageSquare,
  EyeOff,
  Eye,
  Trash2,
  Gift,
  Coins,
} from 'lucide-react';

interface AdminUser {
  id: string;
  email: string;
  full_name: string;
  role: 'parent' | 'specialist' | 'admin';
  specialization: string | null;
  clinic_name: string | null;
  promo_code: string | null;
  is_verified: boolean;
  is_suspended: boolean;
  last_seen_at: string | null;
  created_at: string;
  linked_specialist_name: string | null;
  children_count: number;
  sessions_count: number;
  avg_accuracy: number | null;
  followers_count: number;
  plan_id: string | null;
}

type Stats = Record<string, number>;
type Tab = 'users' | 'subscriptions' | 'market' | 'content';

const isOnline = (iso: string | null) => Boolean(iso && Date.now() - new Date(iso).getTime() < 5 * 60 * 1000);
const fmtDate = (iso: string | null) => (iso ? new Date(iso).toLocaleString('ar-EG', { dateStyle: 'medium', timeStyle: 'short' }) : '—');

export default function AdminDashboardPage() {
  const [stats, setStats] = useState<Stats | null>(null);
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [subs, setSubs] = useState<Array<Subscription & { email?: string; full_name?: string }>>([]);
  const [plans, setPlans] = useState<Plan[]>([]);
  const [videos, setVideos] = useState<EducationalVideo[]>([]);
  const [posts, setPosts] = useState<SpecialistPost[]>([]);
  const [tab, setTab] = useState<Tab>('users');
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<'all' | 'parent' | 'specialist' | 'admin'>('all');
  const [subFilter, setSubFilter] = useState<'pending' | 'active' | 'all'>('pending');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [aiActive, setAiActive] = useState<boolean>(AppStore.isAiConfigured());
  const [grantFor, setGrantFor] = useState<AdminUser | null>(null);

  const load = useCallback(async () => {
    const sb = AppStore.supabase;
    if (!sb) return;
    setLoading(true);
    setError('');
    const [st, us, sb2, pl, vi, po, ai] = await Promise.all([
      sb.rpc('admin_stats'),
      sb.rpc('admin_list_users'),
      sb.from('subscriptions').select('*').order('created_at', { ascending: false }).limit(300),
      sb.from('plans').select('*').order('sort_order'),
      sb.from('videos').select('*').order('created_at', { ascending: false }).limit(200),
      sb.from('posts').select('*').order('created_at', { ascending: false }).limit(200),
      fetch('/api/ai/status').then((r) => r.json()).catch(() => ({ configured: false })),
    ]);
    if (st.error) setError(st.error.message);
    setStats((st.data as Stats) || null);
    const userList = ((us.data as AdminUser[]) || []).map((u) => ({
      ...u,
      children_count: Number(u.children_count),
      sessions_count: Number(u.sessions_count),
      followers_count: Number(u.followers_count),
      avg_accuracy: u.avg_accuracy === null ? null : Number(u.avg_accuracy),
    }));
    setUsers(userList);
    const byId = new Map(userList.map((u) => [u.id, u]));
    setSubs(((sb2.data as Subscription[]) || []).map((s) => ({ ...s, email: byId.get(s.user_id)?.email, full_name: byId.get(s.user_id)?.full_name })));
    setPlans((pl.data as Plan[]) || []);
    setVideos(
      ((vi.data as Array<Record<string, unknown>>) || []).map((v) => ({
        id: String(v.id),
        title_ar: String(v.title_ar),
        description_ar: String(v.description_ar || ''),
        category_id: String(v.category_id || ''),
        specialist_id: String(v.specialist_id),
        specialist_name: String(v.author_name),
        specialist_title: String(v.author_title),
        video_url: String(v.video_url),
        visibility: v.visibility as 'public' | 'followers',
        is_hidden: Boolean(v.is_hidden),
        approval_status: String(v.approval_status || 'approved'),
        views_count: Number(v.views_count),
        likes_count: Number(v.likes_count),
        created_at: String(v.created_at),
      }))
    );
    setPosts(
      ((po.data as Array<Record<string, unknown>>) || []).map((p) => ({
        id: String(p.id),
        specialist_id: String(p.specialist_id),
        specialist_name: String(p.author_name),
        specialist_title: String(p.author_title),
        content_ar: String(p.content_ar),
        tag_ar: '',
        visibility: p.visibility as 'public' | 'followers',
        is_hidden: Boolean(p.is_hidden),
        likes_count: Number(p.likes_count),
        created_at: String(p.created_at),
      }))
    );
    setAiActive(Boolean(ai.configured));
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const planName = (id: string | null) => plans.find((p) => p.id === id)?.name_ar || id || '—';

  const updateProfile = async (u: AdminUser, patch: Partial<Pick<AdminUser, 'role' | 'is_verified' | 'is_suspended'>>) => {
    if (patch.role === 'admin' && !confirm(`ترقية ${u.full_name} إلى مدير؟ سيحصل على صلاحيات كاملة على المنصة.`)) return;
    if (patch.is_suspended && !confirm(`إيقاف حساب ${u.full_name}؟`)) return;
    const { error: err } = await AppStore.supabase!.from('profiles').update(patch).eq('id', u.id);
    if (err) return alert(err.message);
    setUsers((list) => list.map((x) => (x.id === u.id ? { ...x, ...patch } : x)));
  };

  const updateSub = async (s: Subscription, status: Subscription['status']) => {
    const note = status === 'rejected' ? prompt('سبب الرفض (اختياري):') || null : s.admin_note;
    const { error: err } = await AppStore.supabase!.from('subscriptions').update({ status, admin_note: note }).eq('id', s.id);
    if (err) return alert(err.message);
    if (status === 'active' || status === 'rejected') {
      await AppStore.supabase!.from('notifications').insert({
        user_id: s.user_id,
        type: 'subscription',
        title: status === 'active' ? 'تم تفعيل اشتراكك 🎉' : 'تم رفض طلب الاشتراك',
        body: status === 'active' ? `باقة ${planName(s.plan_id)} مفعلة الآن.` : note || 'تواصل معنا لمزيد من التفاصيل.',
        link: '/account',
      });
    }
    load();
  };

  const moderate = async (table: 'videos' | 'posts', id: string, action: 'hide' | 'show' | 'delete' | 'approve' | 'reject') => {
    const sb = AppStore.supabase!;
    if (action === 'approve' || action === 'reject') {
      await sb.from('videos').update({ approval_status: action === 'approve' ? 'approved' : 'rejected' }).eq('id', id);
    } else if (action === 'delete') {
      if (!confirm('حذف نهائي؟')) return;
      await sb.from(table).delete().eq('id', id);
    } else {
      await sb.from(table).update({ is_hidden: action === 'hide' }).eq('id', id);
    }
    load();
  };

  const filteredUsers = useMemo(
    () =>
      users.filter((u) => {
        const q = search.trim().toLowerCase();
        const matches =
          !q ||
          u.full_name.toLowerCase().includes(q) ||
          u.email.toLowerCase().includes(q) ||
          (u.promo_code || '').toLowerCase().includes(q);
        return matches && (roleFilter === 'all' || u.role === roleFilter);
      }),
    [users, search, roleFilter]
  );

  const filteredSubs = subs.filter((s) => (subFilter === 'all' ? true : s.status === subFilter));

  const statCards = [
    { label: 'إجمالي المستخدمين', value: stats?.users, icon: Users, color: 'text-indigo-600 bg-indigo-50' },
    { label: 'نشط الآن', value: stats?.online, icon: Activity, color: 'text-emerald-600 bg-emerald-50' },
    { label: 'أولياء أمور', value: stats?.parents, icon: Baby, color: 'text-sky-600 bg-sky-50' },
    { label: 'أخصائيين', value: stats?.specialists, icon: Stethoscope, color: 'text-purple-600 bg-purple-50' },
    { label: 'أطفال مسجلين', value: stats?.children, icon: Baby, color: 'text-pink-600 bg-pink-50' },
    { label: 'جلسات منجزة', value: stats?.sessions_completed, icon: Sparkles, color: 'text-amber-600 bg-amber-50' },
    { label: 'اشتراكات نشطة', value: stats?.active_subscriptions, icon: Crown, color: 'text-yellow-600 bg-yellow-50' },
    { label: 'طلبات اشتراك معلقة', value: stats?.pending_subscriptions, icon: Clock, color: 'text-rose-600 bg-rose-50' },
    { label: 'استدعاءات AI اليوم', value: stats?.ai_calls_today, icon: Cpu, color: 'text-violet-600 bg-violet-50' },
    { label: 'توكنز AI هذا الشهر', value: stats?.ai_tokens_month, icon: Coins, color: 'text-orange-600 bg-orange-50' },
    { label: 'فيديوهات', value: stats?.videos, icon: Video, color: 'text-red-600 bg-red-50' },
    { label: 'نصائح منشورة', value: stats?.posts, icon: MessageSquare, color: 'text-teal-600 bg-teal-50' },
  ];

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      <Navbar />

      <main className="flex-1 max-w-7xl w-full mx-auto p-4 sm:p-6 lg:p-8 space-y-6">
        <div className="bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 text-white p-5 sm:p-8 rounded-3xl shadow-xl flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
          <div className="space-y-2">
            <div className="inline-flex items-center gap-2 bg-amber-400/20 text-yellow-300 border border-yellow-400/30 px-3 py-1 rounded-full text-xs font-black">
              <ShieldAlert className="w-4 h-4" />
              لوحة الإدارة • {AppStore.getProfile()?.email}
            </div>
            <h1 className="text-2xl sm:text-3xl font-black">مركز التحكم في المنصة</h1>
          </div>
          <button
            type="button"
            onClick={load}
            className="px-4 py-2 bg-white/10 hover:bg-white/20 rounded-xl text-sm font-bold flex items-center gap-2 border border-white/10"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} /> تحديث
          </button>
        </div>

        <AdminNav />

        <IntegrationsPanel />

        {!aiActive && (
          <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <p className="text-sm text-amber-900 font-bold">
              لا يوجد مفتاح AI مفعّل — المستشار الذكي وتوليد الجلسات شغالين بالوضع المبسّط (بدون ذكاء اصطناعي حقيقي).
            </p>
            <a href="/admin/ai-settings" className="px-4 py-2 rounded-xl bg-amber-500 text-white text-xs font-black text-center shrink-0">
              ربط مفتاح AI
            </a>
          </div>
        )}
        {error && <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-800 text-sm font-bold">{error}</div>}

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          {statCards.map((c) => (
            <div key={c.label} className="bg-white p-4 rounded-2xl border border-gray-100 shadow-xs">
              <div className={`w-9 h-9 rounded-xl flex items-center justify-center mb-2 ${c.color}`}>
                <c.icon className="w-5 h-5" />
              </div>
              <p className="text-[11px] text-gray-500 font-bold">{c.label}</p>
              <p className="text-xl font-black text-gray-900">{c.value ?? '—'}</p>
            </div>
          ))}
        </div>

        <div className="flex gap-1 p-1 bg-white rounded-2xl border border-gray-200 overflow-x-auto">
          {(
            [
              ['users', `المستخدمين (${users.length})`],
              ['subscriptions', `الاشتراكات ${stats?.pending_subscriptions ? `(${stats.pending_subscriptions} معلق)` : ''}`],
              ['market', 'الحجوزات والكورسات والمستحقات'],
              ['content', 'مراجعة المحتوى'],
            ] as const
          ).map(([k, label]) => (
            <button
              key={k}
              type="button"
              onClick={() => setTab(k)}
              className={`flex-1 min-w-max px-4 py-2.5 rounded-xl text-sm font-bold whitespace-nowrap ${tab === k ? 'bg-indigo-600 text-white' : 'text-gray-600 hover:bg-gray-50'}`}
            >
              {label}
            </button>
          ))}
        </div>

        {tab === 'users' && (
          <div className="bg-white rounded-3xl border border-gray-200 shadow-sm overflow-hidden">
            <div className="p-4 sm:p-5 border-b border-gray-100 flex flex-col md:flex-row gap-3 md:items-center justify-between">
              <div className="inline-flex bg-slate-100 p-1 rounded-xl text-xs font-bold text-slate-600 overflow-x-auto">
                {(['all', 'parent', 'specialist', 'admin'] as const).map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => setRoleFilter(r)}
                    className={`px-3 py-1.5 rounded-lg whitespace-nowrap ${roleFilter === r ? 'bg-white text-indigo-600 shadow-xs' : ''}`}
                  >
                    {r === 'all' ? 'الكل' : r === 'parent' ? 'أولياء أمور' : r === 'specialist' ? 'أخصائيين' : 'مدراء'}
                  </button>
                ))}
              </div>
              <div className="relative md:w-72">
                <Search className="w-4 h-4 text-gray-400 absolute right-3 top-1/2 -translate-y-1/2" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="بحث بالاسم أو البريد أو الكود"
                  className="w-full pr-9 pl-3 py-2 text-sm bg-slate-50 border border-gray-200 rounded-xl"
                />
              </div>
            </div>

            {/* كروت على الموبايل، جدول على الشاشات الكبيرة */}
            <div className="divide-y divide-gray-100 lg:hidden">
              {filteredUsers.map((u) => (
                <UserCard key={u.id} u={u} planName={planName(u.plan_id)} onUpdate={updateProfile} onGrant={() => setGrantFor(u)} />
              ))}
            </div>
            <div className="hidden lg:block overflow-x-auto">
              <table className="w-full text-right text-sm">
                <thead>
                  <tr className="bg-slate-50 text-gray-500 text-xs font-bold border-b border-gray-100">
                    <th className="py-3 px-5">المستخدم</th>
                    <th className="py-3 px-3">النشاط</th>
                    <th className="py-3 px-3">التفاصيل</th>
                    <th className="py-3 px-3 text-center">الجلسات / الدقة</th>
                    <th className="py-3 px-3">الباقة</th>
                    <th className="py-3 px-3">إجراءات</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {filteredUsers.map((u) => (
                    <tr key={u.id} className={`hover:bg-slate-50/60 ${u.is_suspended ? 'opacity-60' : ''}`}>
                      <td className="py-3 px-5">
                        <div className="font-extrabold text-gray-900 flex items-center gap-1.5">
                          {u.full_name}
                          {u.is_verified && <BadgeCheck className="w-4 h-4 text-emerald-600" />}
                          {u.is_suspended && <span className="text-[10px] bg-rose-100 text-rose-700 px-1.5 rounded">موقوف</span>}
                        </div>
                        <div dir="ltr" className="text-[11px] text-gray-500 font-mono text-right">
                          {u.email}
                        </div>
                        <div className="text-[10px] font-bold text-indigo-600">
                          {u.role === 'admin' ? 'مدير' : u.role === 'specialist' ? `أخصائي • ${u.promo_code || ''}` : 'ولي أمر'}
                        </div>
                      </td>
                      <td className="py-3 px-3 text-xs">
                        {isOnline(u.last_seen_at) ? (
                          <span className="inline-flex items-center gap-1 text-emerald-700 font-bold">
                            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" /> نشط الآن
                          </span>
                        ) : (
                          <span className="text-gray-500">{fmtDate(u.last_seen_at)}</span>
                        )}
                        <div className="text-[10px] text-gray-400">تسجيل: {new Date(u.created_at).toLocaleDateString('ar-EG')}</div>
                      </td>
                      <td className="py-3 px-3 text-xs text-gray-700">
                        {u.role === 'specialist' ? (
                          <>
                            {u.specialization || '—'}
                            <div className="text-[11px] text-gray-500">
                              {u.children_count} طفل • {u.followers_count} متابع
                            </div>
                          </>
                        ) : (
                          <>
                            {u.children_count} طفل
                            <div className="text-[11px] text-gray-500">{u.linked_specialist_name ? `مع ${u.linked_specialist_name}` : 'مستقل'}</div>
                          </>
                        )}
                      </td>
                      <td className="py-3 px-3 text-center text-xs">
                        <span className="font-bold">{u.sessions_count}</span>
                        {u.avg_accuracy !== null && <span className="text-gray-500"> • {u.avg_accuracy}%</span>}
                      </td>
                      <td className="py-3 px-3 text-xs font-bold text-amber-700">{u.role === 'admin' ? '—' : planName(u.plan_id)}</td>
                      <td className="py-3 px-3">
                        <UserActions u={u} onUpdate={updateProfile} onGrant={() => setGrantFor(u)} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {filteredUsers.length === 0 && <p className="p-8 text-center text-sm text-gray-500">لا يوجد مستخدمون مطابقون.</p>}
          </div>
        )}

        {tab === 'subscriptions' && (
          <div className="bg-white rounded-3xl border border-gray-200 shadow-sm overflow-hidden">
            <div className="p-4 border-b border-gray-100 flex flex-wrap gap-2">
              {(['pending', 'active', 'all'] as const).map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setSubFilter(f)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold ${subFilter === f ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-600'}`}
                >
                  {f === 'pending' ? 'بانتظار المراجعة' : f === 'active' ? 'نشطة' : 'الكل'}
                </button>
              ))}
            </div>
            {filteredSubs.length === 0 ? (
              <p className="p-8 text-center text-sm text-gray-500">لا توجد طلبات.</p>
            ) : (
              <div className="divide-y divide-gray-100">
                {filteredSubs.map((s) => (
                  <div key={s.id} className="p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
                    <div className="space-y-1 min-w-0">
                      <p className="font-black text-sm text-gray-900">
                        {s.full_name} <span className="text-xs text-gray-500 font-normal" dir="ltr">({s.email})</span>
                      </p>
                      <p className="text-xs text-gray-600">
                        باقة <b>{planName(s.plan_id)}</b> • {s.billing_cycle === 'yearly' ? 'سنوي' : 'شهري'} •{' '}
                        <b>
                          {Number(s.amount).toLocaleString('ar-EG')} {s.currency === 'EGP' ? 'ج.م' : '$'}
                        </b>
                      </p>
                      <p className="text-[11px] text-gray-500">
                        الدفع: {s.payment_method || '—'} • رقم العملية: <span dir="ltr">{s.payment_reference || '—'}</span> • {fmtDate(s.created_at)}
                      </p>
                      {s.expires_at && <p className="text-[11px] text-emerald-700">ينتهي: {fmtDate(s.expires_at)}</p>}
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <StatusBadge status={s.status} />
                      {s.status === 'pending' && (
                        <>
                          <button type="button" onClick={() => updateSub(s, 'active')} className="px-3 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold flex items-center gap-1">
                            <CheckCircle2 className="w-4 h-4" /> تفعيل
                          </button>
                          <button type="button" onClick={() => updateSub(s, 'rejected')} className="px-3 py-2 rounded-xl bg-rose-50 text-rose-700 text-xs font-bold flex items-center gap-1">
                            <XCircle className="w-4 h-4" /> رفض
                          </button>
                        </>
                      )}
                      {s.status === 'active' && (
                        <button type="button" onClick={() => confirm('إلغاء الاشتراك؟') && updateSub(s, 'cancelled')} className="px-3 py-2 rounded-xl bg-slate-100 text-slate-700 text-xs font-bold">
                          إلغاء
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {tab === 'market' && <MarketplacePanel />}

        {tab === 'content' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <ModerationList
              title="الفيديوهات"
              icon={<Video className="w-5 h-5 text-red-600" />}
              items={[...videos]
                .sort((a, b) => Number(b.approval_status === 'pending') - Number(a.approval_status === 'pending'))
                .map((v) => ({
                  id: v.id,
                  title: v.title_ar,
                  author: v.specialist_name,
                  hidden: Boolean(v.is_hidden),
                  pending: v.approval_status === 'pending',
                  rejected: v.approval_status === 'rejected',
                  meta: `${v.views_count} مشاهدة • ${v.visibility === 'followers' ? 'للمتابعين' : 'عام'}`,
                  link: v.video_url,
                }))}
              onAction={(id, a) => moderate('videos', id, a)}
            />
            <ModerationList
              title="النصائح"
              icon={<MessageSquare className="w-5 h-5 text-teal-600" />}
              items={posts.map((p) => ({ id: p.id, title: p.content_ar, author: p.specialist_name, hidden: Boolean(p.is_hidden), meta: `${p.likes_count} إعجاب` }))}
              onAction={(id, a) => moderate('posts', id, a)}
            />
          </div>
        )}
      </main>

      {grantFor && <GrantPlanModal user={grantFor} plans={plans} onClose={() => setGrantFor(null)} onDone={load} />}

      <Footer />
      <MobileNav />
    </div>
  );
}

function StatusBadge({ status }: { status: Subscription['status'] }) {
  const map = {
    pending: ['بانتظار المراجعة', 'bg-amber-100 text-amber-800'],
    active: ['نشط', 'bg-emerald-100 text-emerald-800'],
    rejected: ['مرفوض', 'bg-rose-100 text-rose-800'],
    cancelled: ['ملغي', 'bg-slate-100 text-slate-700'],
    expired: ['منتهي', 'bg-slate-100 text-slate-500'],
  } as const;
  const [label, cls] = map[status];
  return <span className={`text-[11px] font-black px-2.5 py-1 rounded-full ${cls}`}>{label}</span>;
}

function UserActions({
  u,
  onUpdate,
  onGrant,
}: {
  u: AdminUser;
  onUpdate: (u: AdminUser, p: Partial<Pick<AdminUser, 'role' | 'is_verified' | 'is_suspended'>>) => void;
  onGrant: () => void;
}) {
  const isMe = u.id === AppStore.getProfile()?.id;
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <select
        value={u.role}
        disabled={isMe}
        onChange={(e) => onUpdate(u, { role: e.target.value as AdminUser['role'] })}
        className="text-xs border border-gray-200 rounded-lg px-2 py-1.5 bg-white disabled:opacity-50"
        aria-label="تغيير الدور"
      >
        <option value="parent">ولي أمر</option>
        <option value="specialist">أخصائي</option>
        <option value="admin">مدير</option>
      </select>
      {u.role === 'specialist' && (
        <button
          type="button"
          onClick={() => onUpdate(u, { is_verified: !u.is_verified })}
          className={`text-xs px-2 py-1.5 rounded-lg font-bold ${u.is_verified ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-600'}`}
          title="توثيق الأخصائي"
        >
          {u.is_verified ? 'موثّق ✓' : 'توثيق'}
        </button>
      )}
      {u.role !== 'admin' && (
        <button type="button" onClick={onGrant} className="text-xs px-2 py-1.5 rounded-lg font-bold bg-amber-50 text-amber-700 flex items-center gap-1" title="منح باقة">
          <Gift className="w-3.5 h-3.5" /> باقة
        </button>
      )}
      {!isMe && (
        <button
          type="button"
          onClick={() => onUpdate(u, { is_suspended: !u.is_suspended })}
          className={`text-xs px-2 py-1.5 rounded-lg font-bold flex items-center gap-1 ${u.is_suspended ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'}`}
        >
          <Ban className="w-3.5 h-3.5" /> {u.is_suspended ? 'تفعيل' : 'إيقاف'}
        </button>
      )}
    </div>
  );
}

function UserCard({
  u,
  planName,
  onUpdate,
  onGrant,
}: {
  u: AdminUser;
  planName: string;
  onUpdate: (u: AdminUser, p: Partial<Pick<AdminUser, 'role' | 'is_verified' | 'is_suspended'>>) => void;
  onGrant: () => void;
}) {
  return (
    <div className={`p-4 space-y-2 ${u.is_suspended ? 'opacity-60' : ''}`}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="font-extrabold text-gray-900 flex items-center gap-1.5">
            <span className="truncate">{u.full_name}</span>
            {u.is_verified && <BadgeCheck className="w-4 h-4 text-emerald-600 shrink-0" />}
          </p>
          <p dir="ltr" className="text-[11px] text-gray-500 font-mono truncate text-right">
            {u.email}
          </p>
        </div>
        {isOnline(u.last_seen_at) ? (
          <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 px-2 py-1 rounded-full shrink-0">نشط الآن</span>
        ) : (
          <span className="text-[10px] text-gray-400 shrink-0">{u.last_seen_at ? new Date(u.last_seen_at).toLocaleDateString('ar-EG') : '—'}</span>
        )}
      </div>
      <p className="text-xs text-gray-600">
        {u.role === 'specialist' ? `أخصائي • ${u.promo_code} • ${u.followers_count} متابع` : u.role === 'admin' ? 'مدير' : `ولي أمر • ${u.children_count} طفل`} •{' '}
        {u.sessions_count} جلسة {u.role !== 'admin' && <>• <b className="text-amber-700">{planName}</b></>}
      </p>
      <UserActions u={u} onUpdate={onUpdate} onGrant={onGrant} />
    </div>
  );
}

function ModerationList({
  title,
  icon,
  items,
  onAction,
}: {
  title: string;
  icon: React.ReactNode;
  items: Array<{ id: string; title: string; author: string; hidden: boolean; meta: string; link?: string; pending?: boolean; rejected?: boolean }>;
  onAction: (id: string, action: 'hide' | 'show' | 'delete' | 'approve' | 'reject') => void;
}) {
  return (
    <div className="bg-white rounded-3xl border border-gray-200 shadow-sm overflow-hidden">
      <h3 className="p-4 border-b border-gray-100 font-black flex items-center gap-2">
        {icon} {title} ({items.length})
      </h3>
      <div className="divide-y divide-gray-100 max-h-[70vh] overflow-y-auto">
        {items.length === 0 && <p className="p-6 text-center text-sm text-gray-500">لا يوجد محتوى.</p>}
        {items.map((it) => (
          <div key={it.id} className={`p-4 flex items-start justify-between gap-3 ${it.hidden ? 'bg-rose-50/40' : ''}`}>
            <div className="min-w-0 space-y-1">
              <p className="text-sm font-bold text-gray-900 line-clamp-2">{it.title}</p>
              <p className="text-[11px] text-gray-500">
                {it.author} • {it.meta} {it.hidden && <b className="text-rose-600">• مخفي</b>}
                {it.pending && <b className="text-amber-600"> • بانتظار موافقتك</b>}
                {it.rejected && <b className="text-rose-600"> • مرفوض</b>}
              </p>
              {it.link && (
                <a href={it.link} target="_blank" rel="noopener noreferrer" className="text-[11px] text-indigo-600 underline">
                  فتح الرابط
                </a>
              )}
            </div>
            <div className="flex gap-1 shrink-0">
              {(it.pending || it.rejected) && (
                <button type="button" title="موافقة ونشر" onClick={() => onAction(it.id, 'approve')} className="px-2.5 py-2 rounded-lg bg-emerald-600 text-white text-xs font-bold">
                  نشر
                </button>
              )}
              {it.pending && (
                <button type="button" title="رفض" onClick={() => onAction(it.id, 'reject')} className="px-2.5 py-2 rounded-lg bg-rose-50 text-rose-700 text-xs font-bold">
                  رفض
                </button>
              )}
              <button
                type="button"
                title={it.hidden ? 'إظهار' : 'إخفاء'}
                onClick={() => onAction(it.id, it.hidden ? 'show' : 'hide')}
                className="p-2 rounded-lg bg-slate-100 hover:bg-slate-200"
              >
                {it.hidden ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
              </button>
              <button type="button" title="حذف" onClick={() => onAction(it.id, 'delete')} className="p-2 rounded-lg bg-rose-50 text-rose-600 hover:bg-rose-100">
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function GrantPlanModal({ user, plans, onClose, onDone }: { user: AdminUser; plans: Plan[]; onClose: () => void; onDone: () => void }) {
  const options = plans.filter((p) => p.audience === user.role && !p.is_default);
  const [planId, setPlanId] = useState(options[0]?.id || '');
  const [months, setMonths] = useState(1);
  const [busy, setBusy] = useState(false);

  const grant = async () => {
    if (!planId) return;
    setBusy(true);
    const sb = AppStore.supabase!;
    const starts = new Date();
    const expires = new Date();
    expires.setMonth(expires.getMonth() + months);
    const { data, error } = await sb
      .from('subscriptions')
      .insert({ user_id: user.id, plan_id: planId, billing_cycle: months >= 12 ? 'yearly' : 'monthly', currency: 'EGP', payment_method: 'منحة من الإدارة' })
      .select('id')
      .single();
    if (!error && data) {
      await sb.from('subscriptions').update({ status: 'active', amount: 0, starts_at: starts.toISOString(), expires_at: expires.toISOString() }).eq('id', data.id);
      await sb.from('notifications').insert({ user_id: user.id, type: 'subscription', title: 'تم منحك باقة مميزة 🎁', body: `لمدة ${months} شهر`, link: '/account' });
    }
    setBusy(false);
    if (error) return alert(error.message);
    onDone();
    onClose();
  };

  return (
    <div className="fixed inset-0 z-[60] bg-black/50 flex items-center justify-center p-4" onClick={onClose}>
      <div className="bg-white rounded-3xl p-6 w-full max-w-sm space-y-4" onClick={(e) => e.stopPropagation()}>
        <h3 className="font-black text-lg">منح باقة لـ {user.full_name}</h3>
        {options.length === 0 ? (
          <p className="text-sm text-gray-500">لا توجد باقات مدفوعة لهذا النوع من الحسابات.</p>
        ) : (
          <>
            <select value={planId} onChange={(e) => setPlanId(e.target.value)} className="w-full px-3 py-2.5 rounded-xl border border-gray-200 text-sm">
              {options.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name_ar}
                </option>
              ))}
            </select>
            <label className="block text-xs font-bold text-gray-700">
              المدة بالأشهر
              <input type="number" min={1} max={36} value={months} onChange={(e) => setMonths(Number(e.target.value) || 1)} className="mt-1 w-full px-3 py-2.5 rounded-xl border border-gray-200 text-sm" />
            </label>
          </>
        )}
        <div className="flex gap-2">
          <button type="button" disabled={busy || !planId} onClick={grant} className="flex-1 py-2.5 rounded-xl bg-amber-500 text-white font-bold text-sm disabled:opacity-60">
            منح الباقة
          </button>
          <button type="button" onClick={onClose} className="px-4 py-2.5 rounded-xl bg-slate-100 font-bold text-sm">
            إلغاء
          </button>
        </div>
      </div>
    </div>
  );
}
