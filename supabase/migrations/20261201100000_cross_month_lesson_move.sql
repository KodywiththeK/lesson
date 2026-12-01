-- 학원레슨 일정을 다른 달로도 옮길 수 있게 한다 (2026-12-01 Kody 결정).
--
-- 1. move_academy_lesson_event: 같은 달 검사를 없앤다. 시작·종료를 모두 null로 보내면 시간 미정으로 옮긴다.
--    달이 바뀌면 그 수업 선생님의 원래 달·옮길 달 급여가 이미 지급됐는지 확인하고, 지급됐으면 막는다.
--    나머지(원래 행 취소 + 새 행, 보강 연결, 감사 기록, 반환 모양)는 20261016090000 정의 그대로다.
-- 2. update_private_lesson_event: 개인레슨은 이미 다른 달로 옮길 수 있었다. 달이나 선생님이 바뀔 때
--    같은 지급 완료 검사를 더한다. 나머지는 20261026130428 정의 그대로다.
-- 3. private.assert_salary_month_open: 두 함수가 함께 쓰는 지급 완료 검사.
--
-- 비율제 급여는 수업 날짜의 달로 계산한다(옮긴 달 기준, 급여 계산은 바꾸지 않는다).

create or replace function private.assert_salary_month_open(
  p_academy_id uuid,
  p_teacher_id uuid,
  p_month text
)
returns void
language plpgsql
stable
security definer
set search_path = public, private, pg_temp
as $$
begin
  if p_teacher_id is null then
    return;
  end if;

  if exists (
    select 1
    from public.salary_settlements settlement
    where settlement.academy_id = p_academy_id
      and settlement.teacher_id = p_teacher_id
      and settlement.month = p_month
      and settlement.status = 'paid'
  ) then
    raise exception '%월 급여가 이미 지급돼 옮길 수 없어요. 지급을 취소하거나 다른 날짜를 골라 주세요.',
      to_number(right(p_month, 2), '99');
  end if;
end;
$$;

revoke all on function private.assert_salary_month_open(uuid, uuid, text) from public, anon, authenticated;

create or replace function public.move_academy_lesson_event(
  p_academy_id uuid,
  p_lesson_event_id uuid,
  p_target_date date,
  p_start_time time,
  p_end_time time,
  p_reason text
)
returns jsonb
language plpgsql
security definer
set search_path = public, private, pg_temp
as $$
declare
  v_source public.lesson_events%rowtype;
  v_moved public.lesson_events%rowtype;
  v_student_name text;
  v_teacher_name text;
  v_reason text := coalesce(nullif(btrim(p_reason), ''), '일정 이동');
  -- 시작·종료를 모두 비우면 시간 미정 수업으로 옮긴다(보강 처리와 같은 00:00~00:01 저장).
  v_time_unspecified boolean := p_start_time is null and p_end_time is null;
  v_start_time time := coalesce(p_start_time, time '00:00');
  v_end_time time := coalesce(p_end_time, time '00:01');
  v_source_month text;
  v_target_month text := to_char(p_target_date, 'YYYY-MM');
