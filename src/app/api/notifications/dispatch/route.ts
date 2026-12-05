import { getFinanceToday } from "@/domain/finance-date";
import type { NotificationOutboxEvent } from "@/domain/notification-dispatch";
import { createPushSubscriptionStore, deliverPush, skipPush, type DeliverPush } from "@/lib/notifications/deliver-push";
import { isAuthorizedCronRequest } from "@/lib/notifications/cron-auth";
import { dispatchNotificationOutbox } from "@/lib/notifications/dispatch-outbox";
import { createNotify, createReceiptStore, flushDeferredReceipts } from "@/lib/notifications/notify";
import { fetchNotificationRecipients } from "@/lib/notifications/recipients";
import { createResendMailer } from "@/lib/notifications/resend-mailer";
import { createWebPushSender } from "@/lib/notifications/web-push-sender";
import { createSupabaseServiceRoleClient } from "@/lib/supabase/service-role";

/** 메일을 간격을 두고 한 통씩 보내므로 기본 실행 시간보다 여유를 둔다(아침 브리핑과 같음). */
export const maxDuration = 60;

type OutboxRow = {
  id: string;
  academy_id: string;
  kind: NotificationOutboxEvent["kind"];
  payload: NotificationOutboxEvent["payload"];
};

/**
 * pg_cron이 1분마다(대기열이나 때가 된 미룬 알림이 있을 때만) 부른다.
 * 즉시 알림 대기열을 보내고(알림함 기록 + 방해 금지가 아니면 푸시), 방해 금지가 끝난 사람에게 미룬 알림을 묶어 보낸다.
 */
export async function POST(request: Request) {
  if (!isAuthorizedCronRequest(request, process.env.CRON_SECRET)) {
    return Response.json({ error: "권한이 없습니다." }, { status: 401 });
  }

  const client = createSupabaseServiceRoleClient();
  const sender = createWebPushSender();
  if (!client) {
    return Response.json({ error: "알림 발송 설정이 없습니다." }, { status: 503 });
  }

  const appBaseUrl = process.env.APP_BASE_URL ?? null;
  if (appBaseUrl && !URL.canParse(appBaseUrl)) {
    console.warn("[notifications] APP_BASE_URL 형식이 틀려 가입 요청 메일을 링크 없이 보냅니다(https://로 시작해야 함).");
  }

  const subscriptions = createPushSubscriptionStore(client);
  const receipts = createReceiptStore(client);
  // 푸시 발송 설정(VAPID)이 없어도 알림함에는 남긴다(아침 브리핑과 같은 규칙).
  const deliver: DeliverPush = sender ? (input) => deliverPush({ ...input, store: subscriptions, sender }) : skipPush;
  // 방해 금지가 끝난 알림 묶음은 메일 대기열을 기다리지 않게 함께 돌린다(둘 중 하나가 실패해도 다른 쪽 오류가 버려지지 않게 함께 기다림).
  const [outbox, deferred] = await Promise.all([
    dispatchNotificationOutbox({
      claim: async () => {
        const { data, error } = await client.rpc("claim_notification_outbox", { p_limit: 50 });
        if (error) {
          throw new Error(`알림 대기열을 가져오지 못했습니다: ${error.message}`);
        }
        return ((data ?? []) as OutboxRow[]).map((row) => ({
          id: row.id,
          academyId: row.academy_id,
          event: { id: row.id, kind: row.kind, payload: row.payload } as NotificationOutboxEvent,
        }));
      },
      listRecipients: (academyId) => fetchNotificationRecipients(client, academyId),
      notify: createNotify({ store: receipts, deliver }),
      today: getFinanceToday,
      sendEmail: createResendMailer(),
      appBaseUrl,
      // 가입 요청 메일 실패는 다시 보내지 않으므로(푸시가 기본 채널) 운영 로그에 이유를 남긴다. 받는 주소는 남기지 않고 응답엔 건수만.
      logEmailFailure: (outboxId, error) => console.error(`[notifications] 가입 요청 메일 실패 outbox=${outboxId}: ${error}`),
      complete: async (id, error) => {
        const { error: completeError } = await client.rpc("complete_notification_outbox", { p_id: id, p_error: error });
        // 완료 기록이 안 되면 5분 뒤 다시 가져온다(푸시가 한 번 더 갈 수 있음, D-11). 운영 로그에는 남긴다.
        if (completeError) {
          console.error(`[notifications] 완료 기록 실패 outbox=${id}: ${completeError.message}`);
        }
      },
    }),
    flushDeferredReceipts({ store: receipts, deliver }),
  ]);

  return Response.json({ ...outbox, deferred });
}
