import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Textarea } from "@/components/ui/textarea";

import { requiresStatusReason, type PendingTransition } from "./status-transitions";

export function StatusTransitionDialog({
  transition,
  reason,
  isPending,
  onReasonChange,
  onOpenChange,
  onConfirm,
}: {
  transition: PendingTransition | null;
  reason: string;
  isPending: boolean;
  onReasonChange: (reason: string) => void;
  onOpenChange: (open: boolean) => void;
  onConfirm: () => void;
}) {
  const shouldShowReason = transition
    ? requiresStatusReason(transition.toStatus)
    : false;

  return (
    <AlertDialog open={Boolean(transition)} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>상태 변경 확인</AlertDialogTitle>
          <AlertDialogDescription>
            상태 변경은 감사 로그에 남고, 퇴원/퇴사는 30일 보관 후 자동으로
            보관 처리됩니다.
          </AlertDialogDescription>
        </AlertDialogHeader>
        {transition ? (
          <div className="grid gap-3">
            <div className="grid gap-1 rounded-md border border-border bg-muted/40 p-3 text-sm">
              <span className="font-semibold">{transition.name}</span>
              <span>
                {transition.fromLabel} -&gt; {transition.toLabel}
              </span>
            </div>
            {shouldShowReason ? (
              <label className="grid gap-1 text-sm font-medium">
                <span>상태 변경 메모</span>
                <Textarea
                  aria-label="상태 변경 메모"
                  value={reason}
                  onChange={(event) => onReasonChange(event.target.value)}
                  placeholder="선택 입력"
                />
              </label>
            ) : null}
          </div>
        ) : null}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={isPending}>취소</AlertDialogCancel>
          <AlertDialogAction disabled={isPending} onClick={onConfirm}>
            처리
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
