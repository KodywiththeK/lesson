-- 개인레슨 일정 수정에서 이 수업 회차를 반 회차로 나누고 되돌린다 (2026-12-01 Kody 결정).
--
-- 정한 것
-- - 나누기: 이 수업이 쓰는 1회를 반 회차 2개로 나눈다. 이 수업은 반 회차 하나를 쓰고, 나머지 반 회차는 남는다.
--   원하면 나머지 반 회차 수업 일정도 같은 요청에서 만든다(실패하면 모두 되돌림).
-- - 되돌리기: 짝이 되는 나머지 반 회차를 아직 예약·사용하지 않았을 때만 다시 일반 1회로 합친다.
-- 두 함수는 이 수업의 시간·선생님 수정(update_private_lesson_event)까지 한 트랜잭션에서 한다. 하나라도 실패하면 모두 되돌린다.
-- 급여(1회 단가의 절반)·환불(0.5회)·차감 규칙은 20261202100000 그대로다.
--
-- 다시 만드는 함수: private.guard_private_lesson_reservation (20261202100000)
--   반 회차 여부는 위 두 함수가 켠 설정(app.private_lesson_half_change)이 있을 때만 바꾸고, 바꾸면 회차 표시 총수를 새로 맞춘다.

alter table public.lesson_ticket_splits
  add column if not exists lesson_event_id uuid references public.lesson_events (id) on delete set null;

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
  -- 반 회차 여부는 일정 수정의 나누기·되돌리기(split/merge_private_lesson_session)만 바꾼다.
  if tg_op = 'UPDATE' and old.lesson_kind = 'private'
    and old.ticket_half_session is distinct from new.ticket_half_session
    and current_setting('app.private_lesson_half_change', true) is distinct from '1' then
    raise exception '반 회차 여부는 일정 수정의 나누기·되돌리기로만 바꿀 수 있습니다.';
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
      or old.ticket_half_session is distinct from new.ticket_half_session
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

-- 반 회차 여부 바꾸기: 예약 검사가 허락하는 설정을 이 갱신 동안만 켠다.
create function private.set_private_lesson_half_session(p_event_id uuid, p_value boolean)
returns void language plpgsql security definer
set search_path = public, private, pg_temp as $$
begin
  perform set_config('app.private_lesson_mutation', '1', true);
  perform set_config('app.private_lesson_half_change', '1', true);
  update public.lesson_events set ticket_half_session = p_value where id = p_event_id;
  perform set_config('app.private_lesson_half_change', '', true);
  perform set_config('app.private_lesson_mutation', '', true);
end;
$$;
revoke all on function private.set_private_lesson_half_session(uuid, boolean) from public, anon, authenticated;

create function public.split_private_lesson_session(
  p_academy_id uuid, p_event_id uuid, p_teacher_id uuid, p_starts_at timestamptz, p_ends_at timestamptz,
  p_reason text default null,
  p_second_starts_at timestamptz default null, p_second_ends_at timestamptz default null
) returns jsonb language plpgsql security definer
set search_path = public, private, pg_temp as $$
declare
  v_lesson public.lesson_events%rowtype;
  v_grant public.lesson_ticket_grants%rowtype;
  v_second_id uuid;
  v_half record;
  v_reason text := '개인레슨 일정에서 이 수업 회차를 반으로 나눔';
