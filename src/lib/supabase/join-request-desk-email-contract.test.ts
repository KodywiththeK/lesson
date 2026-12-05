import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const sql = readFileSync(
  path.join(process.cwd(), "supabase/migrations/20261205200000_join_request_desk_email.sql"),
  "utf8",
).toLocaleLowerCase();

describe("가입 요청 메일 설정 (20261205200000)", () => {
  it("함수를 지우고 다시 만드는 중간 실패가 남지 않게 한 트랜잭션으로 감싼다", () => {
    expect(sql).toContain("begin;");
    expect(sql).toContain("commit;");
    expect(sql).not.toContain("emailed_at");
  });

  it("설정 칸은 처음에 꺼져 있고 읽기·받는 사람 목록이 같은 기본값을 쓴다", () => {
    expect(sql).toContain("add column email_join_request boolean not null default false");
    expect(sql.match(/coalesce\(preference\.email_join_request, false\)/g)).toHaveLength(2);
  });

  it("저장은 새 인자를 비우면 저장된 값을 그대로 둔다(이전 앱 호환)", () => {
    expect(sql).toContain("p_email_join_request boolean default null");
    expect(sql).toContain("email_join_request = coalesce(p_email_join_request, public.notification_preferences.email_join_request)");
  });

  it("받는 사람 목록은 서비스 전용 권한을 유지한다", () => {
    expect(sql).toContain("revoke all on function public.list_notification_recipients(uuid) from public, anon, authenticated");
    expect(sql).toContain("grant execute on function public.list_notification_recipients(uuid) to service_role");
  });
});
