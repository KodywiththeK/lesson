import { isActiveAcademyMember } from "@/lib/notifications/academy-member-request";
import { createPushSubscriptionStore, deliverPush } from "@/lib/notifications/deliver-push";
import { handleTestPush } from "@/lib/notifications/test-push-handler";
import { createWebPushSender, readVapidConfig } from "@/lib/notifications/web-push-sender";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseServiceRoleClient } from "@/lib/supabase/service-role";

function vapidIssue() {
  const config = readVapidConfig();
  return "issue" in config ? config.issue : "알림 발송 설정을 등록하지 못했습니다.";
}

/** 내 알림 설정의 '테스트 알림 보내기'. 로그인한 본인 기기에만 보낸다. */
export async function POST(request: Request) {
  const session = await createSupabaseServerClient();
  const { data } = await session.auth.getUser();
  const userId = data.user?.id ?? null;
  const serviceClient = createSupabaseServiceRoleClient();
  const sender = createWebPushSender();

  return handleTestPush(request, {
    getUserId: async () => userId,
    isActiveMember: (academyId) => isActiveAcademyMember(session, userId ?? "", academyId),
    deliver:
      serviceClient && sender
        ? (input) => deliverPush({ ...input, store: createPushSubscriptionStore(serviceClient), sender })
        : null,
    unavailableReason: sender ? null : vapidIssue(),
  });
}
