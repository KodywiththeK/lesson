import { useId } from "react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { StatusManagementListItem } from "@/domain/status-management";

export function StatusManagementDetailDialog({
  item,
  onOpenChange,
}: {
  item: StatusManagementListItem | null;
  onOpenChange: (open: boolean) => void;
}) {
  const deleteUnavailableNoticeId = useId();
  // 퇴원 원생과 퇴사 선생님은 기록 보존을 위해 삭제하지 않고 보관 상태로 둔다.
  const isDeleteUnavailable = item?.status === "withdrawn" || item?.status === "resigned";

  return (
    <Dialog open={Boolean(item)} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>
            {item ? `${item.name} 상태 상세` : "상태 상세"}
          </DialogTitle>
          <DialogDescription>
            상태 변경 이력에서 가져온 처리 정보와 메모를 확인합니다.
          </DialogDescription>
        </DialogHeader>
        {item ? (
          <div className="grid gap-4">
            <div className="grid gap-3 rounded-md border border-border bg-background p-4 sm:grid-cols-2">
              <DetailItem label="이름" value={item.name} />
              <DetailItem label="상태" value={item.statusLabel} />
              <DetailItem label="처리일" value={item.changedOn} />
              <DetailItem label="보관 만료일" value={item.retentionUntil ?? "-"} />
              <DetailItem
                label="남은 일수"
                value={
                  item.daysRemaining === undefined
                    ? "-"
                    : `${item.daysRemaining}일`
                }
              />
              <DetailItem label="자동 보관 상태" value={item.archiveStateLabel} />
              <DetailItem label="주요 정보" value={item.primaryInfo || "-"} />
              <DetailItem label="보조 정보" value={item.secondaryInfo || "-"} />
            </div>
            <div className="grid gap-1">
              <p className="text-sm font-medium">처리 메모</p>
              <p className="min-h-20 rounded-md border border-border bg-muted/30 p-3 text-sm leading-6">
                {item.statusReason || "남긴 메모가 없습니다."}
              </p>
            </div>
            {isDeleteUnavailable ? (
              <p
                id={deleteUnavailableNoticeId}
                className="rounded-md border border-border bg-muted/40 p-3 text-sm text-muted-foreground"
              >
                결제·회차권·급여 기록을 보존하기 위해 삭제할 수 없습니다. 보관 상태로 유지됩니다.
              </p>
            ) : null}
          </div>
        ) : null}
        <DialogFooter>
          {isDeleteUnavailable ? (
            <Button
              type="button"
              variant="destructive"
              disabled
              aria-describedby={deleteUnavailableNoticeId}
            >
              삭제
            </Button>
          ) : null}
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            닫기
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function DetailItem({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-xs font-medium text-muted-foreground">{label}</p>
      <p className="mt-1 text-sm font-medium">{value}</p>
    </div>
  );
}
