'use client';

import type { SupabaseClient } from '@supabase/supabase-js';
import { createClient } from '@/lib/supabase/client';
import { PREBUILT_SESSIONS } from '@/lib/demo/prebuilt-curriculum';
import { pageEnabled, type PageKey } from '@/lib/site/pages';
import type {
  AppNotification,
  AppProfile,
  ChildPlan,
  Homework,
  SessionNote,
  Child,
  ChildGoal,
  ConsultationMessage,
  EducationalVideo,
  Entitlement,
  Plan,
  PlanFeature,
  PlatformFeature,
  PlatformSettings,
  Session,
  SessionAudience,
  SessionResult,
  SpecialistDirectoryEntry,
  SpecialistPost,
  Subscription,
  UserRole,
  VideoCategory,
} from '@/types/models';

/**
 * AppStore — طبقة البيانات الموحدة للواجهة.
 * كل البيانات بتيجي من Supabase (محمية بـ RLS على السيرفر)، وبتتخزن في الذاكرة
 * عشان الصفحات تقرأها بشكل متزامن. أي تعديل بيتكتب في قاعدة البيانات الأول.
 */

const LOCAL_KEYS = {
  ACTIVE_CHILD_ID: 'nutq_active_child_id',
  PREFERRED_VOICE: 'nutq_preferred_voice',
  CURRENCY: 'nutq_currency',
};

import { DEFAULT_CONTACT, normalizeContact } from '@/lib/site/contact';
import { DEFAULT_STUDENT, normalizeStudent } from '@/lib/practice/settings';
import { DEFAULT_PARENT, normalizeParent } from '@/lib/parent/settings';

export const DEFAULT_SETTINGS: PlatformSettings = {
  usd_egp_rate: 50,
  default_currency: 'EGP',
  payment_instructions: '',
  ai_provider: 'gemini',
  ai_model: 'gemini-2.5-flash',
  yearly_discount_note: '',
  referral_reward_percent: 50,
  videos_require_approval: false,
  page_visibility: {},
  manual_pay_numbers: [],
  admin_whatsapp: '',
  contact: DEFAULT_CONTACT,
  student_features: DEFAULT_STUDENT,
  parent_features: DEFAULT_PARENT,
};

type StoreEvent =
  | 'auth-changed'
  | 'child-changed'
  | 'session-completed'
  | 'videos-updated'
  | 'posts-updated'
  | 'follow-changed'
  | 'notifications-updated'
  | 'plans-updated'
  | 'store-ready';

interface StoreState {
  ready: boolean;
  configured: boolean;
  profile: AppProfile | null;
  children: Child[];
  results: SessionResult[];
  goals: ChildGoal[];
  consultation: ConsultationMessage[];
  customSessions: Session[];
  categories: VideoCategory[];
  videos: EducationalVideo[];
  posts: SpecialistPost[];
  followedIds: string[];
  likedVideoIds: Set<string>;
  likedPostIds: Set<string>;
  notifications: AppNotification[];
  entitlements: Record<string, Entitlement>;
  planId: string | null;
  subscriptions: Subscription[];
  usage: Array<{ task_type: string; created_at: string }>;
  settings: PlatformSettings;
  aiConfigured: boolean;
  aiStatus: AIStatus;
  plans: ChildPlan[];
  notes: SessionNote[];
  homework: Homework[];
}

export interface AIStatus {
  configured: boolean;
  voice: 'browser' | 'server';
  audio: boolean;
  image: boolean;
  realtime: boolean;
}
const EMPTY_STATUS: AIStatus = { configured: false, voice: 'browser', audio: false, image: false, realtime: false };

const emptyState = (): StoreState => ({
  ready: false,
  configured: true,
  profile: null,
  children: [],
  results: [],
  goals: [],
  consultation: [],
  customSessions: [],
  categories: [],
  videos: [],
  posts: [],
  followedIds: [],
  likedVideoIds: new Set(),
  likedPostIds: new Set(),
  notifications: [],
  entitlements: {},
  planId: null,
  subscriptions: [],
  usage: [],
  settings: DEFAULT_SETTINGS,
  aiConfigured: false,
  aiStatus: EMPTY_STATUS,
  plans: [],
  notes: [],
  homework: [],
});

/* eslint-disable @typescript-eslint/no-explicit-any */
function mapVideo(v: any): EducationalVideo {
  return {
    id: v.id,
    title_ar: v.title_ar,
    title: v.title_ar,
    description_ar: v.description_ar || '',
    description: v.description_ar || '',
    category_id: v.category_id || '',
    specialist_id: v.specialist_id,
    specialist_name: v.author_name,
    specialist_title: v.author_title,
    video_url: v.video_url,
    storage_path: v.storage_path,
    thumbnail_url: v.thumbnail_url || undefined,
    thumbnail_emoji: v.thumbnail_emoji || '🎬',
    duration_label: v.duration_label || undefined,
    duration: v.duration_label || undefined,
    target_audience: v.target_audience || undefined,
    visibility: v.visibility,
    is_hidden: v.is_hidden,
    approval_status: v.approval_status || 'approved',
    views_count: v.views_count,
    likes_count: v.likes_count,
    created_at: v.created_at,
  };
}

