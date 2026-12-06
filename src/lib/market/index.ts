'use client';

import { AppStore } from '@/lib/store/app-store';
import type { Availability, Booking, ChatMessage, Conversation, Course, CourseLesson, Enrollment, Review } from '@/types/models';

/** المرحلة 3: الحجوزات، الشات، التقييمات، الكورسات — كله محمي بـ RLS في قاعدة البيانات */

const sb = () => {
  const c = AppStore.supabase;
  if (!c) throw new Error('غير متصل');
  return c;
};
/** الأرقام (numeric) بترجع من Postgres كنص — نحولها لأرقام */
function num<T>(rows: unknown, keys: string[]): T[] {
  return ((rows as Array<Record<string, unknown>>) || []).map((r) => ({ ...r, ...Object.fromEntries(keys.map((k) => [k, Number(r[k] ?? 0)])) })) as T[];
}

export const WEEKDAYS = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];

// ---------------------------------------------------------------- availability
export async function getAvailability(specialistId: string): Promise<Availability[]> {
  const { data } = await sb().from('specialist_availability').select('*').eq('specialist_id', specialistId).order('weekday').order('start_time');
  return num<Availability>(data, ['price_egp']);
}

export async function saveAvailability(row: Partial<Availability>) {
  const payload = { ...row };
  const q = row.id ? sb().from('specialist_availability').update(payload).eq('id', row.id) : sb().from('specialist_availability').insert(payload);
  const { error } = await q;
  if (error) throw new Error(error.message.includes('check') ? 'تأكد إن ميعاد النهاية بعد البداية' : error.message);
}

export async function deleteAvailability(id: string) {
  await sb().from('specialist_availability').delete().eq('id', id);
}

/** يحوّل "تاريخ + ساعة بتوقيت القاهرة" لـ ISO */
export function cairoToIso(date: string, time: string): string {
  // نحسب فرق توقيت القاهرة في اليوم ده (بيتغير مع التوقيت الصيفي)
  const guess = new Date(`${date}T${time}:00Z`);
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: 'Africa/Cairo', hour12: false, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).formatToParts(guess);
  const g = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  const asCairo = Date.UTC(+g.year, +g.month - 1, +g.day, +g.hour % 24, +g.minute);
  const offset = asCairo - guess.getTime();
  return new Date(guess.getTime() - offset).toISOString();
}

export function cairoDayKey(d: Date): { key: string; weekday: number } {
  const key = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
  const weekday = new Date(`${key}T12:00:00Z`).getUTCDay();
  return { key, weekday };
}

export interface Slot {
  iso: string;
  label: string;
  price: number;
  minutes: number;
}

/** المواعيد المتاحة خلال الأيام الجاية (من جدول الأخصائي ناقص المحجوز) */
export async function getOpenSlots(specialistId: string, days = 14): Promise<Array<{ key: string; label: string; slots: Slot[] }>> {
  const av = (await getAvailability(specialistId)).filter((a) => a.is_active);
  const now = Date.now();
  const to = new Date(now + days * 86400000).toISOString();
  const { data: busy } = await sb().rpc('specialist_busy_slots', { p_specialist: specialistId, p_from: new Date(now).toISOString(), p_to: to });
  const taken = new Set(((busy as Array<{ starts_at: string }>) || []).map((b) => new Date(b.starts_at).getTime()));
  const out: Array<{ key: string; label: string; slots: Slot[] }> = [];
  for (let i = 0; i < days; i++) {
    const day = new Date(now + i * 86400000);
    const { key, weekday } = cairoDayKey(day);
    const slots: Slot[] = [];
    for (const a of av.filter((x) => x.weekday === weekday)) {
      const [sh, sm] = a.start_time.split(':').map(Number);
      const [eh, em] = a.end_time.split(':').map(Number);
      for (let m = sh * 60 + sm; m + a.slot_minutes <= eh * 60 + em; m += a.slot_minutes) {
        const hh = String(Math.floor(m / 60)).padStart(2, '0');
        const mm = String(m % 60).padStart(2, '0');
        const iso = cairoToIso(key, `${hh}:${mm}`);
        const t = new Date(iso).getTime();
        if (t < now + 3600000 || taken.has(t)) continue;
        slots.push({ iso, label: new Date(iso).toLocaleTimeString('ar-EG', { hour: 'numeric', minute: '2-digit', timeZone: 'Africa/Cairo' }), price: a.price_egp, minutes: a.slot_minutes });
      }
    }
    if (slots.length) {
      slots.sort((x, y) => x.iso.localeCompare(y.iso));
      out.push({ key, label: new Date(`${key}T12:00:00Z`).toLocaleDateString('ar-EG', { weekday: 'long', day: 'numeric', month: 'short' }), slots });
    }
  }
  return out;
}

