import { useState } from "react";
import { Eye, UserRoundCheck } from "lucide-react";

import { EmptyState } from "@/components/shared/empty-state";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import type { StatusManagementListItem } from "@/domain/status-management";

import { StatusManagementDetailDialog } from "./status-management-detail-dialog";
import { getTransitions, type PendingTransition } from "./status-transitions";

export function StatusManagementTable({
  items,
  emptyMessage,
  onTransition,
}: {
  items: StatusManagementListItem[];
  emptyMessage: string;
  onTransition: (transition: PendingTransition) => void;
}) {
  const [selectedItem, setSelectedItem] =
    useState<StatusManagementListItem | null>(null);

  if (items.length === 0) {
    return <EmptyState>{emptyMessage}</EmptyState>;
  }

  return (
    <>
      <Table aria-label="휴원/퇴원 관리 목록" className="lg:table-fixed">
        <TableHeader>
          <TableRow>
            <TableHead className="lg:w-[28%]">대상</TableHead>
            <TableHead className="lg:w-[24%]">처리/보관</TableHead>
            <TableHead className="lg:w-[28%]">처리 메모</TableHead>
            <TableHead className="text-right lg:w-[20%]">관리</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {items.map((item) => (
            <TableRow key={`${item.entityType}-${item.entityId}`}>
              <TableCell label="대상" className="whitespace-normal">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium">{item.name}</span>
                    <Badge variant="outline">{item.statusLabel}</Badge>
                  </div>
                  <div className="mt-1 flex flex-wrap gap-x-2 gap-y-1 text-sm text-muted-foreground">
                    <span>{item.primaryInfo || "-"}</span>
                    <span aria-hidden="true">·</span>
                    <span>{item.secondaryInfo || "-"}</span>
                  </div>
                  {item.detailSummary ? (
                    <p className="mt-1 text-xs text-muted-foreground">
                      {item.detailSummary}
                    </p>
                  ) : null}
                </div>
              </TableCell>
              <TableCell label="처리/보관" className="text-sm whitespace-normal">
                <div className="grid gap-1">
                  <span>처리일 {item.changedOn}</span>
                  <span className="text-muted-foreground">
                    {formatRetentionSummary(item)}
                  </span>
                </div>
              </TableCell>
              <TableCell label="처리 메모" className="text-sm whitespace-normal">
                <span className="line-clamp-2 text-muted-foreground">
                  {item.statusReason || "-"}
                </span>
              </TableCell>
              <TableCell label="관리" className="whitespace-normal">
                <div className="flex flex-wrap justify-start gap-2 lg:justify-end">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    aria-label={`${item.name} 자세히보기`}
                    title="자세히보기"
                    onClick={() => setSelectedItem(item)}
                  >
                    <Eye aria-hidden="true" />
                    <span className="sr-only">자세히보기</span>
                  </Button>
                  {getTransitions(item).map((transition) => (
                    <Button
                      key={`${item.entityId}-${transition.toStatus}`}
                      type="button"
                      variant="outline"
                      size="sm"
                      aria-label={`${item.name} ${transition.toLabel} 처리`}
                      onClick={() =>
                        onTransition({
                          entityType: item.entityType,
                          entityId: item.entityId,
                          name: item.name,
                          fromStatus: item.status,
                          toStatus: transition.toStatus,
                          fromLabel: item.statusLabel,
                          toLabel: transition.toLabel,
                        })
                      }
                    >
                      <UserRoundCheck aria-hidden="true" />
                      {transition.toLabel} 처리
                    </Button>
                  ))}
                </div>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      <StatusManagementDetailDialog
        item={selectedItem}
        onOpenChange={(open) => {
          if (!open) {
            setSelectedItem(null);
          }
        }}
      />
    </>
  );
}

function formatRetentionSummary(item: StatusManagementListItem) {
  if (!item.retentionUntil) {
    return item.archiveStateLabel;
  }

  const daysText =
    item.daysRemaining === undefined ? "" : ` · ${item.daysRemaining}일 남음`;

  return `${item.retentionUntil}${daysText} · ${item.archiveStateLabel}`;
}
