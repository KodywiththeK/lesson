import * as webPush from "web-push";
import { describe, expect, it, vi } from "vitest";

import { createWebPushSender, readVapidConfig, type WebPushModule } from "./web-push-sender";

const pair = webPush.generateVAPIDKeys();
const env = {
  NEXT_PUBLIC_VAPID_PUBLIC_KEY: pair.publicKey,
  VAPID_PRIVATE_KEY: pair.privateKey,
  APP_BASE_URL: "https://madimadi.example",
};

function createModule(sendNotification: WebPushModule["sendNotification"]): WebPushModule {
  return { setVapidDetails: vi.fn(), sendNotification };
}

const subscriptions = [
  { id: "sub-ok", endpoint: "https://push.example/ok", p256dh: "p1", auth: "a1" },
  { id: "sub-gone", endpoint: "https://push.example/gone", p256dh: "p2", auth: "a2" },
  { id: "sub-error", endpoint: "https://push.example/error", p256dh: "p3", auth: "a3" },
];

describe("createWebPushSender", () => {
  it("VAPID 키가 없으면 발송기를 만들지 않는다", () => {
    expect(createWebPushSender({}, createModule(vi.fn()))).toBeNull();
  });

  it("앱 주소를 발신자로 VAPID를 설정하고, 기기마다 결과를 돌려준다(404·410은 만료)", async () => {
    const sendNotification = vi.fn(async (subscription: { endpoint: string }) => {
      if (subscription.endpoint.endsWith("gone")) {
        throw Object.assign(new Error("gone"), { statusCode: 410 });
      }
      if (subscription.endpoint.endsWith("error")) {
        throw Object.assign(new Error("Received unexpected response code"), { statusCode: 403, body: '{"reason":"BadJwtToken"}\n' });
      }
      return { statusCode: 201 };
    });
    const webPush = createModule(sendNotification as unknown as WebPushModule["sendNotification"]);
    const sender = createWebPushSender(env, webPush);

    const results = await sender!.send(subscriptions, { title: "제목", body: "본문", url: "/", tag: "test" });

    expect(webPush.setVapidDetails).toHaveBeenCalledWith("https://madimadi.example", pair.publicKey, pair.privateKey);
    expect(sendNotification).toHaveBeenCalledWith(
      { endpoint: "https://push.example/ok", keys: { p256dh: "p1", auth: "a1" } },
      JSON.stringify({ title: "제목", body: "본문", url: "/", tag: "test" }),
      { TTL: 60 * 60 * 12, urgency: "high" },
    );
    expect(results).toEqual([
      { subscriptionId: "sub-ok", ok: true, expired: false },
      { subscriptionId: "sub-gone", ok: false, expired: true, error: "410 gone" },
      { subscriptionId: "sub-error", ok: false, expired: false, error: '403 {"reason":"BadJwtToken"}' },
    ]);
  });

  it("VAPID 설정을 발송 전에 검사한다: 빠짐, 앱 주소가 https가 아님, 공개·개인 키 짝이 맞지 않음", () => {
    const other = webPush.generateVAPIDKeys();
    const valid = { NEXT_PUBLIC_VAPID_PUBLIC_KEY: ` ${pair.publicKey}\n`, VAPID_PRIVATE_KEY: pair.privateKey, APP_BASE_URL: "https://madimadi.site" };

    // 앞뒤 공백은 다듬은 값으로 검사하고 그 값을 발송에 쓴다.
    expect(readVapidConfig(valid)).toEqual({ publicKey: pair.publicKey, privateKey: pair.privateKey, subject: "https://madimadi.site" });
    expect(readVapidConfig({ ...valid, VAPID_PRIVATE_KEY: undefined })).toEqual({ issue: "알림 발송 설정이 아직 준비되지 않았습니다." });
    expect(readVapidConfig({ ...valid, APP_BASE_URL: "http://localhost:3000" })).toEqual({
      issue: "알림 발송 주소(APP_BASE_URL)가 https 주소가 아닙니다.",
    });
    expect(readVapidConfig({ ...valid, NEXT_PUBLIC_VAPID_PUBLIC_KEY: other.publicKey })).toEqual({
      issue: "알림 서버 키 설정이 맞지 않습니다(공개 키와 개인 키가 짝이 아닙니다).",
    });
  });

  it("설정에 문제가 있으면 발송기를 만들지 않는다", () => {
    expect(createWebPushSender({ ...env, APP_BASE_URL: "http://localhost" }, createModule(vi.fn()))).toBeNull();
  });

  it("VAPID 등록이 실패하면 예외 대신 null을 돌려준다(라우트가 500으로 죽지 않게)", () => {
    const pushModule = createModule(vi.fn());
    vi.mocked(pushModule.setVapidDetails).mockImplementation(() => {
      throw new Error("Vapid public key should be 65 bytes long when decoded.");
    });

    expect(createWebPushSender(env, pushModule)).toBeNull();
  });

  it("키가 = 패딩이나 일반 base64(+ /)로 들어 있어도 web-push가 받는 형식으로 바꿔 쓴다", () => {
    const padded = Buffer.from(pair.privateKey, "base64url").toString("base64");
    const config = readVapidConfig({ ...env, VAPID_PRIVATE_KEY: padded, NEXT_PUBLIC_VAPID_PUBLIC_KEY: `${pair.publicKey}=` });

    expect(config).toEqual({ publicKey: pair.publicKey, privateKey: pair.privateKey, subject: "https://madimadi.example" });
  });

  it("web-push가 등록을 거부하면 그 이유를 설정 문제로 돌려준다", () => {
    expect(readVapidConfig({ ...env, APP_BASE_URL: "https://" })).toEqual({
      issue: expect.stringMatching(/^알림 발송 설정을 등록하지 못했습니다\(.+\)\.$/),
    });
  });

  it("주입 없이 실제 web-push 모듈로 발송기를 만든다(기본 내보내기가 없는 ES 모듈 회귀)", () => {
    expect(typeof webPush.setVapidDetails).toBe("function");
    expect(typeof webPush.sendNotification).toBe("function");
    expect(createWebPushSender(env)).not.toBeNull();
  });
});
