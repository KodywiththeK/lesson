import { describe, expect, it, vi } from "vitest";

import {
  handleNotificationEmailChange,
  hashEmailToken,
  type NotificationEmailChangeDependencies,
} from "./notification-email-change";

function request(body: unknown) {
  return new Request("https://madimadi.example/api/notifications/email", { method: "POST", body: JSON.stringify(body) });
}

function dependencies(overrides: Partial<NotificationEmailChangeDependencies> = {}): NotificationEmailChangeDependencies {
  return {
    isSignedIn: true,
    requestChange: vi.fn(async () => null),
    sendEmail: vi.fn(async () => ({ id: "email-1" })),
    appBaseUrl: "https://madimadi.example",
    createToken: () => "token-1",
    ...overrides,
  };
}

describe("handleNotificationEmailChange", () => {
  it("로그인하지 않았으면 401(학원과 무관한 개인 설정이라 학원 확인은 하지 않는다)", async () => {
    expect((await handleNotificationEmailChange(request({ email: "a@b.co" }), dependencies({ isSignedIn: false }))).status).toBe(401);
  });

  it("메일 형식이 틀리면 400, 메일 발송 설정이 없으면 503", async () => {
    const response = await handleNotificationEmailChange(request({ academyId: "a1", email: "not-mail" }), dependencies());
    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toEqual({ error: "메일 주소 형식을 확인해 주세요." });

    expect((await handleNotificationEmailChange(request({ academyId: "a1", email: "a@b.co" }), dependencies({ sendEmail: null }))).status).toBe(503);
  });

  it("토큰 해시만 저장하고, 새 주소로 확인 링크를 보낸다", async () => {
    const deps = dependencies();
    const response = await handleNotificationEmailChange(request({ academyId: "a1", email: "  New@Example.com " }), deps);

    expect(response.status).toBe(200);
    expect(deps.requestChange).toHaveBeenCalledWith("new@example.com", hashEmailToken("token-1"));
    expect(hashEmailToken("token-1")).toMatch(/^[0-9a-f]{64}$/);
    expect(deps.sendEmail).toHaveBeenCalledWith(
      expect.objectContaining({
        to: "new@example.com",
        subject: "[마디마디] 알림 받을 메일 확인",
        text: expect.stringContaining("https://madimadi.example/notifications/email/confirm?token=token-1"),
      }),
    );
  });

  it("방금 요청했으면 429, 그 밖의 거절은 400으로 DB 문구를 그대로 보여 준다", async () => {
    const tooSoon = await handleNotificationEmailChange(
      request({ academyId: "a1", email: "a@b.co" }),
      dependencies({ requestChange: vi.fn(async () => ({ code: "PT429", message: "확인 메일을 방금 보냈습니다. 1분 뒤에 다시 시도해 주세요." })) }),
    );
    expect(tooSoon.status).toBe(429);

    const same = await handleNotificationEmailChange(
      request({ academyId: "a1", email: "a@b.co" }),
      dependencies({ requestChange: vi.fn(async () => ({ code: "22023", message: "지금 알림을 받는 주소와 같습니다." })) }),
    );
    expect(same.status).toBe(400);
    await expect(same.json()).resolves.toEqual({ error: "지금 알림을 받는 주소와 같습니다." });
  });
});
