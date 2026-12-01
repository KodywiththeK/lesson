import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const sql = readFileSync(
  path.join(process.cwd(), "supabase/migrations/20261202000000_student_schedule_effective_date.sql"),
  "utf8",
).toLocaleLowerCase();

const fn = sql.slice(
  sql.indexOf("create or replace function public.update_student_profile_from_date("),
  sql.indexOf("$$;", sql.indexOf("create or replace function public.update_student_profile_from_date(")),
);

describe("원생 요일 변경 적용일 (20261202000000)", () => {
  it("마지막 변경 적용일을 수강 정보에 남긴다", () => {
    expect(sql).toContain("add column if not exists schedule_effective_from date");
    expect(fn).toContain("when v_schedule_changed then v_effective_from");
  });

  it("요일·시간·선생님·수업 형태가 그대로면 시간표를 다시 만들지 않는다", () => {
    expect(fn).toContain("v_existing_teacher_id is distinct from p_teacher_id");
    expect(fn).toContain("v_existing_lesson_type is distinct from p_lesson_type");
    expect(fn).toContain("if v_schedule_changed then\n    select coalesce(array_agg(id), array[]::uuid[])");
    expect(fn).toContain("and v_student_status = 'enrolled' and v_schedule_changed then");
  });

  it("바뀐 시간표는 오늘 이후부터만 시작한다", () => {
    expect(fn).toContain("if v_schedule_changed and v_effective_from < v_today then");
    expect(fn).toContain("변경 적용일은 오늘 이후로 골라 주세요.");
  });

  it("미래 적용일이면 옛 시리즈를 끄지 않고 적용일 전날까지 유지한다", () => {
    expect(fn).toContain("active = v_effective_from > v_today and effective_from < v_effective_from");
    expect(fn).toContain("when effective_from < v_effective_from then v_effective_from - 1");
  });

  it("직접 실행 권한은 계속 막는다(원생 수정 RPC만 부른다)", () => {
    expect(sql).toMatch(
      /revoke all on function public\.update_student_profile_from_date\([\s\S]*?\) from public, anon, authenticated;/,
    );
  });
});