begin
  if (select auth.uid()) is null or not private.has_academy_role(p_academy_id,
    array['owner'::public.academy_member_role, 'desk'::public.academy_member_role]) then
    raise exception '회차를 나눌 권한이 없습니다.';
  end if;
  if (p_second_starts_at is null) <> (p_second_ends_at is null)
    or (p_second_starts_at is not null and p_second_ends_at <= p_second_starts_at) then
    raise exception '나머지 반 회차 일정의 시작·종료 시간을 확인해 주세요.';
  end if;

  select * into v_lesson from public.lesson_events
  where academy_id = p_academy_id and id = p_event_id
    and lesson_kind = 'private' and status = 'scheduled' and counts_for_ticket;
  if not found then raise exception '나눌 예정 개인레슨을 찾지 못했습니다.'; end if;
  -- 예약·출석과 같은 잠금 순서(원생·악기 → 일정 → 회차권)로 동시 작업과 겹치지 않게 한다.
  perform pg_advisory_xact_lock(hashtextextended(
    p_academy_id::text || ':' || v_lesson.student_id::text || ':' || v_lesson.instrument_id, 0));
  select * into v_lesson from public.lesson_events where id = p_event_id for update;
  if v_lesson.ticket_half_session then raise exception '이미 반 회차 수업입니다.'; end if;
  if exists (select 1 from public.attendance_records
    where academy_id = p_academy_id and lesson_event_id = p_event_id) then
    raise exception '출결을 먼저 취소한 뒤 나눠 주세요.';
  end if;
  select * into v_grant from public.lesson_ticket_grants
  where academy_id = p_academy_id and id = v_lesson.ticket_grant_id for update;
  if not found or v_grant.payment_status not in ('payment-pending', 'paid') then
    raise exception '입금대기·입금완료 회차권의 수업만 나눌 수 있습니다.';
  end if;
  -- 회차권 목록의 나누기와 같은 규칙: 이 수업이 쓰는 회차가 결제 회차여야 한다(서비스 회차는 나누지 않는다).
  select * into v_half from private.private_lesson_grant_half_counts(v_grant.id);
  if v_grant.remaining_count - v_grant.service_remaining_count - (v_half.half_total - v_half.half_used)
    - (private.private_lesson_grant_reserved_count(v_grant.id) - v_half.half_reserved - 1) < 1 then
    raise exception '이 수업에 쓸 결제 회차가 남아 있지 않아 나눌 수 없습니다. 서비스 회차는 나누지 않습니다.';
  end if;

  update public.lesson_ticket_grants
  set total_granted_count = total_granted_count + 1, remaining_count = remaining_count + 1
  where id = v_grant.id;
  insert into public.lesson_ticket_splits (academy_id, lesson_ticket_grant_id, split_count, reason, created_by, lesson_event_id)
  values (p_academy_id, v_grant.id, 1, v_reason, (select auth.uid()), p_event_id);
  insert into public.lesson_ticket_adjustments (
    academy_id, lesson_ticket_grant_id, student_id, instrument_id,
    previous_remaining_count, delta_count, next_remaining_count, adjustment_reason, adjusted_at, adjusted_by
  ) values (
    p_academy_id, v_grant.id, v_grant.student_id, v_grant.instrument_id,
    v_grant.remaining_count, 1, v_grant.remaining_count + 1, '회차 나누기: ' || v_reason, now(), (select auth.uid())
  );

  perform private.set_private_lesson_half_session(p_event_id, true);
  -- 이 수업의 시간·선생님을 먼저 고쳐야 나머지 반 회차 수업의 시간 겹침 검사가 새 시간을 본다.
  perform public.update_private_lesson_event(p_academy_id, p_event_id, p_teacher_id, p_starts_at, p_ends_at, p_reason);

  if p_second_starts_at is not null then
    insert into public.lesson_events (
      academy_id, student_id, student_instrument_id, teacher_id, lesson_kind, origin,
      series_id, source_lesson_event_id, counts_for_ticket, ticket_half_session,
      instrument_id, instrument_name, starts_at, ends_at, status, generated_from_enrollment
    ) values (
      p_academy_id, v_lesson.student_id, v_lesson.student_instrument_id, p_teacher_id, 'private', 'private',
      null, null, true, true,
      v_lesson.instrument_id, v_lesson.instrument_name, p_second_starts_at, p_second_ends_at, 'scheduled', false
    ) returning id into v_second_id;
  end if;

  insert into public.audit_events (academy_id, actor_id, event_type, entity_table, entity_id, reason, metadata)
  values (p_academy_id, (select auth.uid()), 'lesson_event.half_split', 'lesson_events', p_event_id::text, v_reason,
    jsonb_build_object('ticket_id', v_grant.id, 'second_event_id', v_second_id));

  return jsonb_build_object('event_id', p_event_id, 'second_event_id', v_second_id);
end;
$$;
revoke all on function public.split_private_lesson_session(uuid, uuid, uuid, timestamptz, timestamptz, text, timestamptz, timestamptz) from public, anon;
grant execute on function public.split_private_lesson_session(uuid, uuid, uuid, timestamptz, timestamptz, text, timestamptz, timestamptz) to authenticated;

