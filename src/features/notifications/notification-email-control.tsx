"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatSeoulDateTime } from "@/domain/finance-date";
import { normalizeEmailAddress } from "@/domain/notification-email";
import type { MyNotificationEmail } from "@/lib/api/notification-settings";
import { queryKeys } from "@/lib/api/query-keys";
import { toUserMessage } from "@/lib/errors/user-message";

type EmailAccess = {
  loadEmail: () => Promise<MyNotificationEmail>;
  requestEmailChange: (email: string) => Promise<void>;
  resetEmail: () => Promise<void>;
};

/**
 * 아침 메일·테스트 메일을 받을 주소. 로그인 계정(카카오) 메일과 따로 정할 수 있고,
 * 새 주소로 보낸 확인 메일의 버튼을 눌러야 바뀐다.
 */
export function NotificationEmailControl({ academyId, dataAccess }: { academyId: string; dataAccess: EmailAccess }) {
  const queryClient = useQueryClient();
  const emailQuery = useQuery({ queryKey: queryKeys.notifications.email(), queryFn: dataAccess.loadEmail });
  const [draft, setDraft] = useState<string | null>(null);
  const refreshEmail = () => queryClient.invalidateQueries({ queryKey: queryKeys.notifications.email() });
  const requestMutation = useMutation({
    mutationFn: (email: string) => dataAccess.requestEmailChange(email),
    onSuccess: (_result, email) => {
      setDraft(null);
      toast.success(`${email}로 확인 메일을 보냈습니다. 메일의 버튼을 눌러야 바뀝니다.`);
    },
    onError: (error) => toast.error(toUserMessage(error)),
    // 요청은 대기 중인 주소만 바꾸므로 받는 주소(설정의 email)는 그대로다.
    onSettled: refreshEmail,
  });
  const resetMutation = useMutation({
    mutationFn: () => dataAccess.resetEmail(),
    onSuccess: () => {
      toast.success("로그인 메일로 알림을 받습니다.");
      // 받는 주소가 바뀌어 테스트 메일 버튼 상태(설정의 email)도 다시 읽는다.
      void queryClient.invalidateQueries({ queryKey: queryKeys.notifications.mySettings(academyId) });
    },
    onError: (error) => toast.error(toUserMessage(error)),
    onSettled: refreshEmail,
  });
  const info = emailQuery.data;
  const normalized = draft === null ? null : normalizeEmailAddress(draft);
  const isBusy = requestMutation.isPending || resetMutation.isPending;

  return (
    <div className="mt-0.5 grid gap-1.5 text-sm text-muted-foreground">
      <p>
        받는 주소: {info ? (info.email ?? "로그인 계정에 이메일이 없습니다") : "확인 중"}
        {draft === null ? (
          <Button type="button" variant="link" size="sm" className="ml-1 h-auto p-0" onClick={() => setDraft("")}>
            변경
          </Button>
        ) : null}
      </p>
      {draft !== null ? (
        <form
          className="flex flex-col gap-2 sm:flex-row"
          onSubmit={(event) => {
            event.preventDefault();
            if (normalized) requestMutation.mutate(normalized);
          }}
        >
          <Input
            type="email"
            inputMode="email"
            autoComplete="email"
            aria-label="새로 받을 메일 주소"
            placeholder="name@example.com"
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
          />
          <div className="flex gap-2">
            <Button type="submit" size="sm" disabled={!normalized || isBusy}>
              확인 메일 보내기
            </Button>
            <Button type="button" size="sm" variant="outline" disabled={isBusy} onClick={() => setDraft(null)}>
              취소
            </Button>
          </div>
        </form>
      ) : null}
      {info?.pendingEmail ? (
        <p role="status">
          {info.pendingEmail}로 보낸 확인 메일의 버튼을 눌러 주세요
          {info.pendingExpiresAt ? `(${formatSeoulDateTime(info.pendingExpiresAt)}까지)` : ""}. 메일이 없으면 스팸함을 확인하거나 다시 보내 주세요.
          <Button
            type="button"
            variant="link"
            size="sm"
            className="ml-1 h-auto p-0"
            disabled={isBusy}
            onClick={() => requestMutation.mutate(info.pendingEmail!)}
          >
            다시 보내기
          </Button>
        </p>
      ) : null}
      {info && info.email !== info.accountEmail && info.accountEmail ? (
        <p>
          로그인 메일: {info.accountEmail}
          <Button type="button" variant="link" size="sm" className="ml-1 h-auto p-0" disabled={isBusy} onClick={() => resetMutation.mutate()}>
            로그인 메일로 되돌리기
          </Button>
        </p>
      ) : null}
    </div>
  );
}
