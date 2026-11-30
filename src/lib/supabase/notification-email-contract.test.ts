import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const sql = readFileSync(
  path.join(process.cwd(), "supabase/migrations/20261130000200_notification_email.sql"),
  "utf8",
).toLocaleLowerCase();

function body(name: string) {
  const start = sql.search(new RegExp(`create (or replace )?function ${name.replace(".", "\\.")}\\(`));
  expect(start, `${name} 정의가 있어야 한다`).toBeGreaterThanOrEqual(0);

  return sql.slice(start, sql.indexOf("\n$$;", start));
}

describe("알림 받을 메일 migration 계약", () => {
  it("한 트랜잭션이고, 알림 메일 표는 브라우저에서 직접 읽고 쓸 수 없다", () => {
    expect(sql).toMatch(/\nbegin;\n/);
    expect(sql.trimEnd()).toMatch(/commit;$/);
    expect(sql).toContain("alter table public.notification_emails enable row level security;");
    expect(sql).toContain("revoke all on table public.notification_emails from public, anon, authenticated;");
  });

  it("받는 주소는 확인된 알림 메일, 없으면 로그인 메일이고 아침 메일·설정 화면이 같은 함수를 쓴다", () => {
    expect(body("private.notification_email_for")).toMatch(/coalesce\(\s*\(select notification\.email/);
    expect(body("public.get_my_notification_preferences")).toContain("private.notification_email_for((select auth.uid()))");
    expect(body("public.list_notification_recipients")).toContain("coalesce(notification.email, account.email::text)");
  });

  it("변경 요청은 본인만, 토큰은 해시만 저장하고 60초에 한 번·24시간 만료다", () => {
    const request = body("public.request_my_notification_email_change");
    expect(request).toContain("(select auth.uid())");
    expect(request).toContain("'^[0-9a-f]{64}$'");
    expect(request).toContain("interval '60 seconds'");
    expect(request).toContain("errcode = 'pt429'");
    expect(request).toContain("interval '24 hours'");
  });

  it("확인은 만료 전 토큰만 받고 서버(service_role)만 부를 수 있다", () => {
    expect(body("public.confirm_notification_email")).toContain("pending_expires_at > now()");
    expect(sql).toContain("revoke all on function public.confirm_notification_email(text) from public, anon, authenticated;");
    expect(sql).toContain("grant execute on function public.confirm_notification_email(text) to service_role;");
  });
});
