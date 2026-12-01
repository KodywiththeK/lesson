-- 회차권 1회를 반 회차 2개로 나누기 (2026-12-01 Kody 결정).
--
-- 정한 것: 결제한 회차 중 아직 예약되지 않은 회차만 고른 수만큼 나눈다. 나눈 1회는 반 회차 2개가 되어 회차권 칸이 1개 늘어난다.
-- 개인레슨을 등록할 때 "반 회차로 사용"을 고른 수업만 반 회차를 쓴다. 반 회차 수업의 급여는 원래 1회 단가의 절반,
-- 환불은 반 회차를 0.5회로 센다.
--
-- 반 회차 수는 회차권 칸에 따로 저장하지 않고, 나누기 기록(lesson_ticket_splits)과 반 회차 수업(lesson_events.ticket_half_session)에서
-- 그때그때 계산한다(private_lesson_grant_half_counts). 환불·회수 조정 같은 기존 기능이 별도 칸을 맞출 필요가 없게 하려는 것이다.
--
-- 다시 만드는 함수(최신 정의를 옮기고 표시한 곳만 바꾼다)
--   private.private_lesson_grant_available_count  (20261114000300) 일반 수업 가능 회차에서 반 회차를 뺀다
--   private.guard_private_lesson_reservation      (20261114000600) 반 회차 수업은 반 회차 가능 수로 검사하고 반 회차가 있는 권에 배정
--   private.assign_private_ticket_usage           (20261114000600) 반 회차 수업은 서비스 회차로 차감하지 않는다
--   private.lesson_ticket_refund_context          (20261027144316) 반 회차를 0.5회로 계산
--   private.calculate_verified_payroll_breakdown  (20261114000500) 반 회차 수업은 1회 단가의 절반

create table public.lesson_ticket_splits (
  id uuid primary key default gen_random_uuid(),
  academy_id uuid not null references public.academies (id) on delete cascade,
  lesson_ticket_grant_id uuid not null references public.lesson_ticket_grants (id) on delete cascade,
  split_count integer not null check (split_count > 0),
  reason text not null check (btrim(reason) <> ''),
  created_by uuid references public.profiles (id),
  created_at timestamptz not null default now()
);
create index lesson_ticket_splits_grant_idx on public.lesson_ticket_splits (lesson_ticket_grant_id);
alter table public.lesson_ticket_splits enable row level security;
revoke all on public.lesson_ticket_splits from anon;
revoke insert, update, delete on public.lesson_ticket_splits from authenticated;
create policy "lesson_ticket_splits_select_owner_desk" on public.lesson_ticket_splits
  for select to authenticated
  using (private.has_academy_role(academy_id,
    array['owner'::public.academy_member_role, 'desk'::public.academy_member_role]));

alter table public.lesson_events
  add column if not exists ticket_half_session boolean not null default false;
alter table public.lesson_events
  add constraint lesson_events_ticket_half_session_check
  check (not ticket_half_session or (lesson_kind = 'private' and counts_for_ticket));

-- 회차권 하나의 반 회차: 나눈 총수(2 × 나눈 회수), 출석으로 쓴 수, 예약된(출결 전) 수.
create function private.private_lesson_grant_half_counts(
  p_grant_id uuid, p_exclude_event_id uuid default null,
  out half_total integer, out half_used integer, out half_reserved integer
) language plpgsql stable security definer
set search_path = public, private, pg_temp as $$
begin
  half_total := 0; half_used := 0; half_reserved := 0;
  -- 대부분의 회차권은 나눈 적이 없다. 반 회차 수업은 나눈 회차권에만 생기므로 바로 끝낸다.
  if not exists (select 1 from public.lesson_ticket_splits split where split.lesson_ticket_grant_id = p_grant_id) then
    return;
  end if;
  select 2 * coalesce(sum(split.split_count), 0) into half_total
  from public.lesson_ticket_splits split where split.lesson_ticket_grant_id = p_grant_id;
  -- 수업 쪽 색인(ticket_grant_id)으로 반 회차 수업을 찾고, 출석으로 쓴 것과 출결 전 예약을 나눈다.
  select
    count(*) filter (where exists (select 1 from public.lesson_ticket_usages usage
      where usage.academy_id = event.academy_id and usage.lesson_event_id = event.id)),
    count(*) filter (where event.status = 'scheduled'
      and (p_exclude_event_id is null or event.id <> p_exclude_event_id)
      and not exists (select 1 from public.attendance_records attendance
        where attendance.academy_id = event.academy_id
          and attendance.lesson_event_id = event.id
          and attendance.status in ('present', 'absent')))
  into half_used, half_reserved
  from public.lesson_events event
  where event.ticket_grant_id = p_grant_id and event.lesson_kind = 'private' and event.ticket_half_session;
