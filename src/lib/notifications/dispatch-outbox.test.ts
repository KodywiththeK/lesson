import { describe, expect, it, vi } from "vitest";

import { DEFAULT_QUIET_HOURS } from "@/domain/notification-quiet-hours";
import { DEFAULT_NOTIFICATION_PREFERENCES } from "@/domain/notification-settings";

import { isAuthorizedCronRequest } from "./cron-auth";
import { dispatchNotificationOutbox, type DispatchDependencies } from "./dispatch-outbox";
import type { SendEmail } from "./resend-mailer";

const consultationRow = {
  id: "outbox-1",
  academyId: "academy-1",
  event: { id: "outbox-1", kind: "consultation" as const, payload: { name: "정다은" } },
};
const joinRow = {
  id: "outbox-2",
  academyId: "academy-1",
  event: { id: "outbox-2", kind: "join_request" as const, payload: { applicantName: "홍길동" } },
};

function dependencies(overrides: Partial<DispatchDependencies> = {}): DispatchDependencies {
  return {
    claim: vi.fn(async () => [consultationRow, joinRow]),
    listRecipients: vi.fn(async () => [
      { userId: "owner", role: "owner" as const, teacherId: null, email: "o@example.com", preferences: DEFAULT_NOTIFICATION_PREFERENCES, quietHours: DEFAULT_QUIET_HOURS },
      { userId: "desk", role: "desk" as const, teacherId: null, email: "d@example.com", preferences: DEFAULT_NOTIFICATION_PREFERENCES, quietHours: DEFAULT_QUIET_HOURS },
    ]),
    notify: vi.fn(async () => ({ devices: 1, sent: 1, expired: 0, failed: 0, errors: [] })),
    today: () => "2026-11-19",
    complete: vi.fn(async () => undefined),
    emailGapMs: 0,
    ...overrides,
  };
}

describe("dispatchNotificationOutbox", () => {
  it("가져온 사건마다 받을 사람에게 보내고 완료를 기록한다(학원별 받는 사람은 한 번만 조회)", async () => {
    const deps = dependencies();

    await expect(dispatchNotificationOutbox(deps)).resolves.toMatchObject({ processed: 2, failed: 0 });

    expect(deps.listRecipients).toHaveBeenCalledTimes(1);
    expect(deps.notify).toHaveBeenNthCalledWith(1, {
      academyId: "academy-1",
      kind: "consultation",
      sourceKey: "outbox:outbox-1",
      recipients: [
        expect.objectContaining({ userId: "owner", quietHours: DEFAULT_QUIET_HOURS }),
        expect.objectContaining({ userId: "desk", quietHours: DEFAULT_QUIET_HOURS }),
      ],
      message: expect.objectContaining({ title: "신규 상담 접수" }),
    });
    // 가입 요청은 원장(승인 화면)과 데스크(원장에게 전달 안내)에게 다른 문구로 보낸다.
    expect(deps.notify).toHaveBeenCalledWith({
      academyId: "academy-1",
      kind: "join_request",
      sourceKey: "outbox:outbox-2",
      recipients: [expect.objectContaining({ userId: "owner", quietHours: DEFAULT_QUIET_HOURS })],
      message: expect.objectContaining({ title: "직원 가입 요청", url: "/settings/members" }),
    });
    expect(deps.notify).toHaveBeenCalledWith({
      academyId: "academy-1",
      kind: "join_request",
      sourceKey: "outbox:outbox-2",
      recipients: [expect.objectContaining({ userId: "desk" })],
      message: expect.objectContaining({ title: "직원 가입 요청", body: expect.stringContaining("원장님께 승인을 요청해 주세요") }),
    });
    expect(deps.complete).toHaveBeenCalledWith("outbox-1", null);
    expect(deps.complete).toHaveBeenCalledWith("outbox-2", null);
  });

  it("보내다 실패한 사건은 오류를 남겨 다음 호출에서 다시 시도하고, 나머지는 계속 보낸다", async () => {
    const deps = dependencies({
      notify: vi
        .fn()
        .mockRejectedValueOnce(new Error("push service down"))
        .mockResolvedValueOnce({ devices: 1, sent: 1, expired: 0, failed: 0, errors: [] }),
    });

    await expect(dispatchNotificationOutbox(deps)).resolves.toMatchObject({ processed: 2, failed: 1 });
    expect(deps.complete).toHaveBeenCalledWith("outbox-1", "push service down");
    expect(deps.complete).toHaveBeenCalledWith("outbox-2", null);
  });
});

