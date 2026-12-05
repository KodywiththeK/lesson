import { describe, expect, it, vi } from "vitest";

import { DEFAULT_QUIET_HOURS } from "@/domain/notification-quiet-hours";
import { DEFAULT_NOTIFICATION_PREFERENCES } from "@/domain/notification-settings";

import { isAuthorizedCronRequest } from "./cron-auth";
import { dispatchNotificationOutbox, type DispatchDependencies } from "./dispatch-outbox";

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

describe("가입 요청 메일", () => {
  it("가입 요청 메일을 켠 사람에게만 메일을 보내고, 메일이 실패해도 사건은 완료로 둔다(푸시가 다시 가지 않게)", async () => {
    const sendEmail = vi.fn(async () => ({ id: "mail-1" }));
    const deps = dependencies({
      claim: vi.fn(async () => [joinRow]),
      listRecipients: vi.fn(async () => [
        { userId: "owner", role: "owner" as const, teacherId: null, email: "o@example.com", preferences: { ...DEFAULT_NOTIFICATION_PREFERENCES, emailJoinRequest: true }, quietHours: DEFAULT_QUIET_HOURS },
        { userId: "desk", role: "desk" as const, teacherId: null, email: "d@example.com", preferences: DEFAULT_NOTIFICATION_PREFERENCES, quietHours: DEFAULT_QUIET_HOURS },
      ]),
      sendEmail,
    });

    await expect(dispatchNotificationOutbox(deps)).resolves.toMatchObject({ processed: 1, failed: 0, emails: 1 });
    expect(sendEmail).toHaveBeenCalledTimes(1);
    expect(sendEmail).toHaveBeenCalledWith(expect.objectContaining({ to: "o@example.com", subject: "[마디마디] 홍길동 님이 직원 가입을 요청했습니다" }));

    const failing = dependencies({
      claim: vi.fn(async () => [joinRow]),
      listRecipients: deps.listRecipients,
      sendEmail: vi.fn(async () => { throw new Error("메일 서버 오류"); }),
    });
    await expect(dispatchNotificationOutbox(failing)).resolves.toMatchObject({
      processed: 1,
      failed: 0,
      emails: 0,
      emailFailures: [{ outboxId: "outbox-2", error: "메일 서버 오류" }],
    });
    expect(failing.complete).toHaveBeenCalledWith("outbox-2", null);
  });

  it("가입 요청 메일은 첫 시도에만 보낸다: 푸시가 실패해도 메일은 가고, 다시 시도할 때는 메일을 또 보내지 않는다", async () => {
    const recipients = vi.fn(async () => [
      { userId: "owner", role: "owner" as const, teacherId: null, email: "o@example.com", preferences: { ...DEFAULT_NOTIFICATION_PREFERENCES, emailJoinRequest: true }, quietHours: DEFAULT_QUIET_HOURS },
    ]);
    const sendEmail = vi.fn(async () => ({ id: "mail-1" }));
    const pushDown = dependencies({
      claim: vi.fn(async () => [{ ...joinRow, attempt: 1 }]),
      listRecipients: recipients,
      notify: vi.fn(async () => { throw new Error("푸시 실패"); }),
      sendEmail,
    });
    await expect(dispatchNotificationOutbox(pushDown)).resolves.toMatchObject({ failed: 1, emails: 1 });

    const retry = dependencies({ claim: vi.fn(async () => [{ ...joinRow, attempt: 2 }]), listRecipients: recipients, sendEmail });
    await expect(dispatchNotificationOutbox(retry)).resolves.toMatchObject({ failed: 0, emails: 0 });
    expect(sendEmail).toHaveBeenCalledTimes(1);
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
    const optedIn = { ...DEFAULT_NOTIFICATION_PREFERENCES, emailJoinRequest: true };
    const deps = dependencies({
      claim: vi.fn(async () => [joinRow, { ...joinRow, id: "outbox-3", event: { ...joinRow.event, id: "outbox-3" } }]),
      listRecipients: vi.fn(async () => [
        { userId: "owner", role: "owner" as const, teacherId: null, email: "o@example.com", preferences: optedIn, quietHours: DEFAULT_QUIET_HOURS },
        { userId: "desk", role: "desk" as const, teacherId: null, email: "d@example.com", preferences: optedIn, quietHours: DEFAULT_QUIET_HOURS },
      ]),
      sendEmail,
    });

    await expect(dispatchNotificationOutbox(deps)).resolves.toMatchObject({ emails: 4 });
    expect(maxInFlight).toBe(1);
  });

  it("메일 주소 기준값(APP_BASE_URL)이 잘못돼도 다른 발송을 막지 않고 이유를 남긴다", async () => {
    const deps = dependencies({
      claim: vi.fn(async () => [joinRow]),
      listRecipients: vi.fn(async () => [
        { userId: "owner", role: "owner" as const, teacherId: null, email: "o@example.com", preferences: { ...DEFAULT_NOTIFICATION_PREFERENCES, emailJoinRequest: true }, quietHours: DEFAULT_QUIET_HOURS },
      ]),
      sendEmail: vi.fn(async () => ({ id: null })),
      appBaseUrl: "madimadi.site",
    });

    const result = await dispatchNotificationOutbox(deps);
    expect(result).toMatchObject({ processed: 1, failed: 0, emails: 0 });
    expect(result.emailFailures).toHaveLength(1);
    expect(deps.complete).toHaveBeenCalledWith("outbox-2", null);
  });
});
