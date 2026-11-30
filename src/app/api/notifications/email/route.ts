import { requestMyNotificationEmailChange, type NotificationSettingsSupabaseClient } from "@/lib/api/notification-settings";
import { handleNotificationEmailChange } from "@/lib/notifications/notification-email-change";
import { createResendMailer } from "@/lib/notifications/resend-mailer";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/** 내 알림 설정의 '알림 받을 메일 변경'. 로그인한 본인 요청만 저장하고 새 주소로 확인 메일을 보낸다. */
export async function POST(request: Request) {
  const session = await createSupabaseServerClient();
  const { data } = await session.auth.getUser();

  return handleNotificationEmailChange(request, {
    isSignedIn: data.user !== null,
    requestChange: (email, tokenHash) =>
      requestMyNotificationEmailChange(session as unknown as NotificationSettingsSupabaseClient, { email, tokenHash }),
    sendEmail: createResendMailer(),
    appBaseUrl: process.env.APP_BASE_URL ?? null,
  });
}