begin
  if (select auth.uid()) is null then
    raise exception '로그인이 필요합니다.';
  end if;

  if not private.has_academy_role(
    p_academy_id,
    array['owner'::public.academy_member_role, 'desk'::public.academy_member_role]
  ) then
    raise exception '학원 일정을 이동할 권한이 없습니다.';
  end if;

  if p_target_date is null then
    raise exception '이동 날짜는 필수입니다.';
  end if;

  if (p_start_time is null) <> (p_end_time is null) then
    raise exception '시작·종료 시간을 모두 입력하거나 시간 미정으로 옮겨 주세요.';
  end if;

  if v_end_time <= v_start_time then
    raise exception '종료 시간은 시작 시간보다 늦어야 합니다.';
  end if;

  select *
  into v_source
  from public.lesson_events
  where academy_id = p_academy_id
    and id = p_lesson_event_id
    and lesson_kind = 'academy'
    and status = 'scheduled'
  for update;

  if not found then
    raise exception '이동할 학원 일정을 찾지 못했습니다.';
  end if;

  -- 다른 달로도 옮길 수 있다(2026-12-01 결정). 옮긴 수업은 옮긴 달의 출석·급여로 잡히므로
  -- 그 선생님의 원래 달이나 옮길 달 급여가 이미 지급됐으면 막는다.
  v_source_month := to_char(v_source.starts_at at time zone 'Asia/Seoul', 'YYYY-MM');
  if v_source_month <> v_target_month then
    perform private.assert_salary_month_open(p_academy_id, v_source.teacher_id, v_source_month);
    perform private.assert_salary_month_open(p_academy_id, v_source.teacher_id, v_target_month);
  end if;

  if exists (
    select 1
    from public.attendance_records attendance
    where attendance.academy_id = p_academy_id
      and attendance.lesson_event_id = p_lesson_event_id
  ) then
    raise exception '이미 출결 처리된 일정은 이동할 수 없습니다.';
  end if;

  update public.lesson_events
  set
    status = 'cancelled',
    deletion_reason = '일정 이동: ' || v_reason,
    deleted_at = now(),
    deleted_by = (select auth.uid())
  where academy_id = p_academy_id
    and id = p_lesson_event_id;

  insert into public.lesson_events (
    academy_id,
    student_id,
    student_instrument_id,
    series_id,
    teacher_id,
    lesson_kind,
    origin,
    source_lesson_event_id,
    counts_for_ticket,
    instrument_id,
    instrument_name,
    starts_at,
    ends_at,
    status,
    generated_from_enrollment,
    creation_reason,
    time_unspecified
  )
  values (
    v_source.academy_id,
    v_source.student_id,
    v_source.student_instrument_id,
    null,
    v_source.teacher_id,
    v_source.lesson_kind,
    -- 보강 일정을 옮기면 보강 표시와 원래 결석 수업 연결을 그대로 유지한다.
    case when v_source.origin = 'makeup' then 'makeup' else 'rescheduled' end,
    case
      when v_source.origin = 'makeup' then coalesce(v_source.source_lesson_event_id, v_source.id)
      else v_source.id
    end,
    v_source.counts_for_ticket,
    v_source.instrument_id,
    v_source.instrument_name,
    (p_target_date + v_start_time) at time zone 'Asia/Seoul',
    (p_target_date + v_end_time) at time zone 'Asia/Seoul',
    'scheduled',
    false,
    v_reason,
    v_time_unspecified
  )
  returning * into v_moved;

  -- 이 일정이 결석 처리(보강)의 보강 일정이면 새 일정으로 연결을 옮긴다.
  update public.absence_resolutions
  set makeup_lesson_event_id = v_moved.id
  where academy_id = p_academy_id
    and makeup_lesson_event_id = p_lesson_event_id;

  select name
  into v_student_name
  from public.students
  where academy_id = p_academy_id
    and id = v_moved.student_id;

  select name
  into v_teacher_name
  from public.teachers
  where academy_id = p_academy_id
    and id = v_moved.teacher_id;

  insert into public.audit_events (
    academy_id,
    actor_id,
    event_type,
    entity_table,
    entity_id,
    reason,
    metadata
  )
  values (
    p_academy_id,
    (select auth.uid()),
    'lesson_event.rescheduled',
    'lesson_events',
    v_source.id::text,
    v_reason,
    jsonb_build_object(
      'source_lesson_event_id', v_source.id,
      'moved_lesson_event_id', v_moved.id,
      'target_date', p_target_date,
      'start_time', p_start_time,
      'end_time', p_end_time
    )
  );

  return jsonb_build_object(
    'id', v_moved.id,
    'academy_id', v_moved.academy_id,
    'student_id', v_moved.student_id,
    'students', jsonb_build_object('name', v_student_name),
    'instrument_id', v_moved.instrument_id,
    'instrument_name', v_moved.instrument_name,
    'teacher_id', v_moved.teacher_id,
    'teachers', jsonb_build_object('name', v_teacher_name),
    'lesson_kind', v_moved.lesson_kind,
    'origin', v_moved.origin,
    'source_lesson_event_id', v_moved.source_lesson_event_id,
    'time_unspecified', v_moved.time_unspecified,
    'starts_at', v_moved.starts_at,
    'ends_at', v_moved.ends_at,
    'status', v_moved.status,
    'attendance_records', '[]'::jsonb
  );