end;
$$;
revoke all on function private.private_lesson_grant_half_counts(uuid, uuid) from public, anon, authenticated;

create or replace function private.private_lesson_grant_available_count(
  p_grant_id uuid, p_lesson_date date,
  p_exclude_event_id uuid default null, p_ignore_period boolean default false
) returns integer language sql volatile security definer
set search_path = public, private, pg_temp as $$
  select case when grant_row.payment_status not in ('payment-pending', 'paid') then 0 else greatest(0,
    case when exists (select 1 from public.lesson_ticket_registrations registration
      where registration.lesson_ticket_grant_id = grant_row.id
        and not registration.is_service and registration.refunded_at is null
        and (p_ignore_period or (registration.registered_at <= p_lesson_date
          and registration.valid_until >= p_lesson_date)))
      then grant_row.remaining_count - grant_row.service_remaining_count
        - (half.half_total - half.half_used) else 0 end
    + coalesce((select sum(registration.service_remaining_count)::integer
      from public.lesson_ticket_registrations registration
      where registration.lesson_ticket_grant_id = grant_row.id
        and registration.is_service and registration.refunded_at is null
        and (p_ignore_period or (registration.registered_at <= p_lesson_date
          and registration.valid_until >= p_lesson_date))), 0)
    - (private.private_lesson_grant_reserved_count(grant_row.id, p_exclude_event_id) - half.half_reserved)) end
  from public.lesson_ticket_grants grant_row
  cross join lateral private.private_lesson_grant_half_counts(grant_row.id, p_exclude_event_id) half
  where grant_row.id = p_grant_id;
$$;

-- 반 회차 수업에 쓸 수 있는 반 회차 수. 결제 회차가 그 날짜에 유효해야 한다.
create function private.private_lesson_grant_half_available_count(
  p_grant_id uuid, p_lesson_date date, p_exclude_event_id uuid default null
) returns integer language sql volatile security definer
set search_path = public, private, pg_temp as $$
  select case when grant_row.payment_status not in ('payment-pending', 'paid') or not exists (
      select 1 from public.lesson_ticket_registrations registration
      where registration.lesson_ticket_grant_id = grant_row.id
        and not registration.is_service and registration.refunded_at is null
        and registration.registered_at <= p_lesson_date and registration.valid_until >= p_lesson_date)
    then 0 else greatest(0, half.half_total - half.half_used - half.half_reserved) end
  from public.lesson_ticket_grants grant_row
  cross join lateral private.private_lesson_grant_half_counts(grant_row.id, p_exclude_event_id) half
  where grant_row.id = p_grant_id;
$$;
revoke all on function private.private_lesson_grant_half_available_count(uuid, date, uuid) from public, anon, authenticated;

create function private.pick_private_lesson_half_grant(
  p_academy_id uuid, p_student_id uuid, p_instrument_id text,
  p_lesson_date date, p_exclude_event_id uuid default null
) returns uuid language sql volatile security definer
set search_path = public, private, pg_temp as $$
  select grant_row.id from public.lesson_ticket_grants grant_row
  where grant_row.academy_id = p_academy_id and grant_row.student_id = p_student_id
    and grant_row.instrument_id = p_instrument_id
    and private.private_lesson_grant_half_available_count(grant_row.id, p_lesson_date, p_exclude_event_id) > 0
  order by grant_row.registered_at, grant_row.created_at, grant_row.id
  limit 1;
$$;
revoke all on function private.pick_private_lesson_half_grant(uuid, uuid, text, date, uuid) from public, anon, authenticated;

CREATE OR REPLACE FUNCTION private.guard_private_lesson_reservation()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'private', 'pg_temp'
AS $$
declare
  v_date date;
  v_grant public.lesson_ticket_grants%rowtype;
  v_existing_reservation boolean := false;
  v_exclude_id uuid := case when tg_op = 'UPDATE' then new.id else null end;
