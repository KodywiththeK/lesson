-- 알림 받을 메일을 로그인 계정 메일과 따로 정한다(사용자 결정 2026-11-30).
-- 새 주소로 보낸 확인 메일의 버튼을 눌러야 적용된다. 로그인 계정(카카오)의 메일은 바꾸지 않는다.
-- - notification_emails: 사람마다 확인된 알림 메일과 확인 대기 중인 요청(토큰은 sha256 해시만 저장)
-- - private.notification_email_for: 확인된 알림 메일, 없으면 로그인 계정 메일
-- - 아침 메일 받는 사람 목록·내 알림 설정의 email이 이 함수를 쓴다
begin;

create table public.notification_emails (
  user_id uuid primary key references auth.users(id) on delete cascade,
  email text,
  pending_email text,
  pending_token_hash text unique,
  pending_expires_at timestamptz,
  last_requested_at timestamptz,
  updated_at timestamptz not null default now(),
  constraint notification_emails_pending_complete check (
    (pending_email is null) = (pending_token_hash is null)
    and (pending_email is null) = (pending_expires_at is null)
  )
);

alter table public.notification_emails enable row level security;
revoke all on table public.notification_emails from public, anon, authenticated;

create function private.notification_email_for(p_user_id uuid)
returns text
language sql
stable
security definer
set search_path = public, private, pg_temp
as $$
  select coalesce(
    (select notification.email from public.notification_emails notification where notification.user_id = p_user_id),
    (select account.email::text from auth.users account where account.id = p_user_id)
  );
$$;

revoke all on function private.notification_email_for(uuid) from public, anon, authenticated;

-- 내 알림 설정: 받는 주소를 알림 메일 기준으로 보여 준다(반환형은 그대로).
create or replace function public.get_my_notification_preferences(p_academy_id uuid)
returns table (
  email text,
  morning_email boolean,
  push_lesson_change boolean,
  push_consultation boolean,
  push_join_request boolean,
  push_morning_brief boolean,
  quiet_hours_enabled boolean,
  quiet_start text,
  quiet_end text,
  last_morning_email_at timestamptz
)
language plpgsql
stable
security definer
set search_path = public, private, pg_temp
as $$
begin
  if (select auth.uid()) is null or not private.is_active_academy_member(p_academy_id) then
    raise exception '이 작업을 할 권한이 없습니다. 알림 설정은 학원 구성원만 볼 수 있습니다.';
  end if;

  return query
  select
    private.notification_email_for((select auth.uid())),
    coalesce(preference.morning_email, true),
    coalesce(preference.push_lesson_change, true),
    coalesce(preference.push_consultation, true),
    coalesce(preference.push_join_request, true),
    coalesce(preference.push_morning_brief, true),
    coalesce(preference.quiet_hours_enabled, true),
    to_char(coalesce(preference.quiet_start, '22:00'::time), 'HH24:MI'),
    to_char(coalesce(preference.quiet_end, '08:00'::time), 'HH24:MI'),
    (
      select max(delivery.sent_at)
      from public.morning_brief_deliveries delivery
      where delivery.academy_id = p_academy_id
        and delivery.user_id = (select auth.uid())
        and delivery.channel = 'email'
    )
  from (select 1) as one_row
  left join public.notification_preferences preference
    on preference.academy_id = p_academy_id
   and preference.user_id = (select auth.uid());
end;
$$;

-- 아침 메일 받는 사람: 알림 메일 기준(반환형은 그대로, 서비스 전용 권한 유지). 사람마다 함수를 부르지 않고 조인한다.
create or replace function public.list_notification_recipients(p_academy_id uuid)
returns table (
  user_id uuid,
  role public.academy_member_role,
  teacher_id uuid,
  email text,
  morning_email boolean,
  push_lesson_change boolean,
  push_consultation boolean,
  push_join_request boolean,
  push_morning_brief boolean,
  quiet_hours_enabled boolean,
  quiet_start text,
  quiet_end text
)
language sql
stable
security definer
set search_path = public, private, pg_temp
as $$
  select
    member.user_id,
    member.role,
    teacher.id,
    coalesce(notification.email, account.email::text),
    coalesce(preference.morning_email, true),
    coalesce(preference.push_lesson_change, true),
    coalesce(preference.push_consultation, true),
    coalesce(preference.push_join_request, true),
    coalesce(preference.push_morning_brief, true),
    coalesce(preference.quiet_hours_enabled, true),
    to_char(coalesce(preference.quiet_start, '22:00'::time), 'HH24:MI'),
    to_char(coalesce(preference.quiet_end, '08:00'::time), 'HH24:MI')
  from public.academy_members member
  left join public.teachers teacher
    on teacher.academy_id = member.academy_id and teacher.member_id = member.id
  left join public.notification_preferences preference
    on preference.academy_id = member.academy_id and preference.user_id = member.user_id
  -- 받는 주소는 notification_email_for와 같은 규칙(확인된 알림 메일, 없으면 로그인 메일)을 조인으로 계산한다.
  left join public.notification_emails notification
    on notification.user_id = member.user_id
  left join auth.users account
    on account.id = member.user_id
  where member.academy_id = p_academy_id
    and member.status = 'active';
