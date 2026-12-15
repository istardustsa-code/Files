-- ============================================================================
-- Migration 007: Parent Portal (بوابة ولي الأمر) & Teacher "طالباتي"
-- Privacy-first, teacher-controlled, permanent student link codes,
-- password-secured parent auth (no phone/email/SMS), 1-on-1 chat & works.
-- Non-destructive & idempotent.
-- ============================================================================

create extension if not exists "pgcrypto";

-- 1. Per-teacher toggle on profiles (pausing never deletes students or chats)
alter table public.profiles
  add column if not exists parent_portal_enabled boolean not null default true;

-- 2. Students managed by each teacher ("طالباتي")
create table if not exists public.students (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references public.profiles(id) on delete cascade,
  full_name text not null,
  grade text not null,
  classroom text not null default '',
  link_code text not null unique,
  notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_students_teacher_created
  on public.students (teacher_id, created_at desc);

create index if not exists idx_students_upper_link_code
  on public.students (upper(link_code));

-- 3. Parent Accounts (No email, no phone, no SMS — unique access code + bcrypt password)
--    Locked down completely from direct client reads/writes via RLS.
create table if not exists public.parent_accounts (
  id uuid primary key default gen_random_uuid(),
  access_code text not null unique,
  full_name text not null,
  password_hash text not null,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  last_login_at timestamptz
);

create index if not exists idx_parent_accounts_upper_code
  on public.parent_accounts (upper(access_code));

-- 4. Parent Sessions (SHA-256 hashed opaque tokens, never raw tokens stored in DB)
create table if not exists public.parent_sessions (
  id uuid primary key default gen_random_uuid(),
  parent_id uuid not null references public.parent_accounts(id) on delete cascade,
  token_hash text not null unique,
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '30 days'),
  revoked_at timestamptz
);

create index if not exists idx_parent_sessions_token_hash
  on public.parent_sessions (token_hash);

-- 5. Parent <-> Student Links (supports multiple parents per student & multiple daughters per parent)
create table if not exists public.parent_student_links (
  id uuid primary key default gen_random_uuid(),
  parent_id uuid not null references public.parent_accounts(id) on delete cascade,
  student_id uuid not null references public.students(id) on delete cascade,
  teacher_id uuid not null references public.profiles(id) on delete cascade,
  relation text not null check (relation in ('الأم', 'الأب', 'أخرى')),
  created_at timestamptz not null default now(),
  unique (parent_id, student_id)
);

create index if not exists idx_parent_student_links_student
  on public.parent_student_links (student_id);

create index if not exists idx_parent_student_links_teacher
  on public.parent_student_links (teacher_id);

create index if not exists idx_parent_student_links_parent
  on public.parent_student_links (parent_id);

