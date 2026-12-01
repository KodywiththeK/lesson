-- 원생 정기 요일·시간·선생님 변경에 적용일을 둔다 (2026-12-01 Kody 결정).
--
-- 1. student_instruments.schedule_effective_from: 마지막으로 시간표를 바꾼 적용일. 화면이 "12/15부터 적용"을 보여 준다.
-- 2. update_student_profile_from_date (최신 정의 20261020090600을 옮기고 아래만 바꾼다)
--    - 요일·시간·선생님·수업 형태가 그대로면 시간표를 다시 만들지 않는다(진도·레슨비만 바꾼 수정).
--    - 바뀌었으면 적용일은 오늘 이후만 받는다.
--    - 미래 적용일이면 옛 시리즈를 끄지 않고 적용일 전날까지 유지해, 아직 만들지 않은 달에도 옛 요일 일정이 생긴다.
--    원생 정보(요일 칸)는 저장 즉시 새 요일로 바뀐다(결정: 바로 새 요일 + 적용일 안내).

alter table public.student_instruments
  add column if not exists schedule_effective_from date;

create or replace function public.update_student_profile_from_date(
  p_academy_id uuid,
  p_student_id uuid,
  p_name text,
  p_student_instrument_id uuid default null,
  p_teacher_id uuid default null,
  p_instrument_id text default '',
  p_instrument_name text default '',
  p_lesson_type text default 'academy',
  p_weekdays text[] default '{}',
  p_start_time text default null,
  p_end_time text default null,
  p_progress text default '',
  p_lesson_fee integer default 0,
  p_discount_total integer default 0,
  p_final_monthly_fee integer default 0,
  p_effective_from date default (now() at time zone 'Asia/Seoul')::date,
  -- [{weekday: '월', start_time: '15:00', end_time: '15:50'}, ...]. 비우면 p_weekdays와 대표 시간을 쓴다.
  p_weekly_schedules jsonb default null,
  -- 비우면(null) 기존 할인 종류와 소개 달·소개 할인액을 그대로 둔다.
  p_discount_kinds text[] default null,
  p_referral_discount_month date default null,
  p_referral_discount_amount integer default null,
  -- 할인 종류를 보낸 호출에서만 표시용 할인 라벨(예: '두 자녀 할인, 지인 소개 할인')을 함께 갱신한다.
  p_discount_label text default null
)
returns void
language plpgsql
security definer
set search_path = public, private, pg_temp
as $$
declare
  v_today date := (now() at time zone 'Asia/Seoul')::date;
  v_effective_from date := coalesce(p_effective_from, v_today);
  v_existing_student_instrument_id uuid;
  v_existing_instrument_name text;
  v_existing_teacher_id uuid;
  v_existing_lesson_type text;
  v_schedule_changed boolean;
  v_student_status text;
  v_schedules jsonb;
  v_schedule jsonb;
  v_weekdays text[];
  v_start_time time;
  v_end_time time;
  v_old_series_ids uuid[] := array[]::uuid[];
  v_new_series_id uuid;
  v_first_new_series_id uuid;
  v_has_referral boolean := 'referral' = any (coalesce(p_discount_kinds, '{}'));
  v_referral_month date;
  v_referral_amount integer := coalesce(p_referral_discount_amount, 0);
