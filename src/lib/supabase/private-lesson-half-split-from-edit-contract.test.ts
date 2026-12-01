import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const sql = readFileSync(
  path.join(process.cwd(), "supabase/migrations/20261202200000_private_lesson_half_split_from_edit.sql"),
  "utf8",
).toLocaleLowerCase();

function body(signature: string) {
  const start = sql.indexOf(signature);
  expect(start).toBeGreaterThanOrEqual(0);
  return sql.slice(start, sql.indexOf("$$;", start));
}

describe("개인레슨 일정 수정에서 반 회차 나누기·되돌리기 (20261202200000)", () => {
  it("반 회차 여부는 나누기·되돌리기 함수가 켠 설정이 있을 때만 바꾼다", () => {
    const guard = body("create or replace function private.guard_private_lesson_reservation()");
    expect(guard).toContain("current_setting('app.private_lesson_half_change', true) is distinct from '1'");
    expect(guard).toContain("or old.ticket_half_session is distinct from new.ticket_half_session");
  });

  it("나누기는 이 수업 회차를 반으로 만들고, 고르면 나머지 반 회차 수업을 함께 만든다", () => {
    const split = body("create function public.split_private_lesson_session(");
    expect(split).toContain("set total_granted_count = total_granted_count + 1, remaining_count = remaining_count + 1");
    expect(split).toContain("perform private.set_private_lesson_half_session(p_event_id, true)");
    expect(split).toContain("perform public.update_private_lesson_event(p_academy_id, p_event_id, p_teacher_id, p_starts_at, p_ends_at, p_reason)");
    expect(split).toContain("서비스 회차는 나누지 않습니다.");
    expect(split).toContain("if p_second_starts_at is not null then");
    expect(split).toContain("출결을 먼저 취소한 뒤 나눠 주세요.");
  });

  it("되돌리기는 짝이 될 나머지 반 회차가 예약·사용되지 않았을 때만 한다", () => {
    const merge = body("create function public.merge_private_lesson_session(");
    expect(merge).toContain("if v_half.half_total - v_half.half_used - v_half.half_reserved < 1 then");
    expect(merge).toContain("나머지 반 회차를 이미 예약했거나 사용해서 되돌릴 수 없습니다.");
    // 회차권 총수를 먼저 줄여야 회차 표시 총수가 맞는다.
    expect(merge.indexOf("total_granted_count = total_granted_count - 1")).toBeLessThan(
      merge.indexOf("set_private_lesson_half_session(p_event_id, false)"),
    );
  });

  it("두 함수는 원장·데스크만 쓰고 로그인 사용자에게만 실행을 연다", () => {
    for (const signature of [
      "public.split_private_lesson_session(uuid, uuid, uuid, timestamptz, timestamptz, text, timestamptz, timestamptz)",
      "public.merge_private_lesson_session(uuid, uuid, uuid, timestamptz, timestamptz, text)",
    ]) {
      expect(sql).toContain(`revoke all on function ${signature} from public, anon`);
      expect(sql).toContain(`grant execute on function ${signature} to authenticated`);
    }
    expect(body("create function public.split_private_lesson_session(")).toContain("'desk'::public.academy_member_role");
  });
});
