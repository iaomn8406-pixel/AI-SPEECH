-- =========================================================================
-- منصة نُطق - قاعدة البيانات الكاملة (Supabase / PostgreSQL)
-- شغّل الملف ده مرة واحدة في Supabase → SQL Editor → Run
-- الملف آمن لإعادة التشغيل (idempotent) — مش هيمسح بيانات موجودة.
-- =========================================================================

-- gen_random_uuid() مدمجة في PostgreSQL 13+ (مش محتاجين extension)

-- -------------------------------------------------------------------------
-- 0) تنظيف جداول النسخة القديمة الغير مستخدمة (كانت فاضية ومش متوصلة بالكود)
-- -------------------------------------------------------------------------
drop table if exists public.specialist_assignments cascade;
drop table if exists public.specialists cascade;
drop table if exists public.session_activities cascade;
drop table if exists public.child_session_results cascade;
drop table if exists public.consultation_conversations cascade;
drop table if exists public.learning_stages cascade;
drop table if exists public.learning_paths cascade;
drop table if exists public.learning_specializations cascade;
drop table if exists public.sessions cascade;
drop table if exists public.ai_providers cascade;
drop table if exists public.task_model_mappings cascade;
drop table if exists public.child_memory cascade;

-- =========================================================================
-- 1) الحسابات (profiles)
-- =========================================================================
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  full_name text not null default '',
  role text not null default 'parent' check (role in ('parent', 'specialist', 'admin')),
  phone text,
  avatar_url text,
  -- بيانات الأخصائي
  specialization text,
  clinic_name text,
  bio text,
  promo_code text unique,
  is_verified boolean not null default false,
  -- ربط ولي الأمر بأخصائي
  linked_specialist_id uuid references public.profiles(id) on delete set null,
  -- إدارة
  is_suspended boolean not null default false,
  last_seen_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.profiles add column if not exists specialization text;
alter table public.profiles add column if not exists clinic_name text;
alter table public.profiles add column if not exists bio text;
alter table public.profiles add column if not exists promo_code text;
alter table public.profiles add column if not exists is_verified boolean not null default false;
alter table public.profiles add column if not exists linked_specialist_id uuid references public.profiles(id) on delete set null;
alter table public.profiles add column if not exists is_suspended boolean not null default false;
alter table public.profiles add column if not exists last_seen_at timestamptz;
-- تفضيلات التنبيهات (المرحلة 1)
alter table public.profiles add column if not exists notify_email boolean not null default true;
alter table public.profiles add column if not exists notify_whatsapp boolean not null default false;
alter table public.profiles add column if not exists reminder_hour int not null default 17 check (reminder_hour between 0 and 23);
create unique index if not exists profiles_promo_code_upper_idx on public.profiles (upper(promo_code));

-- هل المستخدم الحالي أدمن؟ (security definer عشان يتجنب recursion في RLS)
create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'admin' and not is_suspended);
$$;

create or replace function public.my_role()
returns text language sql stable security definer set search_path = public as $$
  select role from public.profiles where id = auth.uid();
$$;

-- توليد كود دعوة فريد للأخصائي
create or replace function public.generate_promo_code(p_name text)
returns text language plpgsql as $$
declare
  v_code text;
  v_prefix text;
begin
  v_prefix := upper(regexp_replace(coalesce(p_name, ''), '[^A-Za-z]', '', 'g'));
  if length(v_prefix) < 3 then v_prefix := 'SPEC'; end if;
  v_prefix := left(v_prefix, 4);
  loop
    v_code := 'DR-' || v_prefix || '-' || lpad((floor(random() * 9000) + 1000)::int::text, 4, '0');
    exit when not exists (select 1 from public.profiles where upper(promo_code) = v_code);
  end loop;
  return v_code;
end;
$$;

-- إنشاء profile تلقائياً عند التسجيل. الدور مسموح يكون parent أو specialist بس — مستحيل حد يسجل نفسه admin.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_role text := coalesce(new.raw_user_meta_data->>'role', 'parent');
  v_name text := coalesce(nullif(trim(new.raw_user_meta_data->>'full_name'), ''), split_part(new.email, '@', 1));
  v_code text := upper(trim(coalesce(new.raw_user_meta_data->>'promo_code', '')));
  v_spec uuid;
begin
  if v_role not in ('parent', 'specialist') then v_role := 'parent'; end if;

  if v_role = 'parent' and v_code <> '' then
    select id into v_spec from public.profiles
     where upper(promo_code) = v_code and role = 'specialist' and not is_suspended limit 1;
  end if;

  insert into public.profiles (id, email, full_name, role, specialization, clinic_name, promo_code, linked_specialist_id)
  values (
    new.id,
    new.email,
    v_name,
    v_role,
    case when v_role = 'specialist' then nullif(trim(new.raw_user_meta_data->>'specialization'), '') end,
    case when v_role = 'specialist' then nullif(trim(new.raw_user_meta_data->>'clinic_name'), '') end,
    case when v_role = 'specialist' then public.generate_promo_code(new.raw_user_meta_data->>'latin_name') end,
    v_spec
  )
  on conflict (id) do nothing;

  -- لو أول ما يسجل معاه كود، يتابع الأخصائي تلقائياً
  if v_spec is not null then
    insert into public.follows (follower_id, specialist_id) values (new.id, v_spec) on conflict do nothing;
  end if;
  return new;
end;
$$;

-- منع أي مستخدم عادي من رفع صلاحياته أو توثيق نفسه أو فك الإيقاف
create or replace function public.protect_profile_fields()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  -- auth.uid() بيكون null لما تشغّل SQL من لوحة Supabase أو بالـ service role → مسموح
  if auth.uid() is null or public.is_admin() then
    -- لو الأدمن حوّل حساب لأخصائي، نولّد له كود دعوة
    if new.role = 'specialist' and new.promo_code is null then
      new.promo_code := public.generate_promo_code(split_part(new.email, '@', 1));
    end if;
    new.updated_at := now();
    return new;
  end if;
  if new.role is distinct from old.role
     or new.is_verified is distinct from old.is_verified
     or new.is_suspended is distinct from old.is_suspended
     or new.promo_code is distinct from old.promo_code
     or new.email is distinct from old.email
     or new.id is distinct from old.id then
    raise exception 'غير مسموح بتعديل هذه الحقول';
  end if;
  new.updated_at := now();
  return new;
end;
$$;

