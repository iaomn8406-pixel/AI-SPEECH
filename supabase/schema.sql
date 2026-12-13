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

-- هل الحساب ده أخصائي فعّال؟ (security definer لأن ولي الأمر مش بيشوف profiles الأخصائيين)
create or replace function public.is_specialist(p_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = p_id and role = 'specialist' and not is_suspended);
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
  v_ref uuid;
begin
  if v_role not in ('parent', 'specialist') then v_role := 'parent'; end if;
  if coalesce(new.raw_user_meta_data->>'ref', '') <> '' then
    select id into v_ref from public.profiles where upper(referral_code) = upper(trim(new.raw_user_meta_data->>'ref')) limit 1;
  end if;

  if v_role = 'parent' and v_code <> '' then
    select id into v_spec from public.profiles
     where upper(promo_code) = v_code and role = 'specialist' and not is_suspended limit 1;
  end if;

  insert into public.profiles (id, email, full_name, role, specialization, clinic_name, promo_code, linked_specialist_id, referral_code, referred_by)
  values (
    new.id,
    new.email,
    v_name,
    v_role,
    case when v_role = 'specialist' then nullif(trim(new.raw_user_meta_data->>'specialization'), '') end,
    case when v_role = 'specialist' then nullif(trim(new.raw_user_meta_data->>'clinic_name'), '') end,
    case when v_role = 'specialist' then public.generate_promo_code(new.raw_user_meta_data->>'latin_name') end,
    v_spec,
    'N' || upper(substr(md5(new.id::text || random()::text), 1, 7)),
    v_ref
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
-- مين يشوف الجلسة: الأدمن بيختار (students/specialists)، والأخصائي بيختار (my_students/followers/subscribers)
alter table public.custom_sessions add column if not exists audience text[] not null default '{}';
alter table public.custom_sessions add column if not exists category text;
alter table public.custom_sessions add column if not exists updated_at timestamptz not null default now();
do $$ begin
  alter table public.custom_sessions add constraint custom_sessions_audience_check
    check (audience <@ array['students', 'specialists', 'my_students', 'followers', 'subscribers']::text[]);
exception when duplicate_object then null; end $$;
create index if not exists idx_custom_sessions_owner on public.custom_sessions(created_by, created_at desc);

-- مكتبة المعرفة: كتب وملفات ونصوص الأدمن اللي الذكاء الاصطناعي بيدوّر فيها مع كل سؤال (RAG)
do $$ begin
  create extension if not exists vector with schema extensions;
exception when others then raise notice 'pgvector غير متاح: %', sqlerrm;
end $$;

create table if not exists public.knowledge_docs (
  id uuid primary key default gen_random_uuid(),
  created_by uuid default auth.uid() references public.profiles(id) on delete set null,
  title text not null check (length(title) between 1 and 300),
  source_type text not null default 'text' check (source_type in ('file', 'text')),
  file_path text,
  mime text,
  status text not null default 'pending' check (status in ('pending', 'processing', 'ready', 'error')),
  error text,
  raw_text text,
  char_count int not null default 0,
  chunk_count int not null default 0,
  processed_chunks int not null default 0,
  embed_model text,
  is_active boolean not null default true,
  -- auto = استخراج النص العادي، ai = قراءة الملف بالذكاء الاصطناعي (أدق للعربي والممسوح ضوئياً)
  extract_mode text not null default 'auto' check (extract_mode in ('auto', 'ai')),
  page_count int not null default 0,
  next_page int not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.knowledge_chunks (
  id bigserial primary key,
  doc_id uuid not null references public.knowledge_docs(id) on delete cascade,
  idx int not null,
  content text not null,
  embedding extensions.vector(768),
  embed_model text not null,
  unique (doc_id, idx)
);
create index if not exists idx_knowledge_chunks_doc on public.knowledge_chunks(doc_id);
do $$ begin
  execute 'create index if not exists idx_knowledge_chunks_vec on public.knowledge_chunks using hnsw (embedding extensions.vector_cosine_ops)';
exception when others then raise notice 'فهرس المتجهات اتأجل: %', sqlerrm;
end $$;

-- أقرب المقاطع لسؤال معيّن (السيرفر بس بيناديها بالـ service role)
create or replace function public.match_knowledge(p_query extensions.vector(768), p_model text, p_count int default 6)
returns table (doc_id uuid, title text, content text, similarity float)
language plpgsql stable security definer set search_path = public, extensions as $$
begin
  return query
    select c.doc_id, d.title, c.content, (1 - (c.embedding <=> p_query))::float as similarity
    from public.knowledge_chunks c
    join public.knowledge_docs d on d.id = c.doc_id
    where d.is_active and d.status = 'ready' and c.embed_model = p_model and c.embedding is not null
    order by c.embedding <=> p_query
    limit greatest(1, least(p_count, 20));
end $$;
revoke all on function public.match_knowledge(extensions.vector, text, int) from public, anon, authenticated;

-- =========================================================================
-- التحليلات: الزيارات ومصدرها + رحلة العميل + المشاكل
-- =========================================================================
-- كل زيارة صفحة (بتتسجل من السيرفر بالـ service role بس). visitor_id رقم عشوائي في متصفح الزائر،
-- وبعد ما يسجل بيتربط بحسابه فنقدر نعرف هو جه منين أول مرة.
create table if not exists public.page_views (
  id bigserial primary key,
  visitor_id text not null check (length(visitor_id) between 8 and 64),
  session_id text check (length(session_id) <= 64),
  user_id uuid references public.profiles(id) on delete set null,
  path text not null check (length(path) <= 300),
  source text not null default 'direct' check (length(source) <= 120),
  medium text check (length(medium) <= 60),
  campaign text check (length(campaign) <= 120),
  referrer_host text check (length(referrer_host) <= 200),
  device text check (device in ('mobile', 'tablet', 'desktop')),
  browser text check (length(browser) <= 40),
  os text check (length(os) <= 40),
  country text check (length(country) <= 8),
  created_at timestamptz not null default now()
);
create index if not exists idx_page_views_time on public.page_views(created_at desc);
create index if not exists idx_page_views_visitor on public.page_views(visitor_id, created_at);
create index if not exists idx_page_views_user on public.page_views(user_id, created_at);

-- المشاكل: أخطاء بتحصل عند العميل (تلقائي) أو مشاكل بيبلّغ عنها بنفسه
create table if not exists public.issues (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.profiles(id) on delete set null,
  kind text not null default 'error' check (kind in ('error', 'api', 'report')),
  title text not null check (length(title) between 1 and 300),
  message text check (length(message) <= 4000),
  details jsonb not null default '{}',
  page text check (length(page) <= 300),
  fingerprint text not null check (length(fingerprint) <= 200),
  occurrences int not null default 1,
  status text not null default 'new' check (status in ('new', 'investigating', 'resolved', 'ignored')),
  admin_note text check (length(admin_note) <= 2000),
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  resolved_at timestamptz
);
create index if not exists idx_issues_status on public.issues(status, last_seen_at desc);
create index if not exists idx_issues_fp on public.issues(fingerprint, user_id);

-- إحصائيات الزيارات (الأدمن بس)
create or replace function public.admin_traffic(p_days int default 30)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_from timestamptz := now() - make_interval(days => greatest(1, least(p_days, 365)));
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;
  return jsonb_build_object(
    'totals', (select jsonb_build_object('views', count(*), 'visitors', count(distinct visitor_id), 'sessions', count(distinct session_id))
                 from public.page_views where created_at >= v_from),
    'daily', coalesce((select jsonb_agg(jsonb_build_object('day', d, 'views', v, 'visitors', u) order by d) from (
                 select date_trunc('day', created_at)::date d, count(*) v, count(distinct visitor_id) u
                   from public.page_views where created_at >= v_from group by 1) x), '[]'),
    -- مصدر الزائر = مصدر أول زيارة ليه
    'sources', coalesce((select jsonb_agg(jsonb_build_object('source', source, 'visitors', n) order by n desc) from (
                 select source, count(*) n from (
                   select distinct on (visitor_id) visitor_id, source from public.page_views
                    where created_at >= v_from order by visitor_id, created_at) f
                  group by source order by n desc limit 12) x), '[]'),
    'pages', coalesce((select jsonb_agg(jsonb_build_object('path', path, 'views', n) order by n desc) from (
                 select path, count(*) n from public.page_views where created_at >= v_from group by path order by n desc limit 12) x), '[]'),
    'devices', coalesce((select jsonb_agg(jsonb_build_object('device', coalesce(device, 'unknown'), 'visitors', n) order by n desc) from (
                 select device, count(distinct visitor_id) n from public.page_views where created_at >= v_from group by device) x), '[]'),
    'countries', coalesce((select jsonb_agg(jsonb_build_object('country', coalesce(country, '??'), 'visitors', n) order by n desc) from (
                 select country, count(distinct visitor_id) n from public.page_views where created_at >= v_from group by country order by n desc limit 8) x), '[]'),
    'browsers', coalesce((select jsonb_agg(jsonb_build_object('browser', coalesce(browser, '?'), 'os', coalesce(os, '?'), 'visitors', n) order by n desc) from (
                 select browser, os, count(distinct visitor_id) n from public.page_views where created_at >= v_from group by browser, os order by n desc limit 8) x), '[]')
  );
end;
$$;

-- رحلة العميل (Funnel) لكل نوع حساب في الفترة
create or replace function public.admin_funnel(p_days int default 30)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_from timestamptz := now() - make_interval(days => greatest(1, least(p_days, 365)));
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;
  return jsonb_build_object(
    'visitors', (select count(distinct visitor_id) from public.page_views where created_at >= v_from),
    'parent', (
      with u as (select id from public.profiles where role = 'parent' and created_at >= v_from)
      select jsonb_build_array(
        jsonb_build_object('step', 'سجّل حساب', 'n', (select count(*) from u)),
        jsonb_build_object('step', 'أضاف طفل', 'n', (select count(distinct c.parent_id) from public.children c join u on u.id = c.parent_id)),
        jsonb_build_object('step', 'عمل تحديد المستوى', 'n', (select count(distinct c.parent_id) from public.child_plans p join public.children c on c.id = p.child_id join u on u.id = c.parent_id)),
        jsonb_build_object('step', 'خلّص أول جلسة', 'n', (select count(distinct c.parent_id) from public.session_results r join public.children c on c.id = r.child_id join u on u.id = c.parent_id)),
        jsonb_build_object('step', 'استخدم المستشار الذكي', 'n', (select count(distinct m.parent_id) from public.consultation_messages m join u on u.id = m.parent_id)),
        jsonb_build_object('step', 'طلب اشتراك', 'n', (select count(distinct s.user_id) from public.subscriptions s join u on u.id = s.user_id)),
        jsonb_build_object('step', 'اشتراك مفعّل', 'n', (select count(distinct s.user_id) from public.subscriptions s join u on u.id = s.user_id where s.status = 'active'))
      )
    ),
    'specialist', (
      with u as (select id from public.profiles where role = 'specialist' and created_at >= v_from)
      select jsonb_build_array(
        jsonb_build_object('step', 'سجّل حساب', 'n', (select count(*) from u)),
        jsonb_build_object('step', 'كمّل ملفه (التخصص)', 'n', (select count(*) from public.profiles p join u on u.id = p.id where coalesce(p.specialization, '') <> '')),
        jsonb_build_object('step', 'حدد مواعيده', 'n', (select count(distinct a.specialist_id) from public.specialist_availability a join u on u.id = a.specialist_id)),
        jsonb_build_object('step', 'جاله أول حجز', 'n', (select count(distinct b.specialist_id) from public.bookings b join u on u.id = b.specialist_id)),
        jsonb_build_object('step', 'طلب اشتراك', 'n', (select count(distinct s.user_id) from public.subscriptions s join u on u.id = s.user_id)),
        jsonb_build_object('step', 'اشتراك مفعّل', 'n', (select count(distinct s.user_id) from public.subscriptions s join u on u.id = s.user_id where s.status = 'active'))
      )
    )
  );
end;
$$;

-- خط سير مستخدم واحد من أول زيارة لحد آخر حاجة عملها
create or replace function public.admin_user_journey(p_user uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_visitors text[];
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;
  select array_agg(distinct visitor_id) into v_visitors from public.page_views where user_id = p_user;
  return jsonb_build_object(
    'first_visit', (select jsonb_build_object('at', created_at, 'source', source, 'campaign', campaign, 'path', path, 'device', device)
                      from public.page_views where visitor_id = any(coalesce(v_visitors, '{}')) order by created_at limit 1),
    'visits', (select count(*) from public.page_views where visitor_id = any(coalesce(v_visitors, '{}'))),
    'events', coalesce((select jsonb_agg(e order by (e->>'at')) from (
        select jsonb_build_object('at', created_at, 'type', 'signup', 'text', 'سجّل حساب') e from public.profiles where id = p_user
        union all
        select jsonb_build_object('at', created_at, 'type', 'child', 'text', 'أضاف طفل: ' || name) from public.children where parent_id = p_user
        union all
        select jsonb_build_object('at', p.created_at, 'type', 'placement', 'text', 'تحديد مستوى ' || c.name) from public.child_plans p join public.children c on c.id = p.child_id where c.parent_id = p_user
        union all
        select jsonb_build_object('at', min(r.completed_at), 'type', 'session', 'text', 'أول جلسة (إجمالي ' || count(*) || ' جلسة)') from public.session_results r join public.children c on c.id = r.child_id where c.parent_id = p_user having count(*) > 0
        union all
        select jsonb_build_object('at', min(created_at), 'type', 'consult', 'text', 'استخدم المستشار الذكي (' || count(*) || ' رسالة)') from public.consultation_messages where parent_id = p_user and sender = 'user' having count(*) > 0
        union all
        select jsonb_build_object('at', created_at, 'type', 'subscription', 'text', 'اشتراك ' || plan_id || ' — ' || status) from public.subscriptions where user_id = p_user
        union all
        select jsonb_build_object('at', created_at, 'type', 'booking', 'text', 'حجز جلسة مع أخصائي (' || status || ')') from public.bookings where parent_id = p_user
        union all
        select jsonb_build_object('at', created_at, 'type', 'issue', 'text', 'مشكلة: ' || title) from public.issues where user_id = p_user
      ) x), '[]')
  );
end;
$$;

-- =========================================================================
-- ركن البطل (مرحلة الطالب): نجوم وجوايز، مهمة اليوم، سجل التدريب، صوتي قبل وبعد، شات مكالمات سارة
-- =========================================================================
-- أفراد العيلة: ولي الأمر يضيف (بكود دعوة) الأب/الأم/الجدة يتابعوا نفس الطفل ويتدربوا معاه
create table if not exists public.child_caregivers (
  child_id uuid not null references public.children(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  relation text check (length(relation) <= 30),
  added_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (child_id, user_id)
);
create index if not exists idx_caregivers_user on public.child_caregivers(user_id);
create table if not exists public.caregiver_invites (
  code text primary key check (code ~ '^[A-Z0-9]{8}$'),
  child_id uuid not null references public.children(id) on delete cascade,
  relation text check (length(relation) <= 30),
  created_by uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  expires_at timestamptz not null default now() + interval '7 days',
  used_by uuid references public.profiles(id) on delete set null,
  used_at timestamptz
);

create or replace function public.is_caregiver(p_child uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.child_caregivers g where g.child_id = p_child and g.user_id = auth.uid());
$$;
-- ولي الأمر صاحب الطفل أو فرد من العيلة اتضاف بدعوة
create or replace function public.owns_child(p_child uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.children c where c.id = p_child and c.parent_id = auth.uid()) or public.is_caregiver(p_child);
$$;
-- العيلة أو الأخصائي المتابع أو الأدمن
create or replace function public.can_view_child(p_child uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.is_admin() or public.is_caregiver(p_child)
      or exists (select 1 from public.children c where c.id = p_child and (c.parent_id = auth.uid() or c.specialist_id = auth.uid()));
$$;

-- دعوة فرد من العيلة (صاحب الطفل بس)
create or replace function public.create_caregiver_invite(p_child uuid, p_relation text default null)
returns text language plpgsql security definer set search_path = public as $$
declare
  v_code text;
begin
  if not exists (select 1 from public.children where id = p_child and parent_id = auth.uid()) then raise exception 'forbidden'; end if;
  if (select count(*) from public.child_caregivers where child_id = p_child) >= 5 then raise exception 'وصلت لأقصى عدد (5 أفراد)'; end if;
  delete from public.caregiver_invites where child_id = p_child and used_by is null and expires_at < now();
  v_code := upper(substr(md5(gen_random_uuid()::text), 1, 8));
  v_code := translate(v_code, 'abcdef', 'ABCDEF');
  insert into public.caregiver_invites (code, child_id, relation) values (v_code, p_child, left(p_relation, 30));
  return v_code;
end;
$$;

-- قبول الدعوة: الحساب لازم يكون ولي أمر، والكود مرة واحدة بس
create or replace function public.accept_caregiver_invite(p_code text)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_inv public.caregiver_invites;
begin
  if (select role from public.profiles where id = auth.uid()) <> 'parent' then raise exception 'الدعوة لحسابات أولياء الأمور بس'; end if;
  select * into v_inv from public.caregiver_invites where code = upper(trim(p_code)) for update;
  if v_inv.code is null or v_inv.used_by is not null or v_inv.expires_at < now() then raise exception 'الكود غلط أو انتهى'; end if;
  if exists (select 1 from public.children where id = v_inv.child_id and parent_id = auth.uid()) then raise exception 'ده طفلك أصلاً'; end if;
  insert into public.child_caregivers (child_id, user_id, relation, added_by) values (v_inv.child_id, auth.uid(), v_inv.relation, v_inv.created_by)
  on conflict do nothing;
  update public.caregiver_invites set used_by = auth.uid(), used_at = now() where code = v_inv.code;
  return v_inv.child_id;
end;
$$;

-- مين بيتابع الطفل (للعيلة بس)
create or replace function public.child_family(p_child uuid)
returns table (user_id uuid, full_name text, relation text, is_owner boolean) language plpgsql stable security definer set search_path = public as $$
begin
  if not public.can_view_child(p_child) then raise exception 'forbidden'; end if;
  return query
    select p.id, p.full_name, 'ولي الأمر'::text, true from public.children c join public.profiles p on p.id = c.parent_id where c.id = p_child
    union all
    select p.id, p.full_name, coalesce(g.relation, 'فرد من العيلة'), false from public.child_caregivers g join public.profiles p on p.id = g.user_id where g.child_id = p_child;
end;
$$;

-- شيل فرد (صاحب الطفل، أو الفرد نفسه يخرج)
create or replace function public.remove_caregiver(p_child uuid, p_user uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not (p_user = auth.uid() or exists (select 1 from public.children where id = p_child and parent_id = auth.uid())) then raise exception 'forbidden'; end if;
  delete from public.child_caregivers where child_id = p_child and user_id = p_user;
end;
$$;

-- النجوم: كل نشاط بيدي نجوم، والصرف بيتم من الدالة redeem_reward بس
create table if not exists public.star_events (
  id bigserial primary key,
  child_id uuid not null references public.children(id) on delete cascade,
  source text not null check (source in ('session', 'mission', 'game', 'read', 'voice', 'call', 'bonus', 'redeem')),
  amount int not null check (amount between -1000 and 20 and amount <> 0),
  note text check (length(note) <= 120),
  created_at timestamptz not null default now()
);
create index if not exists idx_star_events_child on public.star_events(child_id, created_at desc);

-- حد أقصى للنجوم في اليوم (الأدمن بيغيره من student_features.daily_star_cap) عشان محدش يزوّدها
create or replace function public.star_daily_cap()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_cap int;
  v_today int;
begin
  if new.amount <= 0 or public.is_admin() then return new; end if;
  select coalesce((value->>'daily_star_cap')::int, 150) into v_cap from public.platform_settings where key = 'student_features';
  v_cap := coalesce(v_cap, 150);
  select coalesce(sum(amount), 0) into v_today from public.star_events
   where child_id = new.child_id and amount > 0 and created_at >= date_trunc('day', now());
  if v_today >= v_cap then return null; end if;          -- بنتجاهل الزيادة بهدوء
  if v_today + new.amount > v_cap then new.amount := v_cap - v_today; end if;
  return new;
end;
$$;
drop trigger if exists star_daily_cap on public.star_events;
create trigger star_daily_cap before insert on public.star_events for each row execute function public.star_daily_cap();

create or replace function public.child_stars(p_child uuid)
returns int language plpgsql stable security definer set search_path = public as $$
begin
  if not public.can_view_child(p_child) then return 0; end if;
  return coalesce((select sum(amount) from public.star_events where child_id = p_child), 0)::int;
end;
$$;

-- الجوايز (الأدمن بيعدّلها): ملصقات وإكسسوارات لشخصية الطفل
create table if not exists public.rewards (
  id text primary key check (id ~ '^[a-z0-9_-]{2,40}$'),
  title text not null check (length(title) between 1 and 60),
  emoji text not null check (length(emoji) between 1 and 16),
  cost int not null check (cost between 1 and 1000),
  kind text not null default 'sticker' check (kind in ('sticker', 'accessory')),
  sort int not null default 0,
  is_active boolean not null default true
);
insert into public.rewards (id, title, emoji, cost, kind, sort) values
  ('star-sticker', 'ملصق النجمة', '⭐', 5, 'sticker', 1),
  ('rocket', 'صاروخ الأبطال', '🚀', 10, 'sticker', 2),
  ('lion', 'أسد شجاع', '🦁', 15, 'sticker', 3),
  ('rainbow', 'قوس قزح', '🌈', 20, 'sticker', 4),
  ('dino', 'ديناصور صغير', '🦖', 25, 'sticker', 5),
  ('crown', 'تاج البطل', '👑', 30, 'accessory', 6),
  ('cap', 'كاب رياضي', '🧢', 30, 'accessory', 7),
  ('glasses', 'نضارة كول', '🕶️', 40, 'accessory', 8),
  ('cape', 'عباية البطل الخارق', '🦸', 60, 'accessory', 9),
  ('trophy', 'كاس البطولة', '🏆', 100, 'sticker', 10)
on conflict (id) do nothing;

create table if not exists public.child_rewards (
  child_id uuid not null references public.children(id) on delete cascade,
  reward_id text not null references public.rewards(id) on delete cascade,
  equipped boolean not null default false,
  created_at timestamptz not null default now(),
  primary key (child_id, reward_id)
);

-- صرف النجوم على جايزة (بيتأكد إن الطفل بتاعك وإن النجوم تكفي)
create or replace function public.redeem_reward(p_child uuid, p_reward text)
returns int language plpgsql security definer set search_path = public as $$
declare
  v_cost int;
  v_balance int;
begin
  if not public.owns_child(p_child) then raise exception 'forbidden'; end if;
  select cost into v_cost from public.rewards where id = p_reward and is_active;
  if v_cost is null then raise exception 'الجايزة دي مش متاحة'; end if;
  if exists (select 1 from public.child_rewards where child_id = p_child and reward_id = p_reward) then raise exception 'خدتها قبل كده'; end if;
  perform pg_advisory_xact_lock(hashtext(p_child::text));
  select coalesce(sum(amount), 0) into v_balance from public.star_events where child_id = p_child;
  if v_balance < v_cost then raise exception 'النجوم مش كفاية'; end if;
  insert into public.star_events (child_id, source, amount, note) values (p_child, 'redeem', -v_cost, p_reward);
  insert into public.child_rewards (child_id, reward_id) values (p_child, p_reward);
  return v_balance - v_cost;
end;
$$;

-- لبس إكسسوار واحد بس في نفس الوقت
create or replace function public.equip_reward(p_child uuid, p_reward text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.owns_child(p_child) then raise exception 'forbidden'; end if;
  update public.child_rewards set equipped = (reward_id = p_reward and not equipped)
   where child_id = p_child and reward_id in (select id from public.rewards where kind = 'accessory');
end;
$$;

-- كل كلمة اتدرب عليها (عشان التكرار المتباعد: اللي بيغلط فيه يرجعله)
create table if not exists public.practice_log (
  id bigserial primary key,
  child_id uuid not null references public.children(id) on delete cascade,
  item text not null check (length(item) between 1 and 80),
  sound text check (length(sound) <= 8),
  correct boolean not null,
  score int check (score between 0 and 100),
  source text not null default 'mission' check (source in ('mission', 'game', 'read', 'call', 'session', 'voice')),
  created_at timestamptz not null default now()
);
create index if not exists idx_practice_child on public.practice_log(child_id, created_at desc);

-- مهمة اليوم
create table if not exists public.mission_days (
  child_id uuid not null references public.children(id) on delete cascade,
  day date not null,
  items jsonb not null default '[]',
  done int not null default 0,
  total int not null default 0,
  score int not null default 0,
  completed_at timestamptz,
  primary key (child_id, day)
);

-- صوتي قبل وبعد: تسجيلات أسبوعية لنفس الكلمات (الملفات في باكت خاص voice-journal)
create table if not exists public.voice_samples (
  id uuid primary key default gen_random_uuid(),
  child_id uuid not null references public.children(id) on delete cascade,
  word text not null check (length(word) between 1 and 60),
  path text not null check (length(path) <= 300),
  score int check (score between 0 and 100),
  heard text check (length(heard) <= 200),
  created_at timestamptz not null default now()
);
create index if not exists idx_voice_samples_child on public.voice_samples(child_id, word, created_at);

-- ذاكرة سارة: ملخص قصير بعد كل مكالمة/جلسة، وسارة بتبدأ منه المرة الجاية
create table if not exists public.child_memories (
  id bigserial primary key,
  child_id uuid not null references public.children(id) on delete cascade,
  kind text not null default 'call' check (kind in ('call', 'guided')),
  summary text not null check (length(summary) between 1 and 1500),
  worked_on text[] not null default '{}',
  struggles text[] not null default '{}',
  next_time text check (length(next_time) <= 400),
  minutes int check (minutes between 0 and 120),
  created_at timestamptz not null default now()
);
create index if not exists idx_child_memories on public.child_memories(child_id, created_at desc);

-- شات مكالمات سارة (الكلام والصور وكروت المراية) بيتحفظ للطفل
create table if not exists public.child_call_messages (
  id bigserial primary key,
  child_id uuid not null references public.children(id) on delete cascade,
  sender text not null check (sender in ('sara', 'child')),
  kind text not null default 'text' check (kind in ('text', 'image', 'mouth')),
  text text check (length(text) <= 2000),
  image_url text check (image_url is null or (image_url ~ '^https://' and length(image_url) <= 600)),
  caption text check (length(caption) <= 120),
  created_at timestamptz not null default now()
);
create index if not exists idx_call_msgs_child on public.child_call_messages(child_id, created_at desc);

-- =========================================================================
-- مرحلة ولي الأمر والأخصائي: التقرير الأسبوعي، تذكير التدريب، فحص مخارج الحروف
-- =========================================================================
create table if not exists public.weekly_reports (
  id uuid primary key default gen_random_uuid(),
  child_id uuid not null references public.children(id) on delete cascade,
  week_start date not null,
  stats jsonb not null default '{}',
  report jsonb not null default '{}',
  refer boolean not null default false,
  created_at timestamptz not null default now(),
  unique (child_id, week_start)
);

-- فحص مخارج الحروف (الأخصائي): كل حرف في أول/نص/آخر الكلمة صح ولا غلط
create table if not exists public.specialist_assessments (
  id uuid primary key default gen_random_uuid(),
  child_id uuid not null references public.children(id) on delete cascade,
  specialist_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  kind text not null default 'articulation' check (kind in ('articulation')),
  data jsonb not null default '{}',
  summary text check (length(summary) <= 4000),
  shared_with_parent boolean not null default true,
  created_at timestamptz not null default now()
);
create index if not exists idx_spec_assess_child on public.specialist_assessments(child_id, created_at desc);

-- تذكير التدريب: لو الطفل ماتدربش من كام يوم نبعت إشعار لطيف (مرة في اليوم بالكتير)
create or replace function public.practice_nudge()
returns int language plpgsql security definer set search_path = public as $$
declare
  v_days int := coalesce((select (value->>'nudge_days')::int from public.platform_settings where key = 'parent_features'), 2);
  v_on boolean := coalesce((select (value->>'nudges')::boolean from public.platform_settings where key = 'parent_features'), true);
  v_sent int := 0;
  r record;
  v_last timestamptz;
begin
  if auth.uid() is null or not v_on then return 0; end if;
  if exists (select 1 from public.notifications where user_id = auth.uid() and type = 'practice_nudge' and created_at > now() - interval '20 hours') then return 0; end if;
  for r in select c.id, c.name, c.gender from public.children c where c.parent_id = auth.uid() or public.is_caregiver(c.id) loop
    select greatest(
      (select max(created_at) from public.practice_log where child_id = r.id),
      (select max(completed_at) from public.session_results where child_id = r.id),
      (select max(created_at) from public.children where id = r.id)
    ) into v_last;
    if v_last is not null and v_last < now() - make_interval(days => greatest(1, v_days)) then
      insert into public.notifications (user_id, type, title, body, link)
      values (auth.uid(), 'practice_nudge', 'سارة وحشها ' || r.name || ' 💚',
              case when r.gender = 'female' then 'بقالها ' else 'بقاله ' end || extract(day from now() - v_last)::int || ' أيام من غير تدريب. مهمة النهارده 5 دقايق بس!', '/parent/kids');
      v_sent := v_sent + 1;
      exit; -- إشعار واحد كفاية
    end if;
  end loop;
  return v_sent;
end;
$$;

-- =========================================================================
-- بانرات العروض: الأدمن بيعمل عرض فيظهر كبانر عريض في لوحة العميل
-- =========================================================================
create table if not exists public.promo_banners (
  id uuid primary key default gen_random_uuid(),
  title text not null check (length(title) between 1 and 120),
  body text check (length(body) <= 400),
  badge text check (length(badge) <= 40),
  coupon_code text check (length(coupon_code) <= 40),
  cta_label text check (length(cta_label) <= 40),
  cta_link text check (cta_link is null or cta_link ~ '^(/|https://)' and length(cta_link) <= 300),
  style text not null default 'teal' check (style in ('teal', 'coral', 'ocean', 'gold', 'night')),
  segment text not null default 'all' check (segment in ('all', 'parents', 'specialists', 'free', 'paid', 'plan', 'user')),
  plan_id text,
  only_user_id uuid references public.profiles(id) on delete cascade,
  starts_at timestamptz not null default now(),
  ends_at timestamptz,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);
create index if not exists idx_promo_banners_active on public.promo_banners(is_active, starts_at);
-- طريقة الظهور: بانر في اللوحة، أو بوب أب بيختفي لوحده بعد ثواني، أو الاتنين
alter table public.promo_banners add column if not exists display text not null default 'banner';
alter table public.promo_banners add column if not exists popup_seconds int not null default 8;
do $$ begin
  alter table public.promo_banners add constraint promo_banners_display_check check (display in ('banner', 'popup', 'both'));
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.promo_banners add constraint promo_banners_popup_seconds_check check (popup_seconds between 3 and 60);
exception when duplicate_object then null; end $$;

-- العروض اللي تخص المستخدم الحالي بس (مابيشوفش عروض فئات تانية)
create or replace function public.my_promo_banners()
returns setof public.promo_banners language plpgsql stable security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_role text;
  v_plan text;
  v_free boolean;
begin
  if v_uid is null then return; end if;
  select role into v_role from public.profiles where id = v_uid;
  v_plan := public.my_plan_id(v_uid);
  v_free := v_plan is null or v_plan in (select id from public.plans where is_default);
  return query
    select b.* from public.promo_banners b
     where b.is_active and b.starts_at <= now() and (b.ends_at is null or b.ends_at > now())
       and (
         b.segment = 'all'
         or (b.segment = 'parents' and v_role = 'parent')
         or (b.segment = 'specialists' and v_role = 'specialist')
         or (b.segment = 'free' and v_role <> 'admin' and v_free)
         or (b.segment = 'paid' and v_role <> 'admin' and not v_free)
         or (b.segment = 'plan' and v_plan = b.plan_id)
         or (b.segment = 'user' and b.only_user_id = v_uid)
       )
     order by b.created_at desc
     limit 5;
end;
$$;

-- الكتب المصورة (الأدمن من غير حدود، والأخصائي وولي الأمر بحدود الباقة)
create table if not exists public.books (
  id uuid primary key default gen_random_uuid(),
  created_by uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  title text not null check (length(title) between 2 and 200),
  description text not null default '' check (length(description) <= 2000),
  category text,
  age_range text,
  cover_url text,
  art_style text check (length(art_style) <= 1000),
  cover_prompt text check (length(cover_prompt) <= 1000),
  pages jsonb not null default '[]' check (jsonb_typeof(pages) = 'array' and jsonb_array_length(pages) <= 80),
  -- everyone = أي حد (حتى من غير حساب)، والباقي زي جمهور الجلسات
  audience text[] not null default '{}'
    check (audience <@ array['everyone', 'students', 'specialists', 'my_students', 'followers', 'subscribers']::text[]),
  is_published boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_books_owner on public.books(created_by, created_at desc);
create index if not exists idx_books_published on public.books(is_published, created_at desc);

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

-- =========================================================================
-- 3c) المرحلة 3: الحجوزات، الشات، التقييمات، الكورسات
-- =========================================================================
create table if not exists public.specialist_availability (
  id uuid primary key default gen_random_uuid(),
  specialist_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  weekday int not null check (weekday between 0 and 6), -- 0 = الأحد (توقيت القاهرة)
  start_time time not null,
  end_time time not null,
  slot_minutes int not null default 45 check (slot_minutes between 15 and 180),
  price_egp numeric(10, 2) not null default 0 check (price_egp >= 0),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  check (end_time > start_time)
);
create index if not exists idx_availability_spec on public.specialist_availability(specialist_id, weekday);

create table if not exists public.bookings (
  id uuid primary key default gen_random_uuid(),
  specialist_id uuid not null references public.profiles(id) on delete cascade,
  parent_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  child_id uuid references public.children(id) on delete set null,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  price_egp numeric(10, 2) not null default 0,
  commission_percent numeric(5, 2) not null default 0,
  commission_egp numeric(10, 2) not null default 0,
  status text not null default 'pending' check (status in ('pending', 'confirmed', 'completed', 'cancelled', 'rejected')),
  payment_method text,
  payment_reference text,
  payout_status text not null default 'unpaid' check (payout_status in ('unpaid', 'paid')),
  room_key uuid not null default gen_random_uuid(),
  notes text,
  cancel_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_bookings_spec on public.bookings(specialist_id, starts_at);
create index if not exists idx_bookings_parent on public.bookings(parent_id, starts_at);
-- مستحيل نفس الميعاد يتحجز مرتين
create unique index if not exists bookings_slot_unique on public.bookings(specialist_id, starts_at)
  where status in ('pending', 'confirmed', 'completed');

create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  recipient_id uuid not null references public.profiles(id) on delete cascade,
  body text not null check (length(body) between 1 and 4000),
  read_at timestamptz,
  created_at timestamptz not null default now(),
  check (sender_id <> recipient_id)
);
create index if not exists idx_messages_pair on public.messages(sender_id, recipient_id, created_at desc);
create index if not exists idx_messages_recipient on public.messages(recipient_id, read_at);

create table if not exists public.specialist_reviews (
  id uuid primary key default gen_random_uuid(),
  specialist_id uuid not null references public.profiles(id) on delete cascade,
  parent_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  author_name text not null default '',
  rating int not null check (rating between 1 and 5),
  comment text check (length(comment) <= 2000),
  reply text check (length(reply) <= 2000),
  is_hidden boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (specialist_id, parent_id)
);

create table if not exists public.courses (
  id uuid primary key default gen_random_uuid(),
  specialist_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  author_name text not null default '',
  title text not null check (length(title) between 3 and 160),
  description text not null default '',
  price_egp numeric(10, 2) not null default 0 check (price_egp >= 0),
  cover_emoji text not null default '🎓',
  is_published boolean not null default false,
  is_hidden boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.course_lessons (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.courses(id) on delete cascade,
  title text not null,
  description text not null default '',
  video_url text not null,
  sort_order int not null default 0,
  is_free_preview boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists idx_lessons_course on public.course_lessons(course_id, sort_order);

create table if not exists public.course_enrollments (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.courses(id) on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'active', 'rejected', 'cancelled')),
  amount numeric(10, 2) not null default 0,
  commission_egp numeric(10, 2) not null default 0,
  payment_method text,
  payment_reference text,
  payout_status text not null default 'unpaid' check (payout_status in ('unpaid', 'paid')),
  created_at timestamptz not null default now(),
  unique (course_id, user_id)
);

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
    if tg_table_name = 'videos' then
      new.views_count := 0;
      new.approval_status := case
        when public.is_admin() then 'approved'
        when coalesce((select (value #>> '{}')::boolean from public.platform_settings where key = 'videos_require_approval'), false) then 'pending'
        else 'approved' end;
    end if;
    select full_name, coalesce(specialization, 'أخصائي تخاطب')
      into new.author_name, new.author_title
      from public.profiles where id = new.specialist_id;
  elsif tg_op = 'UPDATE' and auth.uid() is not null and not public.is_admin()
        and coalesce(current_setting('app.counter_update', true), '') <> 'on' then
    new.likes_count := old.likes_count;
    new.is_hidden := old.is_hidden;
    new.specialist_id := old.specialist_id;
    if tg_table_name = 'videos' then new.views_count := old.views_count; new.approval_status := old.approval_status; end if;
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
  -- الفيديو المعلّق ميتبعتش إشعار عنه غير بعد موافقة الإدارة
  if tg_table_name = 'videos' and coalesce(v_row->>'approval_status', 'approved') <> 'approved' then return new; end if;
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
    new.discount := 0;
    if coalesce(trim(new.coupon_code), '') <> '' and new.amount > 0 then
      new.discount := public.redeem_coupon(new.coupon_code, 'subscriptions', new.user_id,
        case when new.currency = 'USD' then new.amount * coalesce(v_rate, 50) else new.amount end);
      if new.currency = 'USD' then new.discount := round(new.discount / coalesce(v_rate, 50), 2); end if;
      new.amount := greatest(0, new.amount - new.discount);
      new.coupon_code := upper(trim(new.coupon_code));
    else
      new.coupon_code := null;
    end if;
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
      if new.amount > 0 then perform public.reward_referrer(new.user_id); end if;
    end if;
    if new.status in ('rejected', 'cancelled') and old.status = 'pending' and old.coupon_code is not null then
      perform public.release_coupon(old.coupon_code, old.user_id);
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

-- ===================== المرحلة 3: دوال وحماية =====================
create or replace function public.commission_percent()
returns numeric language sql stable security definer set search_path = public as $$
  select coalesce((select (value #>> '{}')::numeric from public.platform_settings where key = 'commission_percent'), 15);
$$;

-- هل في علاقة بين الشخصين تسمح بالشات؟ (طفل مرتبط، ربط بكود، حجز، كورس، أو أدمن)
create or replace function public.can_message(p_other uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select auth.uid() is not null and p_other <> auth.uid() and (
    public.is_admin()
    or exists (select 1 from public.profiles where id = p_other and role = 'admin')
    or exists (select 1 from public.children c where (c.parent_id = auth.uid() and c.specialist_id = p_other) or (c.parent_id = p_other and c.specialist_id = auth.uid()))
    or exists (select 1 from public.profiles p where (p.id = auth.uid() and p.linked_specialist_id = p_other) or (p.id = p_other and p.linked_specialist_id = auth.uid()))
    or exists (select 1 from public.bookings b where (b.parent_id = auth.uid() and b.specialist_id = p_other) or (b.parent_id = p_other and b.specialist_id = auth.uid()))
    or exists (select 1 from public.course_enrollments e join public.courses c on c.id = e.course_id
               where (e.user_id = auth.uid() and c.specialist_id = p_other) or (e.user_id = p_other and c.specialist_id = auth.uid()))
  );
$$;

create or replace function public.mark_messages_read(p_other uuid)
returns void language sql security definer set search_path = public as $$
  update public.messages set read_at = now() where recipient_id = auth.uid() and sender_id = p_other and read_at is null;
$$;

-- قائمة المحادثات (آخر رسالة + عدد غير المقروء + اسم الطرف التاني)
create or replace function public.my_conversations()
returns table (other_id uuid, other_name text, other_role text, last_body text, last_at timestamptz, unread bigint)
language sql stable security definer set search_path = public as $$
  with mine as (
    select case when sender_id = auth.uid() then recipient_id else sender_id end as other_id, body, created_at, sender_id, read_at
      from public.messages where sender_id = auth.uid() or recipient_id = auth.uid()
  ), last as (
    select distinct on (other_id) other_id, body, created_at from mine order by other_id, created_at desc
  )
  select l.other_id, p.full_name, p.role, l.body, l.created_at,
         (select count(*) from mine m where m.other_id = l.other_id and m.sender_id = l.other_id and m.read_at is null)
    from last l join public.profiles p on p.id = l.other_id
   order by l.created_at desc;
$$;

-- الأشخاص اللي أقدر أكلمهم (لبدء محادثة جديدة)
create or replace function public.my_contacts()
returns table (id uuid, full_name text, role text)
language sql stable security definer set search_path = public as $$
  select p.id, p.full_name, p.role from public.profiles p
   where p.id <> auth.uid() and not p.is_suspended and (
     exists (select 1 from public.children c where (c.parent_id = auth.uid() and c.specialist_id = p.id) or (c.parent_id = p.id and c.specialist_id = auth.uid()))
     or exists (select 1 from public.profiles me where me.id = auth.uid() and me.linked_specialist_id = p.id)
     or p.linked_specialist_id = auth.uid()
     or exists (select 1 from public.bookings b where (b.parent_id = auth.uid() and b.specialist_id = p.id) or (b.parent_id = p.id and b.specialist_id = auth.uid()))
   )
   order by p.full_name;
$$;

-- المواعيد المحجوزة للأخصائي (من غير تفاصيل الحجوزات)
create or replace function public.specialist_busy_slots(p_specialist uuid, p_from timestamptz, p_to timestamptz)
returns table (starts_at timestamptz)
language sql stable security definer set search_path = public as $$
  select b.starts_at from public.bookings b
   where b.specialist_id = p_specialist and b.status in ('pending', 'confirmed', 'completed')
     and b.starts_at >= p_from and b.starts_at < p_to;
$$;
grant execute on function public.specialist_busy_slots(uuid, timestamptz, timestamptz) to anon, authenticated;

create or replace function public.booking_guard()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_local timestamp;
  v_av public.specialist_availability;
  v_role text;
begin
  if tg_op = 'INSERT' then
    if auth.uid() is not null and not public.is_admin() then
      new.parent_id := auth.uid();
      new.status := 'pending';
      new.payout_status := 'unpaid';
    end if;
    if new.starts_at <= now() + interval '1 hour' then raise exception 'اختار ميعاد بعد ساعة على الأقل من دلوقتي'; end if;
    v_local := new.starts_at at time zone 'Africa/Cairo';
    select * into v_av from public.specialist_availability a
     where a.specialist_id = new.specialist_id and a.is_active
       and a.weekday = extract(dow from v_local)::int
       and v_local::time >= a.start_time
       and (v_local::time + make_interval(mins => a.slot_minutes)) <= a.end_time
       and (extract(epoch from (v_local::time - a.start_time)) / 60)::int % a.slot_minutes = 0
     limit 1;
    if v_av.id is null then raise exception 'الميعاد ده مش متاح عند الأخصائي'; end if;
    if new.child_id is not null and not exists (select 1 from public.children c where c.id = new.child_id and c.parent_id = new.parent_id) then
      new.child_id := null;
    end if;
    new.ends_at := new.starts_at + make_interval(mins => v_av.slot_minutes);
    new.discount_egp := 0;
    if coalesce(trim(new.coupon_code), '') <> '' and v_av.price_egp > 0 then
      new.discount_egp := public.redeem_coupon(new.coupon_code, 'bookings', new.parent_id, v_av.price_egp);
      new.coupon_code := upper(trim(new.coupon_code));
    else
      new.coupon_code := null;
    end if;
    new.price_egp := v_av.price_egp - new.discount_egp;
    new.commission_percent := public.commission_percent();
    new.commission_egp := round(new.price_egp * public.commission_percent() / 100, 2);
    if new.price_egp = 0 then new.status := 'confirmed'; end if;
  elsif tg_op = 'UPDATE' then
    if auth.uid() is not null and not public.is_admin() then
      v_role := case when auth.uid() = old.specialist_id then 'specialist' when auth.uid() = old.parent_id then 'parent' end;
      -- مفيش حد غير الأدمن يغيّر السعر أو الميعاد أو حالة التحويل
      new.price_egp := old.price_egp; new.commission_egp := old.commission_egp; new.commission_percent := old.commission_percent;
      new.starts_at := old.starts_at; new.ends_at := old.ends_at; new.payout_status := old.payout_status;
      new.parent_id := old.parent_id; new.specialist_id := old.specialist_id; new.room_key := old.room_key;
      if new.status is distinct from old.status then
        if v_role = 'parent' and not (new.status = 'cancelled' and old.status in ('pending', 'confirmed')) then
          raise exception 'غير مسموح';
        end if;
        if v_role = 'specialist' and not (
          (new.status in ('completed', 'cancelled') and old.status = 'confirmed') or (new.status = 'rejected' and old.status = 'pending')
        ) then
          raise exception 'غير مسموح';
        end if;
      end if;
      new.coupon_code := old.coupon_code; new.discount_egp := old.discount_egp;
    end if;
    if new.status in ('rejected', 'cancelled') and old.status = 'pending' and old.coupon_code is not null then
      perform public.release_coupon(old.coupon_code, old.parent_id);
    end if;
    new.updated_at := now();
  end if;
  return new;
end;
$$;

create or replace function public.booking_notify()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_when text := to_char(new.starts_at at time zone 'Africa/Cairo', 'YYYY-MM-DD HH24:MI');
begin
  if tg_op = 'INSERT' then
    insert into public.notifications (user_id, type, title, body, link)
    values (new.specialist_id, 'booking', 'حجز جديد 📅', 'ميعاد ' || v_when || (case when new.status = 'pending' then ' — بانتظار تأكيد الدفع' else '' end), '/specialist?tab=bookings');
  elsif new.status is distinct from old.status then
    insert into public.notifications (user_id, type, title, body, link)
    select uid, 'booking',
           case new.status when 'confirmed' then 'تم تأكيد الحجز ✅' when 'cancelled' then 'تم إلغاء الحجز' when 'rejected' then 'تم رفض الحجز' when 'completed' then 'الجلسة اكتملت — قيّم الأخصائي ⭐' else 'تحديث في الحجز' end,
           'ميعاد ' || v_when, case when uid = new.specialist_id then '/specialist?tab=bookings' else '/bookings' end
      from unnest(array[new.parent_id, new.specialist_id]) as uid
     where uid is distinct from auth.uid();
  end if;
  return new;
end;
$$;

create or replace function public.review_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    new.parent_id := coalesce(auth.uid(), new.parent_id);
    select full_name into new.author_name from public.profiles where id = new.parent_id;
    new.reply := null; new.is_hidden := false;
    if auth.uid() is not null and not public.is_admin() and not exists (
      select 1 from public.bookings b where b.parent_id = new.parent_id and b.specialist_id = new.specialist_id and b.status in ('confirmed', 'completed')
      union all
      select 1 from public.children c where c.parent_id = new.parent_id and c.specialist_id = new.specialist_id
    ) then
      raise exception 'التقييم متاح بعد جلسة أو متابعة مع الأخصائي';
    end if;
  elsif tg_op = 'UPDATE' and auth.uid() is not null and not public.is_admin() then
    if auth.uid() = old.specialist_id then
      new.rating := old.rating; new.comment := old.comment; new.is_hidden := old.is_hidden; -- الأخصائي يرد بس
    else
      new.reply := old.reply; new.is_hidden := old.is_hidden; -- ولي الأمر يعدّل تقييمه بس
    end if;
    new.specialist_id := old.specialist_id; new.parent_id := old.parent_id; new.author_name := old.author_name;
  end if;
  new.updated_at := now();
  return new;
end;
$$;

create or replace function public.course_author()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' and (not public.is_admin() or new.specialist_id is null) then new.specialist_id := auth.uid(); end if;
  if tg_op = 'UPDATE' and auth.uid() is not null and not public.is_admin() then
    new.specialist_id := old.specialist_id; new.is_hidden := old.is_hidden;
  end if;
  select full_name into new.author_name from public.profiles where id = new.specialist_id;
  return new;
end;
$$;

create or replace function public.enrollment_guard()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_course public.courses;
begin
  if tg_op = 'INSERT' then
    select * into v_course from public.courses where id = new.course_id and is_published and not is_hidden;
    if v_course.id is null then raise exception 'الكورس غير متاح'; end if;
    if auth.uid() is not null and not public.is_admin() then new.user_id := auth.uid(); end if;
    new.discount_egp := 0;
    if coalesce(trim(new.coupon_code), '') <> '' and v_course.price_egp > 0 then
      new.discount_egp := public.redeem_coupon(new.coupon_code, 'courses', new.user_id, v_course.price_egp);
      new.coupon_code := upper(trim(new.coupon_code));
    else
      new.coupon_code := null;
    end if;
    new.amount := v_course.price_egp - new.discount_egp;
    new.commission_egp := round(new.amount * public.commission_percent() / 100, 2);
    new.status := case when new.amount = 0 then 'active' else 'pending' end;
    new.payout_status := 'unpaid';
  elsif tg_op = 'UPDATE' and auth.uid() is not null and not public.is_admin() then
    -- المشترك يلغي طلبه المعلق بس، وصاحب الكورس يرفض
    if new.status is distinct from old.status and not (
      (auth.uid() = old.user_id and new.status = 'cancelled' and old.status = 'pending')
      or (exists (select 1 from public.courses c where c.id = old.course_id and c.specialist_id = auth.uid()) and new.status = 'rejected' and old.status = 'pending')
    ) then
      raise exception 'غير مسموح';
    end if;
    new.amount := old.amount; new.commission_egp := old.commission_egp; new.payout_status := old.payout_status; new.user_id := old.user_id;
    new.coupon_code := old.coupon_code; new.discount_egp := old.discount_egp;
  end if;
  if tg_op = 'UPDATE' and new.status in ('rejected', 'cancelled') and old.status = 'pending' and old.coupon_code is not null then
    perform public.release_coupon(old.coupon_code, old.user_id);
  end if;
  return new;
end;
$$;

-- الحجوزات بأسماء الأطراف (لولي الأمر والأخصائي والأدمن)
create or replace function public.my_bookings()
returns table (
  id uuid, specialist_id uuid, parent_id uuid, child_id uuid, starts_at timestamptz, ends_at timestamptz,
  price_egp numeric, commission_egp numeric, status text, payment_method text, payment_reference text,
  payout_status text, room_key uuid, notes text, created_at timestamptz,
  specialist_name text, parent_name text, child_name text
) language sql stable security definer set search_path = public as $$
  select b.id, b.specialist_id, b.parent_id, b.child_id, b.starts_at, b.ends_at, b.price_egp, b.commission_egp, b.status,
         b.payment_method, b.payment_reference, b.payout_status, b.room_key, b.notes, b.created_at,
         s.full_name, p.full_name, c.name
    from public.bookings b
    join public.profiles s on s.id = b.specialist_id
    join public.profiles p on p.id = b.parent_id
    left join public.children c on c.id = b.child_id
   where b.parent_id = auth.uid() or b.specialist_id = auth.uid() or public.is_admin()
   order by b.starts_at desc
   limit 500;
$$;

-- اشتراكات الكورسات بالأسماء (للمشترك وصاحب الكورس والأدمن)
create or replace function public.my_enrollments()
returns table (
  id uuid, course_id uuid, user_id uuid, status text, amount numeric, commission_egp numeric,
  payment_method text, payment_reference text, created_at timestamptz, course_title text, user_name text, specialist_id uuid
) language sql stable security definer set search_path = public as $$
  select e.id, e.course_id, e.user_id, e.status, e.amount, e.commission_egp, e.payment_method, e.payment_reference, e.created_at,
         c.title, p.full_name, c.specialist_id
    from public.course_enrollments e
    join public.courses c on c.id = e.course_id
    join public.profiles p on p.id = e.user_id
   where e.user_id = auth.uid() or c.specialist_id = auth.uid() or public.is_admin()
   order by e.created_at desc
   limit 500;
$$;

-- الأدمن: المستحقات لكل أخصائي (حجوزات + كورسات مدفوعة) ناقص عمولة المنصة
create or replace function public.admin_payouts()
returns table (specialist_id uuid, full_name text, bookings_due numeric, courses_due numeric, commission_total numeric, items bigint)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;
  return query
  select p.id, p.full_name,
         coalesce((select sum(b.price_egp - b.commission_egp) from public.bookings b where b.specialist_id = p.id and b.status in ('confirmed', 'completed') and b.payout_status = 'unpaid'), 0),
         coalesce((select sum(e.amount - e.commission_egp) from public.course_enrollments e join public.courses c on c.id = e.course_id where c.specialist_id = p.id and e.status = 'active' and e.payout_status = 'unpaid'), 0),
         coalesce((select sum(b.commission_egp) from public.bookings b where b.specialist_id = p.id and b.status in ('confirmed', 'completed')), 0)
           + coalesce((select sum(e.commission_egp) from public.course_enrollments e join public.courses c on c.id = e.course_id where c.specialist_id = p.id and e.status = 'active'), 0),
         (select count(*) from public.bookings b where b.specialist_id = p.id and b.status in ('confirmed', 'completed') and b.payout_status = 'unpaid')
           + (select count(*) from public.course_enrollments e join public.courses c on c.id = e.course_id where c.specialist_id = p.id and e.status = 'active' and e.payout_status = 'unpaid')
    from public.profiles p where p.role = 'specialist';
end;
$$;

create or replace function public.admin_mark_paid(p_specialist uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;
  update public.bookings set payout_status = 'paid' where specialist_id = p_specialist and status in ('confirmed', 'completed') and payout_status = 'unpaid';
  update public.course_enrollments e set payout_status = 'paid' from public.courses c
   where c.id = e.course_id and c.specialist_id = p_specialist and e.status = 'active' and e.payout_status = 'unpaid';
end;
$$;


-- =========================================================================
-- 3d) المرحلة 4: الكوبونات، الإحالات، سجل الإدارة، الرسائل الجماعية
-- =========================================================================
create table if not exists public.coupons (
  id uuid primary key default gen_random_uuid(),
  code text not null,
  description text,
  percent_off numeric(5, 2) not null default 0 check (percent_off between 0 and 100),
  amount_off_egp numeric(10, 2) not null default 0 check (amount_off_egp >= 0),
  applies_to text not null default 'all' check (applies_to in ('all', 'subscriptions', 'bookings', 'courses')),
  max_uses int check (max_uses is null or max_uses > 0),
  used_count int not null default 0,
  only_user_id uuid references public.profiles(id) on delete cascade,
  expires_at timestamptz,
  is_active boolean not null default true,
  created_by uuid default auth.uid() references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
create unique index if not exists coupons_code_upper on public.coupons(upper(code));

-- كريديت إضافي يمنحه الأدمن لمستخدم معيّن على ميزة معيّنة (بيتضاف على حد الباقة لحد تاريخ الانتهاء)
create table if not exists public.user_bonuses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  feature_key text not null references public.features(key) on delete cascade,
  extra int not null check (extra between 1 and 100000),
  expires_at timestamptz,
  note text check (length(note) <= 300),
  created_by uuid default auth.uid() references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists idx_user_bonuses_user on public.user_bonuses(user_id, feature_key);

create table if not exists public.coupon_redemptions (
  id uuid primary key default gen_random_uuid(),
  coupon_id uuid not null references public.coupons(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  target text not null,
  discount numeric(10, 2) not null default 0,
  created_at timestamptz not null default now(),
  unique (coupon_id, user_id)
);

alter table public.subscriptions add column if not exists coupon_code text;
alter table public.subscriptions add column if not exists discount numeric(10, 2) not null default 0;
alter table public.bookings add column if not exists coupon_code text;
alter table public.bookings add column if not exists discount_egp numeric(10, 2) not null default 0;
alter table public.course_enrollments add column if not exists coupon_code text;
alter table public.course_enrollments add column if not exists discount_egp numeric(10, 2) not null default 0;

-- الإحالات: كل حساب ليه كود دعوة، واللي يسجل بيه بيتسجل إنه جاي من صاحبه
alter table public.profiles add column if not exists referral_code text;
alter table public.profiles add column if not exists referred_by uuid references public.profiles(id) on delete set null;
create unique index if not exists profiles_referral_code_key on public.profiles(upper(referral_code));
update public.profiles set referral_code = 'N' || upper(substr(md5(id::text || random()::text), 1, 7)) where referral_code is null;

-- موافقة الإدارة على الفيديوهات قبل النشر (لو الإعداد مفعّل)
alter table public.videos add column if not exists approval_status text not null default 'approved'
  check (approval_status in ('pending', 'approved', 'rejected'));

-- سجل كل إجراء عمله أدمن
create table if not exists public.admin_audit (
  id uuid primary key default gen_random_uuid(),
  admin_id uuid references public.profiles(id) on delete set null,
  admin_name text,
  action text not null,
  entity text not null,
  entity_id text,
  details jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create index if not exists idx_admin_audit_time on public.admin_audit(created_at desc);

create table if not exists public.broadcasts (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  body text,
  link text,
  segment text not null,
  plan_id text,
  recipients int not null default 0,
  created_by uuid default auth.uid() references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

-- ===================== المرحلة 4: دوال =====================
-- يتحقق من الكوبون ويحسب الخصم (بدون استخدامه)
create or replace function public.coupon_discount(p_code text, p_target text, p_user uuid, p_amount numeric)
returns table (coupon_id uuid, discount numeric)
language plpgsql stable security definer set search_path = public as $$
declare
  c public.coupons;
begin
  select * into c from public.coupons where upper(code) = upper(trim(p_code)) limit 1;
  if c.id is null or not c.is_active then raise exception 'الكوبون غير صحيح'; end if;
  if c.expires_at is not null and c.expires_at < now() then raise exception 'الكوبون منتهي'; end if;
  if c.max_uses is not null and c.used_count >= c.max_uses then raise exception 'الكوبون استُخدم بالكامل'; end if;
  if c.applies_to <> 'all' and c.applies_to <> p_target then raise exception 'الكوبون مش صالح للعملية دي'; end if;
  if c.only_user_id is not null and c.only_user_id <> p_user then raise exception 'الكوبون ده مش ليك'; end if;
  if exists (select 1 from public.coupon_redemptions r where r.coupon_id = c.id and r.user_id = p_user) then
    raise exception 'استخدمت الكوبون ده قبل كده';
  end if;
  coupon_id := c.id;
  discount := least(p_amount, round(p_amount * c.percent_off / 100 + c.amount_off_egp, 2));
  return next;
end;
$$;

-- معاينة الكوبون من الواجهة
create or replace function public.preview_coupon(p_code text, p_target text, p_amount numeric)
returns numeric language sql stable security definer set search_path = public as $$
  select discount from public.coupon_discount(p_code, p_target, auth.uid(), p_amount);
$$;

-- استخدام الكوبون فعلياً (من جوه الـ triggers)
create or replace function public.redeem_coupon(p_code text, p_target text, p_user uuid, p_amount numeric)
returns numeric language plpgsql security definer set search_path = public as $$
declare
  r record;
begin
  if p_code is null or trim(p_code) = '' or p_amount <= 0 then return 0; end if;
  select * into r from public.coupon_discount(p_code, p_target, p_user, p_amount);
  insert into public.coupon_redemptions (coupon_id, user_id, target, discount) values (r.coupon_id, p_user, p_target, r.discount);
  update public.coupons set used_count = used_count + 1 where id = r.coupon_id;
  return r.discount;
end;
$$;

-- مكافأة الإحالة: لما المدعو يدفع أول اشتراك، صاحب الدعوة ياخد كوبون
create or replace function public.reward_referrer(p_user uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_ref uuid;
  v_pct numeric := coalesce((select (value #>> '{}')::numeric from public.platform_settings where key = 'referral_reward_percent'), 50);
  v_code text;
begin
  select referred_by into v_ref from public.profiles where id = p_user;
  if v_ref is null or v_pct <= 0 then return; end if;
  if exists (select 1 from public.coupons where description = 'referral:' || p_user::text) then return; end if;
  v_code := 'REF-' || upper(substr(md5(random()::text), 1, 6));
  insert into public.coupons (code, description, percent_off, applies_to, max_uses, only_user_id, expires_at, created_by)
  values (v_code, 'referral:' || p_user::text, v_pct, 'subscriptions', 1, v_ref, now() + interval '90 days', null);
  insert into public.notifications (user_id, type, title, body, link)
  values (v_ref, 'referral', 'مكافأة دعوة 🎁', 'صاحبك اشترك! خصم ' || v_pct || '% على اشتراكك الجاي بالكود ' || v_code, '/account');
end;
$$;

create or replace function public.my_referrals()
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'code', (select referral_code from public.profiles where id = auth.uid()),
    'joined', (select count(*) from public.profiles where referred_by = auth.uid()),
    'paid', (select count(distinct s.user_id) from public.subscriptions s join public.profiles p on p.id = s.user_id
              where p.referred_by = auth.uid() and s.status in ('active', 'expired') and s.amount > 0),
    'rewards', coalesce((select jsonb_agg(jsonb_build_object('code', c.code, 'percent', c.percent_off, 'used', c.used_count >= coalesce(c.max_uses, 1), 'expires_at', c.expires_at) order by c.created_at desc)
                 from public.coupons c where c.only_user_id = auth.uid() and c.description like 'referral:%'), '[]'::jsonb)
  );
$$;

-- سجل الإدارة: أي تعديل بيعمله أدمن بيتسجل (التعديلات التلقائية زي العدادات بتتجاهل)
create or replace function public.audit_admin_change()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_old jsonb := case when tg_op <> 'INSERT' then to_jsonb(old) else '{}'::jsonb end;
  v_new jsonb := case when tg_op <> 'DELETE' then to_jsonb(new) else '{}'::jsonb end;
  v_changes jsonb;
  v_ignore text[] := array['updated_at', 'last_seen_at', 'likes_count', 'views_count', 'used_count', 'progress'];
begin
  if auth.uid() is null or not public.is_admin() then return coalesce(new, old); end if;
  if tg_op = 'UPDATE' then
    select coalesce(jsonb_object_agg(k, jsonb_build_object('from', v_old -> k, 'to', v_new -> k)), '{}'::jsonb) into v_changes
      from jsonb_object_keys(v_new) k
     where k <> all (v_ignore) and (v_old -> k) is distinct from (v_new -> k);
    if v_changes = '{}'::jsonb then return new; end if;
  elsif tg_op = 'INSERT' then
    v_changes := v_new - 'api_key';
  else
    v_changes := v_old - 'api_key';
  end if;
  insert into public.admin_audit (admin_id, admin_name, action, entity, entity_id, details)
  values (auth.uid(), (select full_name from public.profiles where id = auth.uid()), tg_op, tg_table_name,
          coalesce(v_new ->> 'id', v_old ->> 'id', v_new ->> 'key', v_old ->> 'key', v_new ->> 'plan_id', v_old ->> 'plan_id'),
          v_changes);
  return coalesce(new, old);
end;
$$;

-- رسالة جماعية من الأدمن لشريحة من المستخدمين
create or replace function public.admin_broadcast(p_title text, p_body text, p_link text, p_segment text, p_plan text default null)
returns int language plpgsql security definer set search_path = public as $$
declare
  v_count int;
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;
  if coalesce(trim(p_title), '') = '' then raise exception 'العنوان مطلوب'; end if;
  insert into public.notifications (user_id, type, title, body, link)
  select p.id, 'broadcast', left(p_title, 140), left(p_body, 600), nullif(trim(p_link), '')
    from public.profiles p
   where not p.is_suspended and p.id <> auth.uid() and (
     p_segment = 'all'
     or (p_segment = 'parents' and p.role = 'parent')
     or (p_segment = 'specialists' and p.role = 'specialist')
     or (p_segment = 'plan' and public.my_plan_id(p.id) = p_plan)
     or (p_segment = 'free' and p.role <> 'admin' and public.my_plan_id(p.id) in (select id from public.plans where is_default))
     or (p_segment = 'inactive' and (p.last_seen_at is null or p.last_seen_at < now() - interval '7 days'))
   );
  get diagnostics v_count = row_count;
  insert into public.broadcasts (title, body, link, segment, plan_id, recipients) values (p_title, p_body, p_link, p_segment, p_plan, v_count);
  return v_count;
end;
$$;

-- تحليلات لوحة الإدارة (يومي بتوقيت القاهرة)
create or replace function public.admin_analytics(p_days int default 30)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_rate numeric := coalesce((select (value #>> '{}')::numeric from public.platform_settings where key = 'usd_egp_rate'), 50);
  v_from date := (now() at time zone 'Africa/Cairo')::date - (greatest(7, least(p_days, 365)) - 1);
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;
  return jsonb_build_object(
    'daily', (
      select jsonb_agg(jsonb_build_object(
        'day', d::date,
        'users', (select count(*) from public.profiles where (created_at at time zone 'Africa/Cairo')::date = d),
        'sessions', (select count(*) from public.session_results where (completed_at at time zone 'Africa/Cairo')::date = d),
        'ai', (select count(*) from public.usage_logs where (created_at at time zone 'Africa/Cairo')::date = d),
        'revenue', coalesce((select sum(case when currency = 'USD' then amount * v_rate else amount end) from public.subscriptions
                              where status in ('active', 'expired') and amount > 0 and (coalesce(paid_at, starts_at) at time zone 'Africa/Cairo')::date = d), 0)
                   + coalesce((select sum(commission_egp) from public.bookings where status in ('confirmed', 'completed') and (created_at at time zone 'Africa/Cairo')::date = d), 0)
                   + coalesce((select sum(commission_egp) from public.course_enrollments where status = 'active' and (created_at at time zone 'Africa/Cairo')::date = d), 0)
      ) order by d)
      from generate_series(v_from, (now() at time zone 'Africa/Cairo')::date, interval '1 day') d
    ),
    'plans', (select coalesce(jsonb_object_agg(coalesce(pid, 'admin'), n), '{}'::jsonb) from (
               select public.my_plan_id(id) pid, count(*) n from public.profiles group by 1) x),
    'features', (select coalesce(jsonb_object_agg(task_type, n), '{}'::jsonb) from (
               select task_type, count(*) n from public.usage_logs where created_at > now() - make_interval(days => p_days) group by 1 order by 2 desc limit 12) x),
    'mrr', coalesce((select sum(case when s.billing_cycle = 'yearly' then s.amount / 12 else s.amount end * case when s.currency = 'USD' then v_rate else 1 end)
               from public.subscriptions s where s.status = 'active' and s.amount > 0 and (s.expires_at is null or s.expires_at > now())), 0),
    'paying', (select count(distinct user_id) from public.subscriptions where status = 'active' and amount > 0 and (expires_at is null or expires_at > now())),
    'total_users', (select count(*) from public.profiles where role <> 'admin'),
    'referrals', (select count(*) from public.profiles where referred_by is not null)
  );
end;
$$;

create or replace function public.video_review_notify()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.approval_status is distinct from old.approval_status and new.approval_status in ('approved', 'rejected') then
    insert into public.notifications (user_id, type, title, body, link)
    values (new.specialist_id, 'video_review',
            case when new.approval_status = 'approved' then 'تم نشر الفيديو ✅' else 'الفيديو مرفوض' end,
            new.title_ar, '/specialist?tab=videos');
  end if;
  return new;
end;
$$;

-- لو الطلب اتلغى أو اترفض، الكوبون يرجع يتاح تاني
create or replace function public.release_coupon(p_code text, p_user uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_id uuid;
begin
  select id into v_id from public.coupons where upper(code) = upper(trim(p_code));
  if v_id is null then return; end if;
  delete from public.coupon_redemptions where coupon_id = v_id and user_id = p_user;
  if found then update public.coupons set used_count = greatest(0, used_count - 1) where id = v_id; end if;
end;
$$;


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

drop trigger if exists bookings_guard on public.bookings;
create trigger bookings_guard before insert or update on public.bookings for each row execute function public.booking_guard();
drop trigger if exists bookings_notify on public.bookings;
create trigger bookings_notify after insert or update on public.bookings for each row execute function public.booking_notify();
drop trigger if exists reviews_guard on public.specialist_reviews;
create trigger reviews_guard before insert or update on public.specialist_reviews for each row execute function public.review_guard();
drop trigger if exists courses_author on public.courses;
create trigger courses_author before insert or update on public.courses for each row execute function public.course_author();
drop trigger if exists enrollments_guard on public.course_enrollments;
create trigger enrollments_guard before insert or update on public.course_enrollments for each row execute function public.enrollment_guard();

drop trigger if exists audit_profiles on public.profiles;
create trigger audit_profiles after insert or update or delete on public.profiles for each row execute function public.audit_admin_change();
drop trigger if exists audit_subscriptions on public.subscriptions;
create trigger audit_subscriptions after insert or update or delete on public.subscriptions for each row execute function public.audit_admin_change();
drop trigger if exists audit_bookings on public.bookings;
create trigger audit_bookings after insert or update or delete on public.bookings for each row execute function public.audit_admin_change();
drop trigger if exists audit_course_enrollments on public.course_enrollments;
create trigger audit_course_enrollments after insert or update or delete on public.course_enrollments for each row execute function public.audit_admin_change();
drop trigger if exists audit_plans on public.plans;
create trigger audit_plans after insert or update or delete on public.plans for each row execute function public.audit_admin_change();
drop trigger if exists audit_plan_features on public.plan_features;
create trigger audit_plan_features after insert or update or delete on public.plan_features for each row execute function public.audit_admin_change();
drop trigger if exists audit_features on public.features;
create trigger audit_features after insert or update or delete on public.features for each row execute function public.audit_admin_change();
drop trigger if exists audit_platform_settings on public.platform_settings;
create trigger audit_platform_settings after insert or update or delete on public.platform_settings for each row execute function public.audit_admin_change();
drop trigger if exists audit_videos on public.videos;
create trigger audit_videos after insert or update or delete on public.videos for each row execute function public.audit_admin_change();
drop trigger if exists audit_posts on public.posts;
create trigger audit_posts after insert or update or delete on public.posts for each row execute function public.audit_admin_change();
drop trigger if exists audit_courses on public.courses;
create trigger audit_courses after insert or update or delete on public.courses for each row execute function public.audit_admin_change();
drop trigger if exists audit_specialist_reviews on public.specialist_reviews;
create trigger audit_specialist_reviews after insert or update or delete on public.specialist_reviews for each row execute function public.audit_admin_change();
drop trigger if exists audit_coupons on public.coupons;
create trigger audit_coupons after insert or update or delete on public.coupons for each row execute function public.audit_admin_change();
drop trigger if exists audit_children on public.children;
create trigger audit_children after insert or update or delete on public.children for each row execute function public.audit_admin_change();
drop trigger if exists audit_custom_sessions on public.custom_sessions;
create trigger audit_custom_sessions after insert or update or delete on public.custom_sessions for each row execute function public.audit_admin_change();
drop trigger if exists videos_notify_approved on public.videos;
create trigger videos_notify_approved after update on public.videos for each row
  when (old.approval_status is distinct from new.approval_status and new.approval_status = 'approved')
  execute function public.notify_followers();
drop trigger if exists videos_review_notify on public.videos;
create trigger videos_review_notify after update on public.videos for each row execute function public.video_review_notify();

drop trigger if exists subscriptions_guard on public.subscriptions;
create trigger subscriptions_guard before insert or update on public.subscriptions
  for each row execute function public.subscription_guard();

-- =========================================================================
-- 6) Functions (RPC) تستدعيها الواجهة
-- =========================================================================

-- دليل الأخصائيين العام (من غير إيميلات أو تليفونات)
drop function if exists public.list_specialists();
create or replace function public.list_specialists()
returns table (
  id uuid, full_name text, specialization text, clinic_name text, bio text, avatar_url text,
  promo_code text, is_verified boolean, followers_count bigint, children_count bigint, videos_count bigint,
  avg_rating numeric, reviews_count bigint, has_booking boolean, min_price numeric
) language sql stable security definer set search_path = public as $$
  select p.id, p.full_name, p.specialization, p.clinic_name, p.bio, p.avatar_url, p.promo_code, p.is_verified,
         (select count(*) from public.follows f where f.specialist_id = p.id),
         (select count(*) from public.children c where c.specialist_id = p.id),
         (select count(*) from public.videos v where v.specialist_id = p.id and not v.is_hidden and v.approval_status = 'approved'),
         (select round(avg(r.rating)::numeric, 1) from public.specialist_reviews r where r.specialist_id = p.id and not r.is_hidden),
         (select count(*) from public.specialist_reviews r where r.specialist_id = p.id and not r.is_hidden),
         exists (select 1 from public.specialist_availability a where a.specialist_id = p.id and a.is_active),
         (select min(a.price_egp) from public.specialist_availability a where a.specialist_id = p.id and a.is_active)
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
       pl as (select public.my_plan_id(auth.uid()) as plan_id),
       bonus as (
         select b.feature_key, sum(b.extra)::int as extra
           from public.user_bonuses b
          where b.user_id = auth.uid() and (b.expires_at is null or b.expires_at > now())
          group by b.feature_key
       )
  select f.key,
         case
           when (select role from me) = 'admin' then f.is_enabled
           -- الكريديت الإضافي بيفتح الميزة حتى لو مش في الباقة
           else f.is_enabled and (coalesce(pf.included, false) or coalesce(bn.extra, 0) > 0)
         end,
         case
           when (select role from me) = 'admin' then null
           when coalesce(pf.included, false) and pf.limit_value is null then null
           when coalesce(pf.included, false) then pf.limit_value + coalesce(bn.extra, 0)
           else nullif(coalesce(bn.extra, 0), 0)
         end,
         (select plan_id from pl)
    from public.features f
    left join public.plan_features pf on pf.feature_key = f.key and pf.plan_id = (select plan_id from pl)
    left join bonus bn on bn.feature_key = f.key
   where (select role from me) = 'admin' or f.audience = (select role from me);
$$;

-- هل مستخدم معيّن عنده ميزة؟ (للمهام المجدولة على السيرفر بس — service role)
create or replace function public.user_has_feature(p_user uuid, p_key text)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((
    select f.is_enabled and (
      coalesce(pf.included, false)
      or exists (select 1 from public.user_bonuses b where b.user_id = p_user and b.feature_key = p_key and (b.expires_at is null or b.expires_at > now()))
    )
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
alter table public.books enable row level security;
alter table public.knowledge_docs enable row level security;
alter table public.knowledge_chunks enable row level security;
alter table public.user_bonuses enable row level security;
alter table public.page_views enable row level security;
alter table public.issues enable row level security;
alter table public.promo_banners enable row level security;
alter table public.star_events enable row level security;
alter table public.rewards enable row level security;
alter table public.child_rewards enable row level security;
alter table public.practice_log enable row level security;
alter table public.mission_days enable row level security;
alter table public.voice_samples enable row level security;
alter table public.child_call_messages enable row level security;
alter table public.child_caregivers enable row level security;
alter table public.child_memories enable row level security;
alter table public.caregiver_invites enable row level security;
alter table public.weekly_reports enable row level security;
alter table public.specialist_assessments enable row level security;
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
alter table public.specialist_availability enable row level security;
alter table public.bookings enable row level security;
alter table public.messages enable row level security;
alter table public.specialist_reviews enable row level security;
alter table public.courses enable row level security;
alter table public.course_lessons enable row level security;
alter table public.course_enrollments enable row level security;
alter table public.coupons enable row level security;
alter table public.coupon_redemptions enable row level security;
alter table public.admin_audit enable row level security;
alter table public.broadcasts enable row level security;

-- هل المستخدم الحالي من جمهور جلسة معمولة بالـ AI؟
create or replace function public.can_view_custom_session(p_owner uuid, p_audience text[])
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(cardinality(p_audience), 0) > 0 and (
    ('students' = any(p_audience) and public.my_role() = 'parent')
    or ('specialists' = any(p_audience) and public.my_role() = 'specialist')
    or ('my_students' = any(p_audience) and (
      exists (select 1 from public.children c where c.parent_id = auth.uid() and c.specialist_id = p_owner)
      or exists (select 1 from public.bookings b where b.parent_id = auth.uid() and b.specialist_id = p_owner and b.status in ('confirmed', 'completed'))
    ))
    or ('followers' = any(p_audience) and exists (select 1 from public.follows f where f.follower_id = auth.uid() and f.specialist_id = p_owner))
    or ('subscribers' = any(p_audience) and exists (
      select 1 from public.course_enrollments e join public.courses co on co.id = e.course_id
      where e.user_id = auth.uid() and e.status = 'active' and co.specialist_id = p_owner
    ))
  );
$$;

-- الجمهور المسموح لكل دور: الأدمن (طلاب/أخصائيين)، الأخصائي (طلابه/متابعينه/المشتركين معاه)، ولي الأمر (ولا حد)
create or replace function public.custom_session_audience_ok(p_audience text[])
returns boolean language sql stable security definer set search_path = public as $$
  select case
    when public.is_admin() then true
    when public.my_role() = 'specialist' then p_audience <@ array['my_students', 'followers', 'subscribers']::text[]
    else coalesce(cardinality(p_audience), 0) = 0
  end;
$$;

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
  parent_id = auth.uid() or specialist_id = auth.uid() or public.is_admin() or public.is_caregiver(id)
);
create policy children_insert on public.children for insert with check (parent_id = auth.uid());
create policy children_update on public.children for update using (
  parent_id = auth.uid() or specialist_id = auth.uid() or public.is_admin()
);
create policy children_delete on public.children for delete using (parent_id = auth.uid() or public.is_admin());

-- session_results
create policy results_select on public.session_results for select using (public.can_view_child(child_id));
create policy results_insert on public.session_results for insert with check (public.owns_child(child_id));

-- child_goals: الأخصائي يضيف ويعدل، ولي الأمر يشوف ويضيف أهداف (غير معتمدة)
create policy goals_select on public.child_goals for select using (public.can_view_child(child_id));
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
create policy custom_sessions_select on public.custom_sessions for select using (
  is_public or created_by = auth.uid() or public.is_admin() or public.can_view_custom_session(created_by, audience)
);
create policy custom_sessions_insert on public.custom_sessions for insert with check (
  created_by = auth.uid() and (is_public = false or public.is_admin()) and public.custom_session_audience_ok(audience)
);
create policy custom_sessions_update on public.custom_sessions for update using (created_by = auth.uid() or public.is_admin())
  with check ((created_by = auth.uid() or public.is_admin()) and (is_public = false or public.is_admin()) and public.custom_session_audience_ok(audience));
create policy custom_sessions_delete on public.custom_sessions for delete using (created_by = auth.uid() or public.is_admin());

-- books: صاحب الكتاب والأدمن دايماً، والباقي لو منشور وهو من جمهوره
create policy books_select on public.books for select using (
  created_by = auth.uid() or public.is_admin()
  or (is_published and ('everyone' = any(audience) or public.can_view_custom_session(created_by, audience)))
);
create policy books_insert on public.books for insert with check (
  created_by = auth.uid() and public.custom_session_audience_ok(audience)
);
create policy books_update on public.books for update using (created_by = auth.uid() or public.is_admin())
  with check ((created_by = auth.uid() or public.is_admin()) and public.custom_session_audience_ok(audience));
create policy books_delete on public.books for delete using (created_by = auth.uid() or public.is_admin());

-- مكتبة المعرفة: الأدمن بس
create policy knowledge_docs_admin on public.knowledge_docs for all using (public.is_admin()) with check (public.is_admin());
create policy knowledge_chunks_admin on public.knowledge_chunks for all using (public.is_admin()) with check (public.is_admin());

-- الكريديت الإضافي: صاحبه بيشوفه بس، والأدمن هو اللي بيضيف ويمسح
create policy user_bonuses_select on public.user_bonuses for select using (user_id = auth.uid() or public.is_admin());
create policy user_bonuses_admin on public.user_bonuses for all using (public.is_admin()) with check (public.is_admin());

-- الزيارات والمشاكل: الأدمن بس يقرا ويعدّل (التسجيل نفسه من السيرفر بالـ service role)
create policy page_views_admin on public.page_views for select using (public.is_admin());
create policy issues_admin on public.issues for all using (public.is_admin()) with check (public.is_admin());
-- بانرات العروض: الأدمن بس يدير، والعميل بيقرا من my_promo_banners()
create policy promo_banners_admin on public.promo_banners for all using (public.is_admin()) with check (public.is_admin());

-- ركن البطل: ولي الأمر بيكتب لطفله بس، والأخصائي المتابع والأدمن بيقروا
create policy star_events_select on public.star_events for select using (public.can_view_child(child_id));
-- النجوم الموجبة بس (الصرف من redeem_reward)، ولي الأمر لطفله
create policy star_events_insert on public.star_events for insert with check (public.owns_child(child_id) and amount between 1 and 20 and source <> 'redeem');
create policy star_events_admin on public.star_events for all using (public.is_admin()) with check (public.is_admin());
create policy rewards_select on public.rewards for select using (true);
create policy rewards_admin on public.rewards for all using (public.is_admin()) with check (public.is_admin());
create policy child_rewards_select on public.child_rewards for select using (public.can_view_child(child_id));
create policy child_rewards_admin on public.child_rewards for all using (public.is_admin()) with check (public.is_admin());
create policy practice_select on public.practice_log for select using (public.can_view_child(child_id));
create policy practice_insert on public.practice_log for insert with check (public.owns_child(child_id));
create policy mission_select on public.mission_days for select using (public.can_view_child(child_id));
create policy mission_insert on public.mission_days for insert with check (public.owns_child(child_id));
create policy mission_update on public.mission_days for update using (public.owns_child(child_id)) with check (public.owns_child(child_id));
create policy voice_samples_select on public.voice_samples for select using (public.can_view_child(child_id));
create policy voice_samples_insert on public.voice_samples for insert with check (public.owns_child(child_id) and path like auth.uid()::text || '/' || child_id::text || '/%');
create policy voice_samples_delete on public.voice_samples for delete using (public.owns_child(child_id));
create policy call_msgs_select on public.child_call_messages for select using (public.can_view_child(child_id));
create policy call_msgs_insert on public.child_call_messages for insert with check (public.owns_child(child_id));
create policy call_msgs_delete on public.child_call_messages for delete using (public.owns_child(child_id));

-- ذاكرة سارة: العيلة والأخصائي يقروا، والعيلة بتكتب (من الـ API بعد المكالمة) وتمسح
create policy memories_select on public.child_memories for select using (public.can_view_child(child_id));
create policy memories_insert on public.child_memories for insert with check (public.owns_child(child_id));
create policy memories_delete on public.child_memories for delete using (public.owns_child(child_id));

-- العيلة: كل واحد بيشوف عضويته، وصاحب الطفل بيشوف عيلة طفله؛ الإضافة من accept_caregiver_invite بس
create policy caregivers_select on public.child_caregivers for select using (
  user_id = auth.uid() or exists (select 1 from public.children c where c.id = child_id and c.parent_id = auth.uid()) or public.is_admin()
);
create policy invites_select on public.caregiver_invites for select using (created_by = auth.uid() or public.is_admin());
create policy invites_delete on public.caregiver_invites for delete using (created_by = auth.uid());
-- التقرير الأسبوعي: العيلة والأخصائي يقروا، والعيلة بتحفظه (من الـ API)
create policy weekly_select on public.weekly_reports for select using (public.can_view_child(child_id));
create policy weekly_insert on public.weekly_reports for insert with check (public.owns_child(child_id));
create policy weekly_update on public.weekly_reports for update using (public.owns_child(child_id)) with check (public.owns_child(child_id));
-- فحص الأخصائي: الأخصائي المتابع بيكتب، والعيلة تشوف لو اتشارك
create policy spec_assess_select on public.specialist_assessments for select using (
  specialist_id = auth.uid() or public.is_admin() or (shared_with_parent and public.owns_child(child_id))
);
create policy spec_assess_insert on public.specialist_assessments for insert with check (
  specialist_id = auth.uid() and exists (select 1 from public.children c where c.id = child_id and c.specialist_id = auth.uid())
);
create policy spec_assess_update on public.specialist_assessments for update using (specialist_id = auth.uid());
create policy spec_assess_delete on public.specialist_assessments for delete using (specialist_id = auth.uid());

-- follows
create policy follows_select on public.follows for select using (
  follower_id = auth.uid() or specialist_id = auth.uid() or public.is_admin()
);
create policy follows_insert on public.follows for insert with check (
  follower_id = auth.uid() and public.is_specialist(specialist_id)
);
create policy follows_delete on public.follows for delete using (follower_id = auth.uid());

-- video_categories
create policy categories_select on public.video_categories for select using (true);
create policy categories_admin on public.video_categories for all using (public.is_admin()) with check (public.is_admin());

-- videos: عام للكل المسجلين، أو للمتابعين فقط حسب اختيار الأخصائي
create policy videos_select on public.videos for select using (
  public.is_admin() or specialist_id = auth.uid()
  or (not is_hidden and approval_status = 'approved' and auth.uid() is not null and (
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
create policy settings_select on public.platform_settings for select using (key <> 'ai_custom_instructions' or public.is_admin());
create policy settings_admin on public.platform_settings for all using (public.is_admin()) with check (public.is_admin());

-- ai_secrets: لا يوجد أي policy عن قصد ← لا يقرأه إلا السيرفر بالـ service role

-- child_plans: ولي الأمر والأخصائي المتابع
create policy plans_child_select on public.child_plans for select using (public.can_view_child(child_id));
create policy plans_child_insert on public.child_plans for insert with check (
  exists (select 1 from public.children c where c.id = child_id and (c.parent_id = auth.uid() or c.specialist_id = auth.uid()))
);
create policy plans_child_update on public.child_plans for update using (
  exists (select 1 from public.children c where c.id = child_id and (c.parent_id = auth.uid() or c.specialist_id = auth.uid()))
);

-- session_notes: الأخصائي صاحبها، وولي الأمر يشوفها لو اتشاركت
create policy notes_select on public.session_notes for select using (
  specialist_id = auth.uid() or public.is_admin()
  or (shared_with_parent and public.owns_child(child_id))
);
create policy notes_insert on public.session_notes for insert with check (
  specialist_id = auth.uid() and exists (select 1 from public.children c where c.id = child_id and c.specialist_id = auth.uid())
);
create policy notes_update on public.session_notes for update using (specialist_id = auth.uid());
create policy notes_delete on public.session_notes for delete using (specialist_id = auth.uid());

-- homework: ولي الأمر والأخصائي
create policy homework_select on public.homework for select using (public.can_view_child(child_id));
create policy homework_insert on public.homework for insert with check (
  exists (select 1 from public.children c where c.id = child_id and (c.parent_id = auth.uid() or c.specialist_id = auth.uid()))
);
create policy homework_update on public.homework for update using (
  public.owns_child(child_id) or exists (select 1 from public.children c where c.id = child_id and c.specialist_id = auth.uid())
);
create policy homework_delete on public.homework for delete using (
  exists (select 1 from public.children c where c.id = child_id and (c.parent_id = auth.uid() or c.specialist_id = auth.uid()))
);

-- availability: عامة للقراءة (عشان أي حد يشوف المواعيد)، والأخصائي يدير مواعيده
create policy availability_select on public.specialist_availability for select using (true);
create policy availability_write on public.specialist_availability for all
  using (specialist_id = auth.uid() or public.is_admin())
  with check ((specialist_id = auth.uid() and public.my_role() = 'specialist') or public.is_admin());

-- bookings
create policy bookings_select on public.bookings for select using (parent_id = auth.uid() or specialist_id = auth.uid() or public.is_admin());
create policy bookings_insert on public.bookings for insert with check (
  parent_id = auth.uid() and public.is_specialist(specialist_id)
);
create policy bookings_update on public.bookings for update using (parent_id = auth.uid() or specialist_id = auth.uid() or public.is_admin());

-- messages
create policy messages_select on public.messages for select using (sender_id = auth.uid() or recipient_id = auth.uid() or public.is_admin());
create policy messages_insert on public.messages for insert with check (sender_id = auth.uid() and public.can_message(recipient_id));

-- reviews: عامة للقراءة
create policy reviews_select on public.specialist_reviews for select using (not is_hidden or parent_id = auth.uid() or specialist_id = auth.uid() or public.is_admin());
create policy reviews_insert on public.specialist_reviews for insert with check (parent_id = auth.uid());
create policy reviews_update on public.specialist_reviews for update using (parent_id = auth.uid() or specialist_id = auth.uid() or public.is_admin());
create policy reviews_delete on public.specialist_reviews for delete using (parent_id = auth.uid() or public.is_admin());

-- courses
create policy courses_select on public.courses for select using ((is_published and not is_hidden) or specialist_id = auth.uid() or public.is_admin());
create policy courses_insert on public.courses for insert with check (public.my_role() = 'specialist' or public.is_admin());
create policy courses_update on public.courses for update using (specialist_id = auth.uid() or public.is_admin());
create policy courses_delete on public.courses for delete using (specialist_id = auth.uid() or public.is_admin());

create policy lessons_select on public.course_lessons for select using (
  exists (select 1 from public.courses c where c.id = course_id and (c.specialist_id = auth.uid() or public.is_admin()))
  or (is_free_preview and exists (select 1 from public.courses c where c.id = course_id and c.is_published and not c.is_hidden))
  or exists (select 1 from public.course_enrollments e where e.course_id = course_lessons.course_id and e.user_id = auth.uid() and e.status = 'active')
);
create policy lessons_write on public.course_lessons for all
  using (exists (select 1 from public.courses c where c.id = course_id and (c.specialist_id = auth.uid() or public.is_admin())))
  with check (exists (select 1 from public.courses c where c.id = course_id and (c.specialist_id = auth.uid() or public.is_admin())));

create policy enrollments_select on public.course_enrollments for select using (
  user_id = auth.uid() or public.is_admin() or exists (select 1 from public.courses c where c.id = course_id and c.specialist_id = auth.uid())
);
create policy enrollments_insert on public.course_enrollments for insert with check (user_id = auth.uid());
create policy enrollments_update on public.course_enrollments for update using (
  user_id = auth.uid() or public.is_admin() or exists (select 1 from public.courses c where c.id = course_id and c.specialist_id = auth.uid())
);

-- coupons: الأدمن يدير، والمستخدم يشوف الكوبونات اللي باسمه بس (مكافآت الإحالة)
create policy coupons_admin on public.coupons for all using (public.is_admin()) with check (public.is_admin());
create policy coupons_mine on public.coupons for select using (only_user_id = auth.uid());
create policy redemptions_select on public.coupon_redemptions for select using (user_id = auth.uid() or public.is_admin());
create policy audit_admin on public.admin_audit for select using (public.is_admin());
create policy broadcasts_admin on public.broadcasts for select using (public.is_admin());

-- message_log: الأدمن يشوفه بس، والكتابة من السيرفر (service role)
create policy message_log_admin on public.message_log for select using (public.is_admin());

-- usage_logs
create policy usage_select on public.usage_logs for select using (user_id = auth.uid() or public.is_admin());
create policy usage_insert on public.usage_logs for insert with check (user_id = auth.uid());

-- صلاحيات تنفيذ الدوال
revoke execute on function public.admin_payouts() from public, anon;
revoke execute on function public.admin_mark_paid(uuid) from public, anon;
grant execute on function public.admin_payouts() to authenticated;
grant execute on function public.admin_mark_paid(uuid) to authenticated;
revoke execute on function public.coupon_discount(text, text, uuid, numeric) from public, anon, authenticated;
revoke execute on function public.redeem_coupon(text, text, uuid, numeric) from public, anon, authenticated;
revoke execute on function public.release_coupon(text, uuid) from public, anon, authenticated;
revoke execute on function public.reward_referrer(uuid) from public, anon, authenticated;
revoke execute on function public.audit_admin_change() from public, anon, authenticated;
revoke execute on function public.preview_coupon(text, text, numeric) from public, anon;
grant execute on function public.preview_coupon(text, text, numeric) to authenticated;
revoke execute on function public.admin_broadcast(text, text, text, text, text) from public, anon;
grant execute on function public.admin_broadcast(text, text, text, text, text) to authenticated;
revoke execute on function public.admin_analytics(int) from public, anon;
grant execute on function public.admin_analytics(int) to authenticated;
revoke execute on function public.admin_stats() from public, anon;
revoke execute on function public.admin_list_users() from public, anon;
revoke execute on function public.admin_traffic(int) from public, anon;
revoke execute on function public.admin_funnel(int) from public, anon;
revoke execute on function public.admin_user_journey(uuid) from public, anon;
grant execute on function public.admin_traffic(int) to authenticated;
revoke execute on function public.my_promo_banners() from public, anon;
grant execute on function public.my_promo_banners() to authenticated;
revoke execute on function public.redeem_reward(uuid, text) from public, anon;
grant execute on function public.redeem_reward(uuid, text) to authenticated;
revoke execute on function public.equip_reward(uuid, text) from public, anon;
grant execute on function public.equip_reward(uuid, text) to authenticated;
revoke execute on function public.create_caregiver_invite(uuid, text) from public, anon;
grant execute on function public.create_caregiver_invite(uuid, text) to authenticated;
revoke execute on function public.accept_caregiver_invite(text) from public, anon;
grant execute on function public.accept_caregiver_invite(text) to authenticated;
revoke execute on function public.child_family(uuid) from public, anon;
grant execute on function public.child_family(uuid) to authenticated;
revoke execute on function public.remove_caregiver(uuid, uuid) from public, anon;
grant execute on function public.remove_caregiver(uuid, uuid) to authenticated;
revoke execute on function public.practice_nudge() from public, anon;
grant execute on function public.practice_nudge() to authenticated;
revoke execute on function public.child_stars(uuid) from public, anon;
grant execute on function public.child_stars(uuid) to authenticated;
grant execute on function public.admin_funnel(int) to authenticated;
grant execute on function public.admin_user_journey(uuid) to authenticated;
grant execute on function public.admin_stats() to authenticated;
grant execute on function public.admin_list_users() to authenticated;
grant execute on function public.list_specialists() to anon, authenticated;
grant execute on function public.check_promo_code(text) to anon, authenticated;

-- الشات اللحظي: إضافة جدول الرسائل لـ Supabase Realtime
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'messages') then
    execute 'alter publication supabase_realtime add table public.messages';
  end if;
end $$;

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

-- ملفات مكتبة المعرفة (خاصة: الأدمن بس يرفع ويقرا ويمسح)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('knowledge', 'knowledge', false, 52428800, array[
  'application/pdf', 'text/plain', 'text/markdown',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
drop policy if exists "knowledge_admin_read" on storage.objects;
drop policy if exists "knowledge_admin_write" on storage.objects;
drop policy if exists "knowledge_admin_delete" on storage.objects;
create policy "knowledge_admin_read" on storage.objects for select using (bucket_id = 'knowledge' and public.is_admin());
create policy "knowledge_admin_write" on storage.objects for insert with check (bucket_id = 'knowledge' and public.is_admin());
create policy "knowledge_admin_delete" on storage.objects for delete using (bucket_id = 'knowledge' and public.is_admin());

-- صوتي قبل وبعد: باكت خاص. المسار: {ولي الأمر}/{الطفل}/{ملف}. ولي الأمر بيرفع ويمسح، والأخصائي المتابع بيسمع
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('voice-journal', 'voice-journal', false, 5242880, array['audio/wav', 'audio/x-wav', 'audio/webm', 'audio/mpeg', 'audio/mp4', 'audio/ogg'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
drop policy if exists "voice_journal_read" on storage.objects;
drop policy if exists "voice_journal_write" on storage.objects;
drop policy if exists "voice_journal_delete" on storage.objects;
create policy "voice_journal_read" on storage.objects for select using (
  bucket_id = 'voice-journal' and (
    (storage.foldername(name))[1] = auth.uid()::text
    or public.can_view_child(nullif((storage.foldername(name))[2], '')::uuid)
  )
);
create policy "voice_journal_write" on storage.objects for insert with check (
  bucket_id = 'voice-journal' and (storage.foldername(name))[1] = auth.uid()::text
  and public.owns_child(nullif((storage.foldername(name))[2], '')::uuid)
);
create policy "voice_journal_delete" on storage.objects for delete using (bucket_id = 'voice-journal' and (storage.foldername(name))[1] = auth.uid()::text);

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
  ('commission_percent', '15'),
  ('referral_reward_percent', '50'),
  ('videos_require_approval', 'false'),
  -- المكالمة اللحظية: auto = Gemini Live لو في مفتاح Gemini، وإلا OpenAI Realtime
  ('realtime_provider', '"auto"'),
  ('realtime_model_gemini', '"gemini-4-live"'),
  ('realtime_model_openai', '"gpt-realtime"'),
  ('realtime_voice_gemini', '"Kore"'),
  ('realtime_voice_openai', '"marin"'),
  ('realtime_max_minutes', '10'),
  ('manual_payment_enabled', 'true')
on conflict (key) do nothing;
-- الموديل القديم للمكالمة اتقفل من Google: لو لسه هو المتسجل نبدله بالجديد (إعداد الأدمن المختلف بيفضل زي ما هو)
update public.platform_settings set value = '"gemini-4-live"', updated_at = now()
  where key = 'realtime_model_gemini' and value = '"gemini-live-2.5-flash-preview"';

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
  ('specialist_chat', 'parent', 'الشات مع الأخصائي', 'رسائل مباشرة مع أخصائي طفلك', '💬', false, null, 15),
  ('ai_books', 'parent', 'كتب مصورة بالذكاء الاصطناعي', 'اعمل كتاب قصة مصور لطفلك عن الحرف أو المهارة اللي محتاجها', '📚', true, 'كتاب شهرياً', 16),
  -- الأخصائي
  ('spec_children', 'specialist', 'إدارة حالات الأطفال', 'متابعة الأطفال المرتبطين بكودك وكتابة الملاحظات', '🗂️', false, 'حالة', 1),
  ('spec_goals', 'specialist', 'الأهداف العلاجية', 'إضافة واعتماد أهداف علاجية لكل طفل', '🎯', false, null, 2),
  ('spec_video_upload', 'specialist', 'رفع الفيديوهات', 'رفع فيديوهات تمارين تظهر لمتابعيك أو للجميع', '🎥', false, 'فيديو شهرياً', 3),
  ('spec_posts', 'specialist', 'نشر النصائح', 'نشر نصائح وتوجيهات تظهر في صفحة المتابعين', '📝', false, null, 4),
  ('spec_reports', 'specialist', 'تقارير PDF للطباعة', 'تقرير سريري جاهز للطباعة لكل طفل', '🖨️', false, null, 5),
  ('spec_ai_assistant', 'specialist', 'المساعد السريري الذكي', 'ملخص AI لتقدم الطفل واقتراح الخطة القادمة', '🧠', true, 'تحليل شهرياً', 6),
  ('spec_featured', 'specialist', 'الظهور المميز في الدليل', 'ظهور اسمك في أول دليل الأخصائيين بعلامة مميزة', '⭐', false, null, 7),
  ('spec_bookings', 'specialist', 'الحجز الأونلاين والجلسات المرئية', 'أولياء الأمور يحجزوا مواعيدك والجلسة بالفيديو جوه المنصة', '📅', false, null, 8),
  ('spec_courses', 'specialist', 'بيع الكورسات', 'اعمل كورسات مدفوعة من فيديوهاتك وبيعها على المنصة', '🎓', false, 'كورس', 9),
  ('spec_chat', 'specialist', 'الشات مع أولياء الأمور', 'رسائل مباشرة مع أولياء أمور الأطفال اللي بتتابعهم', '💬', false, null, 10),
  ('spec_books', 'specialist', 'كتب مصورة بالذكاء الاصطناعي', 'اعمل كتب قصص مصورة وانشرها لطلابك أو متابعينك', '📚', true, 'كتاب شهرياً', 12),
  ('spec_session_builder', 'specialist', 'بناء جلسات بالذكاء الاصطناعي', 'شات مع مساعد AI يبني جلسة كاملة وتنشرها لطلابك أو متابعينك أو المشتركين معاك', '🪄', true, 'جلسة شهرياً', 11)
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
  ('spec-clinic', 'spec_featured', true, null),
  ('spec-free', 'spec_bookings', true, null),
  ('spec-free', 'spec_courses', false, null),
  ('spec-free', 'spec_chat', true, null),
  ('spec-pro', 'spec_bookings', true, null),
  ('spec-pro', 'spec_courses', true, 3),
  ('spec-pro', 'spec_chat', true, null),
  ('spec-clinic', 'spec_bookings', true, null),
  ('spec-clinic', 'spec_courses', true, null),
  ('spec-clinic', 'spec_chat', true, null),
  ('parent-free', 'specialist_chat', true, null),
  ('parent-plus', 'specialist_chat', true, null),
  ('parent-family', 'specialist_chat', true, null),
  ('spec-free', 'spec_session_builder', true, 2),
  ('spec-pro', 'spec_session_builder', true, 20),
  ('spec-clinic', 'spec_session_builder', true, null),
  ('parent-free', 'ai_books', false, null),
  ('parent-plus', 'ai_books', true, 3),
  ('parent-family', 'ai_books', true, 10),
  ('spec-free', 'spec_books', true, 1),
  ('spec-pro', 'spec_books', true, 10),
  ('spec-clinic', 'spec_books', true, null)
on conflict (plan_id, feature_key) do nothing;

-- تقليل مميزات الباقات المجانية (بيتنفذ مرة واحدة بس، عشان أي تعديل يعمله الأدمن بعد كده من صفحة الباقات يفضل زي ما هو)
do $$
begin
  if not exists (select 1 from public.platform_settings where key = 'migr_free_limits_v2') then
    update public.plan_features set limit_value = 2 where plan_id = 'parent-free' and feature_key = 'interactive_sessions';
    update public.plan_features set limit_value = 2 where plan_id = 'parent-free' and feature_key = 'ai_consultation';
    update public.plan_features set included = false, limit_value = null where plan_id = 'parent-free' and feature_key = 'specialist_chat';
    update public.plan_features set limit_value = 3 where plan_id = 'spec-free' and feature_key = 'spec_children';
    update public.plan_features set limit_value = 1 where plan_id = 'spec-free' and feature_key = 'spec_video_upload';
    update public.plan_features set limit_value = 1 where plan_id = 'spec-free' and feature_key = 'spec_session_builder';
    update public.plan_features set included = false, limit_value = null where plan_id = 'spec-free' and feature_key = 'spec_books';
    insert into public.platform_settings (key, value) values ('migr_free_limits_v2', 'true');
  end if;
end $$;

-- الدفع اليدوي: أرقام التحويل وواتساب استلام الإيصالات (الأدمن بيعدّلهم من صفحة الباقات)
insert into public.platform_settings (key, value) values
  ('manual_pay_numbers', '[]'),
  ('admin_whatsapp', '""')
on conflict (key) do nothing;

-- =========================================================================
-- 10) تعيين حساب الأدمن
-- بعد ما تسجل حسابك العادي من صفحة /register، شغّل السطر ده (غيّر الإيميل لإيميلك):
--
--   update public.profiles set role = 'admin' where email = 'your-email@example.com';
--
-- =========================================================================

-- خلّي الـ API يشوف الجداول والدوال الجديدة فوراً
notify pgrst, 'reload schema';
