-- 악기 표: 학원마다 가르치는 악기와 악기별 수업 형태 (F1-2, docs/auto-dev/designs/F1-academy-settings.md).
--
-- 지금까지 악기 목록(피아노·바이올린·첼로·플루트)과 "피아노만 학원레슨" 규칙은 앱 코드에 고정돼 있었다.
-- 원생·일정·회차권 등 기존 표는 악기를 글자 id(piano 등)와 이름으로 저장하므로, 이 표도 같은 글자 id를 쓴다.
--   * 기존 학원에는 지금 값 그대로 4개를 시드한다(학원 id를 적지 않고 모든 학원에). 새 학원은 비어 있고,
--     앱은 표가 비면 지금과 같은 기본 악기로 동작한다. 새 학원의 첫 설정 안내는 F1-9에서 한다.
--   * 이름을 바꿔도 id는 바꾸지 않는다. 지우지 않고 보관만 한다(기존 원생·일정의 악기 id가 계속 맞물리게).
--   * 학원 멤버 누구나 읽는다(원생 등록·상담·선생님 폼의 선택지). 쓰기는 원장·데스크가 검사와 감사 기록이 있는 RPC로만 한다.
--     돈 항목이 아니라 데스크도 고친다(설계안 '설정 권한').
--   * 악기 색은 이미 있는 academy_instrument_colors(레슨시간표 설정)를 읽어 함께 돌려줄 뿐 이 표에 두지 않는다.

create table public.academy_instruments (
  academy_id uuid not null references public.academies(id) on delete cascade,
  instrument_id text not null check (char_length(btrim(instrument_id)) between 1 and 64),
  name text not null check (char_length(btrim(name)) between 1 and 20),
  offers_academy boolean not null default false,
  offers_private boolean not null default true,
  sort_order integer not null default 0,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (academy_id, instrument_id),
  constraint academy_instruments_lesson_type_check check (offers_academy or offers_private)
);

-- 쓰는 악기끼리는 이름이 겹치지 않는다. 보관한 악기는 같은 이름을 다시 만들 수 있게 뺀다.
create unique index academy_instruments_active_name_idx
  on public.academy_instruments (academy_id, lower(btrim(name)))
  where archived_at is null;

alter table public.academy_instruments enable row level security;
revoke all on public.academy_instruments from public, anon, authenticated;
grant select on public.academy_instruments to authenticated;
create policy academy_instruments_member_read on public.academy_instruments
for select to authenticated
using (private.has_academy_role(academy_id, array['owner'::public.academy_member_role, 'desk'::public.academy_member_role, 'teacher'::public.academy_member_role]));

-- 지금 코드 상수와 같은 값. 피아노만 학원레슨, 네 악기 모두 개인레슨.
insert into public.academy_instruments (academy_id, instrument_id, name, offers_academy, offers_private, sort_order)
select academies.id, seed.instrument_id, seed.name, seed.offers_academy, seed.offers_private, seed.sort_order
from public.academies academies
cross join (values
  ('piano', '피아노', true, true, 1),
  ('violin', '바이올린', false, true, 2),
  ('cello', '첼로', false, true, 3),
  ('flute', '플루트', false, true, 4)
) as seed(instrument_id, name, offers_academy, offers_private, sort_order)
on conflict (academy_id, instrument_id) do nothing;

create or replace function public.get_academy_instruments(p_academy_id uuid)
returns table (
  instrument_id text,
  name text,
  offers_academy boolean,
  offers_private boolean,
  sort_order integer,
  archived_at timestamptz,
  color_hex text
)
language plpgsql
stable
security definer
set search_path = public, private, pg_temp
as $$
begin
  if (select auth.uid()) is null then
    raise exception '로그인이 필요합니다.';
  end if;

  if not private.has_academy_role(p_academy_id, array['owner'::public.academy_member_role, 'desk'::public.academy_member_role, 'teacher'::public.academy_member_role]) then
    raise exception '이 학원 정보를 볼 권한이 없습니다.';
  end if;

  return query
  select instruments.instrument_id, instruments.name, instruments.offers_academy, instruments.offers_private,
    instruments.sort_order, instruments.archived_at, colors.color_hex
  from public.academy_instruments instruments
  left join public.academy_instrument_colors colors
    on colors.academy_id = instruments.academy_id and colors.instrument_id = instruments.instrument_id
  where instruments.academy_id = p_academy_id
  order by instruments.sort_order, instruments.instrument_id;
end;
$$;

revoke all on function public.get_academy_instruments(uuid) from public, anon;
grant execute on function public.get_academy_instruments(uuid) to authenticated;