function mapPost(p: any): SpecialistPost {
  return {
    id: p.id,
    specialist_id: p.specialist_id,
    specialist_name: p.author_name,
    specialist_title: p.author_title,
    specialist_avatar: '👩‍⚕️',
    content: p.content_ar,
    content_ar: p.content_ar,
    tag_ar: p.tags?.[0] || '',
    tags: p.tags || [],
    visibility: p.visibility,
    is_hidden: p.is_hidden,
    likes_count: p.likes_count,
    created_at: p.created_at,
  };
}

function mapMessage(m: any): ConsultationMessage {
  return {
    id: m.id,
    sender: m.sender,
    content: m.content,
    timestamp: m.created_at,
    suggested_action: m.suggested_action || undefined,
  };
}

function settingsFromRows(rows: Array<{ key: string; value: any }> | null): PlatformSettings {
  const s: PlatformSettings = { ...DEFAULT_SETTINGS };
  for (const r of rows || []) {
    if (r.key === 'usd_egp_rate') s.usd_egp_rate = Number(r.value) || DEFAULT_SETTINGS.usd_egp_rate;
    else if (r.key === 'contact') s.contact = normalizeContact(r.value);
    else if (r.key === 'student_features') s.student_features = normalizeStudent(r.value);
    else if (r.key === 'parent_features') s.parent_features = normalizeParent(r.value);
    else if (r.key in s) (s as any)[r.key] = r.value;
  }
  return s;
}
/* eslint-enable @typescript-eslint/no-explicit-any */

export function startOfPeriod(period: 'day' | 'week' | 'month'): Date {
  const d = new Date();
  if (period === 'day') d.setHours(0, 0, 0, 0);
  if (period === 'week') d.setDate(d.getDate() - 7);
  if (period === 'month') {
    d.setDate(1);
    d.setHours(0, 0, 0, 0);
  }
  return d;
}

/** الفترة اللي بيتحسب عليها حد كل ميزة */
export const FEATURE_PERIODS: Record<string, 'day' | 'week' | 'month' | 'total'> = {
  ai_consultation: 'day',
  realtime_call: 'day',
  ai_assessment: 'month',
  ai_homework: 'month',
  live_call: 'day',
  interactive_sessions: 'week',
  ai_session_generator: 'month',
  children_profiles: 'total',
  spec_children: 'total',
  spec_video_upload: 'month',
  spec_ai_assistant: 'month',
};

export class AppStore {
  private static state: StoreState = emptyState();
  private static hydrating: Promise<void> | null = null;

  static get supabase(): SupabaseClient | null {
    return createClient();
  }

  private static emit(event: StoreEvent) {
    if (typeof window !== 'undefined') window.dispatchEvent(new Event(event));
  }

  // ---------------------------------------------------------------- lifecycle
  static isReady() {
    return this.state.ready;
  }

  static isConfigured() {
    return Boolean(createClient());
  }

  /** يحمّل كل بيانات المستخدم الحالي مرة واحدة (أو تاني لو force) */
  static hydrate(force = false): Promise<void> {
    if (this.state.ready && !force) return Promise.resolve();
    if (this.hydrating && !force) return this.hydrating;
    this.hydrating = this.load().finally(() => {
      this.hydrating = null;
    });
    return this.hydrating;
  }

