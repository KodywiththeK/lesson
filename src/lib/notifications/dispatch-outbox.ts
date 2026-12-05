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
  /** 메일 사이 간격(ms). 메일 서비스의 초당 한도를 넘지 않게 한다. 기본 600. 실패 뒤 다시 보낼 때는 3배를 기다린다. */
  emailGapMs?: number;
  /** 한 번 실행에서 보낼 최대 메일 수(실행 시간 한도 60초 안에 끝나게). 기본 40. */
  maxEmailsPerRun?: number;
  /** 메일 실패를 운영 로그에 남긴다(메일은 다시 보내지 않음, 푸시가 기본 채널). 응답에는 건수만 싣는다. */
  logEmailFailure?: (outboxId: string, error: string) => void;
};

const DEFAULT_EMAIL_GAP_MS = 600;
const DEFAULT_MAX_EMAILS_PER_RUN = 40;

/** 대기열의 사건을 받을 사람에게 보낸다(알림함 기록 + 방해 금지가 아니면 푸시). 실패한 사건은 오류를 남겨 다음 호출이 다시 시도한다. */
export async function dispatchNotificationOutbox(dependencies: DispatchDependencies) {
  const rows = await dependencies.claim();
  const recipientsByAcademy = new Map<string, Promise<NotificationRecipient[]>>();
  const today = dependencies.today();
  const result = { processed: rows.length, failed: 0, emails: 0, emailFailures: 0 };
  const mailQueue = createMailQueue(dependencies, result);
  const mails: Array<Promise<void>> = [];

  // 사건끼리는 서로 기다릴 필요가 없어 함께 보낸다(학원별 받는 사람은 한 번만 조회).
  await Promise.all(
    rows.map(async (row) => {
      try {
        if (!recipientsByAcademy.has(row.academyId)) {
          recipientsByAcademy.set(row.academyId, dependencies.listRecipients(row.academyId));
        }
        const recipients = await (recipientsByAcademy.get(row.academyId) as Promise<NotificationRecipient[]>);
        // 메일은 보조 수단이라 사건 완료와 따로 간다. 푸시가 실패해 사건을 다시 시도해도 같은 중복 방지 키라 겹치지 않는다.
        mails.push(mailQueue(joinRequestEmailJobs(row, recipients, dependencies.appBaseUrl ?? null)));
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
        // 완료는 푸시가 끝나면 바로 기록한다. 메일 대기열을 기다리다 시간 초과로 완료가 빠지면 푸시가 다시 가기 때문이다.
        await dependencies.complete(row.id, null);
      } catch (error) {
        result.failed += 1;
        await dependencies.complete(row.id, error instanceof Error ? error.message : String(error));
      }
    }),
  );

  await Promise.all(mails);
  return result;
}

type EmailJob = { outboxId: string; userId: string; to: string; message: ReturnType<typeof buildJoinRequestEmail> };

/**
 * 메일을 한 줄로 세워 한 통씩 간격을 두고 보낸다(메일 서비스의 초당 한도). 키는 사건·사람·받는 주소로 만들어
 * 사건을 다시 시도해도 같은 메일은 한 번만 간다. 실패하면 더 기다렸다가 한 번 더 보내고, 그래도 실패하면
 * (푸시가 기본 채널이라) 건수와 로그만 남긴다. 한 번 실행에서 보낼 수는 제한한다.
 * 돌려주는 약속은 실패하지 않는다.
 */
function createMailQueue(dependencies: DispatchDependencies, result: { emails: number; emailFailures: number }) {
  const gap = dependencies.emailGapMs ?? DEFAULT_EMAIL_GAP_MS;
  const maxEmails = dependencies.maxEmailsPerRun ?? DEFAULT_MAX_EMAILS_PER_RUN;
  const sendEmail = dependencies.sendEmail;
  let queue: Promise<void> = Promise.resolve();
  let sentAny = false;
  let started = 0;
  const fail = (outboxId: string, error: unknown) => {
    result.emailFailures += 1;
    try {
      dependencies.logEmailFailure?.(outboxId, error instanceof Error ? error.message : String(error));
    } catch {
      // 로그가 실패해도 다른 메일을 막지 않는다.
    }
  };

  return (jobs: EmailJob[]): Promise<void> => {
    if (!sendEmail || jobs.length === 0) return Promise.resolve();

    const run = async () => {
      for (const job of jobs) {
        if (started >= maxEmails) {
          fail(job.outboxId, new Error(`한 번에 보낼 메일 한도(${maxEmails}통)를 넘어 보내지 않았습니다.`));
          continue;
        }
        started += 1;
        // 키는 바뀌지 않는 값(사건·사람·받는 주소)으로 만든다. 링크 같은 본문이 달라져도 같은 메일로 본다.
        const idempotencyKey = `join-request:${job.outboxId}:${job.userId}:${shortHash(job.to)}`;
        for (let attempt = 0; attempt < 2; attempt += 1) {
          if (sentAny) await wait(attempt === 0 ? gap : gap * 3);
          sentAny = true;
          try {
            await sendEmail({ to: job.to, ...job.message, idempotencyKey });
            result.emails += 1;
            break;
          } catch (error) {
            if (attempt === 1) fail(job.outboxId, error);
          }
        }
      }
    };
    queue = queue.then(run, run);
    return queue;
  };
}

/** 받는 주소를 키에 원문 대신 넣는 짧은 요약값(보안용 아님). 주소가 바뀌면 다른 메일로 본다. */
function shortHash(value: string) {
  let hash = 5381;
  for (let index = 0; index < value.length; index += 1) {
    hash = ((hash << 5) + hash + value.charCodeAt(index)) | 0;
  }
  return (hash >>> 0).toString(36);
}

function wait(ms: number) {
  return ms > 0 ? new Promise((resolve) => setTimeout(resolve, ms)) : Promise.resolve();
}

function groupByRole(recipients: NotificationRecipient[]) {
  const groups = new Map<NotificationRecipient["role"], NotificationRecipient[]>();
  for (const recipient of recipients) {
    groups.set(recipient.role, [...(groups.get(recipient.role) ?? []), recipient]);
  }
  return [...groups.entries()];
}

function joinRequestEmailJobs(row: ClaimedOutboxRow, recipients: NotificationRecipient[], appBaseUrl: string | null): EmailJob[] {
  const event = row.event;
  if (event.kind !== "join_request") return [];

  return resolvePushRecipients(event, recipients, "emailJoinRequest")
    .filter((recipient) => recipient.email)
    .map((recipient) => ({
      outboxId: row.id,
      userId: recipient.userId,
      to: recipient.email as string,
      message: buildJoinRequestEmail(event, recipient.role, appBaseUrl),
    }));
}