describe("isAuthorizedCronRequest", () => {
  it("Bearer 비밀값이 같을 때만 허용하고, 서버에 비밀값이 없으면 항상 거절한다", () => {
    const request = (value?: string) =>
      new Request("https://madimadi.example/api", { headers: value ? { Authorization: value } : {} });

    expect(isAuthorizedCronRequest(request("Bearer secret"), "secret")).toBe(true);
    expect(isAuthorizedCronRequest(request("Bearer wrong"), "secret")).toBe(false);
    expect(isAuthorizedCronRequest(request(), "secret")).toBe(false);
    expect(isAuthorizedCronRequest(request("Bearer "), undefined)).toBe(false);
  });
});

const optedInOwner = {
  userId: "owner",
  role: "owner" as const,
  teacherId: null,
  email: "o@example.com",
  preferences: { ...DEFAULT_NOTIFICATION_PREFERENCES, emailJoinRequest: true },
  quietHours: DEFAULT_QUIET_HOURS,
};

describe("가입 요청 메일", () => {
  it("메일을 켠 사람에게만, 사람마다 같은 중복 방지 키로 보낸다", async () => {
    const sendEmail = vi.fn(async () => ({ id: "mail-1" }));
    const deps = dependencies({
      claim: vi.fn(async () => [joinRow]),
      listRecipients: vi.fn(async () => [
        optedInOwner,
        { userId: "desk", role: "desk" as const, teacherId: null, email: "d@example.com", preferences: DEFAULT_NOTIFICATION_PREFERENCES, quietHours: DEFAULT_QUIET_HOURS },
      ]),
      sendEmail,
    });

    await expect(dispatchNotificationOutbox(deps)).resolves.toMatchObject({ processed: 1, failed: 0, emails: 1 });
    expect(sendEmail).toHaveBeenCalledTimes(1);
    expect(sendEmail).toHaveBeenCalledWith(expect.objectContaining({
      to: "o@example.com",
      subject: "[마디마디] 홍길동 님이 직원 가입을 요청했습니다",
      // 주소 원문 대신 사용자 id와 요약값으로 만든다(키 길이·외부 전송 개인정보).
      idempotencyKey: expect.stringMatching(/^join-request:outbox-2:owner:[0-9a-z]+$/),
    }));
  });

  it("푸시가 실패해도 메일은 보내고, 사건은 실패로 두어 다음 시도에서 다시 한다(메일은 같은 중복 방지 키라 겹치지 않음)", async () => {
    const sendEmail = vi.fn(async () => ({ id: null }));
    const deps = dependencies({
      claim: vi.fn(async () => [joinRow]),
      listRecipients: vi.fn(async () => [optedInOwner]),
      notify: vi.fn(async () => { throw new Error("푸시 실패"); }),
      sendEmail,
    });

    await expect(dispatchNotificationOutbox(deps)).resolves.toMatchObject({ failed: 1, emails: 1 });
    expect(deps.complete).toHaveBeenCalledWith("outbox-2", "푸시 실패");
  });

  it("메일이 실패해도 푸시가 갔으면 사건은 완료하고(푸시가 다시 가지 않게) 실패는 로그로 남긴다", async () => {
    const logEmailFailure = vi.fn();
    const deps = dependencies({
      claim: vi.fn(async () => [joinRow]),
      listRecipients: vi.fn(async () => [optedInOwner]),
      sendEmail: vi.fn(async () => { throw new Error("429 rate limit"); }),
      logEmailFailure,
    });

    await expect(dispatchNotificationOutbox(deps)).resolves.toMatchObject({ failed: 0, emails: 0, emailFailures: 1 });
    expect(logEmailFailure).toHaveBeenCalledWith("outbox-2", "429 rate limit");
    expect(deps.complete).toHaveBeenCalledWith("outbox-2", null);
  });

  it("받는 사람을 못 읽으면 메일도 보내지 않고 사건을 실패로 둔다", async () => {
    const sendEmail = vi.fn(async () => ({ id: null }));
    const deps = dependencies({
      claim: vi.fn(async () => [joinRow]),
      listRecipients: vi.fn(async () => { throw new Error("조회 실패"); }),
      sendEmail,
    });

    await expect(dispatchNotificationOutbox(deps)).resolves.toMatchObject({ failed: 1, emails: 0 });
    expect(sendEmail).not.toHaveBeenCalled();
  });

  it("메일은 한 통씩 차례로 보낸다(메일 서비스 초당 한도)", async () => {
    let inFlight = 0;
    let maxInFlight = 0;
    const sendEmail = vi.fn(async () => {
      inFlight += 1;
      maxInFlight = Math.max(maxInFlight, inFlight);
      await new Promise((resolve) => setTimeout(resolve, 1));
      inFlight -= 1;
      return { id: null };
    });
    const deps = dependencies({
      claim: vi.fn(async () => [joinRow, { ...joinRow, id: "outbox-3", event: { ...joinRow.event, id: "outbox-3" } }]),
      listRecipients: vi.fn(async () => [
        optedInOwner,
        { ...optedInOwner, userId: "desk", role: "desk" as const, email: "d@example.com" },
      ]),
      sendEmail,
    });

    await expect(dispatchNotificationOutbox(deps)).resolves.toMatchObject({ emails: 4 });
    expect(maxInFlight).toBe(1);
  });

  it("메일 주소 기준값(APP_BASE_URL)이 잘못돼도 링크 없이 메일을 보낸다", async () => {
    const sendEmail = vi.fn(async () => ({ id: null }));
    const deps = dependencies({
      claim: vi.fn(async () => [joinRow]),
      listRecipients: vi.fn(async () => [optedInOwner]),
      sendEmail,
      appBaseUrl: "madimadi.site",
    });

    await expect(dispatchNotificationOutbox(deps)).resolves.toMatchObject({ processed: 1, failed: 0, emails: 1 });
    expect(sendEmail).toHaveBeenCalledWith(expect.objectContaining({ html: expect.not.stringContaining("<a ") }));
  });

  it("사건 완료는 푸시가 끝나면 기록하고 메일 대기열을 기다리지 않는다(시간 초과 때 푸시 중복 방지)", async () => {
    const order: string[] = [];
    let releaseMail: () => void = () => {};
    const deps = dependencies({
      claim: vi.fn(async () => [joinRow]),
      listRecipients: vi.fn(async () => [optedInOwner]),
      sendEmail: vi.fn(() => new Promise<{ id: null }>((resolve) => { releaseMail = () => { order.push("mail"); resolve({ id: null }); }; })),
      complete: vi.fn(async () => { order.push("complete"); setTimeout(() => releaseMail(), 0); }),
    });

    await expect(dispatchNotificationOutbox(deps)).resolves.toMatchObject({ emails: 1 });
    expect(order).toEqual(["complete", "mail"]);
  });

  it("메일이 일시적으로 실패하면 같은 키로 한 번 더 보낸다", async () => {
    const sendEmail = vi
      .fn()
      .mockRejectedValueOnce(new Error("429 rate limit"))
      .mockResolvedValue({ id: null });
    const deps = dependencies({ claim: vi.fn(async () => [joinRow]), listRecipients: vi.fn(async () => [optedInOwner]), sendEmail });

    await expect(dispatchNotificationOutbox(deps)).resolves.toMatchObject({ emails: 1, emailFailures: 0 });
    expect(sendEmail.mock.calls[0][0].idempotencyKey).toBe(sendEmail.mock.calls[1][0].idempotencyKey);
  });

  it("중복 방지 키는 사건·사람·받는 주소로 정해지고 링크 같은 본문 변화에는 그대로다", async () => {
    const keyFor = async (appBaseUrl: string | null, email = "o@example.com") => {
      const sendEmail = vi.fn<SendEmail>(async () => ({ id: null }));
      await dispatchNotificationOutbox(dependencies({
        claim: vi.fn(async () => [joinRow]),
        listRecipients: vi.fn(async () => [{ ...optedInOwner, email }]),
        sendEmail,
        appBaseUrl,
      }));
      return sendEmail.mock.calls[0]?.[0].idempotencyKey;
    };

    expect(await keyFor(null)).toBe(await keyFor("https://madimadi.site"));
    expect(await keyFor(null)).not.toBe(await keyFor(null, "new@example.com"));
  });

  it("한 번에 보내는 메일 수를 제한해 실행 시간 한도를 넘지 않게 하고 넘는 것은 로그로 남긴다", async () => {
    const sendEmail = vi.fn(async () => ({ id: null }));
    const logEmailFailure = vi.fn();
    const rows = Array.from({ length: 3 }, (_, index) => ({ ...joinRow, id: `o${index}`, event: { ...joinRow.event, id: `o${index}` } }));
    const deps = dependencies({
      claim: vi.fn(async () => rows),
      listRecipients: vi.fn(async () => [optedInOwner]),
      sendEmail,
      maxEmailsPerRun: 2,
      logEmailFailure,
    });

    await expect(dispatchNotificationOutbox(deps)).resolves.toMatchObject({ emails: 2, emailFailures: 1 });
    expect(logEmailFailure).toHaveBeenCalledWith("o2", expect.stringContaining("한도"));
  });
});
