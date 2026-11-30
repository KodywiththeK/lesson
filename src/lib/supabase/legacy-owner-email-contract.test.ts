import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const sql = readFileSync(
  path.join(process.cwd(), "supabase/migrations/20261130000000_legacy_owner_kakao_email.sql"),
  "utf8",
).toLocaleLowerCase();

describe("기존 원장 대표 메일 교체 migration 계약", () => {
  it("한 트랜잭션 안에서 고정된 기존 원장 한 명만 바꾼다", () => {
    expect(sql).toMatch(/\nbegin;\n/);
    expect(sql.trimEnd()).toMatch(/commit;$/);
    expect(sql).toContain("'11111111-1111-1111-1111-111111111111'");
    expect(sql).toMatch(/update auth\.users[\s\S]*where u\.id = v_owner_id/);
  });

  it("대표 메일이 아직 임시 주소일 때만 연결된 카카오 메일로 바꾼다", () => {
    expect(sql).toContain("lower(u.email) = 'owner@lesson.local'");
    expect(sql).toMatch(/i\.provider = 'kakao'/);
    expect(sql).toContain("identity_data ->> 'email'");
  });

  it("다른 계정이 이미 쓰는 메일이면 바꾸지 않는다", () => {
    expect(sql).toMatch(/not exists \(\s*select 1 from auth\.users other/);
  });

  it("옛 이메일 로그인과 비밀번호는 건드리지 않는다", () => {
    expect(sql).not.toContain("encrypted_password");
    expect(sql).not.toMatch(/delete from auth\.identities/);
  });
});
