-- 학원 정보: 학원 이름과 운영 요일 (F1-1, docs/auto-dev/designs/F1-academy-settings.md).
--
-- 운영 요일은 요일별 인원확인과 보강일 추천이 쓰는 학원의 수업 요일이다(0=일 ... 6=토).
-- 기본값은 지금 코드와 같은 월~금이라, 기존 학원의 설정 행과 설정 행이 없는 학원 모두 동작이 그대로다.
--
-- academy_settings 읽기 정책(원장 전용, 환불 규정 때문)은 바꾸지 않는다.
-- 이름과 운영 요일은 학원 멤버 누구나 쓰므로 읽기 전용 RPC(get_academy_profile)로 연다.
-- 쓰기는 원장·데스크 RPC(set_academy_profile)만 한다. 돈 항목이 아니라 데스크도 고친다(설계안 '설정 권한').

alter table public.academy_settings
  add column if not exists operating_weekdays smallint[] not null default '{1,2,3,4,5}';

alter table public.academy_settings
  drop constraint if exists academy_settings_operating_weekdays_check;

alter table public.academy_settings
  add constraint academy_settings_operating_weekdays_check
  check (
    cardinality(operating_weekdays) between 1 and 7
    and operating_weekdays <@ '{0,1,2,3,4,5,6}'::smallint[]
  );

create or replace function public.get_academy_profile(p_academy_id uuid)
returns table (name text, operating_weekdays smallint[])
language plpgsql
stable
security definer
set search_path = public, private, pg_temp
as $$
#variable_conflict use_column
begin
  if (select auth.uid()) is null then
    raise exception '로그인이 필요합니다.';
  end if;

  if not private.has_academy_role(p_academy_id, array['owner'::public.academy_member_role, 'desk'::public.academy_member_role, 'teacher'::public.academy_member_role]) then
    raise exception '이 학원 정보를 볼 권한이 없습니다.';
  end if;

  return query
  select academies.name, coalesce(settings.operating_weekdays, '{1,2,3,4,5}'::smallint[])
  from public.academies academies
  left join public.academy_settings settings on settings.academy_id = academies.id
  where academies.id = p_academy_id;
end;
$$;

revoke all on function public.get_academy_profile(uuid) from public, anon;
grant execute on function public.get_academy_profile(uuid) to authenticated;

create or replace function public.set_academy_profile(
  p_academy_id uuid,
  p_name text,
  p_operating_weekdays smallint[]
)
returns table (name text, operating_weekdays smallint[])
language plpgsql
security definer
set search_path = public, private, pg_temp
as $$
#variable_conflict use_column
declare
  v_name text := btrim(coalesce(p_name, ''));
  v_weekdays smallint[];
  v_previous_name text;
  v_previous_weekdays smallint[];
begin
  if (select auth.uid()) is null then
    raise exception '로그인이 필요합니다.';
  end if;

  if not private.has_academy_role(p_academy_id, array['owner'::public.academy_member_role, 'desk'::public.academy_member_role]) then
    raise exception '이 작업을 할 권한이 없습니다. 학원 정보는 원장과 데스크만 바꿀 수 있습니다.';
  end if;

  if v_name = '' then
    raise exception '학원 이름을 입력해 주세요.';
  end if;

  if char_length(v_name) > 100 then
    raise exception '학원 이름은 100자까지 쓸 수 있습니다.';
  end if;

  if p_operating_weekdays is null or cardinality(p_operating_weekdays) = 0 then
    raise exception '운영 요일을 하루 이상 골라 주세요.';
  end if;

  if exists (
    select 1 from unnest(p_operating_weekdays) as input(weekday)
    where weekday is null or weekday not between 0 and 6
  ) then
    raise exception '운영 요일은 일요일부터 토요일 사이로 골라 주세요.';
  end if;

  select array_agg(distinct weekday order by weekday)
  into v_weekdays
  from unnest(p_operating_weekdays) as input(weekday);

  select academies.name
  into v_previous_name
  from public.academies academies
  where academies.id = p_academy_id
  for update;

  select coalesce(
    (select settings.operating_weekdays
     from public.academy_settings settings
     where settings.academy_id = p_academy_id),
    '{1,2,3,4,5}'::smallint[]
  )
  into v_previous_weekdays;

  update public.academies
  set name = v_name
  where id = p_academy_id;

  insert into public.academy_settings (academy_id, operating_weekdays, updated_by, updated_at)
  values (p_academy_id, v_weekdays, (select auth.uid()), now())
  on conflict (academy_id) do update set
    operating_weekdays = excluded.operating_weekdays,
    updated_by = excluded.updated_by,
    updated_at = excluded.updated_at;

  insert into public.audit_events (
    academy_id, actor_id, event_type, entity_table, entity_id, metadata
  ) values (
    p_academy_id, (select auth.uid()), 'academy_settings.academy_profile_changed',
    'academies', p_academy_id::text,
    jsonb_build_object(
      'from', jsonb_build_object('name', v_previous_name, 'operating_weekdays', v_previous_weekdays),
      'to', jsonb_build_object('name', v_name, 'operating_weekdays', v_weekdays)
    )
  );

  return query select v_name, v_weekdays;
end;
$$;

revoke all on function public.set_academy_profile(uuid, text, smallint[]) from public, anon;
grant execute on function public.set_academy_profile(uuid, text, smallint[]) to authenticated;

notify pgrst, 'reload schema';