$$;

-- 설정 화면: 실제 받는 주소, 로그인 메일, 확인 대기 중인 주소(만료 전만).
create function public.get_my_notification_email()
returns table (
  email text,
  account_email text,
  pending_email text,
  pending_expires_at timestamptz
)
language sql
stable
security definer
set search_path = public, private, pg_temp
as $$
  select
    coalesce(notification.email, account.email::text),
    account.email::text,
    case when notification.pending_expires_at > now() then notification.pending_email end,
    case when notification.pending_expires_at > now() then notification.pending_expires_at end
  from auth.users account
  left join public.notification_emails notification on notification.user_id = account.id
  where account.id = (select auth.uid());
$$;

-- 알림 메일 변경 요청. 서버 route가 만든 토큰의 해시만 받는다. 같은 사람은 60초에 한 번, 24시간 안에 확인해야 한다.
create function public.request_my_notification_email_change(p_email text, p_token_hash text)
returns void
language plpgsql
security definer
set search_path = public, private, pg_temp
as $$
declare
  v_user_id uuid := (select auth.uid());
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_current_email text;
  v_last_requested_at timestamptz;
begin
  if v_user_id is null then
    raise exception '로그인이 필요합니다.';
  end if;
  if length(v_email) > 254 or v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' then
    raise exception '메일 주소 형식을 확인해 주세요.' using errcode = '22023';
  end if;
  if coalesce(p_token_hash, '') !~ '^[0-9a-f]{64}$' then
    raise exception '확인 토큰 형식이 올바르지 않습니다.' using errcode = '22023';
  end if;
  -- 같은 사람의 동시 요청을 줄 단위로 막는다(행이 없으면 첫 요청).
  select notification.email, notification.last_requested_at
  into v_current_email, v_last_requested_at
  from public.notification_emails notification
  where notification.user_id = v_user_id
  for update;
  v_current_email := coalesce(v_current_email, (select account.email::text from auth.users account where account.id = v_user_id));

  if v_email = lower(coalesce(v_current_email, '')) then
    raise exception '지금 알림을 받는 주소와 같습니다.' using errcode = '22023';
  end if;
  if v_last_requested_at > now() - interval '60 seconds' then
    raise exception '확인 메일을 방금 보냈습니다. 1분 뒤에 다시 시도해 주세요.' using errcode = 'PT429';
  end if;

  insert into public.notification_emails (user_id, pending_email, pending_token_hash, pending_expires_at, last_requested_at)
  values (v_user_id, v_email, p_token_hash, now() + interval '24 hours', now())
  on conflict (user_id) do update set
    pending_email = excluded.pending_email,
    pending_token_hash = excluded.pending_token_hash,
    pending_expires_at = excluded.pending_expires_at,
    last_requested_at = excluded.last_requested_at,
    updated_at = now();
end;
$$;

-- 로그인 메일로 되돌린다(확인된 알림 메일과 대기 중인 요청을 모두 지운다).
create function public.reset_my_notification_email()
returns void
language plpgsql
security definer
set search_path = public, private, pg_temp
as $$
begin
  if (select auth.uid()) is null then
    raise exception '로그인이 필요합니다.';
  end if;

  delete from public.notification_emails where user_id = (select auth.uid());
end;
$$;

-- 확인 메일의 버튼. 로그인 없이 다른 기기에서 열 수 있어 서버(service_role)만 부른다.
-- 만료 전 토큰이면 알림 메일을 바꾸고 바뀐 주소를, 아니면 null을 돌려준다.
create function public.confirm_notification_email(p_token_hash text)
returns text
language sql
security definer
set search_path = public, private, pg_temp
as $$
  update public.notification_emails
  set email = pending_email,
      pending_email = null,
      pending_token_hash = null,
      pending_expires_at = null,
      updated_at = now()
  where pending_token_hash = p_token_hash
    and pending_expires_at > now()
  returning email;
$$;

revoke all on function public.get_my_notification_email() from public, anon;
grant execute on function public.get_my_notification_email() to authenticated;
revoke all on function public.request_my_notification_email_change(text, text) from public, anon;
grant execute on function public.request_my_notification_email_change(text, text) to authenticated;
revoke all on function public.reset_my_notification_email() from public, anon;
grant execute on function public.reset_my_notification_email() to authenticated;
revoke all on function public.confirm_notification_email(text) from public, anon, authenticated;
grant execute on function public.confirm_notification_email(text) to service_role;

notify pgrst, 'reload schema';

commit;