begin
  if tg_op = 'DELETE' then
    if old.lesson_kind = 'private' then
      raise exception '개인레슨은 직접 삭제할 수 없습니다. 시간표의 일정 삭제 기능을 사용해 주세요.';
    end if;
    return old;
  end if;
  if tg_op = 'UPDATE' and old.lesson_kind = 'private'
    and current_setting('app.private_lesson_mutation', true) is distinct from '1' then
    raise exception '개인레슨 일정 수정·삭제는 시간표 기능에서 처리해 주세요.';
  end if;
  if new.lesson_kind <> 'private' or new.status <> 'scheduled' then return new; end if;
  if tg_op = 'UPDATE' and old.status = 'scheduled'
    and old.student_id = new.student_id and old.instrument_id = new.instrument_id
    and old.starts_at = new.starts_at and old.ends_at = new.ends_at
    and old.teacher_id is not distinct from new.teacher_id
    and old.ticket_half_session = new.ticket_half_session then return new; end if;
  if tg_op = 'UPDATE' and old.lesson_kind = 'private'
    and old.ticket_half_session is distinct from new.ticket_half_session then
    raise exception '반 회차 여부는 바꿀 수 없습니다. 일정을 지우고 다시 등록해 주세요.';
  end if;

  if new.teacher_id is null or not exists (
    select 1 from public.teachers teacher
    where teacher.id = new.teacher_id and teacher.academy_id = new.academy_id
      and teacher.status = 'employed'
  ) then raise exception '이 학원의 재직 선생님을 선택해 주세요.'; end if;
  v_date := (new.starts_at at time zone 'Asia/Seoul')::date;
  perform pg_advisory_xact_lock(hashtextextended(
    new.academy_id::text || ':' || new.student_id::text || ':' || new.instrument_id, 0));
  if tg_op = 'INSERT' then new.ticket_session_number := null; end if;
  if tg_op = 'UPDATE' and old.ticket_grant_id is not null then
    if new.ticket_grant_id is distinct from old.ticket_grant_id then
      raise exception '기존 레슨의 회차권을 다른 권으로 바꿀 수 없습니다.';
    end if;
    v_existing_reservation := old.status = 'scheduled' and not exists (
      select 1 from public.attendance_records attendance
      where attendance.academy_id = old.academy_id
        and attendance.lesson_event_id = old.id);
    if new.ticket_session_number is distinct from old.ticket_session_number then
      raise exception '기존 레슨의 회차 번호를 직접 바꿀 수 없습니다.';
    end if;
  else
    new.ticket_grant_id := case
      when new.ticket_half_session then private.pick_private_lesson_half_grant(
        new.academy_id, new.student_id, new.instrument_id, v_date, v_exclude_id)
      else private.pick_private_lesson_ticket_grant(
        new.academy_id, new.student_id, new.instrument_id, v_date, v_exclude_id)
    end;
  end if;
  select * into v_grant from public.lesson_ticket_grants grant_row
  where grant_row.id = new.ticket_grant_id and grant_row.academy_id = new.academy_id
    and grant_row.student_id = new.student_id and grant_row.instrument_id = new.instrument_id
  for update;
  if not found and new.ticket_half_session then
    raise exception '나눈 반 회차가 남아 있지 않습니다. 회차권 목록에서 먼저 회차를 나눠 주세요.';
  end if;
  if not found then
    raise exception '예약 가능한 회차권이 없습니다. 회차권을 등록하고 입금대기로 바꾼 뒤 다시 시도해 주세요.';
  end if;
  if not exists (select 1 from public.lesson_ticket_registrations registration
    where registration.lesson_ticket_grant_id = v_grant.id
      and registration.refunded_at is null
      and registration.registered_at <= v_date
      and registration.valid_until >= v_date) then
    raise exception '연결된 회차권의 유효기간 밖으로는 일정을 이동할 수 없습니다.';
  end if;
  if not v_existing_reservation and (case when new.ticket_half_session
      then private.private_lesson_grant_half_available_count(v_grant.id, v_date, v_exclude_id)
      else private.private_lesson_grant_available_count(v_grant.id, v_date, v_exclude_id) end) < 1 then
    raise exception '%', case when new.ticket_half_session
      then '나눈 반 회차가 남아 있지 않습니다. 회차권 목록에서 먼저 회차를 나눠 주세요.'
      else '예약 가능한 회차권이 없습니다. 회차권을 등록하고 입금대기로 바꾼 뒤 다시 시도해 주세요.' end;
  end if;
  new.ticket_total_count := case when tg_op = 'INSERT'
    then v_grant.total_granted_count
    else coalesce(old.ticket_total_count, v_grant.total_granted_count) end;
  if new.ticket_session_number is null then
    select number into new.ticket_session_number
    from generate_series(1, v_grant.total_granted_count) as number
    where not exists (
      select 1 from public.lesson_events event
      left join public.attendance_records attendance
        on attendance.academy_id = event.academy_id
        and attendance.lesson_event_id = event.id
      where event.ticket_grant_id = v_grant.id
        and event.ticket_session_number = number
        and event.status = 'scheduled'
        and (attendance.status is null or attendance.status = 'present')
        and event.id <> new.id
    ) order by number limit 1;
  end if;
  if new.ticket_session_number is null then
    raise exception '회차권의 회차 번호를 배정할 수 없습니다.';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(
    'teacher:' || new.academy_id::text || ':' || new.teacher_id::text, 0));
  if exists (
    select 1 from public.lesson_events event
    where event.academy_id = new.academy_id and event.lesson_kind = 'private'
      and event.status = 'scheduled' and event.teacher_id = new.teacher_id
      and event.id <> new.id and event.starts_at < new.ends_at
      and event.ends_at > new.starts_at
  ) then raise exception '같은 선생님의 개인레슨 시간이 겹칩니다.'; end if;
  return new;