// ---------------------------------------------------------------- bookings
export async function getMyBookings(): Promise<Booking[]> {
  const { data } = await sb().rpc('my_bookings');
  return num<Booking>(data, ['price_egp', 'commission_egp']);
}

export async function createBooking(input: { specialist_id: string; starts_at: string; child_id?: string | null; notes?: string; payment_method?: string; payment_reference?: string; coupon_code?: string }) {
  const { data, error } = await sb()
    .from('bookings')
    .insert({ ...input, parent_id: AppStore.getProfile()?.id, ends_at: input.starts_at })
    .select('id, status, price_egp, discount_egp')
    .single();
  if (error) throw new Error(error.message.includes('bookings_slot_unique') ? 'الميعاد ده اتحجز حالاً، اختار ميعاد تاني' : error.message);
  return data as { id: string; status: string; price_egp: number };
}

export async function setBookingStatus(id: string, status: Booking['status'], cancel_reason?: string) {
  const { error } = await sb().from('bookings').update({ status, ...(cancel_reason ? { cancel_reason } : {}) }).eq('id', id);
  if (error) throw new Error(error.message);
}

// ---------------------------------------------------------------- chat
export async function getConversations(): Promise<Conversation[]> {
  const { data } = await sb().rpc('my_conversations');
  return num<Conversation>(data, ['unread']);
}

export async function getContacts(): Promise<Array<{ id: string; full_name: string; role: string }>> {
  const { data } = await sb().rpc('my_contacts');
  return (data as Array<{ id: string; full_name: string; role: string }>) || [];
}

export async function getThread(otherId: string): Promise<ChatMessage[]> {
  const me = AppStore.getProfile()?.id;
  const { data } = await sb()
    .from('messages')
    .select('*')
    .or(`and(sender_id.eq.${me},recipient_id.eq.${otherId}),and(sender_id.eq.${otherId},recipient_id.eq.${me})`)
    .order('created_at')
    .limit(300);
  await sb().rpc('mark_messages_read', { p_other: otherId });
  return (data as ChatMessage[]) || [];
}

export async function sendMessage(recipientId: string, body: string): Promise<ChatMessage> {
  const { data, error } = await sb().from('messages').insert({ recipient_id: recipientId, body: body.trim().slice(0, 4000), sender_id: AppStore.getProfile()?.id }).select('*').single();
  if (error) throw new Error(error.message.includes('row-level') ? 'مش متاح تراسل الشخص ده' : error.message);
  return data as ChatMessage;
}

export async function unreadCount(): Promise<number> {
  const me = AppStore.getProfile()?.id;
  if (!me) return 0;
  const { count } = await sb().from('messages').select('id', { count: 'exact', head: true }).eq('recipient_id', me).is('read_at', null);
  return count || 0;
}

// ---------------------------------------------------------------- reviews
export async function getReviews(specialistId: string): Promise<Review[]> {
  const { data } = await sb().from('specialist_reviews').select('*').eq('specialist_id', specialistId).order('created_at', { ascending: false });
  return (data as Review[]) || [];
}