end;
$$;

revoke all on function public.move_academy_lesson_event(uuid, uuid, date, time, time, text) from public, anon;
grant execute on function public.move_academy_lesson_event(uuid, uuid, date, time, time, text) to authenticated;

create or replace function public.update_private_lesson_event(
  p_academy_id uuid, p_event_id uuid, p_teacher_id uuid,
  p_starts_at timestamptz, p_ends_at timestamptz, p_reason text default null
) returns jsonb language plpgsql security definer
set search_path = public, private, pg_temp as $$
declare v_lesson public.lesson_events%rowtype;
begin
  if (select auth.uid()) is null or not private.has_academy_role(p_academy_id,
    array['owner'::public.academy_member_role, 'desk'::public.academy_member_role]) then
    raise exception '개인레슨 일정을 수정할 권한이 없습니다.';
  end if;
  if p_starts_at is null or p_ends_at is null or p_ends_at <= p_starts_at then
    raise exception '레슨 시작·종료 시간을 확인해 주세요.';
  end if;
  if not exists (select 1 from public.teachers where academy_id = p_academy_id
    and id = p_teacher_id and status = 'employed') then
    raise exception '재직 중인 선생님을 선택해 주세요.';
  end if;
  select * into v_lesson from public.lesson_events
  where academy_id = p_academy_id and id = p_event_id
    and lesson_kind = 'private' and status = 'scheduled' for update;
  if not found then raise exception '수정할 예정 개인레슨을 찾지 못했습니다.'; end if;
  if exists (select 1 from public.attendance_records
    where academy_id = p_academy_id and lesson_event_id = p_event_id) then
    raise exception '출결을 먼저 취소한 뒤 일정을 수정해 주세요.';
  end if;
  -- 달이나 선생님이 바뀌면 그 수업이 잡히는 급여가 바뀐다. 이미 지급한 급여의 달은 막는다(2026-12-01 결정).
  if v_lesson.teacher_id is distinct from p_teacher_id
    or to_char(v_lesson.starts_at at time zone 'Asia/Seoul', 'YYYY-MM')
      <> to_char(p_starts_at at time zone 'Asia/Seoul', 'YYYY-MM') then
    perform private.assert_salary_month_open(p_academy_id, v_lesson.teacher_id,
      to_char(v_lesson.starts_at at time zone 'Asia/Seoul', 'YYYY-MM'));
    perform private.assert_salary_month_open(p_academy_id, p_teacher_id,
      to_char(p_starts_at at time zone 'Asia/Seoul', 'YYYY-MM'));
  end if;
  perform set_config('app.private_lesson_mutation', '1', true);
  update public.lesson_events set teacher_id = p_teacher_id,
    starts_at = p_starts_at, ends_at = p_ends_at
  where academy_id = p_academy_id and id = p_event_id;
  perform set_config('app.private_lesson_mutation', '', true);
  insert into public.audit_events (academy_id, actor_id, event_type, entity_table, entity_id, reason, metadata)
  values (p_academy_id, (select auth.uid()), 'lesson_event.rescheduled', 'lesson_events', p_event_id::text,
    nullif(btrim(coalesce(p_reason, '')), ''), jsonb_build_object(
      'kind', 'private', 'old_starts_at', v_lesson.starts_at,
      'new_starts_at', p_starts_at, 'old_teacher_id', v_lesson.teacher_id,
      'new_teacher_id', p_teacher_id));
  return jsonb_build_object('event_id', p_event_id);
end;
$$;
revoke all on function public.update_private_lesson_event(uuid, uuid, uuid, timestamptz, timestamptz, text) from public, anon;
grant execute on function public.update_private_lesson_event(uuid, uuid, uuid, timestamptz, timestamptz, text) to authenticated;

notify pgrst, 'reload schema';
