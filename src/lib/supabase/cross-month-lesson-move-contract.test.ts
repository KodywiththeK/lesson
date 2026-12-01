import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const sql = readFileSync(
  path.join(process.cwd(), "supabase/migrations/20261201100000_cross_month_lesson_move.sql"),
  "utf8",
).toLocaleLowerCase();

function functionBody(name: string) {
  const start = sql.indexOf(`create or replace function ${name}(`);
  expect(start).toBeGreaterThanOrEqual(0);
  return sql.slice(start, sql.indexOf("$$;", start));
}

describe("학원레슨 다른 달 이동 (20261201100000)", () => {
  const move = functionBody("public.move_academy_lesson_event");
  const updatePrivate = functionBody("public.update_private_lesson_event");

  it("학원레슨 이동에서 같은 달 검사를 없앤다", () => {
    expect(move).not.toContain("같은 달 안에서만");
    expect(move).not.toMatch(/to_char\(v_source\.starts_at[^)]*\)\s*<>\s*to_char\(p_target_date/);
  });

  it("시작·종료를 모두 비우면 시간 미정(00:00~00:01)으로 옮기고, 하나만 비우면 거부한다", () => {
    expect(move).toContain("v_time_unspecified boolean := p_start_time is null and p_end_time is null");
    expect(move).toContain("coalesce(p_start_time, time '00:00')");
    expect(move).toContain("coalesce(p_end_time, time '00:01')");
    expect(move).toContain("(p_start_time is null) <> (p_end_time is null)");
    expect(move).toMatch(/creation_reason,\s*time_unspecified\s*\)/);
  });

  it("달이 바뀌면 원래 달과 옮길 달의 급여 지급 여부를 확인한다", () => {
    expect(move).toContain("if v_source_month <> v_target_month then");
    expect(move).toContain("assert_salary_month_open(p_academy_id, v_source.teacher_id, v_source_month)");
    expect(move).toContain("assert_salary_month_open(p_academy_id, v_source.teacher_id, v_target_month)");
  });

  it("개인레슨 수정도 달이나 선생님이 바뀌면 원래·새 급여 달을 확인한다", () => {
    expect(updatePrivate).toContain("v_lesson.teacher_id is distinct from p_teacher_id");
    expect(updatePrivate).toContain("or v_old_month <> v_new_month then");
    expect(updatePrivate).toContain("assert_salary_month_open(p_academy_id, v_lesson.teacher_id, v_old_month)");
    expect(updatePrivate).toContain("assert_salary_month_open(p_academy_id, p_teacher_id, v_new_month)");
  });

  it("지급 완료 검사는 paid 정산만 보고 학원 사용자가 직접 부를 수 없다", () => {
    const guard = functionBody("private.assert_salary_month_open");
    expect(guard).toContain("settlement.status = 'paid'");
    expect(guard).toContain("급여가 이미 지급돼 옮길 수 없어요");
    expect(sql).toContain(
      "revoke all on function private.assert_salary_month_open(uuid, uuid, text) from public, anon, authenticated",
    );
  });

  it("두 RPC의 실행 권한은 로그인 사용자에게만 둔다", () => {
    for (const signature of [
      "public.move_academy_lesson_event(uuid, uuid, date, time, time, text)",
      "public.update_private_lesson_event(uuid, uuid, uuid, timestamptz, timestamptz, text)",
    ]) {
      expect(sql).toContain(`revoke all on function ${signature} from public, anon`);
      expect(sql).toContain(`grant execute on function ${signature} to authenticated`);
    }
  });
});