-- 6. Student Works & Achievements shared by teacher
create table if not exists public.student_portfolio_items (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.students(id) on delete cascade,
  teacher_id uuid not null references public.profiles(id) on delete cascade,
  title text not null,
  description text not null default '',
  category text not null default 'عمل مميز'
    check (category in ('عمل مميز', 'إنجاز', 'شهادة شكر', 'مشاركة صفية', 'ملاحظة تربوية')),
  item_date date not null default current_date,
  attachments jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_student_portfolio_items_student
  on public.student_portfolio_items (student_id, item_date desc, created_at desc);

create index if not exists idx_student_portfolio_items_teacher
  on public.student_portfolio_items (teacher_id);

-- 7. Private 1-on-1 Conversations per (teacher, student, parent)
create table if not exists public.parent_conversations (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references public.profiles(id) on delete cascade,
  student_id uuid not null references public.students(id) on delete cascade,
  parent_id uuid not null references public.parent_accounts(id) on delete cascade,
  last_message_at timestamptz not null default now(),
  last_message_preview text not null default '',
  created_at timestamptz not null default now(),
  unique (teacher_id, student_id, parent_id)
);

create index if not exists idx_parent_conversations_teacher
  on public.parent_conversations (teacher_id, last_message_at desc);

create index if not exists idx_parent_conversations_parent
  on public.parent_conversations (parent_id, last_message_at desc);

-- 8. Private Messages with Read Receipts & Attachments
create table if not exists public.parent_messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.parent_conversations(id) on delete cascade,
  sender_type text not null check (sender_type in ('teacher', 'parent')),
  sender_name text not null,
  body text not null default '',
  attachments jsonb not null default '[]'::jsonb,
  is_read_by_teacher boolean not null default false,
  read_by_teacher_at timestamptz,
  is_read_by_parent boolean not null default false,
  read_by_parent_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists idx_parent_messages_conversation
  on public.parent_messages (conversation_id, created_at asc);

-- 9. Parent Notifications (new work, message, note)
create table if not exists public.parent_notifications (
  id uuid primary key default gen_random_uuid(),
  parent_id uuid not null references public.parent_accounts(id) on delete cascade,
  student_id uuid references public.students(id) on delete cascade,
  teacher_id uuid references public.profiles(id) on delete cascade,
  kind text not null default 'message' check (kind in ('work', 'message', 'note', 'system')),
  title text not null,
  message text not null,
  is_read boolean not null default false,
  read_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists idx_parent_notifications_parent
  on public.parent_notifications (parent_id, created_at desc);

-- 10. Single-use Upload Tickets for Parent Chat Attachments
create table if not exists public.parent_pending_uploads (
  id uuid primary key default gen_random_uuid(),
  parent_id uuid not null references public.parent_accounts(id) on delete cascade,
  conversation_id uuid not null references public.parent_conversations(id) on delete cascade,
  storage_path text not null unique,
  expires_at timestamptz not null default (now() + interval '10 minutes'),
  consumed_at timestamptz,
  created_at timestamptz not null default now()
);

-- ============================================================================
-- Helper Functions
-- ============================================================================

create or replace function public.normalize_arabic_text(p_text text)
returns text
language sql
immutable
as $$
  select trim(
    regexp_replace(
      translate(
        regexp_replace(lower(trim(coalesce(p_text, ''))), E'[\u064B-\u065F\u0670\u0640]', '', 'g'),
        'أإآةى',
        'اااهي'
      ),
      '\s+',
      ' ',
      'g'
    )
  );
$$;

create or replace function public.generate_unique_student_link_code()
returns text
language plpgsql
security definer
set search_path = public
set row_security = off
as $$
declare
  v_candidate text;
begin
  loop
    v_candidate := 'STD-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6));
    exit when not exists (
      select 1 from public.students where upper(link_code) = v_candidate
    );
  end loop;
  return v_candidate;
end;
$$;

create or replace function public.generate_unique_parent_access_code()
returns text
language plpgsql
security definer
set search_path = public
set row_security = off
as $$
declare
  v_candidate text;
begin
  loop
    v_candidate := 'PAR-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6));
    exit when not exists (
      select 1 from public.parent_accounts where upper(access_code) = v_candidate
    );
  end loop;
  return v_candidate;
end;
$$;

create or replace function public.enforce_student_defaults()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    if new.link_code is null or trim(new.link_code) = '' then
      new.link_code := public.generate_unique_student_link_code();
    else
      new.link_code := upper(trim(new.link_code));
    end if;
    new.updated_at := now();
  elsif tg_op = 'UPDATE' then
    -- Link code is permanent & immutable
    new.link_code := old.link_code;
    new.teacher_id := old.teacher_id;
    new.updated_at := now();
  end if;
  return new;
end;
$$;

drop trigger if exists trg_students_defaults on public.students;
create trigger trg_students_defaults
  before insert or update on public.students
  for each row execute function public.enforce_student_defaults();

create or replace function public.resolve_parent_session(p_session_token text)
returns uuid
language plpgsql
security definer
set search_path = public, extensions
set row_security = off
as $$
declare
  v_hash text;
  v_session public.parent_sessions;
  v_parent public.parent_accounts;
begin
  if p_session_token is null or length(trim(p_session_token)) < 16 then
    return null;
  end if;

  v_hash := encode(digest(trim(p_session_token), 'sha256'), 'hex');

  select * into v_session
  from public.parent_sessions
  where token_hash = v_hash
    and revoked_at is null
    and expires_at > now()
  limit 1;

  if v_session.id is null then
    return null;
  end if;

  select * into v_parent
  from public.parent_accounts
  where id = v_session.parent_id
    and is_active = true;

  if v_parent.id is null then
    return null;
  end if;

  update public.parent_sessions
  set last_seen_at = now()
  where id = v_session.id;

  return v_parent.id;
end;
$$;

create or replace function public.can_anon_read_parent_portal_file(p_storage_path text)
returns boolean
language sql
stable
security definer
set search_path = public
set row_security = off
as $$
  select
    p_storage_path is not null
    and p_storage_path not like '%..%'
    and (
      exists (
        select 1
        from public.student_portfolio_items spi
        join public.profiles t on t.id = spi.teacher_id
        join public.parent_student_links psl on psl.student_id = spi.student_id
        join public.parent_sessions ps on ps.parent_id = psl.parent_id
        where t.is_active = true
          and t.parent_portal_enabled = true
          and ps.revoked_at is null
          and ps.expires_at > now()
          and exists (
            select 1
            from jsonb_array_elements(coalesce(spi.attachments, '[]'::jsonb)) elem
            where elem ->> 'path' = p_storage_path
          )
      )
      or exists (
        select 1
        from public.parent_messages pm
        join public.parent_conversations pc on pc.id = pm.conversation_id
        join public.profiles t on t.id = pc.teacher_id
        join public.parent_sessions ps on ps.parent_id = pc.parent_id
        where t.is_active = true
          and t.parent_portal_enabled = true
          and ps.revoked_at is null
          and ps.expires_at > now()
          and exists (
            select 1
            from jsonb_array_elements(coalesce(pm.attachments, '[]'::jsonb)) elem
            where elem ->> 'path' = p_storage_path
          )
      )
    );
$$;

-- ============================================================================
-- Enable Strict Row Level Security (Teacher sees ONLY own students & chats)
-- ============================================================================
alter table public.students enable row level security;
alter table public.parent_accounts enable row level security;
alter table public.parent_sessions enable row level security;
alter table public.parent_student_links enable row level security;
alter table public.student_portfolio_items enable row level security;
alter table public.parent_conversations enable row level security;
alter table public.parent_messages enable row level security;
alter table public.parent_notifications enable row level security;
alter table public.parent_pending_uploads enable row level security;

-- Students: STRICTLY owning teacher only
drop policy if exists "students_owner_only" on public.students;
create policy "students_owner_only"
  on public.students for all
  using (teacher_id = auth.uid())
  with check (teacher_id = auth.uid());

-- Parent-student links: owning teacher can read/unlink their own students
drop policy if exists "parent_links_teacher_select" on public.parent_student_links;
create policy "parent_links_teacher_select"
  on public.parent_student_links for select
  using (teacher_id = auth.uid());

drop policy if exists "parent_links_teacher_delete" on public.parent_student_links;
create policy "parent_links_teacher_delete"
  on public.parent_student_links for delete
  using (teacher_id = auth.uid());

-- Student works: STRICTLY owning teacher only
drop policy if exists "student_works_teacher_only" on public.student_portfolio_items;
create policy "student_works_teacher_only"
  on public.student_portfolio_items for all
  using (teacher_id = auth.uid())
  with check (teacher_id = auth.uid());

-- Conversations: STRICTLY owning teacher only
drop policy if exists "parent_conversations_teacher_only" on public.parent_conversations;
create policy "parent_conversations_teacher_only"
  on public.parent_conversations for all
  using (teacher_id = auth.uid())
  with check (teacher_id = auth.uid());

-- Messages: STRICTLY owning teacher of conversation
drop policy if exists "parent_messages_teacher_only" on public.parent_messages;
create policy "parent_messages_teacher_only"
  on public.parent_messages for all
  using (
    exists (
      select 1 from public.parent_conversations pc
      where pc.id = conversation_id
        and pc.teacher_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1 from public.parent_conversations pc
      where pc.id = conversation_id
        and pc.teacher_id = auth.uid()
    )
  );

-- Parent notifications: teacher can view/insert for their own students if needed
drop policy if exists "parent_notifications_teacher_only" on public.parent_notifications;
create policy "parent_notifications_teacher_only"
  on public.parent_notifications for select
  using (teacher_id = auth.uid());

-- ============================================================================
-- Dedicated Private Storage Bucket: `parent-portal-files` (25 MB)
-- Completely isolated from teacher's `portfolio-files` bucket.
-- ============================================================================
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'parent-portal-files',
  'parent-portal-files',
  false,
  26214400,
  array[
    'application/pdf',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.ms-powerpoint',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    'application/vnd.ms-excel',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'text/csv',
    'image/png',
    'image/jpeg',
    'image/webp',
    'image/gif'
  ]
)
on conflict (id) do update
set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "storage_parent_portal_select" on storage.objects;
create policy "storage_parent_portal_select"
  on storage.objects for select
  using (
    bucket_id = 'parent-portal-files'
    and name not like '%..%'
    and array_length(storage.foldername(name), 1) >= 2
    and (
      (storage.foldername(name))[1] = auth.uid()::text
      or (
        auth.role() = 'anon'
        and public.can_anon_read_parent_portal_file(name)
      )
    )
  );

drop policy if exists "storage_parent_portal_insert" on storage.objects;
create policy "storage_parent_portal_insert"
  on storage.objects for insert
  with check (
    bucket_id = 'parent-portal-files'
    and name not like '%..%'
    and array_length(storage.foldername(name), 1) >= 2
    and (
      (storage.foldername(name))[1] = auth.uid()::text
      or (
        auth.role() = 'anon'
        and exists (
          select 1 from public.parent_pending_uploads ppu
          where ppu.storage_path = name
            and ppu.consumed_at is null
            and ppu.expires_at > now()
        )
      )
    )
  );

drop policy if exists "storage_parent_portal_delete" on storage.objects;
create policy "storage_parent_portal_delete"
  on storage.objects for delete
  using (
    bucket_id = 'parent-portal-files'
    and name not like '%..%'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

-- ============================================================================
-- Helper to Build Full Parent Portal Snapshot Payload
-- ============================================================================
create or replace function public.build_parent_portal_payload(
  p_parent_id uuid,
  p_session_token text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
set row_security = off
as $$
declare
  v_parent public.parent_accounts;
  v_students jsonb := '[]'::jsonb;
  v_notifications jsonb := '[]'::jsonb;
  v_unread_notifs integer := 0;
begin
  select * into v_parent
  from public.parent_accounts
  where id = p_parent_id;

  if v_parent.id is null then
    raise exception 'لم يتم العثور على حساب ولي الأمر.';
  end if;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'studentId', s.id,
        'studentName', s.full_name,
        'grade', s.grade,
        'classroom', s.classroom,
        'linkCode', s.link_code,
        'notes', s.notes,
        'relation', psl.relation,
        'teacherId', t.id,
        'teacherName', t.full_name,
        'teacherJobTitle', t.job_title,
        'teacherSpecialty', coalesce(t.specialty, ''),
        'schoolName', coalesce(sch.name, ''),
        'portalEnabled', coalesce(t.parent_portal_enabled, true),
        'portalPaused', not (coalesce(t.parent_portal_enabled, true) and coalesce(t.is_active, true)),
        'conversationId', pc.id,
        'unreadMessagesCount', coalesce((
          select count(*)::integer
          from public.parent_messages pm
          where pm.conversation_id = pc.id
            and pm.sender_type = 'teacher'
            and pm.is_read_by_parent = false
        ), 0),
        'works', case
          when coalesce(t.parent_portal_enabled, true) and coalesce(t.is_active, true) then coalesce((
            select jsonb_agg(
              jsonb_build_object(
                'id', w.id,
                'studentId', w.student_id,
                'teacherId', w.teacher_id,
                'title', w.title,
                'description', w.description,
                'category', w.category,
                'itemDate', w.item_date,
                'attachments', coalesce(w.attachments, '[]'::jsonb),
                'createdAt', w.created_at
              )
              order by w.item_date desc, w.created_at desc
            )
            from public.student_portfolio_items w
            where w.student_id = s.id
          ), '[]'::jsonb)
          else '[]'::jsonb
        end,
        'messages', case
          when coalesce(t.parent_portal_enabled, true) and coalesce(t.is_active, true) and pc.id is not null then coalesce((
            select jsonb_agg(
              jsonb_build_object(
                'id', m.id,
                'conversationId', m.conversation_id,
                'senderType', m.sender_type,
                'senderName', m.sender_name,
                'body', m.body,
                'attachments', coalesce(m.attachments, '[]'::jsonb),
                'isReadByTeacher', m.is_read_by_teacher,
                'readByTeacherAt', m.read_by_teacher_at,
                'isReadByParent', m.is_read_by_parent,
                'readByParentAt', m.read_by_parent_at,
                'createdAt', m.created_at
              )
              order by m.created_at asc
            )
            from public.parent_messages m
            where m.conversation_id = pc.id
          ), '[]'::jsonb)
          else '[]'::jsonb
        end
      )
      order by psl.created_at asc
    ),
    '[]'::jsonb
  )
  into v_students
  from public.parent_student_links psl
  join public.students s on s.id = psl.student_id
  join public.profiles t on t.id = s.teacher_id
  left join public.schools sch on sch.id = t.school_id
  left join public.parent_conversations pc
    on pc.teacher_id = s.teacher_id
   and pc.student_id = s.id
   and pc.parent_id = v_parent.id
  where psl.parent_id = v_parent.id;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', n.id,
        'parentId', n.parent_id,
        'studentId', n.student_id,
        'teacherId', n.teacher_id,
        'kind', n.kind,
        'title', n.title,
        'message', n.message,
        'isRead', n.is_read,
        'readAt', n.read_at,
        'createdAt', n.created_at
      )
      order by n.created_at desc
    ),
    '[]'::jsonb
  )
  into v_notifications
  from (
    select pn.*
    from public.parent_notifications pn
    where pn.parent_id = v_parent.id
    order by pn.created_at desc
    limit 60
  ) n;

  select count(*)::integer into v_unread_notifs
  from public.parent_notifications
  where parent_id = v_parent.id
    and is_read = false;

  return jsonb_build_object(
    'sessionToken', p_session_token,
    'parent', jsonb_build_object(
      'id', v_parent.id,
      'accessCode', v_parent.access_code,
      'fullName', v_parent.full_name,
      'createdAt', v_parent.created_at
    ),
    'students', v_students,
    'notifications', v_notifications,
    'unreadNotificationsCount', v_unread_notifs
  );