-- =========================================================================
-- 2) الأطفال والتقدم
-- =========================================================================
create table if not exists public.children (
  id uuid primary key default gen_random_uuid(),
  parent_id uuid not null references public.profiles(id) on delete cascade,
  specialist_id uuid references public.profiles(id) on delete set null,
  name text not null,
  avatar text not null default '🦁',
  date_of_birth date not null,
  gender text not null check (gender in ('male', 'female')),
  primary_language text not null default 'العربية',
  dialect text not null default 'اللهجة المصرية',
  primary_issue text not null default '',
  additional_issues text[] not null default '{}',
  description text,
  speech_level int not null default 1 check (speech_level between 1 and 5),
  comprehension_level int not null default 1 check (comprehension_level between 1 and 5),
  communication_level int not null default 1 check (communication_level between 1 and 5),
  pronunciation_level int not null default 1 check (pronunciation_level between 1 and 5),
  reading_level int not null default 1 check (reading_level between 1 and 5),
  writing_level int not null default 1 check (writing_level between 1 and 5),
  social_level int not null default 1 check (social_level between 1 and 5),
  parent_notes text,
  specialist_notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.children add column if not exists specialist_id uuid references public.profiles(id) on delete set null;
alter table public.children drop column if exists is_demo;
create index if not exists idx_children_parent on public.children(parent_id);
create index if not exists idx_children_specialist on public.children(specialist_id);

-- الطفل الجديد يتربط تلقائياً بأخصائي ولي الأمر
create or replace function public.children_defaults()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_child public.children;
begin
  if tg_op = 'INSERT' then
    new.parent_id := coalesce(new.parent_id, auth.uid());
    if new.specialist_id is null then
      select linked_specialist_id into new.specialist_id from public.profiles where id = new.parent_id;
    end if;
  end if;
  -- ولي الأمر ميقدرش يغيّر ملاحظات الأخصائي، والأخصائي ميقدرش يغيّر بيانات ولي الأمر
  if tg_op = 'UPDATE' and auth.uid() is not null and not public.is_admin() then
    if auth.uid() = old.parent_id then
      new.specialist_notes := old.specialist_notes;
      new.parent_id := old.parent_id;
      new.specialist_id := old.specialist_id;  -- الربط بيتم عن طريق link_specialist بس
    elsif auth.uid() = old.specialist_id then
      -- الأخصائي يعدّل ملاحظاته ومستويات المهارات فقط
      v_child := old;
      v_child.specialist_notes := new.specialist_notes;
      v_child.speech_level := new.speech_level;
      v_child.comprehension_level := new.comprehension_level;
      v_child.communication_level := new.communication_level;
      v_child.pronunciation_level := new.pronunciation_level;
      v_child.reading_level := new.reading_level;
      v_child.writing_level := new.writing_level;
      v_child.social_level := new.social_level;
      new := v_child;
    end if;
  end if;
  new.updated_at := now();
  return new;
end;
$$;

create table if not exists public.session_results (
  id uuid primary key default gen_random_uuid(),
  child_id uuid not null references public.children(id) on delete cascade,
  session_id text not null,
  session_title_ar text not null,
  score int not null default 0,
  max_score int not null default 100,
  accuracy_percentage int not null default 0,
  attempts_count int not null default 1,
  duration_seconds int not null default 0,
  skills_practiced text[] not null default '{}',
  notes text,
  ai_summary text,
  pronunciation_accuracy int,
  completed_at timestamptz not null default now()
);
create index if not exists idx_results_child on public.session_results(child_id);

create table if not exists public.child_goals (
  id uuid primary key default gen_random_uuid(),
  child_id uuid not null references public.children(id) on delete cascade,
  title_ar text not null,
  category text not null default 'نطق',
  target_date date,
  status text not null default 'in_progress' check (status in ('pending', 'in_progress', 'completed')),
  progress_percentage int not null default 0 check (progress_percentage between 0 and 100),
  approved_by_specialist boolean not null default false,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
alter table public.child_goals add column if not exists created_by uuid references public.profiles(id) on delete set null;
create index if not exists idx_goals_child on public.child_goals(child_id);

create table if not exists public.consultation_messages (
  id uuid primary key default gen_random_uuid(),
  parent_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  child_id uuid references public.children(id) on delete cascade,
  sender text not null check (sender in ('user', 'assistant', 'system')),
  content text not null,
  suggested_action jsonb,
  created_at timestamptz not null default now()
);
alter table public.consultation_messages add column if not exists parent_id uuid references public.profiles(id) on delete cascade;
alter table public.consultation_messages add column if not exists child_id uuid references public.children(id) on delete cascade;
alter table public.consultation_messages drop column if exists conversation_id;
alter table public.consultation_messages drop column if exists media_url;
create index if not exists idx_consult_parent on public.consultation_messages(parent_id, created_at);

-- الجلسات المولّدة بالذكاء الاصطناعي (المنهج الأساسي موجود في الكود)
create table if not exists public.custom_sessions (
  id text primary key,
  created_by uuid default auth.uid() references public.profiles(id) on delete cascade,
  is_public boolean not null default false,
  data jsonb not null,
  created_at timestamptz not null default now()
);

-- =========================================================================
-- 3) الأخصائيين: متابعة، فيديوهات، منشورات، إشعارات
-- =========================================================================

-- =========================================================================
-- 3b) المرحلة 2: الخطة، تقارير الجلسات، الواجبات
-- =========================================================================
-- التقييم المبدئي + خطة 4 أسابيع
create table if not exists public.child_plans (
  id uuid primary key default gen_random_uuid(),
  child_id uuid not null references public.children(id) on delete cascade,
  created_by uuid default auth.uid() references public.profiles(id) on delete set null,
  assessment jsonb not null default '{}',
  summary text not null default '',
  plan jsonb not null default '{}',
  progress jsonb not null default '{}',
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);
create index if not exists idx_child_plans_child on public.child_plans(child_id, created_at desc);