end;
$$;

CREATE OR REPLACE FUNCTION private.assign_private_ticket_usage()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'private', 'pg_temp'
AS $$
declare
  v_grant public.lesson_ticket_grants%rowtype;
  v_lesson public.lesson_events%rowtype;
  v_registration public.lesson_ticket_registrations%rowtype;
  v_lesson_date date;
begin
  select * into v_grant from public.lesson_ticket_grants
  where id = new.lesson_ticket_grant_id and academy_id = new.academy_id
    and student_id = new.student_id and instrument_id = new.instrument_id for update;
  if not found then raise exception '출석에 연결된 회차권 범위가 올바르지 않습니다.'; end if;
  select * into v_lesson from public.lesson_events
  where id = new.lesson_event_id and academy_id = new.academy_id
    and student_id = new.student_id and instrument_id = new.instrument_id;
  if not found then raise exception '출석 수업을 찾을 수 없습니다.'; end if;
  if v_lesson.ticket_grant_id is distinct from new.lesson_ticket_grant_id then
    raise exception '출석은 예약된 회차권에서만 차감할 수 있습니다.';
  end if;
  v_lesson_date := (v_lesson.starts_at at time zone 'Asia/Seoul')::date;
  select * into v_registration from public.lesson_ticket_registrations
  where lesson_ticket_grant_id = v_grant.id and is_service
    and not v_lesson.ticket_half_session
    and refunded_at is null and service_remaining_count > 0
    and registered_at <= v_lesson_date and valid_until >= v_lesson_date
  order by registered_at, created_at, id limit 1 for update;
  if found then
    update public.lesson_ticket_registrations
    set service_remaining_count = service_remaining_count - 1 where id = v_registration.id;
    update public.lesson_ticket_grants
    set service_remaining_count = service_remaining_count - 1 where id = v_grant.id;
    new.funding_kind := 'service';
    new.funding_registration_id := v_registration.id;
  else
    if v_grant.remaining_count < v_grant.service_remaining_count or not exists (
      select 1 from public.lesson_ticket_registrations registration
      where registration.lesson_ticket_grant_id = v_grant.id
        and not registration.is_service and registration.refunded_at is null
        and registration.registered_at <= v_lesson_date
        and registration.valid_until >= v_lesson_date
    ) then raise exception '수업 날짜에 사용할 수 있는 회차권이 없습니다.'; end if;
    new.funding_kind := 'paid';
    select id into new.funding_registration_id from public.lesson_ticket_registrations
    where lesson_ticket_grant_id = v_grant.id and not is_service and refunded_at is null
      and registered_at <= v_lesson_date and valid_until >= v_lesson_date
    order by registered_at, created_at, id limit 1;
  end if;
  return new;
end;
$$;