export async function saveReview(specialistId: string, rating: number, comment: string, existingId?: string) {
  const q = existingId
    ? sb().from('specialist_reviews').update({ rating, comment }).eq('id', existingId)
    : sb().from('specialist_reviews').insert({ specialist_id: specialistId, rating, comment, parent_id: AppStore.getProfile()?.id });
  const { error } = await q;
  if (error) throw new Error(error.message);
}

export async function replyReview(id: string, reply: string) {
  const { error } = await sb().from('specialist_reviews').update({ reply }).eq('id', id);
  if (error) throw new Error(error.message);
}

// ---------------------------------------------------------------- courses
export async function getCourses(specialistId?: string): Promise<Course[]> {
  let q = sb().from('courses').select('*').order('created_at', { ascending: false });
  if (specialistId) q = q.eq('specialist_id', specialistId);
  const { data } = await q;
  return num<Course>(data, ['price_egp']);
}

export async function getCourse(id: string): Promise<{ course: Course | null; lessons: CourseLesson[] }> {
  const [{ data: c }, { data: l }] = await Promise.all([
    sb().from('courses').select('*').eq('id', id).maybeSingle(),
    sb().from('course_lessons').select('*').eq('course_id', id).order('sort_order'),
  ]);
  return { course: c ? ({ ...c, price_egp: Number(c.price_egp) } as Course) : null, lessons: (l as CourseLesson[]) || [] };
}

export async function saveCourse(row: Partial<Course>): Promise<Course> {
  const { id, ...rest } = row;
  const clean = { title: rest.title, description: rest.description, price_egp: rest.price_egp, cover_emoji: rest.cover_emoji, is_published: rest.is_published };
  const q = id ? sb().from('courses').update(clean).eq('id', id) : sb().from('courses').insert(clean);
  const { data, error } = await q.select('*').single();
  if (error) throw new Error(error.message);
  return data as Course;
}

export async function deleteCourse(id: string) {
  await sb().from('courses').delete().eq('id', id);
}

export async function saveLesson(row: Partial<CourseLesson>) {
  const { id, ...rest } = row;
  const q = id ? sb().from('course_lessons').update(rest).eq('id', id) : sb().from('course_lessons').insert(rest);
  const { error } = await q;
  if (error) throw new Error(error.message);
}

export async function deleteLesson(id: string) {
  await sb().from('course_lessons').delete().eq('id', id);
}

export async function getMyEnrollments(): Promise<Enrollment[]> {
  const { data } = await sb().rpc('my_enrollments');
  return num<Enrollment>(data, ['amount', 'commission_egp']);
}

export async function enroll(courseId: string, payment_method?: string, payment_reference?: string, coupon_code?: string) {
  const { data, error } = await sb()
    .from('course_enrollments')
    .insert({ course_id: courseId, user_id: AppStore.getProfile()?.id, payment_method, payment_reference, coupon_code })
    .select('status')
    .single();
  if (error) throw new Error(error.message.includes('duplicate') ? 'أنت مشترك بالفعل أو طلبك قيد المراجعة' : error.message);
  return data as { status: string };
}

export async function setEnrollmentStatus(id: string, status: Enrollment['status']) {
  const { error } = await sb().from('course_enrollments').update({ status }).eq('id', id);
  if (error) throw new Error(error.message);
}

export const BOOKING_STATUS: Record<Booking['status'], [string, string]> = {
  pending: ['بانتظار تأكيد الدفع', 'bg-amber-100 text-amber-800'],
  confirmed: ['مؤكد', 'bg-emerald-100 text-emerald-800'],
  completed: ['اكتملت', 'bg-indigo-100 text-indigo-800'],
  cancelled: ['ملغي', 'bg-slate-100 text-slate-600'],
  rejected: ['مرفوض', 'bg-rose-100 text-rose-700'],
};

export function canJoinCall(b: Booking): boolean {
  const now = Date.now();
  return b.status === 'confirmed' && now >= new Date(b.starts_at).getTime() - 15 * 60000 && now <= new Date(b.ends_at).getTime() + 30 * 60000;
}
