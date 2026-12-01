import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const sql = readFileSync(
  path.join(process.cwd(), "supabase/migrations/20261202300000_academy_instruments.sql"),
  "utf8",
).toLocaleLowerCase();

const ownerDesk = "array['owner'::public.academy_member_role, 'desk'::public.academy_member_role]";
const allMembers =
  "array['owner'::public.academy_member_role, 'desk'::public.academy_member_role, 'teacher'::public.academy_member_role]";
const writeFunctions = [
  "save_academy_instrument",
  "set_academy_instrument_archived",
  "reorder_academy_instruments",
];

function functionBody(name: string) {
  const start = sql.indexOf(`create or replace function public.${name}(`);
  expect(start).toBeGreaterThanOrEqual(0);
  return sql.slice(start, sql.indexOf("$$;", start));
}

describe("악기 표 (20261202300000)", () => {
  it("학원별 악기 표: 기존 글자 id를 그대로 쓰는 (학원, 악기 id) 기본키와 수업 형태·순서·보관 칸", () => {
    expect(sql).toContain("create table public.academy_instruments");
    expect(sql).toContain("academy_id uuid not null references public.academies(id) on delete cascade");
    expect(sql).toContain("instrument_id text not null");
    expect(sql).toContain("offers_academy boolean not null");
    expect(sql).toContain("offers_private boolean not null");
    expect(sql).toContain("sort_order integer not null");
    expect(sql).toContain("archived_at timestamptz");
    expect(sql).toContain("primary key (academy_id, instrument_id)");
    // 수업 형태가 하나도 없는 악기는 만들 수 없다
    expect(sql).toContain("check (offers_academy or offers_private)");
    // 쓰는 악기끼리 이름이 겹치지 않는다(보관한 악기는 빼고)
    expect(sql).toMatch(/create unique index academy_instruments_active_name_idx[^;]*lower\(btrim\(name\)\)[^;]*where archived_at is null/);
  });

  it("RLS: 같은 학원 멤버는 읽고, 브라우저에서 바로 쓰지 못한다(쓰기는 RPC만)", () => {
    expect(sql).toContain("alter table public.academy_instruments enable row level security");
    expect(sql).toContain("revoke all on public.academy_instruments from public, anon, authenticated");
    expect(sql).toContain("grant select on public.academy_instruments to authenticated");
    expect(sql).toContain(`using (private.has_academy_role(academy_id, ${allMembers}))`);
    expect(sql).not.toMatch(/grant (insert|update|delete)[^;]*on public\.academy_instruments/);
    expect(sql).not.toContain("drop policy");
  });

  it("모든 기존 학원에 지금 악기 4개를 시드한다. 학원 id는 적지 않고, 피아노만 학원레슨, 모두 개인레슨", () => {
    const seed = sql.slice(sql.indexOf("insert into public.academy_instruments"));

    expect(seed).toContain("from public.academies academies");
    expect(seed).toContain("('piano', '피아노', true, true, 1)");
    expect(seed).toContain("('violin', '바이올린', false, true, 2)");
    expect(seed).toContain("('cello', '첼로', false, true, 3)");
    expect(seed).toContain("('flute', '플루트', false, true, 4)");
    expect(seed).toContain("on conflict (academy_id, instrument_id) do nothing");
    expect(sql).not.toMatch(/'[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}'/);
  });

  it("읽기 RPC: 학원 멤버 누구나, 표 순서대로, 레슨시간표에서 정한 악기 색을 함께 준다", () => {
    const body = functionBody("get_academy_instruments");

    expect(body).toContain("security definer");
    expect(body).toContain("set search_path = public, private, pg_temp");
    expect(body).toContain(`private.has_academy_role(p_academy_id, ${allMembers})`);
    expect(body).toContain("left join public.academy_instrument_colors colors");
    expect(body).toContain("order by instruments.sort_order, instruments.instrument_id");
  });

  it("쓰기 RPC는 원장·데스크만, 바뀐 뒤 전체 목록을 돌려주고 감사 기록을 남긴다", () => {
    for (const name of writeFunctions) {
      const body = functionBody(name);

      expect(body, name).toContain("security definer");
      expect(body, name).toContain(`private.has_academy_role(p_academy_id, ${ownerDesk})`);
      expect(body, name).toContain("악기·수업 설정은 원장과 데스크만 바꿀 수 있습니다.");
      expect(body, name).toContain("insert into public.audit_events");
      expect(body, name).toContain("return query select * from public.get_academy_instruments(p_academy_id)");
    }
  });

  it("저장: 이름·수업 형태·같은 이름을 서버에서 다시 검사하고, 새 악기는 새 id로 맨 뒤에 둔다. 이름을 바꿔도 id는 그대로", () => {
    const body = functionBody("save_academy_instrument");

    expect(body).toContain("btrim(coalesce(p_name, ''))");
    expect(body).toContain("악기 이름을 입력해 주세요.");
    expect(body).toContain("char_length(v_name) > 20");
    expect(body).toContain("악기 이름은 20자까지 쓸 수 있습니다.");
    expect(body).toContain("학원레슨과 개인레슨 중 하나 이상 켜 주세요.");
    expect(body).toContain("같은 이름의 악기가 이미 있습니다.");
    expect(body).toContain("gen_random_uuid()::text");
    expect(body).toContain("coalesce(max(sort_order), 0) + 1");
    expect(body).toContain("'academy_instrument.saved'");
    // 수정은 이름·수업 형태만 바꾼다(id 칸은 건드리지 않는다)
    expect(body).toMatch(/update public\.academy_instruments\s+set name = v_name, offers_academy = p_offers_academy, offers_private = p_offers_private/);
    expect(body).not.toContain("set instrument_id");
  });

  it("보관·되살리기: 삭제는 없고, 쓰는 악기가 하나는 남아야 하며, 되살릴 때 같은 이름을 막는다", () => {
    const body = functionBody("set_academy_instrument_archived");

    expect(body).toContain("archived_at = case when p_archived then now() else null end");
    expect(body).toContain("쓰는 악기가 하나는 있어야 합니다.");
    expect(body).toContain("같은 이름의 악기가 이미 있습니다.");
    expect(body).toContain("'academy_instrument.archived'");
    expect(body).toContain("'academy_instrument.restored'");
    expect(sql).not.toContain("delete from public.academy_instruments");
  });

  it("순서: 쓰는 악기 전부를 빠짐없이 받아 그 순서로 저장한다", () => {
    const body = functionBody("reorder_academy_instruments");

    expect(body).toContain("p_instrument_ids text[]");
    expect(body).toContain("with ordinality");
    expect(body).toContain("쓰는 악기 전체의 순서를 보내 주세요.");
    expect(body).toContain("'academy_instrument.reordered'");
  });

  it("실행 권한은 로그인 사용자에게만 열고 스키마 캐시를 새로 읽게 한다", () => {
    expect(sql).toContain("revoke all on function public.get_academy_instruments(uuid) from public, anon");
    expect(sql).toContain("grant execute on function public.get_academy_instruments(uuid) to authenticated");
    expect(sql).toContain(
      "revoke all on function public.save_academy_instrument(uuid, text, text, boolean, boolean) from public, anon",
    );
    expect(sql).toContain(
      "grant execute on function public.save_academy_instrument(uuid, text, text, boolean, boolean) to authenticated",
    );
    expect(sql).toContain("revoke all on function public.set_academy_instrument_archived(uuid, text, boolean) from public, anon");
    expect(sql).toContain("grant execute on function public.set_academy_instrument_archived(uuid, text, boolean) to authenticated");
    expect(sql).toContain("revoke all on function public.reorder_academy_instruments(uuid, text[]) from public, anon");
    expect(sql).toContain("grant execute on function public.reorder_academy_instruments(uuid, text[]) to authenticated");
    expect(sql).toContain("notify pgrst, 'reload schema'");
  });
});