create or replace function private.lesson_ticket_refund_context(
  p_academy_id uuid, p_ticket_id uuid,
  out policy text, out total_granted_count integer, out remaining_count integer,
  out student_id uuid, out instrument_id text, out used_count integer,
  out eligible boolean, out refund_amount integer, out can_delete_as_mistake boolean
) language plpgsql security definer
set search_path = public, private, pg_temp as $$
declare
  v_grant public.lesson_ticket_grants%rowtype;
  v_paid_total bigint;
  v_quote record;
  v_half record;
begin
  select * into v_grant from public.lesson_ticket_grants
  where academy_id = p_academy_id and id = p_ticket_id;
  if not found then raise exception '이미 삭제되었거나 찾을 수 없습니다.'; end if;
  policy := private.lesson_ticket_refund_policy(p_academy_id);
  -- 나눈 반 회차는 0.5회로 센다(2026-12-01 결정). 아래 계산은 반 회차 단위(×2)로 비율을 구한다.
  select * into v_half from private.private_lesson_grant_half_counts(p_ticket_id);
  total_granted_count := v_grant.total_granted_count - v_grant.service_total_count - v_half.half_total / 2;
  remaining_count := v_grant.remaining_count - v_grant.service_remaining_count;
  student_id := v_grant.student_id;
  instrument_id := v_grant.instrument_id;
  select coalesce(sum(original_paid_amount), 0) into v_paid_total
  from public.lesson_ticket_registrations
  where lesson_ticket_grant_id = p_ticket_id and not is_service and refunded_at is null;
  select * into v_quote from private.lesson_ticket_refund_quote(
    policy, total_granted_count * 2, remaining_count * 2 - (v_half.half_total - v_half.half_used), v_paid_total);
  used_count := v_quote.used_count / 2;
  eligible := v_quote.eligible and total_granted_count > 0;
  refund_amount := v_quote.refund_amount;
  can_delete_as_mistake := total_granted_count > 0
    and v_half.half_total = 0
    and remaining_count >= total_granted_count
    and not exists (select 1 from public.lesson_ticket_usages usage
      where usage.lesson_ticket_grant_id = p_ticket_id
        and usage.funding_kind = 'paid' and not usage.funding_refunded);
end;
$$;