begin
  if (select auth.uid()) is null then
    raise exception '로그인이 필요합니다.';
  end if;

  if not private.has_academy_role(
    p_academy_id,
    array['owner'::public.academy_member_role, 'desk'::public.academy_member_role]
  ) then
    raise exception '원생 정보를 수정할 권한이 없습니다.';
  end if;

  if nullif(trim(p_name), '') is null then
    raise exception '원생명은 필수입니다.';
  end if;

  if p_lesson_type not in ('academy', 'private') then
    raise exception '수업 유형을 확인해 주세요.';
  end if;

  select status::text
  into v_student_status
  from public.students
  where academy_id = p_academy_id
    and id = p_student_id
  for update;

  if not found then
    raise exception '원생을 찾지 못했습니다. 목록을 새로고침해 주세요.';
  end if;

  update public.students
  set name = trim(p_name)
  where academy_id = p_academy_id
    and id = p_student_id;

  if p_student_instrument_id is null then
    return;
  end if;

  if coalesce(p_final_monthly_fee, 0)
    <> greatest(coalesce(p_lesson_fee, 0) - coalesce(p_discount_total, 0), 0)
  then
    raise exception '최종 수강료가 레슨비에서 할인액을 뺀 금액과 다릅니다. 금액을 다시 확인해 주세요.';
  end if;

  if p_discount_kinds is not null then
    if not (p_discount_kinds <@ array['sibling', 'multi_instrument', 'referral']::text[]) then
      raise exception '지원하지 않는 할인 종류입니다.';
    end if;

    v_referral_month := case
      when v_has_referral and p_referral_discount_month is not null
        then date_trunc('month', p_referral_discount_month)::date
      else null
    end;

    if v_has_referral and v_referral_month is null then
      raise exception '지인 소개 할인은 소개한 달을 함께 선택해야 합니다.';
    end if;

    if not v_has_referral and v_referral_amount <> 0 then
      raise exception '지인 소개 할인을 선택하지 않았다면 소개 할인액은 0원이어야 합니다.';
    end if;

    if v_referral_amount < 0 then
      raise exception '수강료와 할인액은 0 이상이어야 합니다.';
    end if;
  end if;

  select id, instrument_name, teacher_id, lesson_type
  into v_existing_student_instrument_id, v_existing_instrument_name, v_existing_teacher_id, v_existing_lesson_type
  from public.student_instruments
  where academy_id = p_academy_id
    and student_id = p_student_id
    and id = p_student_instrument_id
  for update;

  if not found then
    raise exception '수정할 원생 수강 정보를 찾지 못했습니다.';
  end if;

  v_schedules := coalesce(
    p_weekly_schedules,
    (
      select coalesce(
        jsonb_agg(
          jsonb_build_object(
            'weekday', weekday,
            'start_time', nullif(p_start_time, ''),
            'end_time', nullif(p_end_time, '')
          )
        ),
        '[]'::jsonb
      )
      from unnest(coalesce(p_weekdays, '{}')) as weekday
    )
  );

  if jsonb_typeof(v_schedules) <> 'array' then
    raise exception '수강 요일 정보를 확인해 주세요.';
  end if;

  for v_schedule in select value from jsonb_array_elements(v_schedules)
  loop
    if (v_schedule ->> 'weekday') not in ('월', '화', '수', '목', '금', '토', '일') then
      raise exception '수강 요일을 확인해 주세요.';
    end if;

    if (nullif(v_schedule ->> 'start_time', '') is null)
      <> (nullif(v_schedule ->> 'end_time', '') is null)
    then
      raise exception '시작 시간과 종료 시간을 함께 입력해 주세요.';
    end if;

    if nullif(v_schedule ->> 'start_time', '') is not null
      and (v_schedule ->> 'end_time')::time <= (v_schedule ->> 'start_time')::time
    then
      raise exception '종료 시간은 시작 시간보다 늦어야 합니다.';
    end if;

  end loop;

  if (
    select count(distinct value ->> 'weekday')
    from jsonb_array_elements(v_schedules)
  ) <> jsonb_array_length(v_schedules) then
    raise exception '같은 요일이 두 번 선택되었습니다.';
  end if;

  if p_lesson_type = 'academy'
    and (p_teacher_id is null or jsonb_array_length(v_schedules) = 0)
  then
    raise exception '학원 수업은 담당 선생님과 수강 요일이 필요합니다.';
  end if;

  select
    coalesce(array_agg(value ->> 'weekday' order by value ->> 'weekday'), '{}'),
    (
      select nullif(item ->> 'start_time', '')::time
      from jsonb_array_elements(v_schedules) item
      where nullif(item ->> 'start_time', '') is not null
      limit 1
    ),
    (
      select nullif(item ->> 'end_time', '')::time
      from jsonb_array_elements(v_schedules) item
      where nullif(item ->> 'start_time', '') is not null
      limit 1
    )
  into v_weekdays, v_start_time, v_end_time
  from jsonb_array_elements(v_schedules);

  -- 요일·시간·선생님·수업 형태가 그대로면(진도·레슨비만 바꾼 수정) 시간표를 다시 만들지 않는다.
  -- 미래 적용일로 예약해 둔 변경이 다른 칸 수정 때 오늘부터 다시 만들어져 깨지지 않게 하려는 것이다.
  -- 학원레슨인데 이어지는 정기 시리즈가 하나도 없으면 바뀐 것으로 보고 다시 만든다.
  v_schedule_changed :=
    v_existing_teacher_id is distinct from p_teacher_id
    or v_existing_lesson_type is distinct from p_lesson_type
    or exists (
      select weekday, start_time, end_time
      from public.student_instrument_weekly_schedules
      where academy_id = p_academy_id and student_instrument_id = v_existing_student_instrument_id
      except
      select item ->> 'weekday', nullif(item ->> 'start_time', '')::time, nullif(item ->> 'end_time', '')::time
      from jsonb_array_elements(v_schedules) item
    )
    or exists (
      select item ->> 'weekday', nullif(item ->> 'start_time', '')::time, nullif(item ->> 'end_time', '')::time
      from jsonb_array_elements(v_schedules) item
      except
      select weekday, start_time, end_time
      from public.student_instrument_weekly_schedules
      where academy_id = p_academy_id and student_instrument_id = v_existing_student_instrument_id
    )
    or (
      p_lesson_type = 'academy'
      and v_student_status = 'enrolled'
      and not exists (
        select 1 from public.lesson_series series
        where series.academy_id = p_academy_id
          and series.student_instrument_id = v_existing_student_instrument_id
          and series.lesson_kind = 'academy'
          and series.active is true
          and (series.effective_until is null or series.effective_until >= v_today)
      )
    );

  -- 새 시간표는 오늘 이후부터만 시작한다(2026-12-01 결정). 지난 일정은 그대로 둔다.
  if v_schedule_changed and v_effective_from < v_today then
    raise exception '변경 적용일은 오늘 이후로 골라 주세요.';
  end if;

  -- 시간표가 바뀐 경우만 옛 시리즈를 닫고 적용일 이후 미출석 정기 일정을 취소한다.
  if v_schedule_changed then
    select coalesce(array_agg(id), array[]::uuid[])
    into v_old_series_ids
    from public.lesson_series
    where academy_id = p_academy_id
      and student_instrument_id = p_student_instrument_id
      and lesson_kind = 'academy'
      and active is true
      and (effective_until is null or effective_until >= v_effective_from);

    -- 미래 적용일이면 옛 시리즈는 적용일 전날까지 계속 일정을 만든다(아직 만들지 않은 달 포함).
    -- 오늘부터 바꾸거나, 적용일 이후에 시작하는 예약 시리즈는 지금처럼 끈다.
    update public.lesson_series
    set
      active = v_effective_from > v_today and effective_from < v_effective_from,
      effective_until = case
        when effective_from < v_effective_from then v_effective_from - 1
        else effective_from
      end
    where id = any (v_old_series_ids)
      and academy_id = p_academy_id;

    update public.lesson_events event
    set
      status = 'cancelled',
      deletion_reason = '정기 일정 변경으로 이후 미출석 일정 취소',
      deleted_at = now(),
      deleted_by = (select auth.uid())
    where event.academy_id = p_academy_id
      and event.series_id = any (v_old_series_ids)
      and event.generated_from_enrollment
      and event.origin = 'regular'
      and event.status = 'scheduled'
      and event.starts_at >= (v_effective_from::timestamp at time zone 'Asia/Seoul')
      and not exists (
        select 1
        from public.attendance_records attendance
        where attendance.academy_id = event.academy_id
          and attendance.lesson_event_id = event.id
      );
  end if;

  update public.student_instruments
  set
    teacher_id = p_teacher_id,
    instrument_id = p_instrument_id,
    instrument_name = p_instrument_name,
    lesson_type = p_lesson_type,
    weekdays = v_weekdays,
    start_time = v_start_time,
    end_time = v_end_time,
    progress = coalesce(p_progress, ''),
    lesson_fee = greatest(coalesce(p_lesson_fee, 0), 0),
    discount_total = greatest(coalesce(p_discount_total, 0), 0),
    discount_kinds = coalesce(p_discount_kinds, discount_kinds),
    discount_label = case
      when p_discount_kinds is null then discount_label
      else nullif(btrim(coalesce(p_discount_label, '')), '')
    end,
    referral_discount_month = case
      when p_discount_kinds is null then referral_discount_month
      else v_referral_month
    end,
    referral_discount_amount = case
      when p_discount_kinds is null then referral_discount_amount
      else v_referral_amount
    end,
    final_monthly_fee = greatest(coalesce(p_final_monthly_fee, 0), 0),
    schedule_effective_from = case
      when v_schedule_changed then v_effective_from
      else schedule_effective_from
    end
  where academy_id = p_academy_id
    and id = v_existing_student_instrument_id;

  delete from public.student_instrument_weekly_schedules
  where academy_id = p_academy_id
    and student_instrument_id = v_existing_student_instrument_id;

  insert into public.student_instrument_weekly_schedules (
    academy_id,
    student_id,
    student_instrument_id,
    weekday,
    start_time,
    end_time
  )
  select
    p_academy_id,
    p_student_id,
    v_existing_student_instrument_id,
    item ->> 'weekday',
    nullif(item ->> 'start_time', '')::time,
    nullif(item ->> 'end_time', '')::time
  from jsonb_array_elements(v_schedules) item;

  -- 배정은 수정 중인 악기 것만 바꾼다. 복수 악기 원생의 다른 악기 배정은 그대로 둔다.
  -- 같은 악기를 다른 수업 유형(학원·개인)으로 수강 중이면 그 수강의 담당 배정은 끄지 않는다.
  update public.student_teacher_assignments
  set active = false
  where academy_id = p_academy_id
    and student_id = p_student_id
    and instrument_name = v_existing_instrument_name
    and active
    and (p_teacher_id is null or teacher_id <> p_teacher_id)
    and not exists (
      select 1
      from public.student_instruments other
      where other.academy_id = p_academy_id
        and other.student_id = p_student_id
        and other.id <> v_existing_student_instrument_id
        and other.active
        and other.instrument_name = v_existing_instrument_name
        and other.teacher_id = student_teacher_assignments.teacher_id
    );

  -- 담당을 A→B→A로 바꾸면 A의 비활성 배정이 남아 있으므로 새로 넣지 않고 다시 켠다(unique 위반 방지).
  if p_teacher_id is not null then
    insert into public.student_teacher_assignments (
      academy_id,
      student_id,
      teacher_id,
      instrument_name,
      active
    )
    values (
      p_academy_id,
      p_student_id,
      p_teacher_id,
      v_existing_instrument_name,
      true
    )
    on conflict (academy_id, student_id, teacher_id, instrument_name)
    do update set active = true;
  end if;

  -- 휴원·퇴원 원생은 정기 시리즈를 만들지 않는다. 재원으로 돌아올 때 update_student_status가 만든다.
  if p_lesson_type = 'academy' and v_student_status = 'enrolled' and v_schedule_changed then
    for v_schedule in select value from jsonb_array_elements(v_schedules)
    loop
      insert into public.lesson_series (
        academy_id,
        student_id,
        student_instrument_id,
        teacher_id,
        lesson_kind,
        instrument_id,
        instrument_name,
        weekdays,
        start_time,
        end_time,
        effective_from,
        active
      )
      values (
        p_academy_id,
        p_student_id,
        v_existing_student_instrument_id,
        p_teacher_id,
        'academy',
        p_instrument_id,
        p_instrument_name,
        array[v_schedule ->> 'weekday'],
        (v_schedule ->> 'start_time')::time,
        (v_schedule ->> 'end_time')::time,
        v_effective_from,
        true
      )
      returning id into v_new_series_id;

      v_first_new_series_id := coalesce(v_first_new_series_id, v_new_series_id);
    end loop;

    if v_first_new_series_id is not null then
      update public.lesson_series
      set superseded_by = v_first_new_series_id
      where id = any (v_old_series_ids)
        and academy_id = p_academy_id;
    end if;

    perform public.ensure_monthly_academy_lesson_events(
      p_academy_id,
      to_char(v_effective_from, 'YYYY-MM')
    );
  end if;
end;
$$;

revoke all on function public.update_student_profile_from_date(
  uuid, uuid, text, uuid, uuid, text, text, text, text[], text, text, text,
  integer, integer, integer, date, jsonb, text[], date, integer, text
) from public, anon, authenticated;

notify pgrst, 'reload schema';
