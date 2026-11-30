import { createECDH } from "node:crypto";

import type { PushMessage } from "@/domain/notification-dispatch";
// web-push 4는 ES 모듈이라 기본 내보내기가 없다. `import webPush from`은 운영에서 undefined가 되어 모든 발송이 실패했다.
import * as webPush from "web-push";

/** 기기 알림 한 건. 같은 tag의 알림은 기기에서 하나로 겹친다. */
export type StoredPushSubscription = {
  id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
};

export type PushSendResult = {
  subscriptionId: string;
  ok: boolean;
  /** 기기에서 구독이 사라짐(404·410). 저장된 구독을 지워야 한다. */
  expired: boolean;
  error?: string;
};

export type WebPushModule = Pick<typeof webPush, "setVapidDetails" | "sendNotification">;

type ServerEnv = Record<string, string | undefined>;

/** 12시간 안에 전달되지 않은 알림은 버린다(지난 레슨 변경을 다음 날 받지 않게). */
const PUSH_TTL_SECONDS = 60 * 60 * 12;

type VapidConfig = { publicKey: string; privateKey: string; subject: string };

/** 환경변수는 프로세스 동안 바뀌지 않으므로 키 쌍 검사(EC 연산)는 값 조합마다 한 번만 한다. */
const vapidConfigCache = new Map<string, VapidConfig | { issue: string }>();

/**
 * VAPID 설정을 다듬어 돌려주거나, 문제를 사람이 읽을 문구로 돌려준다.
 * 키 짝이 어긋나거나 발신 주소가 https가 아니면 푸시 서비스가 서명을 거부(403)해 알림이 조용히 사라진다.
 * 검사한 값(trim)을 그대로 발송에 쓴다.
 */
export function readVapidConfig(env: ServerEnv = process.env): VapidConfig | { issue: string } {
  const cacheKey = `${env.NEXT_PUBLIC_VAPID_PUBLIC_KEY}|${env.VAPID_PRIVATE_KEY}|${env.APP_BASE_URL}`;
  const cached = vapidConfigCache.get(cacheKey);
  if (cached) return cached;

  const config = checkVapidConfig(env);
  vapidConfigCache.set(cacheKey, config);
  // 키를 넣었는데 잘못된 경우만, 요청마다가 아니라 처음 한 번 남긴다.
  if ("issue" in config && env.NEXT_PUBLIC_VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY) console.error(`[web-push] ${config.issue}`);

  return config;
}

/** base64·base64url(패딩 포함)을 web-push가 받는 형식(base64url, `=` 없음)으로 바꾼다. */
function toUrlSafeBase64(value: string) {
  return Buffer.from(value, "base64url").toString("base64url");
}

function checkVapidConfig(env: ServerEnv): VapidConfig | { issue: string } {
  const rawPublicKey = env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim();
  const rawPrivateKey = env.VAPID_PRIVATE_KEY?.trim();
  const subject = env.APP_BASE_URL?.trim();

  if (!rawPublicKey || !rawPrivateKey || !subject) {
    return { issue: "알림 발송 설정이 아직 준비되지 않았습니다." };
  }
  if (!subject.startsWith("https://") || /\/\/(localhost|127\.0\.0\.1)/.test(subject)) {
    return { issue: "알림 발송 주소(APP_BASE_URL)가 https 주소가 아닙니다." };
  }

  // 키를 = 패딩이나 일반 base64로 넣어도 같은 키다. web-push는 base64url만 받으므로 바꿔 쓴다.
  const publicKey = toUrlSafeBase64(rawPublicKey);
  const privateKey = toUrlSafeBase64(rawPrivateKey);
  try {
    const ecdh = createECDH("prime256v1");
    ecdh.setPrivateKey(Buffer.from(privateKey, "base64url"));
    if (ecdh.getPublicKey().toString("base64url") !== publicKey) {
      return { issue: "알림 서버 키 설정이 맞지 않습니다(공개 키와 개인 키가 짝이 아닙니다)." };
    }
  } catch {
    return { issue: "알림 서버 키 설정이 맞지 않습니다(개인 키 형식이 올바르지 않습니다)." };
  }

  // 마지막으로 web-push 자체 검사(발신 주소 형식·키 길이)를 거쳐, 거부하면 그 이유를 그대로 보여 준다.
  try {
    webPush.setVapidDetails(subject, publicKey, privateKey);
  } catch (error) {
    return { issue: `알림 발송 설정을 등록하지 못했습니다(${error instanceof Error ? error.message : String(error)}).` };
  }

  return { publicKey, privateKey, subject };
}

/** 푸시 서비스 응답을 짧게 남긴다(예: `403 {"reason":"BadJwtToken"}`). */
function describePushError(error: unknown) {
  const { statusCode, body } = error as { statusCode?: number; body?: unknown };
  const detail = typeof body === "string" && body.trim() ? body.trim().slice(0, 200) : error instanceof Error ? error.message : String(error);

  return statusCode ? `${statusCode} ${detail}` : detail;
}

/** 서버 전용 Web Push 발송기. VAPID 설정이 없거나 잘못됐으면 null(발송 기능 꺼짐)이다. */
export function createWebPushSender(env: ServerEnv = process.env, module: WebPushModule = webPush) {
  const config = readVapidConfig(env);
  if ("issue" in config) {
    return null;
  }

  try {
    module.setVapidDetails(config.subject, config.publicKey, config.privateKey);
  } catch (error) {
    console.error(`[web-push] VAPID 설정을 등록하지 못했습니다: ${error instanceof Error ? error.message : String(error)}`);
    return null;
  }

  return {
    async send(subscriptions: StoredPushSubscription[], payload: PushMessage): Promise<PushSendResult[]> {
      const body = JSON.stringify(payload);

      return Promise.all(
        subscriptions.map(async (subscription) => {
          try {
            await module.sendNotification(
              { endpoint: subscription.endpoint, keys: { p256dh: subscription.p256dh, auth: subscription.auth } },
              body,
              { TTL: PUSH_TTL_SECONDS, urgency: "high" },
            );

            return { subscriptionId: subscription.id, ok: true, expired: false };
          } catch (error) {
            const statusCode = (error as { statusCode?: number }).statusCode;

            return {
              subscriptionId: subscription.id,
              ok: false,
              expired: statusCode === 404 || statusCode === 410,
              error: describePushError(error),
            };
          }
        }),
      );
    },
  };
}

export type WebPushSender = NonNullable<ReturnType<typeof createWebPushSender>>;