end;
$$;

-- ============================================================================
-- Parent Authentication, Linking & Recovery RPCs (anon & authenticated allowed)
-- No email, no phone, no SMS. Password verified with pgcrypto bcrypt.
-- ============================================================================

create or replace function public.register_parent_account(
  p_student_name text,
  p_parent_name text,
  p_relation text,
  p_link_code text,
  p_password text
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
set row_security = off
as $$
declare
  v_clean_code text := upper(trim(coalesce(p_link_code, '')));
  v_parent_name text := trim(coalesce(p_parent_name, ''));
  v_student_name text := trim(coalesce(p_student_name, ''));
  v_relation text := trim(coalesce(p_relation, ''));
  v_student public.students;
  v_teacher public.profiles;
  v_access_code text;
  v_parent_id uuid;
  v_conversation_id uuid;
  v_raw_token text;
begin
  if v_student_name = '' or v_parent_name = '' or v_clean_code = '' then
    raise exception 'يرجى تعبئة اسم الطالبة، واسم ولي الأمر، ورمز الربط الخاص بالطالبة.';
  end if;

  if v_relation not in ('الأم', 'الأب', 'أخرى') then
    raise exception 'يرجى اختيار صلة القرابة (الأم، الأب، أخرى).';
  end if;

  if coalesce(length(p_password), 0) < 6 then
    raise exception 'كلمة المرور يجب أن تكون 6 أحرف أو أرقام على الأقل لحماية الحساب.';
  end if;

  select * into v_student
  from public.students
  where upper(trim(link_code)) = v_clean_code
  limit 1;

  if v_student.id is null then
    raise exception 'رمز الربط الخاص بالطالبة غير صحيح. يرجى التأكد من الرمز المرسل من المعلمة.';
  end if;

  if public.normalize_arabic_text(v_student.full_name) <> public.normalize_arabic_text(v_student_name) then
    raise exception 'اسم الطالبة المدخل لا يطابق الاسم المسجل لهذا الرمز.';
  end if;

  select * into v_teacher
  from public.profiles
  where id = v_student.teacher_id;

  if v_teacher.id is null or v_teacher.is_active is false then
    raise exception 'حساب المعلمة غير متاح حالياً.';
  end if;

  if coalesce(v_teacher.parent_portal_enabled, true) = false then
    raise exception 'بوابة ولي الأمر متوقفة مؤقتاً من قِبل المعلمة حالياً.';
  end if;

  -- Prevent duplicate account registration by same parent name + relation on the same student
  if exists (
    select 1
    from public.parent_student_links psl
    join public.parent_accounts pa on pa.id = psl.parent_id
    where psl.student_id = v_student.id
      and psl.relation = v_relation
      and public.normalize_arabic_text(pa.full_name) = public.normalize_arabic_text(v_parent_name)
  ) then
    raise exception 'يوجد حساب مسجّل مسبقاً بنفس الاسم وصلة القرابة لهذه الطالبة. استخدمي خيار تسجيل الدخول أو استعادة الوصول.';
  end if;

  v_access_code := public.generate_unique_parent_access_code();

  insert into public.parent_accounts (access_code, full_name, password_hash, last_login_at)
  values (
    v_access_code,
    v_parent_name,
    crypt(p_password, gen_salt('bf')),
    now()
  )
  returning id into v_parent_id;

  insert into public.parent_student_links (parent_id, student_id, teacher_id, relation)
  values (v_parent_id, v_student.id, v_student.teacher_id, v_relation);

  insert into public.parent_conversations (teacher_id, student_id, parent_id)
  values (v_student.teacher_id, v_student.id, v_parent_id)
  returning id into v_conversation_id;

  insert into public.parent_notifications (parent_id, student_id, teacher_id, kind, title, message)
  values (
    v_parent_id,
    v_student.id,
    v_student.teacher_id,
    'system',
    'مرحباً بكِ في بوابة ولي الأمر',
    format('تم ربط حسابكِ بالطالبة %s بنجاح. رمز الدخول الخاص بكِ هو %s — احفظيه لتسجيل الدخول الآمن لاحقاً.', v_student.full_name, v_access_code)
  );

  v_raw_token := encode(gen_random_bytes(32), 'hex');
  insert into public.parent_sessions (parent_id, token_hash)
  values (v_parent_id, encode(digest(v_raw_token, 'sha256'), 'hex'));

  return public.build_parent_portal_payload(v_parent_id, v_raw_token);
end;
$$;

revoke all on function public.register_parent_account(text, text, text, text, text) from public;
grant execute on function public.register_parent_account(text, text, text, text, text) to anon, authenticated;

create or replace function public.login_parent_account(
  p_access_code text,
  p_password text
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
set row_security = off
as $$
declare
  v_clean_code text := upper(trim(coalesce(p_access_code, '')));
  v_parent public.parent_accounts;
  v_raw_token text;
begin
  if v_clean_code = '' or coalesce(p_password, '') = '' then
    raise exception 'يرجى إدخال رمز الدخول الخاص بولي الأمر وكلمة المرور.';
  end if;

  select * into v_parent
  from public.parent_accounts
  where upper(trim(access_code)) = v_clean_code
  limit 1;

  if v_parent.id is null or crypt(p_password, v_parent.password_hash) <> v_parent.password_hash then
    raise exception 'رمز الدخول أو كلمة المرور غير صحيحة.';
  end if;

  if v_parent.is_active is false then
    raise exception 'تم إيقاف هذا الحساب مؤقتاً.';
  end if;

  update public.parent_accounts
  set last_login_at = now()
  where id = v_parent.id;

  v_raw_token := encode(gen_random_bytes(32), 'hex');
  insert into public.parent_sessions (parent_id, token_hash)
  values (v_parent.id, encode(digest(v_raw_token, 'sha256'), 'hex'));

  return public.build_parent_portal_payload(v_parent.id, v_raw_token);
end;
$$;

revoke all on function public.login_parent_account(text, text) from public;
grant execute on function public.login_parent_account(text, text) to anon, authenticated;

create or replace function public.recover_parent_access(
  p_student_name text,
  p_parent_name text,
  p_relation text,
  p_link_code text,
  p_new_password text
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
set row_security = off
as $$
declare
  v_clean_code text := upper(trim(coalesce(p_link_code, '')));
  v_parent_name text := trim(coalesce(p_parent_name, ''));
  v_student_name text := trim(coalesce(p_student_name, ''));
  v_relation text := trim(coalesce(p_relation, ''));
  v_student public.students;
  v_parent public.parent_accounts;
  v_raw_token text;
begin
  if v_student_name = '' or v_parent_name = '' or v_clean_code = '' then
    raise exception 'يرجى إدخال جميع بيانات التحقق المطلوبة.';
  end if;

  if coalesce(length(p_new_password), 0) < 6 then
    raise exception 'كلمة المرور الجديدة يجب أن تكون 6 أحرف أو أرقام على الأقل.';
  end if;

  select * into v_student
  from public.students
  where upper(trim(link_code)) = v_clean_code
  limit 1;

  if v_student.id is null then
    raise exception 'رمز الربط الخاص بالطالبة غير صحيح.';
  end if;

  if public.normalize_arabic_text(v_student.full_name) <> public.normalize_arabic_text(v_student_name) then
    raise exception 'اسم الطالبة المدخل لا يطابق الاسم المسجل لهذا الرمز.';
  end if;

  select pa.* into v_parent
  from public.parent_student_links psl
  join public.parent_accounts pa on pa.id = psl.parent_id
  where psl.student_id = v_student.id
    and psl.relation = v_relation
    and public.normalize_arabic_text(pa.full_name) = public.normalize_arabic_text(v_parent_name)
    and pa.is_active = true
  limit 1;

  if v_parent.id is null then
    raise exception 'لم يُعثر على حساب ولي أمر مطابق لهذه البيانات (الاسم وصلة القرابة) مرتبط بهذه الطالبة.';
  end if;

  -- Reset password and revoke older sessions for security
  update public.parent_accounts
  set password_hash = crypt(p_new_password, gen_salt('bf')),
      last_login_at = now()
  where id = v_parent.id;

  update public.parent_sessions
  set revoked_at = now()
  where parent_id = v_parent.id
    and revoked_at is null;

  v_raw_token := encode(gen_random_bytes(32), 'hex');
  insert into public.parent_sessions (parent_id, token_hash)
  values (v_parent.id, encode(digest(v_raw_token, 'sha256'), 'hex'));

  return public.build_parent_portal_payload(v_parent.id, v_raw_token);
end;
$$;

revoke all on function public.recover_parent_access(text, text, text, text, text) from public;
grant execute on function public.recover_parent_access(text, text, text, text, text) to anon, authenticated;

create or replace function public.get_parent_portal_data(p_session_token text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
set row_security = off
as $$
declare
  v_parent_id uuid := public.resolve_parent_session(p_session_token);
begin
  if v_parent_id is null then
    raise exception 'انتهت صلاحية الجلسة أو أنها غير صالحة. يرجى تسجيل الدخول مجدداً.';
  end if;

  return public.build_parent_portal_payload(v_parent_id, p_session_token);
end;
$$;

revoke all on function public.get_parent_portal_data(text) from public;
grant execute on function public.get_parent_portal_data(text) to anon, authenticated;

create or replace function public.link_student_to_parent(
  p_session_token text,
  p_student_name text,
  p_link_code text,
  p_relation text
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
set row_security = off
as $$
declare
  v_parent_id uuid := public.resolve_parent_session(p_session_token);
  v_clean_code text := upper(trim(coalesce(p_link_code, '')));
  v_student_name text := trim(coalesce(p_student_name, ''));
  v_relation text := trim(coalesce(p_relation, ''));
  v_student public.students;
  v_teacher public.profiles;
begin
  if v_parent_id is null then
    raise exception 'انتهت الجلسة، يرجى تسجيل الدخول مجدداً.';
  end if;

  if v_student_name = '' or v_clean_code = '' then
    raise exception 'يرجى إدخال اسم الطالبة ورمز الربط الخاص بها.';
  end if;

  if v_relation not in ('الأم', 'الأب', 'أخرى') then
    raise exception 'يرجى اختيار صلة القرابة.';
  end if;

  select * into v_student
  from public.students
  where upper(trim(link_code)) = v_clean_code
  limit 1;

  if v_student.id is null then
    raise exception 'رمز الربط غير صحيح.';
  end if;

  if public.normalize_arabic_text(v_student.full_name) <> public.normalize_arabic_text(v_student_name) then
    raise exception 'اسم الطالبة المدخل لا يطابق الاسم المسجل لهذا الرمز.';
  end if;

  select * into v_teacher
  from public.profiles
  where id = v_student.teacher_id;

  if v_teacher.id is null or v_teacher.is_active is false then
    raise exception 'حساب المعلمة غير متاح حالياً.';
  end if;

  if coalesce(v_teacher.parent_portal_enabled, true) = false then
    raise exception 'بوابة ولي الأمر متوقفة مؤقتاً من قِبل معلمة هذه الطالبة.';
  end if;

  if exists (
    select 1 from public.parent_student_links
    where parent_id = v_parent_id and student_id = v_student.id
  ) then
    raise exception 'هذه الطالبة مرتبطة بحسابكِ بالفعل.';
  end if;

  insert into public.parent_student_links (parent_id, student_id, teacher_id, relation)
  values (v_parent_id, v_student.id, v_student.teacher_id, v_relation);

  insert into public.parent_conversations (teacher_id, student_id, parent_id)
  values (v_student.teacher_id, v_student.id, v_parent_id)
  on conflict (teacher_id, student_id, parent_id) do nothing;

  insert into public.parent_notifications (parent_id, student_id, teacher_id, kind, title, message)
  values (
    v_parent_id,
    v_student.id,
    v_student.teacher_id,
    'system',
    'تمت إضافة طالبة جديدة للحساب',
    format('تم ربط ملف الطالبة %s بحسابكِ بنجاح.', v_student.full_name)
  );

  return public.build_parent_portal_payload(v_parent_id, p_session_token);
end;
$$;

revoke all on function public.link_student_to_parent(text, text, text, text) from public;
grant execute on function public.link_student_to_parent(text, text, text, text) to anon, authenticated;

create or replace function public.create_parent_upload_ticket(
  p_session_token text,
  p_conversation_id uuid,
  p_file_name text
)
returns text
language plpgsql
security definer
set search_path = public, extensions
set row_security = off
as $$
declare
  v_parent_id uuid := public.resolve_parent_session(p_session_token);
  v_conv public.parent_conversations;
  v_teacher public.profiles;
  v_safe_name text;
  v_path text;
begin
  if v_parent_id is null then
    raise exception 'انتهت الجلسة، يرجى تسجيل الدخول مجدداً.';
  end if;

  select * into v_conv
  from public.parent_conversations
  where id = p_conversation_id
    and parent_id = v_parent_id;

  if v_conv.id is null then
    raise exception 'غير مصرح بالوصول إلى هذه المحادثة.';
  end if;

  select * into v_teacher
  from public.profiles
  where id = v_conv.teacher_id;

  if v_teacher.id is null or v_teacher.is_active is false or coalesce(v_teacher.parent_portal_enabled, true) = false then
    raise exception 'بوابة ولي الأمر متوقفة مؤقتاً من قِبل المعلمة.';
  end if;

  v_safe_name := coalesce(nullif(regexp_replace(coalesce(p_file_name, 'file'), '[^a-zA-Z0-9._-]', '_', 'g'), ''), 'attachment');
  v_path := v_conv.teacher_id::text || '/conv_' || v_conv.id::text || '/' || gen_random_uuid()::text || '_' || v_safe_name;

  insert into public.parent_pending_uploads (parent_id, conversation_id, storage_path)
  values (v_parent_id, v_conv.id, v_path);

  return v_path;
end;
$$;

revoke all on function public.create_parent_upload_ticket(text, uuid, text) from public;
grant execute on function public.create_parent_upload_ticket(text, uuid, text) to anon, authenticated;

create or replace function public.send_parent_message(
  p_session_token text,
  p_conversation_id uuid,
  p_body text,
  p_attachments jsonb default '[]'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
set row_security = off
as $$
declare
  v_parent_id uuid := public.resolve_parent_session(p_session_token);
  v_parent public.parent_accounts;
  v_conv public.parent_conversations;
  v_teacher public.profiles;
  v_clean_body text := trim(coalesce(p_body, ''));
  v_attachments jsonb := coalesce(p_attachments, '[]'::jsonb);
  v_msg public.parent_messages;
  v_preview text;
begin
  if v_parent_id is null then
    raise exception 'انتهت الجلسة، يرجى تسجيل الدخول مجدداً.';
  end if;

  if v_clean_body = '' and jsonb_array_length(v_attachments) = 0 then
    raise exception 'يرجى كتابة رسالة أو إرفاق ملف قبل الإرسال.';
  end if;

  select * into v_parent from public.parent_accounts where id = v_parent_id;

  select * into v_conv
  from public.parent_conversations
  where id = p_conversation_id
    and parent_id = v_parent_id;

  if v_conv.id is null then
    raise exception 'لا تملك صلاحية الإرسال في هذه المحادثة.';
  end if;

  select * into v_teacher
  from public.profiles
  where id = v_conv.teacher_id;

  if v_teacher.id is null or v_teacher.is_active is false or coalesce(v_teacher.parent_portal_enabled, true) = false then
    raise exception 'بوابة ولي الأمر متوقفة مؤقتاً من قِبل المعلمة.';
  end if;

  -- Consume pending upload tickets matching attachments
  if jsonb_array_length(v_attachments) > 0 then
    update public.parent_pending_uploads
    set consumed_at = now()
    where parent_id = v_parent_id
      and conversation_id = v_conv.id
      and consumed_at is null
      and storage_path in (
        select elem ->> 'path'
        from jsonb_array_elements(v_attachments) elem
      );
  end if;

  insert into public.parent_messages (
    conversation_id,
    sender_type,
    sender_name,
    body,
    attachments,
    is_read_by_teacher,
    is_read_by_parent,
    read_by_parent_at
  )
  values (
    v_conv.id,
    'parent',
    v_parent.full_name,
    v_clean_body,
    v_attachments,
    false,
    true,
    now()
  )
  returning * into v_msg;

  v_preview := case
    when v_clean_body <> '' then left(v_clean_body, 120)
    else 'مرفق جديد من ولي الأمر'
  end;

  update public.parent_conversations
  set last_message_at = v_msg.created_at,
      last_message_preview = v_preview
  where id = v_conv.id;

  return jsonb_build_object(
    'id', v_msg.id,
    'conversationId', v_msg.conversation_id,
    'senderType', v_msg.sender_type,
    'senderName', v_msg.sender_name,
    'body', v_msg.body,
    'attachments', coalesce(v_msg.attachments, '[]'::jsonb),
    'isReadByTeacher', v_msg.is_read_by_teacher,
    'readByTeacherAt', v_msg.read_by_teacher_at,
    'isReadByParent', v_msg.is_read_by_parent,
    'readByParentAt', v_msg.read_by_parent_at,
    'createdAt', v_msg.created_at
  );
end;
$$;

revoke all on function public.send_parent_message(text, uuid, text, jsonb) from public;
grant execute on function public.send_parent_message(text, uuid, text, jsonb) to anon, authenticated;

create or replace function public.mark_parent_messages_read(
  p_session_token text,
  p_conversation_id uuid
)
returns void
language plpgsql
security definer
set search_path = public, extensions
set row_security = off
as $$
declare
  v_parent_id uuid := public.resolve_parent_session(p_session_token);
begin
  if v_parent_id is null then
    return;
  end if;

  update public.parent_messages pm
  set is_read_by_parent = true,
      read_by_parent_at = coalesce(read_by_parent_at, now())
  from public.parent_conversations pc
  where pm.conversation_id = pc.id
    and pc.id = p_conversation_id
    and pc.parent_id = v_parent_id
    and pm.sender_type = 'teacher'
    and pm.is_read_by_parent = false;
end;
$$;

revoke all on function public.mark_parent_messages_read(text, uuid) from public;
grant execute on function public.mark_parent_messages_read(text, uuid) to anon, authenticated;

create or replace function public.mark_parent_notifications_read(
  p_session_token text,
  p_notification_id uuid default null
)
returns void
language plpgsql
security definer
set search_path = public, extensions
set row_security = off
as $$
declare
  v_parent_id uuid := public.resolve_parent_session(p_session_token);
begin
  if v_parent_id is null then
    return;
  end if;

  update public.parent_notifications
  set is_read = true,
      read_at = coalesce(read_at, now())
  where parent_id = v_parent_id
    and is_read = false
    and (p_notification_id is null or id = p_notification_id);
end;
$$;

revoke all on function public.mark_parent_notifications_read(text, uuid) from public;
grant execute on function public.mark_parent_notifications_read(text, uuid) to anon, authenticated;

create or replace function public.logout_parent_session(p_session_token text)
returns void
language plpgsql
security definer
set search_path = public, extensions
set row_security = off
as $$
declare
  v_hash text;
begin
  if p_session_token is null or trim(p_session_token) = '' then
    return;
  end if;
  v_hash := encode(digest(trim(p_session_token), 'sha256'), 'hex');
  update public.parent_sessions
  set revoked_at = now()
  where token_hash = v_hash;
end;
$$;

revoke all on function public.logout_parent_session(text) from public;
grant execute on function public.logout_parent_session(text) to anon, authenticated;

-- ============================================================================
-- Teacher Authenticated RPCs (Scoped strictly to auth.uid())
-- ============================================================================

create or replace function public.get_teacher_parent_portal_data()
returns jsonb
language plpgsql
security definer
set search_path = public
set row_security = off
as $$
declare
  v_uid uuid := auth.uid();
  v_students jsonb := '[]'::jsonb;
  v_works jsonb := '[]'::jsonb;
  v_conversations jsonb := '[]'::jsonb;
  v_messages jsonb := '[]'::jsonb;
begin
  if v_uid is null then
    raise exception 'يجب تسجيل الدخول أولاً.';
  end if;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', s.id,
        'teacherId', s.teacher_id,
        'fullName', s.full_name,
        'grade', s.grade,
        'classroom', s.classroom,
        'linkCode', s.link_code,
        'notes', s.notes,
        'createdAt', s.created_at,
        'updatedAt', s.updated_at,
        'linkedParents', coalesce((
          select jsonb_agg(
            jsonb_build_object(
              'parentId', pa.id,
              'parentName', pa.full_name,
              'relation', psl.relation,
              'accessCode', pa.access_code,
              'linkedAt', psl.created_at
            )
            order by psl.created_at asc
          )
          from public.parent_student_links psl
          join public.parent_accounts pa on pa.id = psl.parent_id
          where psl.student_id = s.id
        ), '[]'::jsonb)
      )
      order by s.created_at desc
    ),
    '[]'::jsonb
  )
  into v_students
  from public.students s
  where s.teacher_id = v_uid;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', w.id,
        'studentId', w.student_id,
        'teacherId', w.teacher_id,
        'title', w.title,
        'description', w.description,
        'category', w.category,
        'itemDate', w.item_date,
        'attachments', coalesce(w.attachments, '[]'::jsonb),
        'createdAt', w.created_at
      )
      order by w.item_date desc, w.created_at desc
    ),
    '[]'::jsonb
  )
  into v_works
  from public.student_portfolio_items w
  where w.teacher_id = v_uid;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', pc.id,
        'teacherId', pc.teacher_id,
        'studentId', pc.student_id,
        'studentName', s.full_name,
        'parentId', pc.parent_id,
        'parentName', pa.full_name,
        'relation', coalesce(psl.relation, 'أخرى'),
        'lastMessageAt', pc.last_message_at,
        'lastMessagePreview', pc.last_message_preview,
        'unreadForTeacher', coalesce((
          select count(*)::integer
          from public.parent_messages pm
          where pm.conversation_id = pc.id
            and pm.sender_type = 'parent'
            and pm.is_read_by_teacher = false
        ), 0),
        'createdAt', pc.created_at
      )
      order by pc.last_message_at desc
    ),
    '[]'::jsonb
  )
  into v_conversations
  from public.parent_conversations pc
  join public.students s on s.id = pc.student_id
  join public.parent_accounts pa on pa.id = pc.parent_id
  left join public.parent_student_links psl
    on psl.student_id = pc.student_id
   and psl.parent_id = pc.parent_id
  where pc.teacher_id = v_uid;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', pm.id,
        'conversationId', pm.conversation_id,
        'senderType', pm.sender_type,
        'senderName', pm.sender_name,
        'body', pm.body,
        'attachments', coalesce(pm.attachments, '[]'::jsonb),
        'isReadByTeacher', pm.is_read_by_teacher,
        'readByTeacherAt', pm.read_by_teacher_at,
        'isReadByParent', pm.is_read_by_parent,
        'readByParentAt', pm.read_by_parent_at,
        'createdAt', pm.created_at
      )
      order by pm.created_at asc
    ),
    '[]'::jsonb
  )
  into v_messages
  from public.parent_messages pm
  join public.parent_conversations pc on pc.id = pm.conversation_id
  where pc.teacher_id = v_uid;

  return jsonb_build_object(
    'students', v_students,
    'works', v_works,
    'conversations', v_conversations,
    'messages', v_messages
  );
