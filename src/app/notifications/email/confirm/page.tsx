import type { Metadata } from "next";
import Link from "next/link";

import { PublicPageShell } from "@/components/layout/public-page-shell";
import { Button } from "@/components/ui/button";

import { confirmNotificationEmailAction } from "./actions";

export const metadata: Metadata = {
  title: "알림 받을 메일 확인",
  robots: { index: false, follow: false },
};

const RESULT_MESSAGES = {
  done: { title: "알림 받을 메일을 바꿨습니다", body: "이제 아침 메일과 테스트 메일을 이 주소로 받습니다." },
  invalid: {
    title: "확인할 수 없는 링크입니다",
    body: "이미 사용했거나 24시간이 지난 링크입니다. 앱의 알림 설정에서 다시 요청해 주세요.",
  },
  unavailable: { title: "지금은 확인할 수 없습니다", body: "잠시 뒤 다시 시도해 주세요. 계속되면 관리자에게 문의해 주세요." },
} as const satisfies Record<string, { title: string; body: string }>;

/**
 * 알림 받을 메일 확인 메일의 링크. 메일 보안 검사기가 링크를 미리 열어도 바뀌지 않도록
 * 여는 것만으로는 확정하지 않고, 버튼을 눌러야 서버가 확인한다. 로그인 없이 열 수 있다.
 */
export default async function NotificationEmailConfirmPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string; result?: string }>;
}) {
  const { token, result } = await searchParams;
  // 결과가 있으면 결과를, 토큰도 결과도 없으면 쓸 수 없는 링크로 안내한다.
  const message = result && result in RESULT_MESSAGES
    ? RESULT_MESSAGES[result as keyof typeof RESULT_MESSAGES]
    : token
      ? undefined
      : RESULT_MESSAGES.invalid;

  return (
    <PublicPageShell className="max-w-md">
      {message ? (
        <div className="grid gap-4">
          <h1 className="text-xl font-semibold">{message.title}</h1>
          <p className="text-sm text-muted-foreground">{message.body}</p>
          <Button asChild variant="outline" className="w-fit">
            <Link href="/settings/notifications">알림 설정 열기</Link>
          </Button>
        </div>
      ) : (
        <form action={confirmNotificationEmailAction} className="grid gap-4">
          <h1 className="text-xl font-semibold">알림 받을 메일 확인</h1>
          <p className="text-sm text-muted-foreground">
            아래 버튼을 누르면 마디마디 아침 메일과 테스트 메일을 이 메일 주소로 받습니다.
          </p>
          <input type="hidden" name="token" value={token} />
          <Button type="submit" className="w-fit">
            이 주소로 알림 받기
          </Button>
        </form>
      )}
    </PublicPageShell>
  );
}
