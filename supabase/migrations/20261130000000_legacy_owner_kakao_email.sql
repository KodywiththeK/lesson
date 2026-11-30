-- 기존 데모 원장은 카카오를 연결했지만 대표 메일이 시드의 임시 주소(owner@lesson.local)로 남아
-- 테스트 메일·아침 메일이 받을 수 없는 주소로 갔다. 카카오 연결은 대표 메일을 바꾸지 않는다.
-- 사용자 결정(2026-11-30): 대표 메일만 연결된 카카오 메일로 바꾼다. 옛 이메일 로그인·비밀번호는 그대로 둔다.
-- 조건이 맞지 않으면(이미 바뀜, 카카오 메일 없음, 다른 계정이 그 메일 사용) 아무것도 바꾸지 않는다.
begin;

do $$
declare
  v_owner_id constant uuid := '11111111-1111-1111-1111-111111111111';
  v_kakao_email text;
begin
  select lower(i.identity_data ->> 'email') into v_kakao_email
  from auth.identities i
  where i.user_id = v_owner_id
    and i.provider = 'kakao'
    and coalesce(i.identity_data ->> 'email', '') <> ''
  order by i.created_at desc
  limit 1;

  if v_kakao_email is null then
    raise notice '기존 원장에 연결된 카카오 메일이 없어 대표 메일을 바꾸지 않았습니다.';
    return;
  end if;

  update auth.users u
  set email = v_kakao_email,
      email_confirmed_at = coalesce(u.email_confirmed_at, now()),
      updated_at = now()
  where u.id = v_owner_id
    and lower(u.email) = 'owner@lesson.local'
    and not exists (
      select 1 from auth.users other
      where other.id <> v_owner_id and lower(other.email) = v_kakao_email
    );

  if not found then
    raise notice '대표 메일이 이미 바뀌었거나 다른 계정이 같은 메일을 써서 바꾸지 않았습니다.';
  end if;
end;
$$;

commit;
