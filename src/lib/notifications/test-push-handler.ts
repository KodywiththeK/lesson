import type { PushMessage } from "@/domain/notification-dispatch";

import { authorizeAcademyMemberRequest } from "./academy-member-request";
import type { DeliverPush } from "./deliver-push";

export type TestPushDependencies = {
  getUserId: () => Promise<string | null>;
  isActiveMember: (academyId: string) => Promise<boolean>;
  /** 발송 설정이 없거나 잘못됐으면 null. */
  deliver: DeliverPush | null;
  /** deliver가 null인 이유(설정 검사 결과). */
  unavailableReason: string | null;
};

const TEST_PAYLOAD: PushMessage = {
  title: "마디마디 테스트 알림",
  body: "이 기기에서 알림을 받을 수 있습니다.",
  url: "/settings/notifications",
  tag: "test",
};

/** 로그인한 본인의 기기에만 테스트 알림을 보낸다. */
export async function handleTestPush(request: Request, dependencies: TestPushDependencies) {
  const userId = await dependencies.getUserId();
  const authorized = await authorizeAcademyMemberRequest(request, {
    isSignedIn: userId !== null,
    isActiveMember: dependencies.isActiveMember,
    deniedMessage: "이 학원의 구성원만 알림을 받을 수 있습니다.",
  });
  if (authorized instanceof Response || userId === null) {
    return authorized as Response;
  }

  if (!dependencies.deliver) {
    return Response.json(
      { error: `${dependencies.unavailableReason ?? "알림 발송 설정이 아직 준비되지 않았습니다."} 관리자에게 문의해 주세요.` },
      { status: 503 },
    );
  }

  let summary: Awaited<ReturnType<DeliverPush>>;
  try {
    summary = await dependencies.deliver({ academyId: authorized.academyId, userIds: [userId], payload: TEST_PAYLOAD });
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    console.error(`[web-push] 테스트 알림 실패: ${reason}`);
    return Response.json({ error: `테스트 알림을 보내지 못했습니다(${reason}).` }, { status: 500 });
  }
  if (summary.sent === 0 && summary.failed > 0) {
    return Response.json(
      { error: `알림 서버가 이 기기로 보내지 못했습니다(${summary.errors[0]}). 관리자에게 알려 주세요.` },
      { status: 502 },
    );
  }
  if (summary.sent === 0) {
    return Response.json({ error: "알림을 받을 기기가 없습니다. 이 기기에서 알림을 다시 켜 주세요." }, { status: 409 });
  }

  return Response.json({ sent: summary.sent });
}