  private static async load() {
    const sb = this.supabase;
    if (!sb) {
      this.state = { ...emptyState(), ready: true, configured: false };
      this.emit('store-ready');
      return;
    }

    const [{ data: settingsRows }, aiStatus] = await Promise.all([
      sb.from('platform_settings').select('key, value'),
      fetch('/api/ai/status')
        .then((r) => (r.ok ? r.json() : { configured: false }))
        .catch(() => ({ configured: false })),
    ]);
    const settings = settingsFromRows(settingsRows);

    const {
      data: { user },
    } = await sb.auth.getUser();
    if (!user) {
      this.state = { ...emptyState(), ready: true, settings, aiConfigured: Boolean(aiStatus.configured), aiStatus: { ...EMPTY_STATUS, ...aiStatus } };
      this.emit('store-ready');
      this.emit('auth-changed');
      return;
    }

    const { data: profile } = await sb.from('profiles').select('*').eq('id', user.id).maybeSingle();
    if (!profile) {
      // الحساب اتعمل في auth بس الـ profile مش موجود (schema مش متنفذ؟)
      this.state = { ...emptyState(), ready: true, settings, aiConfigured: Boolean(aiStatus.configured), aiStatus: { ...EMPTY_STATUS, ...aiStatus } };
      this.emit('store-ready');
      return;
    }

    const monthStart = startOfPeriod('month').toISOString();
    // تذكير لطيف لو الطفل ماتدربش من كام يوم (السيرفر بيبعته مرة في اليوم بالكتير) — قبل ما نحمّل الإشعارات
    if (profile.role === 'parent' && settings.parent_features?.nudges !== false) {
      await sb.rpc('practice_nudge').then(
        () => undefined,
        () => undefined
      );
    }
    const [
      children,
      goals,
      results,
      consultation,
      custom,
      categories,
      videos,
      posts,
      follows,
      videoLikes,
      postLikes,
      notifications,
      entitlements,
      subscriptions,
      usage,
    ] = await Promise.all([
      sb.from('children').select('*').order('created_at'),
      sb.from('child_goals').select('*').order('created_at'),
      sb.from('session_results').select('*').order('completed_at', { ascending: false }).limit(500),
      profile.role === 'parent'
        ? sb.from('consultation_messages').select('*').eq('parent_id', user.id).order('created_at').limit(200)
        : Promise.resolve({ data: [] }),
      sb.from('custom_sessions').select('*').order('created_at', { ascending: false }),
      sb.from('video_categories').select('*').order('sort_order'),
      sb.from('videos').select('*').order('created_at', { ascending: false }).limit(300),
      sb.from('posts').select('*').order('created_at', { ascending: false }).limit(300),
      sb.from('follows').select('specialist_id').eq('follower_id', user.id),
      sb.from('video_likes').select('video_id').eq('user_id', user.id),
      sb.from('post_likes').select('post_id').eq('user_id', user.id),
      sb.from('notifications').select('*').order('created_at', { ascending: false }).limit(50),
      sb.rpc('my_entitlements'),
      sb.from('subscriptions').select('*').eq('user_id', user.id).order('created_at', { ascending: false }),
      sb.from('usage_logs').select('task_type, created_at').eq('user_id', user.id).gte('created_at', monthStart),
    ]);
    const [plans, notes, homework] = await Promise.all([
      sb.from('child_plans').select('*').eq('is_active', true).order('created_at', { ascending: false }),
      sb.from('session_notes').select('*').order('created_at', { ascending: false }).limit(100),
      sb.from('homework').select('*').order('created_at', { ascending: false }).limit(100),
    ]);

    const ent: Record<string, Entitlement> = {};
    let planId: string | null = null;
    for (const e of (entitlements.data as Array<{ feature_key: string; allowed: boolean; limit_value: number | null; plan_id: string | null }>) || []) {
      ent[e.feature_key] = { allowed: e.allowed, limit: e.limit_value };
      planId = e.plan_id;
    }

    this.state = {
      ready: true,
      configured: true,
      profile: profile as AppProfile,
      children: (children.data as Child[]) || [],
      goals: (goals.data as ChildGoal[]) || [],
      results: (results.data as SessionResult[]) || [],
      consultation: ((consultation.data as unknown[]) || []).map(mapMessage),
      customSessions: ((custom.data as Array<{ data: Session; audience?: string[] | null; created_by?: string | null; is_public?: boolean }>) || []).map((r) => ({
        ...r.data,
        audience: (r.audience || []) as SessionAudience[],
        owner_id: r.created_by || undefined,
        is_shared: Boolean(r.is_public) || (r.audience || []).length > 0,
      })),
      categories: (categories.data as VideoCategory[]) || [],
      videos: ((videos.data as unknown[]) || []).map(mapVideo),
      posts: ((posts.data as unknown[]) || []).map(mapPost),
      followedIds: ((follows.data as Array<{ specialist_id: string }>) || []).map((f) => f.specialist_id),
      likedVideoIds: new Set(((videoLikes.data as Array<{ video_id: string }>) || []).map((l) => l.video_id)),
      likedPostIds: new Set(((postLikes.data as Array<{ post_id: string }>) || []).map((l) => l.post_id)),
      notifications: (notifications.data as AppNotification[]) || [],
      entitlements: ent,
      planId,
      subscriptions: (subscriptions.data as Subscription[]) || [],
      usage: (usage.data as Array<{ task_type: string; created_at: string }>) || [],
      settings,
      aiConfigured: Boolean(aiStatus.configured),
      aiStatus: { ...EMPTY_STATUS, ...aiStatus },
      plans: (plans.data as ChildPlan[]) || [],
      notes: (notes.data as SessionNote[]) || [],
      homework: (homework.data as Homework[]) || [],
    };

    sb.rpc('touch_last_seen').then(() => undefined);
    this.emit('store-ready');
    this.emit('auth-changed');
  }

  // ------------------------------------------------------------------- auth
  static isLoggedIn(): boolean {
    return Boolean(this.state.profile);
  }

  static getProfile(): AppProfile | null {
    return this.state.profile;
  }

  static getUserEmail(): string {
    return this.state.profile?.email || '';
  }

  static getUserRole(): UserRole {
    return this.state.profile?.role || 'parent';
  }

  static isAdmin(): boolean {
    return this.state.profile?.role === 'admin';
  }

  /** للتوافق مع الكود القديم */
  static isSuperAdmin(): boolean {
    return this.isAdmin();
  }

  static async logout() {
    await this.supabase?.auth.signOut();
    this.state = { ...emptyState(), ready: true, settings: this.state.settings };
    if (typeof window !== 'undefined') localStorage.removeItem(LOCAL_KEYS.ACTIVE_CHILD_ID);
    this.emit('auth-changed');
  }

  static async updateProfile(
    patch: Partial<Pick<AppProfile, 'full_name' | 'phone' | 'specialization' | 'clinic_name' | 'bio' | 'avatar_url' | 'notify_email' | 'notify_whatsapp'>>
  ) {
    const sb = this.supabase;
    const p = this.state.profile;
    if (!sb || !p) throw new Error('غير مسجل');
    const { data, error } = await sb.from('profiles').update(patch).eq('id', p.id).select('*').single();
    if (error) throw new Error(error.message);
    this.state.profile = data as AppProfile;
    this.emit('auth-changed');
  }

  // ----------------------------------------------------------- settings/AI
  static getSettings(): PlatformSettings {
    return this.state.settings;
  }

  /** الصفحة ظاهرة للمستخدم الحالي؟ (الأدمن بيشوف كل حاجة) */
  static isPageVisible(key: PageKey): boolean {
    return this.isAdmin() || pageEnabled(this.state.settings.page_visibility, key);
  }