-- تقرير جلسة الأخصائي (من تسجيل صوتي)
create table if not exists public.session_notes (
  id uuid primary key default gen_random_uuid(),
  child_id uuid not null references public.children(id) on delete cascade,
  specialist_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  transcript text not null default '',
  report jsonb not null default '{}',
  shared_with_parent boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists idx_session_notes_child on public.session_notes(child_id, created_at desc);

-- واجب منزلي بالصور
create table if not exists public.homework (
  id uuid primary key default gen_random_uuid(),
  child_id uuid not null references public.children(id) on delete cascade,
  created_by uuid default auth.uid() references public.profiles(id) on delete set null,
  title text not null,
  items jsonb not null default '[]',
  status text not null default 'assigned' check (status in ('assigned', 'done')),
  due_date date,
  created_at timestamptz not null default now(),
  completed_at timestamptz
);
create index if not exists idx_homework_child on public.homework(child_id, created_at desc);

create table if not exists public.follows (
  follower_id uuid not null references public.profiles(id) on delete cascade,
  specialist_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (follower_id, specialist_id),
  check (follower_id <> specialist_id)
);
create index if not exists idx_follows_specialist on public.follows(specialist_id);

create table if not exists public.video_categories (
  id text primary key,
  name_ar text not null,
  icon text not null default '🎬',
  sort_order int not null default 0
);

create table if not exists public.videos (
  id uuid primary key default gen_random_uuid(),
  specialist_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  author_name text not null default '',
  author_title text not null default '',
  category_id text references public.video_categories(id) on delete set null,
  title_ar text not null,
  description_ar text not null default '',
  video_url text not null,
  storage_path text,
  thumbnail_url text,
  thumbnail_emoji text default '🎬',
  duration_label text,
  target_audience text,
  visibility text not null default 'public' check (visibility in ('public', 'followers')),
  is_hidden boolean not null default false,
  views_count int not null default 0,
  likes_count int not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists idx_videos_specialist on public.videos(specialist_id, created_at desc);

create table if not exists public.video_likes (
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  video_id uuid not null references public.videos(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, video_id)
);

create table if not exists public.posts (
  id uuid primary key default gen_random_uuid(),
  specialist_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  author_name text not null default '',
  author_title text not null default '',
  content_ar text not null check (length(content_ar) between 1 and 5000),
  tags text[] not null default '{}',
  visibility text not null default 'public' check (visibility in ('public', 'followers')),
  is_hidden boolean not null default false,
  likes_count int not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists idx_posts_specialist on public.posts(specialist_id, created_at desc);

create table if not exists public.post_likes (
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  post_id uuid not null references public.posts(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, post_id)
);

create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  type text not null,
  title text not null,
  body text,
  link text,
  is_read boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists idx_notifications_user on public.notifications(user_id, created_at desc);

-- اسم الكاتب يتملي من الـ profile (مش من المتصفح) + منع التلاعب في العدادات
create or replace function public.fill_author()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    if not public.is_admin() or new.specialist_id is null then
      new.specialist_id := auth.uid();
    end if;
    new.likes_count := 0;
    if tg_table_name = 'videos' then new.views_count := 0; end if;
    select full_name, coalesce(specialization, 'أخصائي تخاطب')
      into new.author_name, new.author_title
      from public.profiles where id = new.specialist_id;
  elsif tg_op = 'UPDATE' and auth.uid() is not null and not public.is_admin()
        and coalesce(current_setting('app.counter_update', true), '') <> 'on' then
    new.likes_count := old.likes_count;
    new.is_hidden := old.is_hidden;
    new.specialist_id := old.specialist_id;
    if tg_table_name = 'videos' then new.views_count := old.views_count; end if;
  end if;
  return new;
end;
$$;

-- إشعار المتابعين لما الأخصائي ينزل فيديو أو منشور جديد
create or replace function public.notify_followers()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_row jsonb := to_jsonb(new);
begin
  if new.visibility is null then return new; end if;
  insert into public.notifications (user_id, type, title, body, link)
  select f.follower_id,
         case when tg_table_name = 'videos' then 'new_video' else 'new_post' end,
         case when tg_table_name = 'videos'
              then 'فيديو جديد من ' || (v_row->>'author_name')
              else 'نصيحة جديدة من ' || (v_row->>'author_name') end,
         case when tg_table_name = 'videos' then v_row->>'title_ar' else left(v_row->>'content_ar', 140) end,
         case when tg_table_name = 'videos' then '/videos?v=' || (v_row->>'id') else '/specialists?tab=following' end
    from public.follows f
   where f.specialist_id = new.specialist_id;
  return new;
end;
$$;

create or replace function public.sync_like_count()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform set_config('app.counter_update', 'on', true);
  if tg_table_name = 'video_likes' then
    update public.videos set likes_count = (select count(*) from public.video_likes where video_id = coalesce(new.video_id, old.video_id))
     where id = coalesce(new.video_id, old.video_id);
  else
    update public.posts set likes_count = (select count(*) from public.post_likes where post_id = coalesce(new.post_id, old.post_id))
     where id = coalesce(new.post_id, old.post_id);
  end if;
  perform set_config('app.counter_update', 'off', true);
  return null;
end;
$$;

-- =========================================================================
-- 4) الباقات، المميزات، الاشتراكات، الإعدادات
-- =========================================================================
create table if not exists public.features (
  key text primary key,
  audience text not null check (audience in ('parent', 'specialist')),
  name_ar text not null,
  description_ar text not null default '',
  icon text not null default '✨',
  is_ai boolean not null default false,
  limit_label text,               -- مثال: "رسالة يومياً"
  is_enabled boolean not null default true,  -- مفتاح إيقاف عام للميزة على المنصة كلها
  sort_order int not null default 0
);

create table if not exists public.plans (
  id text primary key,
  audience text not null check (audience in ('parent', 'specialist')),
  name_ar text not null,
  description_ar text not null default '',
  price_monthly_usd numeric(10, 2) not null default 0,
  price_yearly_usd numeric(10, 2) not null default 0,
  is_default boolean not null default false,   -- الباقة المجانية الافتراضية للفئة
  is_highlighted boolean not null default false,
  is_active boolean not null default true,
  sort_order int not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists public.plan_features (
  plan_id text not null references public.plans(id) on delete cascade,
  feature_key text not null references public.features(key) on delete cascade,
  included boolean not null default true,
  limit_value int,                -- null = بلا حدود
  primary key (plan_id, feature_key)
);

create table if not exists public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  plan_id text not null references public.plans(id) on delete restrict,
  status text not null default 'pending' check (status in ('pending', 'active', 'rejected', 'cancelled', 'expired')),
  billing_cycle text not null default 'monthly' check (billing_cycle in ('monthly', 'yearly')),
  currency text not null default 'EGP' check (currency in ('EGP', 'USD')),
  amount numeric(10, 2) not null default 0,
  payment_method text,
  payment_reference text,
  admin_note text,
  starts_at timestamptz,
  expires_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_subscriptions_user on public.subscriptions(user_id, status);
alter table public.subscriptions add column if not exists payment_provider text not null default 'manual';
alter table public.subscriptions add column if not exists provider_ref text;
alter table public.subscriptions add column if not exists paid_at timestamptz;
alter table public.subscriptions add column if not exists renewal_of uuid references public.subscriptions(id) on delete set null;

-- سجل الرسائل المبعوتة (عشان التذكير ميتكررش لنفس الشخص في نفس اليوم)
create table if not exists public.message_log (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.profiles(id) on delete cascade,
  channel text not null check (channel in ('email', 'whatsapp', 'inapp')),
  kind text not null,
  ref text,
  status text not null default 'sent',
  error text,
  created_at timestamptz not null default now()
);
create index if not exists idx_message_log_user on public.message_log(user_id, kind, created_at desc);

-- طلب الاشتراك: السعر بيتحسب في السيرفر من الباقة وسعر الدولار — مش من المتصفح
create or replace function public.subscription_guard()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_plan public.plans;
  v_rate numeric;
  v_usd numeric;
begin
  if tg_op = 'INSERT' then
    if auth.uid() is not null and not public.is_admin() then
      new.user_id := auth.uid();
      new.status := 'pending';
      new.starts_at := null;
      new.expires_at := null;
      new.admin_note := null;
    end if;
    select * into v_plan from public.plans where id = new.plan_id and is_active;
    if v_plan.id is null then raise exception 'الباقة غير متاحة'; end if;
    if v_plan.audience <> (select role from public.profiles where id = new.user_id) then
      raise exception 'الباقة غير مناسبة لنوع الحساب';
    end if;
    v_usd := case when new.billing_cycle = 'yearly' then v_plan.price_yearly_usd else v_plan.price_monthly_usd end;
    select coalesce((value #>> '{}')::numeric, 50) into v_rate from public.platform_settings where key = 'usd_egp_rate';
    new.amount := case when new.currency = 'USD' then v_usd else ceil(v_usd * coalesce(v_rate, 50)) end;
  elsif tg_op = 'UPDATE' then
    if auth.uid() is not null and not public.is_admin() then
      -- المستخدم يقدر يلغي طلبه بس
      if new.status <> 'cancelled' or old.status not in ('pending', 'active') then
        raise exception 'غير مسموح';
      end if;
      new := old;
      new.status := 'cancelled';
    end if;
    if new.status = 'active' and old.status <> 'active' then
      new.starts_at := coalesce(new.starts_at, now());
      new.expires_at := coalesce(new.expires_at,
        new.starts_at + case when new.billing_cycle = 'yearly' then interval '1 year' else interval '1 month' end);
      -- اشتراك نشط واحد فقط لكل مستخدم
      update public.subscriptions set status = 'expired', updated_at = now()
       where user_id = new.user_id and status = 'active' and id <> new.id;
    end if;
    new.updated_at := now();
  end if;
  return new;
end;
$$;

create table if not exists public.platform_settings (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now()
);

-- مفاتيح الـ AI: الجدول ده مقفول تماماً (مفيش أي policy) — بيتقرا من السيرفر بالـ service role بس
create table if not exists public.ai_secrets (
  provider text primary key,
  api_key text not null,
  base_url text,
  model text,
  updated_at timestamptz not null default now()
);

alter table public.ai_secrets drop constraint if exists ai_secrets_provider_check;
alter table public.ai_secrets add constraint ai_secrets_provider_check
  check (provider in ('gemini', 'openai', 'anthropic', 'custom', 'elevenlabs'));

create table if not exists public.usage_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.profiles(id) on delete set null,
  child_id uuid references public.children(id) on delete set null,
  task_type text not null,
  provider text not null default '',
  model text not null default '',
  tokens_used int not null default 0,
  created_at timestamptz not null default now()
);
alter table public.usage_logs drop column if exists duration_ms;
alter table public.usage_logs drop column if exists cost_estimate;
create index if not exists idx_usage_user on public.usage_logs(user_id, task_type, created_at);

-- =========================================================================
-- 5) Triggers
-- =========================================================================
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

drop trigger if exists protect_profile on public.profiles;
create trigger protect_profile before update on public.profiles
  for each row execute function public.protect_profile_fields();

drop trigger if exists children_defaults on public.children;
create trigger children_defaults before insert or update on public.children
  for each row execute function public.children_defaults();

drop trigger if exists videos_author on public.videos;
create trigger videos_author before insert or update on public.videos
  for each row execute function public.fill_author();
drop trigger if exists posts_author on public.posts;
create trigger posts_author before insert or update on public.posts
  for each row execute function public.fill_author();

drop trigger if exists videos_notify on public.videos;
create trigger videos_notify after insert on public.videos
  for each row execute function public.notify_followers();
drop trigger if exists posts_notify on public.posts;
create trigger posts_notify after insert on public.posts
  for each row execute function public.notify_followers();

drop trigger if exists video_likes_count on public.video_likes;
create trigger video_likes_count after insert or delete on public.video_likes
  for each row execute function public.sync_like_count();
drop trigger if exists post_likes_count on public.post_likes;
create trigger post_likes_count after insert or delete on public.post_likes
  for each row execute function public.sync_like_count();

drop trigger if exists subscriptions_guard on public.subscriptions;
create trigger subscriptions_guard before insert or update on public.subscriptions
  for each row execute function public.subscription_guard();

-- =========================================================================
-- 6) Functions (RPC) تستدعيها الواجهة
-- =========================================================================

-- دليل الأخصائيين العام (من غير إيميلات أو تليفونات)
create or replace function public.list_specialists()
returns table (
  id uuid, full_name text, specialization text, clinic_name text, bio text, avatar_url text,
  promo_code text, is_verified boolean, followers_count bigint, children_count bigint, videos_count bigint
) language sql stable security definer set search_path = public as $$
  select p.id, p.full_name, p.specialization, p.clinic_name, p.bio, p.avatar_url, p.promo_code, p.is_verified,
         (select count(*) from public.follows f where f.specialist_id = p.id),
         (select count(*) from public.children c where c.specialist_id = p.id),
         (select count(*) from public.videos v where v.specialist_id = p.id and not v.is_hidden)
    from public.profiles p
   where p.role = 'specialist' and not p.is_suspended
   order by p.is_verified desc, p.created_at;
$$;

-- التحقق من كود الأخصائي أثناء التسجيل
create or replace function public.check_promo_code(p_code text)
returns text language sql stable security definer set search_path = public as $$
  select full_name from public.profiles
   where upper(promo_code) = upper(trim(p_code)) and role = 'specialist' and not is_suspended limit 1;
$$;

-- ولي أمر يربط حسابه وأطفاله بأخصائي بالكود
create or replace function public.link_specialist(p_code text)
returns text language plpgsql security definer set search_path = public as $$
declare
  v_spec public.profiles;
begin
  if auth.uid() is null then raise exception 'سجل الدخول أولاً'; end if;
  select * into v_spec from public.profiles
   where upper(promo_code) = upper(trim(p_code)) and role = 'specialist' and not is_suspended limit 1;
  if v_spec.id is null then raise exception 'كود غير صحيح'; end if;
  update public.profiles set linked_specialist_id = v_spec.id where id = auth.uid() and role = 'parent';
  update public.children set specialist_id = v_spec.id where parent_id = auth.uid();
  insert into public.follows (follower_id, specialist_id) values (auth.uid(), v_spec.id) on conflict do nothing;
  return v_spec.full_name;
end;
$$;

-- فك الارتباط بالأخصائي
create or replace function public.unlink_specialist()
returns void language plpgsql security definer set search_path = public as $$
begin
  update public.profiles set linked_specialist_id = null where id = auth.uid();
  update public.children set specialist_id = null where parent_id = auth.uid();
end;
$$;

-- الباقة الحالية للمستخدم (الاشتراك النشط أو الباقة المجانية)
create or replace function public.my_plan_id(p_user uuid default auth.uid())
returns text language sql stable security definer set search_path = public as $$
  select coalesce(
    (select s.plan_id from public.subscriptions s
      where s.user_id = p_user and s.status = 'active' and (s.expires_at is null or s.expires_at > now())
      order by s.expires_at desc nulls first limit 1),
    (select pl.id from public.plans pl
      where pl.is_default and pl.audience = (select role from public.profiles where id = p_user)
      order by pl.sort_order limit 1)
  );
$$;

-- صلاحيات المستخدم الحالي لكل ميزة: (مفعلة؟ + الحد)
create or replace function public.my_entitlements()
returns table (feature_key text, allowed boolean, limit_value int, plan_id text)
language sql stable security definer set search_path = public as $$
  with me as (select id, role from public.profiles where id = auth.uid()),
       pl as (select public.my_plan_id(auth.uid()) as plan_id)
  select f.key,
         case
           when (select role from me) = 'admin' then f.is_enabled
           else f.is_enabled and coalesce(pf.included, false)
         end,
         case when (select role from me) = 'admin' then null else pf.limit_value end,
         (select plan_id from pl)
    from public.features f
    left join public.plan_features pf on pf.feature_key = f.key and pf.plan_id = (select plan_id from pl)
   where (select role from me) = 'admin' or f.audience = (select role from me);
$$;

-- هل مستخدم معيّن عنده ميزة؟ (للمهام المجدولة على السيرفر بس — service role)
create or replace function public.user_has_feature(p_user uuid, p_key text)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((
    select f.is_enabled and coalesce(pf.included, false)
      from public.features f
      left join public.plan_features pf on pf.feature_key = f.key and pf.plan_id = public.my_plan_id(p_user)
     where f.key = p_key
  ), false);
$$;
revoke execute on function public.user_has_feature(uuid, text) from public, anon, authenticated;
grant execute on function public.user_has_feature(uuid, text) to service_role;

-- تسجيل آخر ظهور (عشان لوحة الأدمن تعرض "نشط الآن")
create or replace function public.touch_last_seen()
returns void language sql security definer set search_path = public as $$
  update public.profiles set last_seen_at = now() where id = auth.uid();
$$;

create or replace function public.increment_video_view(p_video uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform set_config('app.counter_update', 'on', true);
  update public.videos set views_count = views_count + 1 where id = p_video and not is_hidden;
  perform set_config('app.counter_update', 'off', true);
end;
$$;

-- إحصائيات لوحة الأدمن
create or replace function public.admin_stats()
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;
  return jsonb_build_object(
    'users', (select count(*) from public.profiles),
    'parents', (select count(*) from public.profiles where role = 'parent'),
    'specialists', (select count(*) from public.profiles where role = 'specialist'),
    'online', (select count(*) from public.profiles where last_seen_at > now() - interval '5 minutes'),
    'children', (select count(*) from public.children),
    'sessions_completed', (select count(*) from public.session_results),
    'videos', (select count(*) from public.videos),
    'posts', (select count(*) from public.posts),
    'pending_subscriptions', (select count(*) from public.subscriptions where status = 'pending'),
    'active_subscriptions', (select count(*) from public.subscriptions where status = 'active' and (expires_at is null or expires_at > now())),
    'ai_calls_today', (select count(*) from public.usage_logs where created_at > date_trunc('day', now())),
    'ai_tokens_month', (select coalesce(sum(tokens_used), 0) from public.usage_logs where created_at > date_trunc('month', now()))
  );
end;
$$;

-- قائمة المستخدمين للأدمن مع ملخص نشاطهم
create or replace function public.admin_list_users()
returns table (
  id uuid, email text, full_name text, role text, specialization text, clinic_name text, promo_code text,
  is_verified boolean, is_suspended boolean, last_seen_at timestamptz, created_at timestamptz,
  linked_specialist_name text, children_count bigint, sessions_count bigint, avg_accuracy numeric,
  followers_count bigint, plan_id text
) language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;
  return query
  select p.id, p.email, p.full_name, p.role, p.specialization, p.clinic_name, p.promo_code,
         p.is_verified, p.is_suspended, p.last_seen_at, p.created_at,
         ls.full_name,
         (select count(*) from public.children c where c.parent_id = p.id or c.specialist_id = p.id),
         (select count(*) from public.session_results r join public.children c on c.id = r.child_id
           where c.parent_id = p.id or c.specialist_id = p.id),
         (select round(avg(r.accuracy_percentage)) from public.session_results r join public.children c on c.id = r.child_id
           where c.parent_id = p.id or c.specialist_id = p.id),
         (select count(*) from public.follows f where f.specialist_id = p.id),
         public.my_plan_id(p.id)
    from public.profiles p
    left join public.profiles ls on ls.id = p.linked_specialist_id
   order by p.created_at desc;
end;
$$;

-- =========================================================================
-- 7) Row Level Security
-- =========================================================================
alter table public.profiles enable row level security;
alter table public.children enable row level security;
alter table public.session_results enable row level security;
alter table public.child_goals enable row level security;
alter table public.consultation_messages enable row level security;
alter table public.custom_sessions enable row level security;
alter table public.follows enable row level security;
alter table public.video_categories enable row level security;
alter table public.videos enable row level security;
alter table public.video_likes enable row level security;
alter table public.posts enable row level security;
alter table public.post_likes enable row level security;
alter table public.notifications enable row level security;
alter table public.features enable row level security;
alter table public.plans enable row level security;
alter table public.plan_features enable row level security;
alter table public.subscriptions enable row level security;
alter table public.platform_settings enable row level security;
alter table public.ai_secrets enable row level security;
alter table public.usage_logs enable row level security;
alter table public.message_log enable row level security;
alter table public.child_plans enable row level security;
alter table public.session_notes enable row level security;
alter table public.homework enable row level security;

-- حذف السياسات القديمة قبل إعادة إنشائها
do $$
declare r record;
begin
  for r in select policyname, tablename from pg_policies where schemaname = 'public' loop
    execute format('drop policy if exists %I on public.%I', r.policyname, r.tablename);
  end loop;
end $$;

-- profiles
create policy profiles_select on public.profiles for select using (
  id = auth.uid() or public.is_admin()
  -- الأخصائي يشوف بيانات أولياء أمور الأطفال المتابعين معاه
  or exists (select 1 from public.children c where c.parent_id = profiles.id and c.specialist_id = auth.uid())
);
create policy profiles_update on public.profiles for update using (id = auth.uid() or public.is_admin());
create policy profiles_delete on public.profiles for delete using (public.is_admin());

-- children
create policy children_select on public.children for select using (
  parent_id = auth.uid() or specialist_id = auth.uid() or public.is_admin()
);
create policy children_insert on public.children for insert with check (parent_id = auth.uid());
create policy children_update on public.children for update using (
  parent_id = auth.uid() or specialist_id = auth.uid() or public.is_admin()
);
create policy children_delete on public.children for delete using (parent_id = auth.uid() or public.is_admin());

-- session_results
create policy results_select on public.session_results for select using (
  exists (select 1 from public.children c where c.id = child_id
          and (c.parent_id = auth.uid() or c.specialist_id = auth.uid())) or public.is_admin()
);
create policy results_insert on public.session_results for insert with check (
  exists (select 1 from public.children c where c.id = child_id and c.parent_id = auth.uid())
);

-- child_goals: الأخصائي يضيف ويعدل، ولي الأمر يشوف ويضيف أهداف (غير معتمدة)
create policy goals_select on public.child_goals for select using (
  exists (select 1 from public.children c where c.id = child_id
          and (c.parent_id = auth.uid() or c.specialist_id = auth.uid())) or public.is_admin()
);
create policy goals_insert on public.child_goals for insert with check (
  exists (select 1 from public.children c where c.id = child_id
          and (c.specialist_id = auth.uid() or (c.parent_id = auth.uid() and approved_by_specialist = false)))
);
create policy goals_update on public.child_goals for update using (
  exists (select 1 from public.children c where c.id = child_id and c.specialist_id = auth.uid()) or public.is_admin()
);
create policy goals_delete on public.child_goals for delete using (
  exists (select 1 from public.children c where c.id = child_id and c.specialist_id = auth.uid()) or public.is_admin()
);

-- consultation_messages
create policy consult_select on public.consultation_messages for select using (parent_id = auth.uid() or public.is_admin());
create policy consult_insert on public.consultation_messages for insert with check (parent_id = auth.uid());
create policy consult_delete on public.consultation_messages for delete using (parent_id = auth.uid());

-- custom_sessions
create policy custom_sessions_select on public.custom_sessions for select using (is_public or created_by = auth.uid() or public.is_admin());
create policy custom_sessions_insert on public.custom_sessions for insert with check (
  created_by = auth.uid() and (is_public = false or public.is_admin())
);
create policy custom_sessions_delete on public.custom_sessions for delete using (created_by = auth.uid() or public.is_admin());

-- follows
create policy follows_select on public.follows for select using (
  follower_id = auth.uid() or specialist_id = auth.uid() or public.is_admin()
);
create policy follows_insert on public.follows for insert with check (
  follower_id = auth.uid() and exists (select 1 from public.profiles p where p.id = specialist_id and p.role = 'specialist')
);
create policy follows_delete on public.follows for delete using (follower_id = auth.uid());

-- video_categories
create policy categories_select on public.video_categories for select using (true);
create policy categories_admin on public.video_categories for all using (public.is_admin()) with check (public.is_admin());

-- videos: عام للكل المسجلين، أو للمتابعين فقط حسب اختيار الأخصائي
create policy videos_select on public.videos for select using (
  public.is_admin() or specialist_id = auth.uid()
  or (not is_hidden and auth.uid() is not null and (
        visibility = 'public'
        or exists (select 1 from public.follows f where f.follower_id = auth.uid() and f.specialist_id = videos.specialist_id)
        or exists (select 1 from public.profiles p where p.id = auth.uid() and p.linked_specialist_id = videos.specialist_id)
  ))
);
create policy videos_insert on public.videos for insert with check (
  public.my_role() = 'specialist' or public.is_admin()
);
create policy videos_update on public.videos for update using (specialist_id = auth.uid() or public.is_admin());
create policy videos_delete on public.videos for delete using (specialist_id = auth.uid() or public.is_admin());

create policy video_likes_select on public.video_likes for select using (user_id = auth.uid());
create policy video_likes_insert on public.video_likes for insert with check (user_id = auth.uid());
create policy video_likes_delete on public.video_likes for delete using (user_id = auth.uid());

-- posts
create policy posts_select on public.posts for select using (
  public.is_admin() or specialist_id = auth.uid()
  or (not is_hidden and (
        visibility = 'public'
        or exists (select 1 from public.follows f where f.follower_id = auth.uid() and f.specialist_id = posts.specialist_id)
  ))
);
create policy posts_insert on public.posts for insert with check (public.my_role() = 'specialist' or public.is_admin());
create policy posts_update on public.posts for update using (specialist_id = auth.uid() or public.is_admin());
create policy posts_delete on public.posts for delete using (specialist_id = auth.uid() or public.is_admin());

create policy post_likes_select on public.post_likes for select using (user_id = auth.uid());
create policy post_likes_insert on public.post_likes for insert with check (user_id = auth.uid());
create policy post_likes_delete on public.post_likes for delete using (user_id = auth.uid());

-- notifications
create policy notifications_select on public.notifications for select using (user_id = auth.uid());
create policy notifications_update on public.notifications for update using (user_id = auth.uid());
create policy notifications_delete on public.notifications for delete using (user_id = auth.uid());
create policy notifications_admin_insert on public.notifications for insert with check (public.is_admin());

-- features / plans / plan_features: قراءة للجميع (صفحة الأسعار عامة)، تعديل للأدمن فقط
create policy features_select on public.features for select using (true);
create policy features_admin on public.features for all using (public.is_admin()) with check (public.is_admin());
create policy plans_select on public.plans for select using (is_active or public.is_admin());
create policy plans_admin on public.plans for all using (public.is_admin()) with check (public.is_admin());
create policy plan_features_select on public.plan_features for select using (true);
create policy plan_features_admin on public.plan_features for all using (public.is_admin()) with check (public.is_admin());

-- subscriptions
create policy subscriptions_select on public.subscriptions for select using (user_id = auth.uid() or public.is_admin());
create policy subscriptions_insert on public.subscriptions for insert with check (user_id = auth.uid() or public.is_admin());
create policy subscriptions_update on public.subscriptions for update using (user_id = auth.uid() or public.is_admin());
create policy subscriptions_delete on public.subscriptions for delete using (public.is_admin());

-- platform_settings: الإعدادات العامة مقروءة للكل، والتعديل للأدمن
create policy settings_select on public.platform_settings for select using (true);
create policy settings_admin on public.platform_settings for all using (public.is_admin()) with check (public.is_admin());

-- ai_secrets: لا يوجد أي policy عن قصد ← لا يقرأه إلا السيرفر بالـ service role

-- child_plans: ولي الأمر والأخصائي المتابع
create policy plans_child_select on public.child_plans for select using (
  exists (select 1 from public.children c where c.id = child_id and (c.parent_id = auth.uid() or c.specialist_id = auth.uid())) or public.is_admin()
);
create policy plans_child_insert on public.child_plans for insert with check (
  exists (select 1 from public.children c where c.id = child_id and (c.parent_id = auth.uid() or c.specialist_id = auth.uid()))
);
create policy plans_child_update on public.child_plans for update using (
  exists (select 1 from public.children c where c.id = child_id and (c.parent_id = auth.uid() or c.specialist_id = auth.uid()))
);

-- session_notes: الأخصائي صاحبها، وولي الأمر يشوفها لو اتشاركت
create policy notes_select on public.session_notes for select using (
  specialist_id = auth.uid() or public.is_admin()
  or (shared_with_parent and exists (select 1 from public.children c where c.id = child_id and c.parent_id = auth.uid()))
);
create policy notes_insert on public.session_notes for insert with check (
  specialist_id = auth.uid() and exists (select 1 from public.children c where c.id = child_id and c.specialist_id = auth.uid())
);
create policy notes_update on public.session_notes for update using (specialist_id = auth.uid());
create policy notes_delete on public.session_notes for delete using (specialist_id = auth.uid());

-- homework: ولي الأمر والأخصائي
create policy homework_select on public.homework for select using (
  exists (select 1 from public.children c where c.id = child_id and (c.parent_id = auth.uid() or c.specialist_id = auth.uid())) or public.is_admin()
);
create policy homework_insert on public.homework for insert with check (
  exists (select 1 from public.children c where c.id = child_id and (c.parent_id = auth.uid() or c.specialist_id = auth.uid()))
);
create policy homework_update on public.homework for update using (
  exists (select 1 from public.children c where c.id = child_id and (c.parent_id = auth.uid() or c.specialist_id = auth.uid()))
);
create policy homework_delete on public.homework for delete using (
  exists (select 1 from public.children c where c.id = child_id and (c.parent_id = auth.uid() or c.specialist_id = auth.uid()))
);

-- message_log: الأدمن يشوفه بس، والكتابة من السيرفر (service role)
create policy message_log_admin on public.message_log for select using (public.is_admin());

-- usage_logs
create policy usage_select on public.usage_logs for select using (user_id = auth.uid() or public.is_admin());
create policy usage_insert on public.usage_logs for insert with check (user_id = auth.uid());

-- صلاحيات تنفيذ الدوال
revoke execute on function public.admin_stats() from public, anon;
revoke execute on function public.admin_list_users() from public, anon;
grant execute on function public.admin_stats() to authenticated;
grant execute on function public.admin_list_users() to authenticated;
grant execute on function public.list_specialists() to anon, authenticated;
grant execute on function public.check_promo_code(text) to anon, authenticated;

-- =========================================================================
-- 8) Storage: صور الذكاء الاصطناعي (الشرح بالصور في المكالمة + صور الجلسات)
-- الرفع بيتم من السيرفر بس (service role)، والقراءة عامة عشان الصورة تظهر وتتحمّل
-- الفيديوهات مش بتترفع على المنصة — الأخصائي بيحط لينك (يوتيوب/فيسبوك/تيك توك/درايف...)
-- =========================================================================
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('media', 'media', true, 10485760, array['image/png', 'image/jpeg', 'image/webp'])
on conflict (id) do update set public = excluded.public, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "videos_read" on storage.objects;
drop policy if exists "videos_upload_own" on storage.objects;
drop policy if exists "videos_delete_own" on storage.objects;
drop policy if exists "media_read" on storage.objects;
create policy "media_read" on storage.objects for select using (bucket_id = 'media');

-- =========================================================================
-- 9) البيانات الأساسية (Seed) — بتتضاف مرة واحدة ومش بتمسح تعديلاتك
-- =========================================================================
insert into public.platform_settings (key, value) values
  ('usd_egp_rate', '50'),
  ('default_currency', '"EGP"'),
  ('payment_instructions', '"حوّل قيمة الاشتراك على InstaPay أو فودافون كاش على الرقم: 01000000000 ثم اكتب رقم العملية في الخانة، وسيتم تفعيل باقتك خلال 24 ساعة."'),
  ('ai_provider', '"gemini"'),
  ('ai_model', '"gemini-2.5-flash"'),
  ('yearly_discount_note', '"وفّر شهرين مع الاشتراك السنوي"'),
  -- الصوت: browser = صوت المتصفح المجاني لحد ما تختار مزود من لوحة الإدارة
  ('voice_provider', '"browser"'),
  ('voice_model', '""'),
  ('voice_name', '""'),
  ('voice_same_as_text', 'false'),
  ('audio_ai_provider', '"auto"'),
  ('image_provider', '"auto"'),
  ('image_model', '""'),
  ('online_payment_enabled', 'true'),
  -- المكالمة اللحظية: auto = Gemini Live لو في مفتاح Gemini، وإلا OpenAI Realtime
  ('realtime_provider', '"auto"'),
  ('realtime_model_gemini', '"gemini-live-2.5-flash-preview"'),
  ('realtime_model_openai', '"gpt-realtime"'),
  ('realtime_voice_gemini', '"Kore"'),
  ('realtime_voice_openai', '"marin"'),
  ('realtime_max_minutes', '10'),
  ('manual_payment_enabled', 'true')