end;
$$;

revoke all on function public.get_teacher_parent_portal_data() from public, anon;
grant execute on function public.get_teacher_parent_portal_data() to authenticated;

create or replace function public.teacher_add_student_work(
  p_student_id uuid,
  p_title text,
  p_description text,
  p_category text,
  p_item_date date,
  p_attachments jsonb default '[]'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
set row_security = off
as $$
declare
  v_uid uuid := auth.uid();
  v_student public.students;
  v_teacher public.profiles;
  v_work public.student_portfolio_items;
  v_cat text := coalesce(nullif(trim(p_category), ''), 'عمل مميز');
begin
  if v_uid is null then
    raise exception 'يجب تسجيل الدخول أولاً.';
  end if;

  select * into v_student
  from public.students
  where id = p_student_id
    and teacher_id = v_uid;

  if v_student.id is null then
    raise exception 'الطالبة غير موجودة أو لا تملكين صلاحية الإضافة لها.';
  end if;

  select * into v_teacher from public.profiles where id = v_uid;

  insert into public.student_portfolio_items (
    student_id,
    teacher_id,
    title,
    description,
    category,
    item_date,
    attachments
  )
  values (
    v_student.id,
    v_uid,
    trim(p_title),
    trim(coalesce(p_description, '')),
    v_cat,
    coalesce(p_item_date, current_date),
    coalesce(p_attachments, '[]'::jsonb)
  )
  returning * into v_work;

  -- Notify all parents linked to this student
  insert into public.parent_notifications (parent_id, student_id, teacher_id, kind, title, message)
  select
    psl.parent_id,
    v_student.id,
    v_uid,
    'work',
    format('إضافة %s جديد للطالبة %s', v_cat, v_student.full_name),
    format('أضافت أ. %s: %s', coalesce(v_teacher.full_name, 'المعلمة'), trim(p_title))
  from public.parent_student_links psl
  where psl.student_id = v_student.id;

  return jsonb_build_object(
    'id', v_work.id,
    'studentId', v_work.student_id,
    'teacherId', v_work.teacher_id,
    'title', v_work.title,
    'description', v_work.description,
    'category', v_work.category,
    'itemDate', v_work.item_date,
    'attachments', coalesce(v_work.attachments, '[]'::jsonb),
    'createdAt', v_work.created_at
  );
end;
$$;

revoke all on function public.teacher_add_student_work(uuid, text, text, text, date, jsonb) from public, anon;
grant execute on function public.teacher_add_student_work(uuid, text, text, text, date, jsonb) to authenticated;

create or replace function public.teacher_send_parent_message(
  p_conversation_id uuid,
  p_body text,
  p_attachments jsonb default '[]'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
set row_security = off
as $$
declare
  v_uid uuid := auth.uid();
  v_teacher public.profiles;
  v_conv public.parent_conversations;
  v_student public.students;
  v_clean_body text := trim(coalesce(p_body, ''));
  v_attachments jsonb := coalesce(p_attachments, '[]'::jsonb);
  v_msg public.parent_messages;
  v_preview text;
begin
  if v_uid is null then
    raise exception 'يجب تسجيل الدخول أولاً.';
  end if;

  if v_clean_body = '' and jsonb_array_length(v_attachments) = 0 then
    raise exception 'يرجى كتابة رسالة أو إرفاق ملف قبل الإرسال.';
  end if;

  select * into v_teacher from public.profiles where id = v_uid;

  select * into v_conv
  from public.parent_conversations
  where id = p_conversation_id
    and teacher_id = v_uid;

  if v_conv.id is null then
    raise exception 'المحادثة غير موجودة أو غير مصرح بها.';
  end if;

  select * into v_student from public.students where id = v_conv.student_id;

  insert into public.parent_messages (
    conversation_id,
    sender_type,
    sender_name,
    body,
    attachments,
    is_read_by_teacher,
    read_by_teacher_at,
    is_read_by_parent
  )
  values (
    v_conv.id,
    'teacher',
    coalesce(v_teacher.full_name, 'المعلمة'),
    v_clean_body,
    v_attachments,
    true,
    now(),
    false
  )
  returning * into v_msg;

  v_preview := case
    when v_clean_body <> '' then left(v_clean_body, 120)
    else 'مرفق جديد من المعلمة'
  end;

  update public.parent_conversations
  set last_message_at = v_msg.created_at,
      last_message_preview = v_preview
  where id = v_conv.id;

  insert into public.parent_notifications (parent_id, student_id, teacher_id, kind, title, message)
  values (
    v_conv.parent_id,
    v_conv.student_id,
    v_uid,
    'message',
    format('رسالة جديدة من أ. %s بخصوص %s', coalesce(v_teacher.full_name, 'المعلمة'), coalesce(v_student.full_name, 'ابنتك')),
    v_preview
  );

  return jsonb_build_object(
    'id', v_msg.id,
    'conversationId', v_msg.conversation_id,
    'senderType', v_msg.sender_type,
    'senderName', v_msg.sender_name,
    'body', v_msg.body,
    'attachments', coalesce(v_msg.attachments, '[]'::jsonb),
    'isReadByTeacher', v_msg.is_read_by_teacher,
    'readByTeacherAt', v_msg.read_by_teacher_at,
    'isReadByParent', v_msg.is_read_by_parent,
    'readByParentAt', v_msg.read_by_parent_at,
    'createdAt', v_msg.created_at
  );
end;
$$;

revoke all on function public.teacher_send_parent_message(uuid, text, jsonb) from public, anon;
grant execute on function public.teacher_send_parent_message(uuid, text, jsonb) to authenticated;

create or replace function public.teacher_send_student_note(
  p_student_id uuid,
  p_title text,
  p_message text
)
returns integer
language plpgsql
security definer
set search_path = public
set row_security = off
as $$
declare
  v_uid uuid := auth.uid();
  v_student public.students;
  v_teacher public.profiles;
  v_link record;
  v_conv_id uuid;
  v_count integer := 0;
  v_clean_title text := coalesce(nullif(trim(p_title), ''), 'ملاحظة من المعلمة');
  v_clean_msg text := trim(coalesce(p_message, ''));
begin
  if v_uid is null then
    raise exception 'يجب تسجيل الدخول أولاً.';
  end if;

  if v_clean_msg = '' then
    raise exception 'يرجى كتابة نص الملاحظة.';
  end if;

  select * into v_student
  from public.students
  where id = p_student_id
    and teacher_id = v_uid;

  if v_student.id is null then
    raise exception 'الطالبة غير موجودة.';
  end if;

  select * into v_teacher from public.profiles where id = v_uid;

  for v_link in
    select psl.parent_id
    from public.parent_student_links psl
    where psl.student_id = v_student.id
  loop
    insert into public.parent_conversations (teacher_id, student_id, parent_id)
    values (v_uid, v_student.id, v_link.parent_id)
    on conflict (teacher_id, student_id, parent_id)
    do update set last_message_at = now()
    returning id into v_conv_id;

    insert into public.parent_messages (
      conversation_id,
      sender_type,
      sender_name,
      body,
      attachments,
      is_read_by_teacher,
      read_by_teacher_at,
      is_read_by_parent
    )
    values (
      v_conv_id,
      'teacher',
      coalesce(v_teacher.full_name, 'المعلمة'),
      v_clean_title || E'\n' || v_clean_msg,
      '[]'::jsonb,
      true,
      now(),
      false
    );

    update public.parent_conversations
    set last_message_at = now(),
        last_message_preview = left(v_clean_title || ': ' || v_clean_msg, 120)
    where id = v_conv_id;

    insert into public.parent_notifications (parent_id, student_id, teacher_id, kind, title, message)
    values (
      v_link.parent_id,
      v_student.id,
      v_uid,
      'note',
      format('%s — %s', v_clean_title, v_student.full_name),
      v_clean_msg
    );

    v_count := v_count + 1;
  end loop;

  return v_count;
end;
$$;

revoke all on function public.teacher_send_student_note(uuid, text, text) from public, anon;
grant execute on function public.teacher_send_student_note(uuid, text, text) to authenticated;

create or replace function public.teacher_mark_conversation_read(p_conversation_id uuid)
returns void
language plpgsql
security definer
set search_path = public
set row_security = off
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    return;
  end if;

  update public.parent_messages pm
  set is_read_by_teacher = true,
      read_by_teacher_at = coalesce(read_by_teacher_at, now())
  from public.parent_conversations pc
  where pm.conversation_id = pc.id
    and pc.id = p_conversation_id
    and pc.teacher_id = v_uid
    and pm.sender_type = 'parent'
    and pm.is_read_by_teacher = false;
end;
$$;

revoke all on function public.teacher_mark_conversation_read(uuid) from public, anon;
grant execute on function public.teacher_mark_conversation_read(uuid) to authenticated;
