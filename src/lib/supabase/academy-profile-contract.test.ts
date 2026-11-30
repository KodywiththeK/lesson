import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const sql = readFileSync(
  path.join(process.cwd(), "supabase/migrations/20261201000000_academy_operating_weekdays.sql"),
  "utf8",
).toLocaleLowerCase();

const ownerDesk = "array['owner'::public.academy_member_role, 'desk'::public.academy_member_role]";
const allMembers =
  "array['owner'::public.academy_member_role, 'desk'::public.academy_member_role, 'teacher'::public.academy_member_role]";

function functionBody(name: string) {
  const start = sql.indexOf(`create or replace function public.${name}(`);
  expect(start).toBeGreaterThanOrEqual(0);
  return sql.slice(start, sql.indexOf("$$;", start));
}

describe("학원 정보: 이름과 운영 요일 (20261201000000)", () => {
  it("운영 요일 칸을 기본 월~금으로 더해 기존 학원은 지금 동작 그대로다", () => {
    expect(sql).toContain("alter table public.academy_settings");
    expect(sql).toContain("add column if not exists operating_weekdays smallint[] not null default '{1,2,3,4,5}'");
  });

  it("운영 요일은 하루 이상이고 일(0)~토(6)만 담는다", () => {
    expect(sql).toContain("academy_settings_operating_weekdays_check");
    expect(sql).toContain("cardinality(operating_weekdays) between 1 and 7");
    expect(sql).toContain("operating_weekdays <@ '{0,1,2,3,4,5,6}'::smallint[]");
  });

  it("기존 읽기 정책(원장 전용)은 바꾸지 않고 브라우저 직접 쓰기도 열지 않는다", () => {
    expect(sql).not.toContain("create policy");
    expect(sql).not.toContain("drop policy");
    expect(sql).not.toMatch(/grant (insert|update|delete)[^;]*on public\.academy_settings/);
    expect(sql).not.toMatch(/grant (insert|update|delete)[^;]*on public\.academies/);
  });

  it("학원 멤버 누구나 이름과 운영 요일을 읽고, 설정 행이 없으면 월~금이다", () => {
    const body = functionBody("get_academy_profile");

    expect(body).toContain("returns table (name text, operating_weekdays smallint[])");
    expect(body).toContain("security definer");
    expect(body).toContain("set search_path = public, private, pg_temp");
    expect(body).toContain(`private.has_academy_role(p_academy_id, ${allMembers})`);
    expect(body).toContain("left join public.academy_settings");
    expect(body).toContain("coalesce(settings.operating_weekdays, '{1,2,3,4,5}'::smallint[])");
  });

  it("원장·데스크만 RPC로 고치고 이름·요일을 서버에서 다시 검사한다", () => {
    const body = functionBody("set_academy_profile");

    expect(body).toContain("security definer");
    expect(body).toContain(`private.has_academy_role(p_academy_id, ${ownerDesk})`);
    expect(body).toContain("학원 정보는 원장과 데스크만 바꿀 수 있습니다.");
    expect(body).toContain("btrim(coalesce(p_name, ''))");
    expect(body).toContain("학원 이름을 입력해 주세요.");
    expect(body).toContain("char_length(v_name) > 100");
    expect(body).toContain("학원 이름은 100자까지 쓸 수 있습니다.");
    expect(body).toContain("운영 요일은 일요일부터 토요일 사이로 골라 주세요.");
    expect(body).toContain("운영 요일을 하루 이상 골라 주세요.");
    // 중복을 없애고 일요일부터 순서대로 저장한다
    expect(body).toContain("array_agg(distinct weekday order by weekday)");
  });

  it("이름은 academies에, 운영 요일은 학원 설정 행에 저장하고 바뀐 앞뒤 값을 감사 기록에 남긴다", () => {
    const body = functionBody("set_academy_profile");

    expect(body).toContain("update public.academies");
    expect(body).toContain("on conflict (academy_id) do update set");
    expect(body).toContain("insert into public.audit_events");
    expect(body).toContain("'academy_settings.academy_profile_changed'");
    expect(body).toContain("jsonb_build_object('name', v_previous_name, 'operating_weekdays', v_previous_weekdays)");
    expect(body).toContain("jsonb_build_object('name', v_name, 'operating_weekdays', v_weekdays)");
  });

  it("실행 권한은 로그인 사용자에게만 열고 스키마 캐시를 새로 읽게 한다", () => {
    expect(sql).toContain("revoke all on function public.get_academy_profile(uuid) from public, anon");
    expect(sql).toContain("grant execute on function public.get_academy_profile(uuid) to authenticated");
    expect(sql).toContain("revoke all on function public.set_academy_profile(uuid, text, smallint[]) from public, anon");
    expect(sql).toContain("grant execute on function public.set_academy_profile(uuid, text, smallint[]) to authenticated");
    expect(sql).toContain("notify pgrst, 'reload schema'");
  });
});
