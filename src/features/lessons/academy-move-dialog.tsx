"use client";

import { useState } from "react";
import type { AcademyClosure } from "@/domain/academy-closure";
import { DateField, TimeField } from "@/components/operations/date-time-fields";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  describeAcademyLessonMoveTarget,
  FAR_MOVE_MONTHS,
  type AcademyLessonMoveWarning,
} from "@/domain/academy-lesson-attendance";
import type { KoreanHoliday } from "@/domain/korean-holiday";
import { formatLessonTimeRange, formatMonthLabel } from "@/features/lessons/workspace-helpers";
import type { MoveLessonDraft } from "@/features/lessons/workspace-types";

function formatMoveWarning(warning: AcademyLessonMoveWarning) {
  switch (warning.kind) {
    case "closure":
      return `휴원일: ${warning.titles.join(", ")}`;
    case "holiday":
      return `공휴일: ${warning.names.join(", ")}`;
    case "past":
      return "오늘보다 앞선 날짜예요.";
    case "far":
      return `원래 날짜(${formatMonthLabel(warning.fromMonth)})에서 ${FAR_MOVE_MONTHS}달 넘게 떨어진 날짜예요.`;
  }
}

export function MoveAcademyLessonDialog({
  draft,
  today,
  onChange,
  onClose,
  onConfirm,
  closures = [],
  holidays = [],
}: {
  draft: MoveLessonDraft | null;
  /** 서울 기준 오늘(YYYY-MM-DD). 지난 날짜 확인에 쓴다. */
  today: string;
  onChange: (draft: MoveLessonDraft | null) => void;
  onClose: () => void;
  onConfirm: (draft: MoveLessonDraft) => void;
  closures?: AcademyClosure[];
  /** 옮길 달의 공휴일 */
  holidays?: KoreanHoliday[];
}) {
  const [confirmed, setConfirmed] = useState(false);
  const target = draft
    ? describeAcademyLessonMoveTarget(draft.row, draft.targetDate, { today, closures, holidays })
    : null;
  const canSave =
    draft !== null &&
    target !== null &&
    draft.targetDate !== "" &&
    (draft.timeUnspecified || (draft.startTime !== "" && draft.endTime > draft.startTime)) &&
    (target.warnings.length === 0 || confirmed);

  return (
    <Dialog open={Boolean(draft)} onOpenChange={(open) => (!open ? onClose() : undefined)}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{draft?.row.studentName ?? "원생"} 일정 이동</DialogTitle>
          <DialogDescription>
            정기 스케줄은 유지하고 선택한 이번 일정만 다른 날짜와 시간으로 옮깁니다.
          </DialogDescription>
        </DialogHeader>
        {draft && target ? (
          <div className="grid gap-4">
            <div className="rounded-md border border-border bg-muted/30 p-3 text-sm">
              <p className="font-medium">{draft.row.studentName}</p>
              <p className="mt-1 text-muted-foreground">
                기존 {draft.row.date} {formatLessonTimeRange(draft.row)} ·{" "}
                {draft.row.instrumentName}
              </p>
            </div>
            <Label className="grid gap-1 text-sm font-medium">
              <span>이동 날짜</span>
              <DateField
                aria-label="이동 날짜"
                value={draft.targetDate}
                onValueChange={(nextValue) => {
                  setConfirmed(false);
                  onChange({ ...draft, targetDate: nextValue });
                }}
              />
            </Label>
            {draft.timeUnspecified ? null : (
              <div className="grid gap-3 sm:grid-cols-2">
                <Label className="grid gap-1 text-sm font-medium">
                  <span>시작 시간</span>
                  <TimeField
                    aria-label="시작 시간"
                    value={draft.startTime}
                    onValueChange={(nextValue) => onChange({ ...draft, startTime: nextValue })}
                  />
                </Label>
                <Label className="grid gap-1 text-sm font-medium">
                  <span>종료 시간</span>
                  <TimeField
                    aria-label="종료 시간"
                    value={draft.endTime}
                    onValueChange={(nextValue) => onChange({ ...draft, endTime: nextValue })}
                  />
                </Label>
              </div>
            )}
            <Label className="flex items-center gap-2 text-sm">
              <Checkbox
                checked={draft.timeUnspecified}
                onCheckedChange={(value) => onChange({ ...draft, timeUnspecified: value === true })}
              />
              시간 미정
            </Label>
            {target.crossMonth ? (
              <p className="text-sm text-muted-foreground">
                {formatMonthLabel(target.targetMonth)} 수업으로 잡혀요. 출석과 선생님 급여도{" "}
                {formatMonthLabel(target.targetMonth)}에 들어가요.
              </p>
            ) : null}
            {target.warnings.length > 0 ? (
              <div className="grid gap-2 rounded-md border border-warning/40 bg-warning-soft p-3 text-sm text-warning-soft-foreground">
                <ul className="grid gap-1">
                  {target.warnings.map((warning) => (
                    <li key={warning.kind}>{formatMoveWarning(warning)}</li>
                  ))}
                </ul>
                <Label className="flex items-center gap-2">
                  <Checkbox
                    checked={confirmed}
                    onCheckedChange={(value) => setConfirmed(value === true)}
                  />
                  위 내용을 확인하고 옮기기
                </Label>
              </div>
            ) : null}
            <Label className="grid gap-1 text-sm font-medium">
              <span>이동 사유 (선택)</span>
              <Textarea
                aria-label="이동 사유"
                value={draft.reason}
                onChange={(event) => onChange({ ...draft, reason: event.target.value })}
                placeholder="예: 콩쿠르 보충"
              />
            </Label>
          </div>
        ) : null}
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose}>
            취소
          </Button>
          <Button type="button" disabled={!canSave} onClick={() => draft && onConfirm(draft)}>
            이동 저장
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
