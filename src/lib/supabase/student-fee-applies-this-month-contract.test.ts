import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const sql = readFileSync(
  path.join(process.cwd(), "supabase/migrations/20261204000000_student_fee_applies_this_month.sql"),
  "utf8",
).toLocaleLowerCase();

function body(signature: string) {
  const start = sql.indexOf(signature);
  expect(start).toBeGreaterThanOrEqual(0);
  return sql.slice(start, sql.indexOf("$$;", start));
}

describe("레슨비 이번 달부터 반영 (20261204000000)", () => {
  it("이번 달 기록 중 입금 전인 것만 새 레슨비로 다시 계산하고 입금 완료는 그대로 둔다", () => {
    const apply = body("create function private.apply_student_fee_to_current_month(");
    expect(apply).toContain("lesson_type = 'academy'");
    expect(apply).toContain("if v_snapshot.status not in ('unpaid', 'overdue') then return 'paid'; end if;");
    expect(apply).toContain("set lesson_fee = v_instrument.lesson_fee");
    expect(apply).toContain("amount = v_instrument.final_monthly_fee - v_referral");
    expect(apply).toContain("'tuition.fee_synced'");
  });

  it("저장 함수는 this_month를 고른 수강만, 이 원생 것만 같은 트랜잭션에서 반영하고 그대로 둔 달을 알린다", () => {
    const save = body("create or replace function public.update_student_with_contacts(");
    expect(save).toContain("value ->> 'fee_applies_from' = 'this_month'");
    expect(save).toContain("private.apply_student_fee_to_current_month(p_academy_id, p_student_id,");
    expect(body("create function private.apply_student_fee_to_current_month(")).toContain("student_id = p_student_id and id = p_student_instrument_id");
    expect(save).toContain("'fee_paid_month_kept', v_fee_paid_month_kept");
    expect(save).toContain("'discount_snapshot_warning'");
  });

  it("반영 함수는 직접 부를 수 없고 저장 함수만 로그인 사용자에게 연다", () => {
    expect(sql).toContain("revoke all on function private.apply_student_fee_to_current_month(uuid, uuid, uuid) from public, anon, authenticated");
    expect(sql).toContain("grant execute on function public.update_student_with_contacts(uuid, uuid, text, jsonb, jsonb) to authenticated");
  });
});