create or replace function private.calculate_verified_payroll_breakdown(
  p_academy_id uuid, p_teacher_id uuid, p_month text, p_share integer
) returns table(expected_base integer, student_breakdown jsonb)
language sql volatile set search_path = public, private, pg_temp as $$
  with month_events as materialized (
    select event.id, event.student_id, event.teacher_id, event.instrument_name, event.lesson_kind,
      event.origin, event.starts_at,
      coalesce(nullif(btrim(student.name), ''), '이름 없음') as student_name,
      coalesce(attendance.status, 'scheduled') as attendance_status,
      coalesce(snapshot.amount, enrollment.final_monthly_fee, 0) as academy_fee,
      registration.original_paid_amount::numeric / nullif(registration.granted_count, 0)
        * case when event.ticket_half_session then 0.5 else 1 end as private_fee
    from public.lesson_events event
    left join public.students student on student.academy_id = event.academy_id and student.id = event.student_id
    left join public.student_instruments enrollment on enrollment.academy_id = event.academy_id and enrollment.id = event.student_instrument_id
    left join public.attendance_records attendance on attendance.academy_id = event.academy_id
      and attendance.lesson_event_id = event.id and attendance.student_id = event.student_id
    left join lateral (
      select amount from public.fixed_income_snapshots snapshot_row
      where snapshot_row.academy_id = event.academy_id and snapshot_row.month = p_month
        and snapshot_row.student_id = event.student_id and snapshot_row.instrument_name = event.instrument_name
      order by snapshot_row.id desc limit 1
    ) snapshot on event.lesson_kind <> 'private'
    left join lateral (
      select registration_row.original_paid_amount, registration_row.granted_count
      from public.lesson_ticket_registrations registration_row
      join public.lesson_ticket_grants grant_row on grant_row.academy_id = registration_row.academy_id
        and grant_row.id = registration_row.lesson_ticket_grant_id
      where registration_row.academy_id = event.academy_id and grant_row.student_id = event.student_id
        and grant_row.instrument_name = event.instrument_name and registration_row.granted_count > 0
        and registration_row.original_paid_amount > 0
        and grant_row.payment_status <> 'cancelled'
        and registration_row.registered_at <= (event.starts_at at time zone 'Asia/Seoul')::date
        and registration_row.valid_until >= (event.starts_at at time zone 'Asia/Seoul')::date
      order by registration_row.registered_at desc, registration_row.id asc limit 1
    ) registration on event.lesson_kind = 'private'
    where event.academy_id = p_academy_id and event.status = 'scheduled'
      and event.starts_at >= (p_month || '-01')::date::timestamp at time zone 'Asia/Seoul'
      and event.starts_at < ((p_month || '-01')::date + interval '1 month') at time zone 'Asia/Seoul'
  ), denominators as (
    select student_id, instrument_name,
      greatest(count(*) filter (where lesson_kind = 'academy' and coalesce(origin, 'regular') in ('regular', 'rescheduled')),
        count(*) filter (where lesson_kind <> 'private' and attendance_status = 'present'), 1) as divisor
    from month_events where lesson_kind <> 'private' group by student_id, instrument_name
  ), teacher_lessons as (
    select event.*, case when event.lesson_kind = 'private' then event.private_fee
      else event.academy_fee::numeric / denominator.divisor end as lesson_revenue
    from month_events event left join denominators denominator using (student_id, instrument_name)
    where event.teacher_id = p_teacher_id and event.attendance_status = 'present'
  ), groups as (
    select student_id, instrument_name, min(student_name) as student_name, count(*)::integer as lesson_count,
      array_agg(to_char(starts_at at time zone 'Asia/Seoul', 'YYYY-MM-DD') order by starts_at, id) as dates,
      sum(coalesce(lesson_revenue, 0) * p_share / 100) as raw_amount,
      bool_or((lesson_kind = 'private' and private_fee is null) or (lesson_kind <> 'private' and academy_fee <= 0)) as missing_fee
    from teacher_lessons group by student_id, instrument_name
  ), totals as (
    select floor(round(coalesce(sum(raw_amount), 0), 6))::integer as base,
      coalesce(sum(floor(raw_amount)), 0)::integer as floors,
      coalesce(bool_or(missing_fee), false) as missing_fee from groups
  ), ranked as (
    select groups.*, row_number() over (order by raw_amount - floor(raw_amount) desc,
      student_id::text collate "C", instrument_name collate "C") as rank from groups
  )
  select totals.base,
    case when totals.missing_fee then null else coalesce((
      select jsonb_agg(jsonb_build_object('studentId', ranked.student_id, 'studentName', ranked.student_name,
        'instrumentName', ranked.instrument_name, 'count', ranked.lesson_count, 'dates', to_jsonb(ranked.dates),
        'amount', floor(ranked.raw_amount)::integer + case when ranked.rank <= totals.base - totals.floors then 1 else 0 end)
        order by ranked.student_id, ranked.instrument_name collate "C") from ranked
    ), '[]'::jsonb) end
  from totals;
$$;
revoke all on function private.calculate_verified_payroll_breakdown(uuid, uuid, text, integer) from public, anon, authenticated;

-- 회차 나누기: 결제 회차 중 예약되지 않은 회차를 고른 수만큼 반 회차 2개씩으로 바꾼다.
create function public.split_lesson_ticket_sessions(
  p_academy_id uuid, p_ticket_id uuid, p_count integer, p_reason text
) returns jsonb language plpgsql security definer
set search_path = public, private, pg_temp as $$
declare
  v_grant public.lesson_ticket_grants%rowtype;
  v_half record;
  v_reason text := btrim(coalesce(p_reason, ''));
  v_splittable integer;