on conflict (key) do nothing;

insert into public.video_categories (id, name_ar, icon, sort_order) values
  ('cat-tongue', 'تمارين حركة اللسان وأعضاء النطق', '👅', 1),
  ('cat-r-sound', 'علاج لدغة حرف الراء والسين', '🚂', 2),
  ('cat-early-words', 'تحفيز الكلمات الأولى في المنزل', '🗣️', 3),
  ('cat-stuttering', 'تمارين التنفس والهدوء والطلاقة', '🧘', 4),
  ('cat-reading', 'القراءة وعسر القراءة', '📚', 5),
  ('cat-behavior', 'السلوك والمهارات الاجتماعية', '🤝', 6)
on conflict (id) do nothing;

insert into public.features (key, audience, name_ar, description_ar, icon, is_ai, limit_label, sort_order) values
  -- ولي الأمر / الطالب
  ('interactive_sessions', 'parent', 'الجلسات التفاعلية', 'جلسات نطق وتخاطب تفاعلية بالصوت والصورة من المنهج الجاهز', '🎯', false, 'جلسة أسبوعياً', 1),
  ('children_profiles', 'parent', 'ملفات الأطفال', 'إضافة أكثر من طفل ومتابعة كل طفل لوحده', '👶', false, 'طفل', 2),
  ('ai_consultation', 'parent', 'المستشار الذكي (AI)', 'شات استشاري ذكي يعرف حالة طفلك ويقترح عليك جلسات', '🤖', true, 'رسالة يومياً', 3),
  ('live_call', 'parent', 'مكالمة الأخصائية الذكية', 'مكالمة صوتية تفاعلية مع أخصائية AI تسمع الطفل وتشجعه', '📞', true, 'مكالمة يومياً', 4),
  ('reading_trainer', 'parent', 'مدرب القراءة المضيء', 'الطفل يقرأ والكلمة الصح تنور أخضر والغلط أحمر', '📖', true, null, 5),
  ('ai_session_generator', 'parent', 'توليد جلسات مخصصة بالـ AI', 'جلسات جديدة مفصلة على مشكلة طفلك بالذات', '✨', true, 'جلسة شهرياً', 6),
  ('progress_reports', 'parent', 'تقارير التقدم التفصيلية', 'رسوم بيانية ونسب تحسن لكل مهارة', '📈', false, null, 7),
  ('specialist_videos', 'parent', 'فيديوهات الأخصائيين', 'مكتبة فيديوهات تمارين من أخصائيين معتمدين', '🎬', false, null, 8),
  ('specialist_link', 'parent', 'الربط مع أخصائي', 'ربط طفلك بأخصائي يتابع تقدمه ويكتب له أهداف', '🩺', false, null, 9),
  ('whatsapp_reminders', 'parent', 'تذكير يومي على واتساب', 'رسالة يومية بميعاد جلسة طفلك وسلسلة أيامه', '💬', false, null, 10),
  ('weekly_report', 'parent', 'تقرير أسبوعي على الإيميل', 'ملخص أسبوعي بتقدم طفلك مع تقرير قابل للطباعة PDF', '📧', false, null, 11),
  ('ai_assessment', 'parent', 'التقييم المبدئي وخطة 4 أسابيع', 'الذكاء الاصطناعي يقيّم طفلك ويعمل له خطة أسبوع بأسبوع', '🧭', true, 'تقييم شهرياً', 12),
  ('ai_homework', 'parent', 'واجب منزلي بالصور', 'واجب يومي بصور مرسومة مخصوص لطفلك', '🖍️', true, 'واجب شهرياً', 13),
  ('realtime_call', 'parent', 'المكالمة اللحظية', 'مكالمة صوتية فورية بدون أي تأخير، زي مكالمة حقيقية', '⚡', true, 'دقيقة يومياً', 14),
  -- الأخصائي
  ('spec_children', 'specialist', 'إدارة حالات الأطفال', 'متابعة الأطفال المرتبطين بكودك وكتابة الملاحظات', '🗂️', false, 'حالة', 1),
  ('spec_goals', 'specialist', 'الأهداف العلاجية', 'إضافة واعتماد أهداف علاجية لكل طفل', '🎯', false, null, 2),
  ('spec_video_upload', 'specialist', 'رفع الفيديوهات', 'رفع فيديوهات تمارين تظهر لمتابعيك أو للجميع', '🎥', false, 'فيديو شهرياً', 3),
  ('spec_posts', 'specialist', 'نشر النصائح', 'نشر نصائح وتوجيهات تظهر في صفحة المتابعين', '📝', false, null, 4),
  ('spec_reports', 'specialist', 'تقارير PDF للطباعة', 'تقرير سريري جاهز للطباعة لكل طفل', '🖨️', false, null, 5),
  ('spec_ai_assistant', 'specialist', 'المساعد السريري الذكي', 'ملخص AI لتقدم الطفل واقتراح الخطة القادمة', '🧠', true, 'تحليل شهرياً', 6),
  ('spec_featured', 'specialist', 'الظهور المميز في الدليل', 'ظهور اسمك في أول دليل الأخصائيين بعلامة مميزة', '⭐', false, null, 7)
