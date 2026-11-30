import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const sql = readFileSync(
  path.join(process.cwd(), "supabase/migrations/20261130000100_payroll_withholding_exempt.sql"),
  "utf8",
).toLocaleLowerCase();

describe("원천징수 미포함 지급 migration 계약", () => {
  it("한 트랜잭션에서 지급 확정 내부 함수만 다시 만든다", () => {
    expect(sql).toMatch(/\nbegin;\n/);
    expect(sql.trimEnd()).toMatch(/commit;$/);
    expect(sql).toContain("create or replace function private.mark_salary_settlement_paid_without_breakdown(");
    expect(sql).not.toMatch(/function public\./);
  });

  it("원천징수는 3.3% 내림 값 또는 0원만 받고, 순지급 검사는 그대로 둔다", () => {
    expect(sql).toContain("if p_withholding_tax <> 0 and p_withholding_tax <> floor(p_base_pay::numeric * 33 / 1000)::integer then");
    expect(sql).toContain("if p_net_pay <> p_base_pay - p_withholding_tax then");
  });

  it("앱 사용자는 내부 함수를 직접 부를 수 없다", () => {
    expect(sql).toContain("from public, anon, authenticated;");
  });
});