begin
  if (select auth.uid()) is null or not private.has_academy_role(p_academy_id,
    array['owner'::public.academy_member_role, 'desk'::public.academy_member_role]) then
    raise exception '회차를 나눌 권한이 없습니다.';
  end if;
  if p_count is null or p_count < 1 then raise exception '나눌 회수는 1회 이상이어야 합니다.'; end if;
  if v_reason = '' then raise exception '나누는 사유를 입력해 주세요.'; end if;

  select * into v_grant from public.lesson_ticket_grants
  where academy_id = p_academy_id and id = p_ticket_id;
  if not found then raise exception '회차권을 찾지 못했습니다. 목록을 새로고침해 주세요.'; end if;
  -- 예약·출석과 같은 잠금 순서(원생·악기 → 회차권)로 동시 예약과 겹치지 않게 한다.
  perform pg_advisory_xact_lock(hashtextextended(
    p_academy_id::text || ':' || v_grant.student_id::text || ':' || v_grant.instrument_id, 0));
  select * into v_grant from public.lesson_ticket_grants
  where academy_id = p_academy_id and id = p_ticket_id for update;
  if v_grant.payment_status not in ('payment-pending', 'paid') then
    raise exception '입금대기·입금완료 회차권만 나눌 수 있습니다.';
  end if;

  select * into v_half from private.private_lesson_grant_half_counts(p_ticket_id);
  v_splittable := v_grant.remaining_count - v_grant.service_remaining_count
    - (v_half.half_total - v_half.half_used)
    - (private.private_lesson_grant_reserved_count(p_ticket_id) - v_half.half_reserved);
  if v_splittable < p_count then
    raise exception '나눌 수 있는 결제 회차가 부족합니다. 예약되지 않은 결제 회차는 %회입니다.', greatest(v_splittable, 0);
  end if;

  update public.lesson_ticket_grants
  set total_granted_count = total_granted_count + p_count,
    remaining_count = remaining_count + p_count
  where id = p_ticket_id and academy_id = p_academy_id;
  insert into public.lesson_ticket_splits (academy_id, lesson_ticket_grant_id, split_count, reason, created_by)
  values (p_academy_id, p_ticket_id, p_count, v_reason, (select auth.uid()));
  insert into public.lesson_ticket_adjustments (
    academy_id, lesson_ticket_grant_id, student_id, instrument_id,
    previous_remaining_count, delta_count, next_remaining_count, adjustment_reason, adjusted_at, adjusted_by
  ) values (
    p_academy_id, p_ticket_id, v_grant.student_id, v_grant.instrument_id,
    v_grant.remaining_count, p_count, v_grant.remaining_count + p_count,
    '회차 나누기: ' || v_reason, now(), (select auth.uid())
  );
  insert into public.audit_events (academy_id, actor_id, event_type, entity_table, entity_id, reason, metadata)
  values (p_academy_id, (select auth.uid()), 'lesson_ticket.sessions_split', 'lesson_ticket_grants',
    p_ticket_id::text, v_reason, jsonb_build_object('split_count', p_count,
      'half_sessions_added', 2 * p_count));

  return jsonb_build_object('ticket_id', p_ticket_id, 'split_count', p_count,
    'total_granted_count', v_grant.total_granted_count + p_count,
    'remaining_count', v_grant.remaining_count + p_count);
end;
$$;
revoke all on function public.split_lesson_ticket_sessions(uuid, uuid, integer, text) from public, anon;
grant execute on function public.split_lesson_ticket_sessions(uuid, uuid, integer, text) to authenticated;

-- 예약 가능 회차 조회에 반 회차 가능 수를 더한다(반환 칸이 바뀌어 다시 만든다). 나머지는 20261028055929 정의 그대로다.
drop function public.get_private_lesson_availability(uuid, date);
create function public.get_private_lesson_availability(
  p_academy_id uuid, p_lesson_date date
) returns table (student_id uuid, instrument_id text, remaining_count integer,
  reserved_count integer, available_count integer, half_available_count integer)
language plpgsql volatile security definer
set search_path = public, private, pg_temp as $$
begin
  if (select auth.uid()) is null or not private.has_academy_role(p_academy_id,
    array['owner'::public.academy_member_role, 'desk'::public.academy_member_role]) then
    raise exception '개인레슨 예약 가능 회차를 조회할 권한이 없습니다.';
  end if;
  if p_lesson_date is null then raise exception '레슨 날짜를 선택해 주세요.'; end if;
  return query
  select grant_row.student_id, grant_row.instrument_id,
    sum(grant_row.remaining_count)::integer,
    sum(private.private_lesson_grant_reserved_count(grant_row.id))::integer,
    private.private_lesson_available_count(p_academy_id, grant_row.student_id,
      grant_row.instrument_id, p_lesson_date),
    sum(private.private_lesson_grant_half_available_count(grant_row.id, p_lesson_date))::integer
  from public.lesson_ticket_grants grant_row
  where grant_row.academy_id = p_academy_id
  group by grant_row.student_id, grant_row.instrument_id;
end;
$$;
revoke all on function public.get_private_lesson_availability(uuid, date) from public, anon;
grant execute on function public.get_private_lesson_availability(uuid, date) to authenticated;

notify pgrst, 'reload schema';
