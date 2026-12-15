-- ============================================================================
-- Migration 008: Passwordless Parent Portal ("الرمز يكفي")
-- Removes password requirement from parent registration & login while keeping
-- strict student isolation, normalized Arabic name verification, and
-- SHA-256 session tokens.
-- Non-destructive & idempotent.
-- ============================================================================

-- 1. Make password_hash optional for passwordless parent accounts
alter table public.parent_accounts
  alter column password_hash drop not null;

alter table public.parent_accounts
  alter column password_hash set default '';

-- 2. Remove legacy password-based parent auth RPCs
drop function if exists public.register_parent_account(text, text, text, text, text);
drop function if exists public.login_parent_account(text, text);
drop function if exists public.recover_parent_access(text, text, text, text, text);

-- 3. Passwordless entry / linking using the permanent student link code (STD-XXXXXX)
--    If a matching parent account (same student + relation + normalized name) already exists,
--    seamlessly signs back into it; otherwise creates the parent account & 1-on-1 chat.
create or replace function public.enter_parent_with_student_code(
  p_student_name text,
  p_parent_name text,
  p_relation text,
  p_link_code text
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
  v_existing_parent public.parent_accounts;
  v_access_code text;
  v_parent_id uuid;
  v_raw_token text;
  v_is_new boolean := false;
begin
  if v_student_name = '' or v_parent_name = '' or v_clean_code = '' then
    raise exception 'يرجى تعبئة اسم الطالبة، واسم ولي الأمر، ورمز الربط الخاص بالطالبة.';
  end if;

  if v_relation not in ('الأم', 'الأب', 'أخرى') then
    raise exception 'يرجى اختيار صلة القرابة (الأم، الأب، أخرى).';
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

  -- Check if this parent (same relation & normalized name) is already linked to this student
  select pa.* into v_existing_parent
  from public.parent_student_links psl
  join public.parent_accounts pa on pa.id = psl.parent_id
  where psl.student_id = v_student.id
    and psl.relation = v_relation
    and public.normalize_arabic_text(pa.full_name) = public.normalize_arabic_text(v_parent_name)
  limit 1;

  if v_existing_parent.id is not null then
    if v_existing_parent.is_active is false then
      raise exception 'تم إيقاف هذا الحساب مؤقتاً.';
    end if;

    v_parent_id := v_existing_parent.id;
    v_is_new := false;

    update public.parent_accounts
    set last_login_at = now()
    where id = v_parent_id;

    -- Ensure 1-on-1 conversation exists
    insert into public.parent_conversations (teacher_id, student_id, parent_id)
    values (v_student.teacher_id, v_student.id, v_parent_id)
    on conflict (teacher_id, student_id, parent_id) do nothing;
  else
    v_access_code := public.generate_unique_parent_access_code();
    v_is_new := true;

    insert into public.parent_accounts (access_code, full_name, password_hash, last_login_at)
    values (v_access_code, v_parent_name, '', now())
    returning id into v_parent_id;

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
      'مرحباً بكِ في بوابة ولي الأمر',
      format('تم ربط حسابكِ بالطالبة %s بنجاح. رمز الدخول الخاص بكِ هو %s — ويمكنكِ الدخول لاحقاً بالرمز مباشرة دون كلمة مرور.', v_student.full_name, v_access_code)
    );
  end if;

  v_raw_token := encode(gen_random_bytes(32), 'hex');
  insert into public.parent_sessions (parent_id, token_hash)
  values (v_parent_id, encode(digest(v_raw_token, 'sha256'), 'hex'));

  return public.build_parent_portal_payload(v_parent_id, v_raw_token)
    || jsonb_build_object('isNewlyCreated', v_is_new);
end;
$$;

revoke all on function public.enter_parent_with_student_code(text, text, text, text) from public;
grant execute on function public.enter_parent_with_student_code(text, text, text, text) to anon, authenticated;

-- 4. Direct passwordless login by unique parent access code (PAR-XXXXXX)
create or replace function public.login_parent_by_code(
  p_access_code text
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
  if v_clean_code = '' then
    raise exception 'يرجى إدخال رمز الدخول الخاص بولي الأمر.';
  end if;

  select * into v_parent
  from public.parent_accounts
  where upper(trim(access_code)) = v_clean_code
  limit 1;

  if v_parent.id is null then
    if v_clean_code like 'STD-%' or exists (
      select 1 from public.students where upper(trim(link_code)) = v_clean_code
    ) then
      raise exception 'هذا رمز ربط الطالبة. يرجى اختيار خيار «برمز الطالبة» وإدخال اسم الطالبة واسم ولي الأمر وصلة القرابة للربط أو الدخول.';
    end if;
    raise exception 'رمز الدخول غير صحيح. يرجى التحقق من الرمز والمحاولة مرة أخرى.';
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

  return public.build_parent_portal_payload(v_parent.id, v_raw_token)
    || jsonb_build_object('isNewlyCreated', false);
end;
$$;

revoke all on function public.login_parent_by_code(text) from public;
grant execute on function public.login_parent_by_code(text) to anon, authenticated;