-- 악기 추가(p_instrument_id 없음)와 이름·수업 형태 고치기. 바뀐 뒤 전체 목록을 돌려준다.
create or replace function public.save_academy_instrument(
  p_academy_id uuid,
  p_instrument_id text,
  p_name text,
  p_offers_academy boolean,
  p_offers_private boolean
)
returns table (
  instrument_id text,
  name text,
  offers_academy boolean,
  offers_private boolean,
  sort_order integer,
  archived_at timestamptz,
  color_hex text
)
language plpgsql
security definer
set search_path = public, private, pg_temp
as $$
#variable_conflict use_column
declare
  v_name text := btrim(coalesce(p_name, ''));
  v_instrument_id text := nullif(btrim(coalesce(p_instrument_id, '')), '');
  v_previous public.academy_instruments%rowtype;
begin
  if (select auth.uid()) is null then
    raise exception '로그인이 필요합니다.';
  end if;

  if not private.has_academy_role(p_academy_id, array['owner'::public.academy_member_role, 'desk'::public.academy_member_role]) then
    raise exception '이 작업을 할 권한이 없습니다. 악기·수업 설정은 원장과 데스크만 바꿀 수 있습니다.';
  end if;

  if v_name = '' then
    raise exception '악기 이름을 입력해 주세요.';
  end if;

  if char_length(v_name) > 20 then
    raise exception '악기 이름은 20자까지 쓸 수 있습니다.';
  end if;

  if not (coalesce(p_offers_academy, false) or coalesce(p_offers_private, false)) then
    raise exception '학원레슨과 개인레슨 중 하나 이상 켜 주세요.';
  end if;

  if exists (
    select 1 from public.academy_instruments instruments
    where instruments.academy_id = p_academy_id
      and instruments.archived_at is null
      and lower(btrim(instruments.name)) = lower(v_name)
      and instruments.instrument_id is distinct from v_instrument_id
  ) then
    raise exception '같은 이름의 악기가 이미 있습니다.';
  end if;

  begin
    if v_instrument_id is null then
      v_instrument_id := gen_random_uuid()::text;

      insert into public.academy_instruments (academy_id, instrument_id, name, offers_academy, offers_private, sort_order)
      select p_academy_id, v_instrument_id, v_name, p_offers_academy, p_offers_private, coalesce(max(sort_order), 0) + 1
      from public.academy_instruments
      where academy_id = p_academy_id;
    else
      select * into v_previous
      from public.academy_instruments instruments
      where instruments.academy_id = p_academy_id and instruments.instrument_id = v_instrument_id
        and instruments.archived_at is null
      for update;

      if not found then
        raise exception '고칠 악기를 찾지 못했습니다. 보관한 악기는 되살린 뒤 고쳐 주세요.';
      end if;

      update public.academy_instruments
      set name = v_name, offers_academy = p_offers_academy, offers_private = p_offers_private, updated_at = now()
      where academy_id = p_academy_id and instrument_id = v_instrument_id;
    end if;
  exception when unique_violation then
    -- 동시에 같은 이름을 저장한 경우. 위 사전 검사와 같은 안내를 준다.
    raise exception '같은 이름의 악기가 이미 있습니다.';
  end;

  insert into public.audit_events (academy_id, actor_id, event_type, entity_table, entity_id, metadata)
  values (
    p_academy_id, (select auth.uid()), 'academy_instrument.saved', 'academy_instruments', v_instrument_id,
    jsonb_build_object(
      'from', case when v_previous.instrument_id is null then null else jsonb_build_object(
        'name', v_previous.name, 'offers_academy', v_previous.offers_academy, 'offers_private', v_previous.offers_private) end,
      'to', jsonb_build_object('name', v_name, 'offers_academy', p_offers_academy, 'offers_private', p_offers_private)
    )
  );

  return query select * from public.get_academy_instruments(p_academy_id);
end;
$$;

revoke all on function public.save_academy_instrument(uuid, text, text, boolean, boolean) from public, anon;
grant execute on function public.save_academy_instrument(uuid, text, text, boolean, boolean) to authenticated;

-- 보관(새로 고르는 선택지에서 빠짐)과 되살리기. 지우지 않는다.
create or replace function public.set_academy_instrument_archived(
  p_academy_id uuid,
  p_instrument_id text,
  p_archived boolean
)
returns table (
  instrument_id text,
  name text,
  offers_academy boolean,
  offers_private boolean,
  sort_order integer,
  archived_at timestamptz,
  color_hex text
)
language plpgsql
security definer
set search_path = public, private, pg_temp
as $$
#variable_conflict use_column
declare
  v_target public.academy_instruments%rowtype;
