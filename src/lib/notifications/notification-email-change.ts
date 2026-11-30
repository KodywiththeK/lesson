import { createHash, randomBytes } from "node:crypto";

import { normalizeEmailAddress } from "@/domain/notification-email";

import type { SendEmail } from "./resend-mailer";

/** 알림 받을 메일은 사람마다 하나라서 학원 구성원 확인 없이 로그인한 본인만 확인한다. */
export type NotificationEmailChangeDependencies = {
  isSignedIn: boolean;
  /** 로그인한 본인의 변경 요청을 저장한다. 거절되면 DB 오류(code·문구)를 돌려준다. */
  requestChange: (email: string, tokenHash: string) => Promise<{ code?: string; message: string } | null>;
  /** 메일 발송 설정이 없으면 null. */
  sendEmail: SendEmail | null;
  appBaseUrl: string | null;
  createToken?: () => string;
};

/** 확인 링크 토큰은 DB에 해시만 남긴다(유출돼도 링크를 만들 수 없게). */
export function hashEmailToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

const createEmailToken = () => randomBytes(32).toString("base64url");

/** 알림 받을 메일 변경: 새 주소로 확인 메일을 보내고, 그 메일의 버튼을 눌러야 바뀐다. */
export async function handleNotificationEmailChange(request: Request, dependencies: NotificationEmailChangeDependencies) {
  if (!dependencies.isSignedIn) {
    return Response.json({ error: "로그인이 필요합니다." }, { status: 401 });
  }

  const body = (await request.json().catch(() => ({}))) as { email?: unknown };
  const email = normalizeEmailAddress(body.email);
  if (!email) {
    return Response.json({ error: "메일 주소 형식을 확인해 주세요." }, { status: 400 });
  }
  if (!dependencies.sendEmail || !dependencies.appBaseUrl) {
    return Response.json(
      { error: "메일 발송 설정이 아직 준비되지 않았습니다. 관리자에게 문의해 주세요." },
      { status: 503 },
    );
  }

  const token = (dependencies.createToken ?? createEmailToken)();
  const rejected = await dependencies.requestChange(email, hashEmailToken(token));
  if (rejected) {
    return Response.json({ error: rejected.message }, { status: rejected.code === "PT429" ? 429 : 400 });
  }

  const link = new URL(`/notifications/email/confirm?token=${encodeURIComponent(token)}`, dependencies.appBaseUrl).href;
  await dependencies.sendEmail({
    to: email,
    subject: "[마디마디] 알림 받을 메일 확인",
    html: `<p>마디마디 알림을 이 주소로 받으려면 24시간 안에 아래 버튼을 눌러 주세요.</p><p><a href="${link}">이 주소로 알림 받기</a></p><p>요청하지 않았다면 이 메일을 무시해 주세요.</p>`,
    text: `마디마디 알림을 이 주소로 받으려면 24시간 안에 아래 링크를 열고 '이 주소로 알림 받기'를 눌러 주세요.\n${link}\n\n요청하지 않았다면 이 메일을 무시해 주세요.`,
  });

  return Response.json({ email });
}