on conflict (key) do nothing;

insert into public.plans (id, audience, name_ar, description_ar, price_monthly_usd, price_yearly_usd, is_default, is_highlighted, sort_order) values
  ('parent-free', 'parent', 'مجانية', 'ابدأ رحلة طفلك مجاناً', 0, 0, true, false, 1),
  ('parent-plus', 'parent', 'بلس', 'تدريب يومي كامل بالذكاء الاصطناعي', 6, 60, false, true, 2),
  ('parent-family', 'parent', 'العائلة', 'لأكثر من طفل ومميزات بلا حدود', 12, 120, false, false, 3),
  ('spec-free', 'specialist', 'أساسية', 'ابدأ متابعة حالاتك', 0, 0, true, false, 1),
  ('spec-pro', 'specialist', 'احترافية', 'للأخصائي اللي عايز يكبّر جمهوره', 15, 150, false, true, 2),
  ('spec-clinic', 'specialist', 'عيادة', 'للمراكز والعيادات', 35, 350, false, false, 3)
on conflict (id) do nothing;

insert into public.plan_features (plan_id, feature_key, included, limit_value) values
  ('parent-free', 'interactive_sessions', true, 3),
  ('parent-free', 'children_profiles', true, 1),
  ('parent-free', 'ai_consultation', true, 3),
  ('parent-free', 'live_call', false, null),
  ('parent-free', 'reading_trainer', true, null),
  ('parent-free', 'ai_session_generator', false, null),
  ('parent-free', 'progress_reports', false, null),
  ('parent-free', 'specialist_videos', true, null),
  ('parent-free', 'specialist_link', true, null),
  ('parent-free', 'whatsapp_reminders', false, null),
  ('parent-free', 'weekly_report', false, null),
  ('parent-free', 'ai_assessment', true, 1),
  ('parent-free', 'ai_homework', false, null),
  ('parent-free', 'realtime_call', false, null),
  ('parent-plus', 'ai_assessment', true, 4),
  ('parent-plus', 'ai_homework', true, 20),
  ('parent-plus', 'realtime_call', true, 15),
  ('parent-family', 'ai_assessment', true, null),
  ('parent-family', 'ai_homework', true, null),
  ('parent-family', 'realtime_call', true, 40),
  ('parent-plus', 'whatsapp_reminders', true, null),
  ('parent-plus', 'weekly_report', true, null),
  ('parent-family', 'whatsapp_reminders', true, null),
  ('parent-family', 'weekly_report', true, null),
  ('parent-plus', 'interactive_sessions', true, null),
  ('parent-plus', 'children_profiles', true, 2),
  ('parent-plus', 'ai_consultation', true, 30),
  ('parent-plus', 'live_call', true, 2),
  ('parent-plus', 'reading_trainer', true, null),
  ('parent-plus', 'ai_session_generator', true, 5),
  ('parent-plus', 'progress_reports', true, null),
  ('parent-plus', 'specialist_videos', true, null),
  ('parent-plus', 'specialist_link', true, null),
  ('parent-family', 'interactive_sessions', true, null),
  ('parent-family', 'children_profiles', true, 5),
  ('parent-family', 'ai_consultation', true, null),
  ('parent-family', 'live_call', true, null),
  ('parent-family', 'reading_trainer', true, null),
  ('parent-family', 'ai_session_generator', true, null),
  ('parent-family', 'progress_reports', true, null),
  ('parent-family', 'specialist_videos', true, null),
  ('parent-family', 'specialist_link', true, null),
  ('spec-free', 'spec_children', true, 5),
  ('spec-free', 'spec_goals', true, null),
  ('spec-free', 'spec_video_upload', true, 2),
  ('spec-free', 'spec_posts', true, null),
  ('spec-free', 'spec_reports', false, null),
  ('spec-free', 'spec_ai_assistant', false, null),
  ('spec-free', 'spec_featured', false, null),
  ('spec-pro', 'spec_children', true, 40),
  ('spec-pro', 'spec_goals', true, null),
  ('spec-pro', 'spec_video_upload', true, 20),
  ('spec-pro', 'spec_posts', true, null),
  ('spec-pro', 'spec_reports', true, null),
  ('spec-pro', 'spec_ai_assistant', true, 30),
  ('spec-pro', 'spec_featured', false, null),
  ('spec-clinic', 'spec_children', true, null),
  ('spec-clinic', 'spec_goals', true, null),
  ('spec-clinic', 'spec_video_upload', true, null),
  ('spec-clinic', 'spec_posts', true, null),
  ('spec-clinic', 'spec_reports', true, null),
  ('spec-clinic', 'spec_ai_assistant', true, null),
  ('spec-clinic', 'spec_featured', true, null)
on conflict (plan_id, feature_key) do nothing;

-- =========================================================================
-- 10) تعيين حساب الأدمن
-- بعد ما تسجل حسابك العادي من صفحة /register، شغّل السطر ده (غيّر الإيميل لإيميلك):
--
--   update public.profiles set role = 'admin' where email = 'your-email@example.com';
--
-- =========================================================================
