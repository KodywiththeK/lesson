import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const sql = readFileSync(
  path.join(process.cwd(), "supabase/migrations/20261202100000_lesson_ticket_half_split.sql"),
  "utf8",
).toLocaleLowerCase();

function body(signature: string) {
  const start = sql.indexOf(signature);
  expect(start).toBeGreaterThanOrEqual(0);
  return sql.slice(start, sql.indexOf("$$;", start));
}

describe("회차권 반 회차 나누기 (20261202100000)", () => {
  it("나누기 기록과 반 회차 수업 표시를 둔다", () => {
    expect(sql).toContain("create table public.lesson_ticket_splits");
    expect(sql).toContain("add column if not exists ticket_half_session boolean not null default false");
    expect(sql).toContain("check (not ticket_half_session or (lesson_kind = 'private' and counts_for_ticket))");
  });

  it("반 회차 수는 저장하지 않고 나누기 기록과 수업에서 계산한다", () => {
    const counts = body("create function private.private_lesson_grant_half_counts(");
    expect(counts).toContain("2 * coalesce(sum(split.split_count), 0)");
    expect(counts).toContain("event.ticket_half_session");
    // 나눈 적 없는 회차권(대부분)은 바로 0으로 끝낸다.
    expect(counts).toMatch(/if not exists \(select 1 from public\.lesson_ticket_splits[^)]*\) then\s+return;/);
  });

  it("일반 수업 가능 회차에서 쓰지 않은 반 회차를 빼고, 반 회차 예약은 따로 센다", () => {
    const available = body("create or replace function private.private_lesson_grant_available_count(");
    expect(available).toContain("- (half.half_total - half.half_used)");
    expect(available).toContain("- half.half_reserved");
  });

  it("반 회차 수업은 반 회차가 있는 회차권에 배정하고 반 회차 가능 수로 막는다", () => {
    const guard = body("create or replace function private.guard_private_lesson_reservation()");
    expect(guard).toContain("private.pick_private_lesson_half_grant(");
    expect(guard).toContain("private.private_lesson_grant_half_available_count(");
    expect(guard).toContain("반 회차 여부는 바꿀 수 없습니다.");
  });

  it("반 회차 수업은 서비스 회차로 차감하지 않는다", () => {
    expect(body("create or replace function private.assign_private_ticket_usage()")).toContain(
      "and not v_lesson.ticket_half_session",
    );
  });

  it("급여는 반 회차 수업을 1회 단가의 절반으로 계산한다", () => {
    expect(body("create or replace function private.calculate_verified_payroll_breakdown(")).toContain(
      "* case when event.ticket_half_session then 0.5 else 1 end as private_fee",
    );
  });

  it("환불은 반 회차를 0.5회로 계산한다", () => {
    const context = body("create or replace function private.lesson_ticket_refund_context(");
    expect(context).toContain("total_granted_count * 2, remaining_count * 2 - (v_half.half_total - v_half.half_used)");
  });

  it("나누기는 원장·데스크가 사유와 함께, 예약되지 않은 결제 회차 안에서만 한다", () => {
    const split = body("create function public.split_lesson_ticket_sessions(");
    expect(split).toContain("'desk'::public.academy_member_role");
    expect(split).toContain("나누는 사유를 입력해 주세요.");
    expect(split).toContain("나눌 수 있는 결제 회차가 부족합니다.");
    expect(sql).toContain("grant execute on function public.split_lesson_ticket_sessions(uuid, uuid, integer, text) to authenticated");
  });

  it("예약 가능 회차 조회가 반 회차 가능 수도 함께 돌려준다", () => {
    const availability = body("create function public.get_private_lesson_availability(");
    expect(availability).toContain("half_available_count integer");
    expect(availability).toContain("private.private_lesson_grant_half_available_count(grant_row.id, p_lesson_date)");
  });
});