  /** الأدمن: إظهار/إخفاء صفحة */
  static async setPageVisibility(key: PageKey, on: boolean) {
    const sb = this.supabase;
    if (!sb) throw new Error('غير متصل');
    const next = { ...(this.state.settings.page_visibility || {}), [key]: on };
    const { error } = await sb.from('platform_settings').upsert({ key: 'page_visibility', value: next, updated_at: new Date().toISOString() });
    if (error) throw new Error(error.message);
    this.state.settings = { ...this.state.settings, page_visibility: next };
    this.emit('plans-updated');
  }

  /** الأدمن: حفظ إعداد عام واحد (key/value) */
  static async setSetting<K extends keyof PlatformSettings>(key: K, value: PlatformSettings[K]) {
    const sb = this.supabase;
    if (!sb) throw new Error('غير متصل');
    const { error } = await sb.from('platform_settings').upsert({ key, value, updated_at: new Date().toISOString() });
    if (error) throw new Error(error.message);
    this.state.settings = { ...this.state.settings, [key]: value };
    this.emit('plans-updated');
  }

  /** حالة خدمات الـ AI: كتابة / صوت / سماع / صور */
  static getAIStatus(): AIStatus {
    return this.state.aiStatus;
  }

  static isAiConfigured(): boolean {
    return this.state.aiConfigured;
  }

  /** للتوافق: الميزات الصوتية بتشتغل لو الـ AI متظبط أو لأنها بتستخدم صوت المتصفح */
  static hasActiveApiKey(): boolean {
    return this.state.aiConfigured;
  }

  // -------------------------------------------------- plans & entitlements
  static getPlanId(): string | null {
    return this.state.planId;
  }

  static getSubscriptions(): Subscription[] {
    return this.state.subscriptions;
  }

  static getEntitlement(featureKey: string): Entitlement {
    if (this.isAdmin()) return { allowed: true, limit: null };
    return this.state.entitlements[featureKey] || { allowed: false, limit: 0 };
  }

  static usageCount(featureKey: string): number {
    const period = FEATURE_PERIODS[featureKey] || 'day';
    if (featureKey === 'children_profiles') return this.state.children.filter((c) => c.parent_id === this.state.profile?.id).length;
    if (featureKey === 'spec_children') return this.state.children.length;
    if (featureKey === 'interactive_sessions') {
      const since = startOfPeriod('week').getTime();
      const myChildIds = new Set(this.state.children.map((c) => c.id));
      return this.state.results.filter((r) => myChildIds.has(r.child_id) && new Date(r.completed_at).getTime() >= since).length;
    }
    if (featureKey === 'spec_video_upload') {
      const since = startOfPeriod('month').getTime();
      return this.state.videos.filter((v) => v.specialist_id === this.state.profile?.id && new Date(v.created_at).getTime() >= since).length;
    }
    if (period === 'total') return 0;
    const since = startOfPeriod(period).getTime();
    return this.state.usage.filter((u) => u.task_type === featureKey && new Date(u.created_at).getTime() >= since).length;
  }

  /** هل المستخدم يقدر يستخدم الميزة دلوقتي؟ (الباقة + الحد + الإيقاف العام) */
  static checkFeature(featureKey: string): { allowed: boolean; reason?: 'locked' | 'limit'; used: number; limit: number | null } {
    const ent = this.getEntitlement(featureKey);
    const used = this.usageCount(featureKey);
    if (!ent.allowed) return { allowed: false, reason: 'locked', used, limit: ent.limit };
    if (ent.limit !== null && used >= ent.limit) return { allowed: false, reason: 'limit', used, limit: ent.limit };
    return { allowed: true, used, limit: ent.limit };
  }

  static canUse(featureKey: string): boolean {
    return this.checkFeature(featureKey).allowed;
  }

  /** تسجيل استخدام ميزة (للميزات اللي بتشتغل في المتصفح زي المكالمة الصوتية) */
  static async logUsage(featureKey: string, childId?: string | null) {
    const sb = this.supabase;
    const p = this.state.profile;
    if (!sb || !p) return;
    this.state.usage.push({ task_type: featureKey, created_at: new Date().toISOString() });
    await sb.from('usage_logs').insert({ user_id: p.id, task_type: featureKey, child_id: childId || null });
  }

  static noteServerUsage(featureKey: string) {
    this.state.usage.push({ task_type: featureKey, created_at: new Date().toISOString() });
  }

  static async loadPricing(): Promise<{ plans: Plan[]; features: PlatformFeature[]; planFeatures: PlanFeature[]; settings: PlatformSettings }> {
    const sb = this.supabase;
    if (!sb) return { plans: [], features: [], planFeatures: [], settings: this.state.settings };
    const [plans, features, planFeatures, settings] = await Promise.all([
      sb.from('plans').select('*').order('sort_order'),
      sb.from('features').select('*').order('sort_order'),
      sb.from('plan_features').select('*'),
      sb.from('platform_settings').select('key, value'),
    ]);
    const parsed = settingsFromRows(settings.data);
    this.state.settings = parsed;
    return {
      plans: ((plans.data as Plan[]) || []).map((p) => ({
        ...p,
        price_monthly_usd: Number(p.price_monthly_usd),
        price_yearly_usd: Number(p.price_yearly_usd),
      })),
      features: (features.data as PlatformFeature[]) || [],
      planFeatures: (planFeatures.data as PlanFeature[]) || [],
      settings: parsed,
    };
  }