begin
  if (select auth.uid()) is null then
    raise exception '로그인이 필요합니다.';
  end if;

  if not private.has_academy_role(p_academy_id, array['owner'::public.academy_member_role, 'desk'::public.academy_member_role]) then
    raise exception '이 작업을 할 권한이 없습니다. 악기·수업 설정은 원장과 데스크만 바꿀 수 있습니다.';
  end if;

  -- 같은 학원 악기 행을 잠가 "마지막 하나 보관"이 동시에 두 번 통과하지 않게 한다.
  perform 1 from public.academy_instruments where academy_id = p_academy_id for update;

  select * into v_target
  from public.academy_instruments instruments
  where instruments.academy_id = p_academy_id and instruments.instrument_id = p_instrument_id;

  if not found then
    raise exception '악기를 찾지 못했습니다.';
  end if;

  if p_archived and v_target.archived_at is null and not exists (
    select 1 from public.academy_instruments instruments
    where instruments.academy_id = p_academy_id and instruments.archived_at is null
      and instruments.instrument_id <> p_instrument_id
  ) then
    raise exception '쓰는 악기가 하나는 있어야 합니다.';
  end if;

  if not p_archived and v_target.archived_at is not null and exists (
    select 1 from public.academy_instruments instruments
    where instruments.academy_id = p_academy_id and instruments.archived_at is null
      and lower(btrim(instruments.name)) = lower(btrim(v_target.name))
  ) then
    raise exception '같은 이름의 악기가 이미 있습니다. 쓰는 악기의 이름을 먼저 바꿔 주세요.';
  end if;

  update public.academy_instruments
  set archived_at = case when p_archived then now() else null end,
    -- 되살린 악기는 쓰는 악기 맨 뒤로 온다.
    sort_order = case when p_archived then sort_order else (
      select coalesce(max(others.sort_order), 0) + 1 from public.academy_instruments others
      where others.academy_id = p_academy_id
    ) end,
    updated_at = now()
  where academy_id = p_academy_id and instrument_id = p_instrument_id
    and (archived_at is null) = p_archived;

  insert into public.audit_events (academy_id, actor_id, event_type, entity_table, entity_id, metadata)
  values (
    p_academy_id, (select auth.uid()),
    case when p_archived then 'academy_instrument.archived' else 'academy_instrument.restored' end,
    'academy_instruments', p_instrument_id,
    jsonb_build_object('name', v_target.name)
  );

  return query select * from public.get_academy_instruments(p_academy_id);
end;
$$;

revoke all on function public.set_academy_instrument_archived(uuid, text, boolean) from public, anon;
grant execute on function public.set_academy_instrument_archived(uuid, text, boolean) to authenticated;

-- 쓰는 악기의 순서. 쓰는 악기 전부를 빠짐없이 한 번씩 받아야 한다(보관한 악기는 순서를 건드리지 않는다).
create or replace function public.reorder_academy_instruments(
  p_academy_id uuid,
  p_instrument_ids text[]
)
returns table (
  instrument_id text,
  name text,
  offers_academy boolean,
  offers_private boolean,
  sort_order integer,
  archived_at timestamptz,
  color_hex text
)
language plpgsql
security definer
set search_path = public, private, pg_temp
as $$
#variable_conflict use_column
declare
  v_active_ids text[];
begin
  if (select auth.uid()) is null then
    raise exception '로그인이 필요합니다.';
  end if;

  if not private.has_academy_role(p_academy_id, array['owner'::public.academy_member_role, 'desk'::public.academy_member_role]) then
    raise exception '이 작업을 할 권한이 없습니다. 악기·수업 설정은 원장과 데스크만 바꿀 수 있습니다.';
  end if;

  select coalesce(array_agg(instruments.instrument_id order by instruments.instrument_id), '{}')
  into v_active_ids
  from public.academy_instruments instruments
  where instruments.academy_id = p_academy_id and instruments.archived_at is null;

  if p_instrument_ids is null
    or cardinality(p_instrument_ids) <> cardinality(v_active_ids)
    or (select array_agg(distinct input.id order by input.id) from unnest(p_instrument_ids) as input(id)) is distinct from v_active_ids
  then
    raise exception '쓰는 악기 전체의 순서를 보내 주세요.';
  end if;

  update public.academy_instruments instruments
  set sort_order = ordered.position, updated_at = now()
  from unnest(p_instrument_ids) with ordinality as ordered(id, position)
  where instruments.academy_id = p_academy_id and instruments.instrument_id = ordered.id;

  insert into public.audit_events (academy_id, actor_id, event_type, entity_table, entity_id, metadata)
  values (
    p_academy_id, (select auth.uid()), 'academy_instrument.reordered', 'academies', p_academy_id::text,
    jsonb_build_object('instrument_ids', to_jsonb(p_instrument_ids))
  );

  return query select * from public.get_academy_instruments(p_academy_id);
end;
$$;

revoke all on function public.reorder_academy_instruments(uuid, text[]) from public, anon;
grant execute on function public.reorder_academy_instruments(uuid, text[]) to authenticated;

notify pgrst, 'reload schema';