create function public.merge_private_lesson_session(
  p_academy_id uuid, p_event_id uuid, p_teacher_id uuid, p_starts_at timestamptz, p_ends_at timestamptz,
  p_reason text default null
) returns jsonb language plpgsql security definer
set search_path = public, private, pg_temp as $$
declare
  v_lesson public.lesson_events%rowtype;
  v_grant public.lesson_ticket_grants%rowtype;
  v_half record;
  v_split public.lesson_ticket_splits%rowtype;
begin
  if (select auth.uid()) is null or not private.has_academy_role(p_academy_id,
    array['owner'::public.academy_member_role, 'desk'::public.academy_member_role]) then
    raise exception '회차를 되돌릴 권한이 없습니다.';
  end if;
  select * into v_lesson from public.lesson_events
  where academy_id = p_academy_id and id = p_event_id
    and lesson_kind = 'private' and status = 'scheduled';
  if not found then raise exception '되돌릴 예정 개인레슨을 찾지 못했습니다.'; end if;
  perform pg_advisory_xact_lock(hashtextextended(
    p_academy_id::text || ':' || v_lesson.student_id::text || ':' || v_lesson.instrument_id, 0));
  select * into v_lesson from public.lesson_events where id = p_event_id for update;
  if not v_lesson.ticket_half_session then raise exception '반 회차 수업이 아닙니다.'; end if;
  if exists (select 1 from public.attendance_records
    where academy_id = p_academy_id and lesson_event_id = p_event_id) then
    raise exception '출결을 먼저 취소한 뒤 되돌려 주세요.';
  end if;
  select * into v_grant from public.lesson_ticket_grants
  where academy_id = p_academy_id and id = v_lesson.ticket_grant_id for update;

  -- 이 수업(예약된 반 회차)과 짝이 될, 예약·사용되지 않은 반 회차가 하나 더 있어야 1회로 합칠 수 있다.
  select * into v_half from private.private_lesson_grant_half_counts(v_grant.id);
  if v_half.half_total - v_half.half_used - v_half.half_reserved < 1 then
    raise exception '나머지 반 회차를 이미 예약했거나 사용해서 되돌릴 수 없습니다.';
  end if;

  -- 이 수업에서 나눈 기록을 먼저, 없으면 가장 최근 나누기 기록을 하나 줄인다.
  select * into v_split from public.lesson_ticket_splits
  where lesson_ticket_grant_id = v_grant.id
  order by (lesson_event_id = p_event_id) desc nulls last, created_at desc, id desc
  limit 1 for update;
  if v_split.split_count > 1 then
    update public.lesson_ticket_splits set split_count = split_count - 1 where id = v_split.id;
  else
    delete from public.lesson_ticket_splits where id = v_split.id;
  end if;

  -- 회차권 총수를 먼저 줄여야 수업의 회차 표시 총수(ticket_total_count)가 줄어든 값으로 맞춰진다.
  update public.lesson_ticket_grants
  set total_granted_count = total_granted_count - 1, remaining_count = remaining_count - 1
  where id = v_grant.id;

  perform private.set_private_lesson_half_session(p_event_id, false);
  perform public.update_private_lesson_event(p_academy_id, p_event_id, p_teacher_id, p_starts_at, p_ends_at, p_reason);
  insert into public.lesson_ticket_adjustments (
    academy_id, lesson_ticket_grant_id, student_id, instrument_id,
    previous_remaining_count, delta_count, next_remaining_count, adjustment_reason, adjusted_at, adjusted_by
  ) values (
    p_academy_id, v_grant.id, v_grant.student_id, v_grant.instrument_id,
    v_grant.remaining_count, -1, v_grant.remaining_count - 1, '반 회차 되돌리기: 개인레슨 일정에서 일반 1회로 합침', now(), (select auth.uid())
  );
  insert into public.audit_events (academy_id, actor_id, event_type, entity_table, entity_id, reason, metadata)
  values (p_academy_id, (select auth.uid()), 'lesson_event.half_merged', 'lesson_events', p_event_id::text,
    '반 회차 되돌리기', jsonb_build_object('ticket_id', v_grant.id));

  return jsonb_build_object('event_id', p_event_id);
end;
$$;
revoke all on function public.merge_private_lesson_session(uuid, uuid, uuid, timestamptz, timestamptz, text) from public, anon;
grant execute on function public.merge_private_lesson_session(uuid, uuid, uuid, timestamptz, timestamptz, text) to authenticated;

notify pgrst, 'reload schema';