  static async requestSubscription(input: {
    plan_id: string;
    billing_cycle: 'monthly' | 'yearly';
    currency: 'EGP' | 'USD';
    payment_method: string;
    payment_reference: string;
    coupon_code?: string;
  }): Promise<Subscription> {
    const sb = this.supabase;
    const p = this.state.profile;
    if (!sb || !p) throw new Error('سجل الدخول أولاً');
    const { data, error } = await sb
      .from('subscriptions')
      .insert({ ...input, user_id: p.id, amount: 0 })
      .select('*')
      .single();
    if (error) throw new Error(error.message);
    this.state.subscriptions = [data as Subscription, ...this.state.subscriptions];
    this.emit('plans-updated');
    return data as Subscription;
  }

  static async cancelSubscription(id: string) {
    const sb = this.supabase;
    if (!sb) return;
    const { error } = await sb.from('subscriptions').update({ status: 'cancelled' }).eq('id', id);
    if (error) throw new Error(error.message);
    await this.hydrate(true);
    this.emit('plans-updated');
  }

  static getPreferredCurrency(): 'EGP' | 'USD' {
    if (typeof window === 'undefined') return this.state.settings.default_currency;
    const c = localStorage.getItem(LOCAL_KEYS.CURRENCY);
    return c === 'USD' || c === 'EGP' ? c : this.state.settings.default_currency;
  }

  static setPreferredCurrency(c: 'EGP' | 'USD') {
    if (typeof window !== 'undefined') localStorage.setItem(LOCAL_KEYS.CURRENCY, c);
  }

  // ---------------------------------------------------------- notifications
  static getNotifications(): AppNotification[] {
    return this.state.notifications;
  }

  static async markNotificationsRead() {
    const sb = this.supabase;
    const unread = this.state.notifications.filter((n) => !n.is_read).map((n) => n.id);
    if (!sb || unread.length === 0) return;
    this.state.notifications = this.state.notifications.map((n) => ({ ...n, is_read: true }));
    this.emit('notifications-updated');
    await sb.from('notifications').update({ is_read: true }).in('id', unread);
  }

  // ---------------------------------------------------------------- children
  static getChildren(): Child[] {
    return this.state.children;
  }

  static getActiveChild(): Child | null {
    const list = this.state.children;
    if (list.length === 0) return null;
    if (typeof window === 'undefined') return list[0];
    const activeId = localStorage.getItem(LOCAL_KEYS.ACTIVE_CHILD_ID);
    return list.find((c) => c.id === activeId) || list[0];
  }

  static setActiveChildId(id: string) {
    if (typeof window === 'undefined') return;
    localStorage.setItem(LOCAL_KEYS.ACTIVE_CHILD_ID, id);
    this.emit('child-changed');
  }

  static async addChild(newChild: Omit<Child, 'id' | 'created_at' | 'updated_at' | 'parent_id'> & { parent_id?: string }): Promise<Child> {
    const sb = this.supabase;
    const p = this.state.profile;
    if (!sb || !p) throw new Error('سجل الدخول أولاً');
    const check = this.checkFeature('children_profiles');
    if (!check.allowed) {
      throw new Error(
        check.reason === 'limit'
          ? `باقتك الحالية تسمح بـ ${check.limit} طفل فقط. قم بالترقية لإضافة المزيد.`
          : 'إضافة الأطفال غير متاحة في باقتك.'
      );
    }
    const row = {
      parent_id: p.id,
      name: newChild.name,
      avatar: newChild.avatar,
      date_of_birth: newChild.date_of_birth,
      gender: newChild.gender,
      primary_language: newChild.primary_language,
      dialect: newChild.dialect,
      primary_issue: newChild.primary_issue,
      additional_issues: newChild.additional_issues || [],
      description: newChild.description,
      speech_level: newChild.speech_level,
      comprehension_level: newChild.comprehension_level,
      communication_level: newChild.communication_level,
      pronunciation_level: newChild.pronunciation_level,
      reading_level: newChild.reading_level,
      writing_level: newChild.writing_level,
      social_level: newChild.social_level,
      parent_notes: newChild.parent_notes,
    };
    const { data, error } = await sb.from('children').insert(row).select('*').single();
    if (error) throw new Error(error.message);
    const created = data as Child;
    this.state.children = [...this.state.children, created];
    this.setActiveChildId(created.id);
    return created;
  }

  static async updateChild(id: string, patch: Partial<Child>): Promise<Child> {
    const sb = this.supabase;
    if (!sb) throw new Error('غير متصل');
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { id: _id, created_at, updated_at, parent_id, specialist_id, specialist_name, specialist_code, registration_mode, is_demo, ...clean } = patch;
    const { data, error } = await sb.from('children').update(clean).eq('id', id).select('*').single();
    if (error) throw new Error(error.message);
    this.state.children = this.state.children.map((c) => (c.id === id ? (data as Child) : c));
    this.emit('child-changed');
    return data as Child;
  }

  static async deleteChild(id: string) {
    const sb = this.supabase;
    if (!sb) return;
    const { error } = await sb.from('children').delete().eq('id', id);
    if (error) throw new Error(error.message);
    this.state.children = this.state.children.filter((c) => c.id !== id);
    this.emit('child-changed');
  }

  // ------------------------------------------------------- results & goals
  static getSessionResults(childId?: string): SessionResult[] {
    return childId ? this.state.results.filter((r) => r.child_id === childId) : this.state.results;
  }

