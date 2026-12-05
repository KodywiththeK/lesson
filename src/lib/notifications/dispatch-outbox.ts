import {
  buildJoinRequestEmail,
  buildPushPayload,
  resolvePushRecipients,
  type NotificationOutboxEvent,
} from "@/domain/notification-dispatch";

import type { Notify } from "./notify";
import type { NotificationRecipient } from "./recipients";
import type { SendEmail } from "./resend-mailer";

export type ClaimedOutboxRow = {
  id: string;
  academyId: string;
  event: NotificationOutboxEvent;
  /** 몇 번째 시도인지(가져올 때 1부터 늘어남). 메일은 첫 시도에만 보낸다. 없으면 첫 시도로 본다. */
  attempt?: number;
};

export type DispatchDependencies = {
  claim: () => Promise<ClaimedOutboxRow[]>;
  listRecipients: (academyId: string) => Promise<NotificationRecipient[]>;
  notify: Notify;
  complete: (id: string, error: string | null) => Promise<void>;
  /** 발송 시점의 한국 날짜. 레슨 변경이 오늘인지 내일인지 가른다. */
  today: () => string;
  /** 가입 요청 메일 발송. 없으면(메일 설정 없음) 메일은 건너뛴다. */
  sendEmail?: SendEmail | null;
  /** 메일의 '마디마디에서 보기' 링크 기준 주소. */
  appBaseUrl?: string | null;
};

/** 대기열의 사건을 받을 사람에게 보낸다(알림함 기록 + 방해 금지가 아니면 푸시). 실패한 사건은 오류를 남겨 다음 호출이 다시 시도한다. */
export async function dispatchNotificationOutbox(dependencies: DispatchDependencies) {
  const rows = await dependencies.claim();
  const recipientsByAcademy = new Map<string, Promise<NotificationRecipient[]>>();
  const today = dependencies.today();
  const result = {
    processed: rows.length,
    failed: 0,
    emails: 0,
    emailFailures: [] as Array<{ outboxId: string; error: string }>,
  };
  const emailJobs: Array<{ outboxId: string; to: string; message: ReturnType<typeof buildJoinRequestEmail> }> = [];

  // 사건끼리는 서로 기다릴 필요가 없어 함께 보낸다(학원별 받는 사람은 한 번만 조회).
  await Promise.all(
    rows.map(async (row) => {
      let recipients: NotificationRecipient[] = [];
      try {
        if (!recipientsByAcademy.has(row.academyId)) {
          recipientsByAcademy.set(row.academyId, dependencies.listRecipients(row.academyId));
        }
        recipients = await (recipientsByAcademy.get(row.academyId) as Promise<NotificationRecipient[]>);
        // 가입 요청은 역할마다 문구가 달라 역할별로 나눠 보낸다(다른 사건은 한 묶음).
        const targets = resolvePushRecipients(row.event, recipients);
        const groups = row.event.kind === "join_request" ? groupByRole(targets) : [["owner", targets] as const];
        await Promise.all(
          groups.map(([role, group]) =>
            dependencies.notify({
              academyId: row.academyId,
              kind: row.event.kind,
              sourceKey: `outbox:${row.id}`,
              recipients: group,
              message: buildPushPayload(row.event, today, role),
            }),
          ),
        );
        await dependencies.complete(row.id, null);
      } catch (error) {
        result.failed += 1;
        await dependencies.complete(row.id, error instanceof Error ? error.message : String(error));
      } finally {
        // 메일은 푸시가 실패해도 보낸다(푸시가 안 될 때의 대비책). 다시 시도할 때는 보내지 않아 같은 메일이 겹치지 않는다.
        if ((row.attempt ?? 1) === 1) {
          try {
            emailJobs.push(...joinRequestEmailJobs(row, recipients, dependencies.appBaseUrl ?? null));
          } catch (error) {
            // 예: APP_BASE_URL 형식 오류. 다른 사건 발송을 막지 않고 이유만 남긴다.
            result.emailFailures.push({ outboxId: row.id, error: error instanceof Error ? error.message : String(error) });
          }
        }
      }
    }),
  );

  // 메일 서비스의 초당 한도를 넘지 않게 한 통씩 보낸다. 실패는 이유와 함께 남기고 다시 보내지 않는다.
  const sendEmail = dependencies.sendEmail;
  if (sendEmail) {
    for (const job of emailJobs) {
      try {
        await sendEmail({ to: job.to, ...job.message });
        result.emails += 1;
      } catch (error) {
        result.emailFailures.push({ outboxId: job.outboxId, error: error instanceof Error ? error.message : String(error) });
      }
    }
  }

  return result;
}

function groupByRole(recipients: NotificationRecipient[]) {
  const groups = new Map<NotificationRecipient["role"], NotificationRecipient[]>();
  for (const recipient of recipients) {
    groups.set(recipient.role, [...(groups.get(recipient.role) ?? []), recipient]);
  }
  return [...groups.entries()];
}

function joinRequestEmailJobs(row: ClaimedOutboxRow, recipients: NotificationRecipient[], appBaseUrl: string | null) {
  const event = row.event;
  if (event.kind !== "join_request") return [];

  return resolvePushRecipients(event, recipients, "emailJoinRequest")
    .filter((recipient) => recipient.email)
    .map((recipient) => ({
      outboxId: row.id,
      to: recipient.email as string,
      message: buildJoinRequestEmail(event, recipient.role, appBaseUrl),
    }));
}
