import { Resend } from "resend";

export type ResendEmailClient = Pick<Resend, "emails">;

type ServerEnv = Record<string, string | undefined>;

/** 메일 한 통 보내기. 테스트 메일·아침 메일·알림 메일 확인이 같이 쓴다. */
export type SendEmail = (message: {
  to: string;
  subject: string;
  html: string;
  text: string;
  /** 같은 키로 다시 보내면 메일 서비스가 한 번만 보낸다(재시도 중복 방지). */
  idempotencyKey?: string;
}) => Promise<{ id: string | null }>;

/** 서버 전용 Resend 메일 발송. 키·보내는 주소가 없으면 null(메일 끔)이다. */
export function createResendMailer(
  env: ServerEnv = process.env,
  createClient: (apiKey: string) => ResendEmailClient = (apiKey) => new Resend(apiKey),
) {
  const apiKey = env.RESEND_API_KEY;
  const from = env.MAIL_FROM;

  if (!apiKey || !from) {
    return null;
  }

  const client = createClient(apiKey);

  const send: SendEmail = async (message) => {
    const { idempotencyKey, ...content } = message;
    const payload = { from, ...content };
    const { data, error } = idempotencyKey
      ? await client.emails.send(payload, { idempotencyKey })
      : await client.emails.send(payload);

    if (error) {
      throw new Error(`메일을 보내지 못했습니다: ${error.message}`);
    }

    return { id: data?.id ?? null };
  };

  return send;
}