  static async addSessionResult(result: Omit<SessionResult, 'id' | 'completed_at'>): Promise<SessionResult | null> {
    const sb = this.supabase;
    if (!sb) return null;
    const { data, error } = await sb.from('session_results').insert(result).select('*').single();
    if (error) {
      console.warn('save result failed', error.message);
      return null;
    }
    this.state.results = [data as SessionResult, ...this.state.results];
    this.emit('session-completed');
    return data as SessionResult;
  }

  static getGoals(childId?: string): ChildGoal[] {
    return childId ? this.state.goals.filter((g) => g.child_id === childId) : this.state.goals;
  }

  static async addGoal(goal: { child_id: string; title_ar: string; category: string; target_date?: string | null }) {
    const sb = this.supabase;
    if (!sb) throw new Error('غير متصل');
    const approved = this.getUserRole() === 'specialist';
    const { data, error } = await sb
      .from('child_goals')
      .insert({ ...goal, approved_by_specialist: approved, created_by: this.state.profile?.id })
      .select('*')
      .single();
    if (error) throw new Error(error.message);
    this.state.goals = [...this.state.goals, data as ChildGoal];
    return data as ChildGoal;
  }

  static async updateGoal(id: string, patch: Partial<Pick<ChildGoal, 'status' | 'progress_percentage' | 'approved_by_specialist' | 'title_ar'>>) {
    const sb = this.supabase;
    if (!sb) throw new Error('غير متصل');
    const { data, error } = await sb.from('child_goals').update(patch).eq('id', id).select('*').single();
    if (error) throw new Error(error.message);
    this.state.goals = this.state.goals.map((g) => (g.id === id ? (data as ChildGoal) : g));
    return data as ChildGoal;
  }

  static async deleteGoal(id: string) {
    const sb = this.supabase;
    if (!sb) return;
    const { error } = await sb.from('child_goals').delete().eq('id', id);
    if (error) throw new Error(error.message);
    this.state.goals = this.state.goals.filter((g) => g.id !== id);
  }

  // ------------------------------------------------------------ consultation
  static getConsultationMessages(): ConsultationMessage[] {
    return this.state.consultation;
  }

  /** الرسائل بتتحفظ من السيرفر في /api/ai/consultation — هنا بنضيفها للذاكرة بس */
  static pushConsultationMessages(...msgs: ConsultationMessage[]) {
    this.state.consultation = [...this.state.consultation, ...msgs];
  }

  static async clearConsultation() {
    const sb = this.supabase;
    const p = this.state.profile;
    if (!sb || !p) return;
    await sb.from('consultation_messages').delete().eq('parent_id', p.id);
    this.state.consultation = [];
  }

  // ---------------------------------------------------------------- sessions
  static getSessions(): Session[] {
    return [...PREBUILT_SESSIONS, ...this.state.customSessions];
  }

  static getSessionById(id: string): Session | undefined {
    return this.getSessions().find((s) => s.id === id);
  }

  static async addGeneratedSession(session: Session, isPublic = false) {
    const sb = this.supabase;
    if (!sb) throw new Error('غير متصل');
    const { error } = await sb.from('custom_sessions').insert({ id: session.id, data: session, is_public: isPublic });
    if (error) throw new Error(error.message);
    this.state.customSessions = [session, ...this.state.customSessions];
  }

