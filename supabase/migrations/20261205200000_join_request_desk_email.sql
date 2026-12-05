-- 가입 요청 알림을 데스크도 받고, 알림 설정에서 메일로도 받을 수 있게 한다(2026-12-05 원장 요청).
-- 승인은 지금처럼 원장만 한다. 누가 받을지는 앱(`notification-settings.ts`)의 역할 목록이 정하고, DB는 설정 칸만 더한다.
-- 가입 요청 메일은 처음에는 꺼져 있다(설정에서 켠다). 재시도 중복은 앱이 메일 서비스 중복 방지 키로 막는다.

-- CLI v3는 파일을 트랜잭션으로 감싸지 않아, 함수를 지우고 다시 만드는 중간에 실패하면 함수가 없는 채로 남지 않게 직접 감싼다.
begin;

alter table public.notification_preferences
  add column email_join_request boolean not null default false;

-- 내 알림 설정 읽기: 20261130000200 정의에 가입 요청 메일 칸만 더했다(반환형이 바뀌어 지우고 다시 만든다).
drop function public.get_my_notification_preferences(uuid);
create function public.get_my_notification_preferences(p_academy_id uuid)
returns table (
  email text,
  morning_email boolean,
  email_join_request boolean,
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
    coalesce(preference.email_join_request, false),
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
revoke all on function public.get_my_notification_preferences(uuid) from public, anon;
grant execute on function public.get_my_notification_preferences(uuid) to authenticated;

-- 알림 받는 사람: 20261130000200 정의에 가입 요청 메일 칸만 더했다(서비스 전용 권한 유지).
drop function public.list_notification_recipients(uuid);
create function public.list_notification_recipients(p_academy_id uuid)
returns table (
  user_id uuid,
  role public.academy_member_role,
  teacher_id uuid,
  email text,
  morning_email boolean,
  email_join_request boolean,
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
    coalesce(preference.email_join_request, false),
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
revoke all on function public.list_notification_recipients(uuid) from public, anon, authenticated;
grant execute on function public.list_notification_recipients(uuid) to service_role;

-- 내 알림 설정 저장: 20261128000000 정의에 가입 요청 메일 인자를 맨 뒤에 더했다. 비우면(이전 앱) 저장된 값을 그대로 둔다.
drop function public.set_my_notification_preferences(uuid, boolean, boolean, boolean, boolean, boolean, boolean, time, time);
create function public.set_my_notification_preferences(
  p_academy_id uuid,
  p_morning_email boolean,
  p_push_lesson_change boolean,
  p_push_consultation boolean,
  p_push_join_request boolean,
  p_push_morning_brief boolean,
  p_quiet_hours_enabled boolean default null,
  p_quiet_start time default null,
  p_quiet_end time default null,
  p_email_join_request boolean default null
)
returns void
language plpgsql
security definer
set search_path = public, private, pg_temp
as $$
begin
  if (select auth.uid()) is null or not private.is_active_academy_member(p_academy_id) then
    raise exception '이 작업을 할 권한이 없습니다. 알림 설정은 학원 구성원만 바꿀 수 있습니다.';
  end if;

  if p_quiet_start is not null and p_quiet_start = p_quiet_end then
    raise exception '방해 금지 시작과 끝 시각을 다르게 정해 주세요.';
  end if;

  insert into public.notification_preferences (
    academy_id, user_id, morning_email, push_lesson_change, push_consultation,
    push_join_request, push_morning_brief, quiet_hours_enabled, quiet_start, quiet_end, email_join_request, updated_at
  )
  values (
    p_academy_id, (select auth.uid()),
    coalesce(p_morning_email, true), coalesce(p_push_lesson_change, true), coalesce(p_push_consultation, true),
    coalesce(p_push_join_request, true), coalesce(p_push_morning_brief, true),
    coalesce(p_quiet_hours_enabled, true), coalesce(p_quiet_start, '22:00'), coalesce(p_quiet_end, '08:00'), coalesce(p_email_join_request, false), now()
  )
  on conflict (academy_id, user_id)
  do update set
    morning_email = excluded.morning_email,
    push_lesson_change = excluded.push_lesson_change,
    push_consultation = excluded.push_consultation,
    push_join_request = excluded.push_join_request,
    push_morning_brief = excluded.push_morning_brief,
    quiet_hours_enabled = coalesce(p_quiet_hours_enabled, public.notification_preferences.quiet_hours_enabled),
    quiet_start = coalesce(p_quiet_start, public.notification_preferences.quiet_start),
    quiet_end = coalesce(p_quiet_end, public.notification_preferences.quiet_end),
    email_join_request = coalesce(p_email_join_request, public.notification_preferences.email_join_request),
    updated_at = excluded.updated_at;
end;
$$;
revoke all on function public.set_my_notification_preferences(uuid, boolean, boolean, boolean, boolean, boolean, boolean, time, time, boolean) from public, anon;
grant execute on function public.set_my_notification_preferences(uuid, boolean, boolean, boolean, boolean, boolean, boolean, time, time, boolean) to authenticated;

commit;

notify pgrst, 'reload schema';