  /** حفظ (أو تعديل) جلسة معمولة بالـ AI مع تصنيفها ومين يشوفها (السيرفر + RLS بيتأكدوا من الصلاحية) */
  static async saveCustomSession(session: Session, audience: SessionAudience[], category?: string) {
    const res = await fetch('/api/sessions/custom', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ session, audience, category: category || session.specialization_slug }),
    });
    const d = await res.json().catch(() => ({}));
    if (!res.ok || !d.session) throw new Error(d.error || 'تعذر الحفظ');
    const saved = d.session as Session;
    this.state.customSessions = [saved, ...this.state.customSessions.filter((s) => s.id !== saved.id)];
    return saved;
  }

  /** الجلسات اللي المستخدم الحالي عملها بنفسه */
  static getMyCustomSessions(): Session[] {
    const id = this.state.profile?.id;
    return this.state.customSessions.filter((s) => s.owner_id === id);
  }

  /** الجلسة اتحفظت بالفعل من السيرفر (/api/ai/generate-session) — نضيفها للذاكرة بس */
  static rememberGeneratedSession(session: Session) {
    this.state.customSessions = [session, ...this.state.customSessions.filter((s) => s.id !== session.id)];
  }

  static async deleteGeneratedSession(id: string) {
    const sb = this.supabase;
    if (!sb) return;
    await sb.from('custom_sessions').delete().eq('id', id);
    this.state.customSessions = this.state.customSessions.filter((s) => s.id !== id);
  }

  // ------------------------------------------------------- videos & posts
  static getVideoCategories(): VideoCategory[] {
    return this.state.categories;
  }

  static getEducationalVideos(categoryId?: string): EducationalVideo[] {
    const list = this.state.videos;
    return categoryId && categoryId !== 'all' ? list.filter((v) => v.category_id === categoryId) : list;
  }

  static isVideoLiked(id: string) {
    return this.state.likedVideoIds.has(id);
  }

  static async toggleVideoLike(id: string): Promise<boolean> {
    const sb = this.supabase;
    const p = this.state.profile;
    if (!sb || !p) return false;
    const liked = this.state.likedVideoIds.has(id);
    if (liked) {
      this.state.likedVideoIds.delete(id);
      await sb.from('video_likes').delete().eq('video_id', id).eq('user_id', p.id);
    } else {
      this.state.likedVideoIds.add(id);
      await sb.from('video_likes').insert({ video_id: id, user_id: p.id });
    }
    this.state.videos = this.state.videos.map((v) =>
      v.id === id ? { ...v, likes_count: Math.max(0, v.likes_count + (liked ? -1 : 1)) } : v
    );
    this.emit('videos-updated');
    return !liked;
  }

  static async recordVideoView(id: string) {
    this.state.videos = this.state.videos.map((v) => (v.id === id ? { ...v, views_count: v.views_count + 1 } : v));
    await this.supabase?.rpc('increment_video_view', { p_video: id });
  }

  static async addEducationalVideo(input: {
    title_ar: string;
    description_ar: string;
    category_id: string;
    video_url: string;
    storage_path?: string | null;
    thumbnail_emoji?: string;
    duration_label?: string;
    target_audience?: string;
    visibility: 'public' | 'followers';
  }): Promise<EducationalVideo> {
    const sb = this.supabase;
    if (!sb) throw new Error('غير متصل');
    const check = this.checkFeature('spec_video_upload');
    if (!check.allowed) {
      throw new Error(check.reason === 'limit' ? `وصلت لحد ${check.limit} فيديو هذا الشهر في باقتك.` : 'رفع الفيديوهات غير متاح في باقتك.');
    }
    const { data, error } = await sb.from('videos').insert(input).select('*').single();
    if (error) throw new Error(error.message);
    const v = mapVideo(data);
    this.state.videos = [v, ...this.state.videos];
    this.emit('videos-updated');
    return v;
  }

  static async updateVideo(id: string, patch: Partial<{ title_ar: string; description_ar: string; visibility: 'public' | 'followers'; is_hidden: boolean; category_id: string }>) {
    const sb = this.supabase;
    if (!sb) return;
    const { data, error } = await sb.from('videos').update(patch).eq('id', id).select('*').single();
    if (error) throw new Error(error.message);
    this.state.videos = this.state.videos.map((v) => (v.id === id ? mapVideo(data) : v));
    this.emit('videos-updated');
  }

  static async deleteVideo(id: string) {
    const sb = this.supabase;
    if (!sb) return;
    const { error } = await sb.from('videos').delete().eq('id', id);
    if (error) throw new Error(error.message);
    this.state.videos = this.state.videos.filter((v) => v.id !== id);
    this.emit('videos-updated');
  }

  static getSpecialistPosts(): SpecialistPost[] {
    return this.state.posts;
  }

  static isPostLiked(id: string) {
    return this.state.likedPostIds.has(id);
  }

  static async togglePostLike(id: string) {
    const sb = this.supabase;
    const p = this.state.profile;
    if (!sb || !p) return;
    const liked = this.state.likedPostIds.has(id);
    if (liked) {
      this.state.likedPostIds.delete(id);
      await sb.from('post_likes').delete().eq('post_id', id).eq('user_id', p.id);
    } else {
      this.state.likedPostIds.add(id);
      await sb.from('post_likes').insert({ post_id: id, user_id: p.id });
    }
    this.state.posts = this.state.posts.map((x) =>
      x.id === id ? { ...x, likes_count: Math.max(0, x.likes_count + (liked ? -1 : 1)) } : x
    );
    this.emit('posts-updated');
  }

  static async addSpecialistPost(input: { content_ar: string; tags: string[]; visibility: 'public' | 'followers' }): Promise<SpecialistPost> {
    const sb = this.supabase;
    if (!sb) throw new Error('غير متصل');
    if (!this.canUse('spec_posts')) throw new Error('نشر النصائح غير متاح في باقتك.');
    const { data, error } = await sb.from('posts').insert(input).select('*').single();
    if (error) throw new Error(error.message);
    const post = mapPost(data);
    this.state.posts = [post, ...this.state.posts];
    this.emit('posts-updated');
    return post;
  }

  static async deletePost(id: string) {
    const sb = this.supabase;
    if (!sb) return;
    const { error } = await sb.from('posts').delete().eq('id', id);
    if (error) throw new Error(error.message);
    this.state.posts = this.state.posts.filter((p) => p.id !== id);
    this.emit('posts-updated');
  }

  // ------------------------------------------------------------- specialists
  static async listSpecialists(): Promise<SpecialistDirectoryEntry[]> {
    const sb = this.supabase;
    if (!sb) return [];
    const { data } = await sb.rpc('list_specialists');
    return ((data as SpecialistDirectoryEntry[]) || []).map((s) => ({
      ...s,
      followers_count: Number(s.followers_count),
      children_count: Number(s.children_count),
      videos_count: Number(s.videos_count),
      avg_rating: s.avg_rating === null ? null : Number(s.avg_rating),
      reviews_count: Number(s.reviews_count || 0),
      min_price: s.min_price === null ? null : Number(s.min_price),
    }));
  }

  static getFollowedSpecialistIds(): string[] {
    return this.state.followedIds;
  }

  static async toggleFollowSpecialist(specialistId: string): Promise<boolean> {
    const sb = this.supabase;
    const p = this.state.profile;
    if (!sb || !p) throw new Error('سجل الدخول للمتابعة');
    const following = this.state.followedIds.includes(specialistId);
    if (following) {
      const { error } = await sb.from('follows').delete().eq('follower_id', p.id).eq('specialist_id', specialistId);
      if (error) throw new Error(error.message);
      this.state.followedIds = this.state.followedIds.filter((id) => id !== specialistId);
    } else {
      const { error } = await sb.from('follows').insert({ follower_id: p.id, specialist_id: specialistId });
      if (error) throw new Error(error.message);
      this.state.followedIds = [...this.state.followedIds, specialistId];
    }
    // المحتوى الخاص بالمتابعين بيتغير — نعيد تحميل الفيديوهات والمنشورات
    const [videos, posts] = await Promise.all([
      sb.from('videos').select('*').order('created_at', { ascending: false }).limit(300),
      sb.from('posts').select('*').order('created_at', { ascending: false }).limit(300),
    ]);
    this.state.videos = ((videos.data as unknown[]) || []).map(mapVideo);
    this.state.posts = ((posts.data as unknown[]) || []).map(mapPost);
    this.emit('follow-changed');
    this.emit('videos-updated');
    this.emit('posts-updated');
    return !following;
  }

  static async checkPromoCode(code: string): Promise<string | null> {
    const sb = this.supabase;
    if (!sb || code.trim().length < 4) return null;
    const { data } = await sb.rpc('check_promo_code', { p_code: code.trim() });
    return (data as string | null) || null;
  }

  static async linkSpecialist(code: string): Promise<string> {
    const sb = this.supabase;
    if (!sb) throw new Error('غير متصل');
    const { data, error } = await sb.rpc('link_specialist', { p_code: code.trim() });
    if (error) throw new Error(error.message.includes('كود') ? 'كود غير صحيح' : error.message);
    await this.hydrate(true);
    return data as string;
  }

  static async unlinkSpecialist() {
    const sb = this.supabase;
    if (!sb) return;
    await sb.rpc('unlink_specialist');
    await this.hydrate(true);
  }

  // ------------------------------------------------------- المرحلة 2
  static getPlan(childId: string): ChildPlan | null {
    return this.state.plans.find((p) => p.child_id === childId) || null;
  }

  static rememberPlan(plan: ChildPlan) {
    this.state.plans = [plan, ...this.state.plans.filter((p) => p.child_id !== plan.child_id)];
    this.emit('child-changed');
  }

  static async togglePlanTask(planId: string, key: string) {
    const sb = this.supabase;
    const plan = this.state.plans.find((p) => p.id === planId);
    if (!sb || !plan) return;
    const progress = { ...plan.progress, [key]: !plan.progress?.[key] };
    this.state.plans = this.state.plans.map((p) => (p.id === planId ? { ...p, progress } : p));
    this.emit('child-changed');
    await sb.from('child_plans').update({ progress }).eq('id', planId);
  }

  static getSessionNotes(childId?: string): SessionNote[] {
    return childId ? this.state.notes.filter((n) => n.child_id === childId) : this.state.notes;
  }

  static rememberNote(note: SessionNote) {
    this.state.notes = [note, ...this.state.notes.filter((n) => n.id !== note.id)];
    this.emit('child-changed');
  }

  static async setNoteShared(id: string, shared: boolean) {
    const sb = this.supabase;
    if (!sb) return;
    const { error } = await sb.from('session_notes').update({ shared_with_parent: shared }).eq('id', id);
    if (error) throw new Error(error.message);
    this.state.notes = this.state.notes.map((n) => (n.id === id ? { ...n, shared_with_parent: shared } : n));
    this.emit('child-changed');
  }

  static getHomework(childId?: string): Homework[] {
    return childId ? this.state.homework.filter((h) => h.child_id === childId) : this.state.homework;
  }

  static getHomeworkById(id: string): Homework | null {
    return this.state.homework.find((h) => h.id === id) || null;
  }

  static rememberHomework(hw: Homework) {
    this.state.homework = [hw, ...this.state.homework.filter((h) => h.id !== hw.id)];
    this.emit('child-changed');
  }

  static async updateHomework(id: string, patch: Partial<Pick<Homework, 'items' | 'status' | 'completed_at'>>) {
    const sb = this.supabase;
    if (!sb) return;
    const { data, error } = await sb.from('homework').update(patch).eq('id', id).select('*').single();
    if (error) throw new Error(error.message);
    this.rememberHomework(data as Homework);
  }

  static async deleteHomework(id: string) {
    const sb = this.supabase;
    if (!sb) return;
    await sb.from('homework').delete().eq('id', id);
    this.state.homework = this.state.homework.filter((h) => h.id !== id);
    this.emit('child-changed');
  }

  // ------------------------------------------------------------------ voice
  static getPreferredVoice(): { id: string; nameAr: string; gender: 'female' | 'male' } {
    const fallback = { id: 'salma', nameAr: 'سلمى (أخصائية دافئة للأطفال)', gender: 'female' as const };
    if (typeof window === 'undefined') return fallback;
    try {
      const stored = localStorage.getItem(LOCAL_KEYS.PREFERRED_VOICE);
      return stored ? JSON.parse(stored) : fallback;
    } catch {
      return fallback;
    }
  }

  static setPreferredVoice(voice: { id: string; nameAr: string; gender: 'female' | 'male' }) {
    if (typeof window === 'undefined') return;
    localStorage.setItem(LOCAL_KEYS.PREFERRED_VOICE, JSON.stringify(voice));
    window.dispatchEvent(new Event('voice-changed'));
  }
}

/** للتوافق مع الاستيرادات القديمة */
export const DemoStore = AppStore;
