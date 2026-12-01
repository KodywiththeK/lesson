"use client";

import { useState } from "react";
import { getClosuresOnDate, type AcademyClosure } from "@/domain/academy-closure";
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
import { describeAcademyLessonMoveTarget } from "@/domain/academy-lesson-attendance";
import type { KoreanHoliday } from "@/domain/korean-holiday";
import { formatLessonTimeRange } from "@/features/lessons/workspace-helpers";
import type { MoveLessonDraft } from "@/features/lessons/workspace-types";

const monthLabel = (month: string) => `${Number(month.slice(5, 7))}월`;

/** 옮기기 전에 한 번 더 확인받을 내용(휴원일, 공휴일, 지난 날짜, 먼 날짜). */
function collectMoveWarnings(
  draft: MoveLessonDraft,
  today: string,
  closures: AcademyClosure[],
  holidays: KoreanHoliday[],
) {
  const target = describeAcademyLessonMoveTarget(draft.row, draft.targetDate, today);
  const warnings: string[] = [];
  const closureTitles = getClosuresOnDate(closures, draft.targetDate).map((closure) => closure.title);
  const holidayNames = holidays.filter((holiday) => holiday.date === draft.targetDate).map((holiday) => holiday.name);

  if (closureTitles.length > 0) warnings.push(`휴원일: ${closureTitles.join(", ")}`);
  if (holidayNames.length > 0) warnings.push(`공휴일: ${holidayNames.join(", ")}`);
  if (target.confirm === "past") warnings.push("오늘보다 앞선 날짜예요.");
  if (target.confirm === "far") {
    warnings.push(`원래 날짜(${monthLabel(draft.row.date.slice(0, 7))})에서 두 달 넘게 떨어진 날짜예요.`);
  }

  return { target, warnings };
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
  const checked = draft ? collectMoveWarnings(draft, today, closures, holidays) : null;
  const hasValidTimes =
    Boolean(draft) &&
    (draft!.timeUnspecified ||
      (Boolean(draft!.startTime) && Boolean(draft!.endTime) && draft!.endTime > draft!.startTime));
  const canSave =
    Boolean(draft?.targetDate) &&
    hasValidTimes &&
    (checked?.warnings.length === 0 || confirmed);

  return (
    <Dialog open={Boolean(draft)} onOpenChange={(open) => (!open ? onClose() : undefined)}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{draft?.row.studentName ?? "원생"} 일정 이동</DialogTitle>
          <DialogDescription>
            정기 스케줄은 유지하고 선택한 이번 일정만 다른 날짜와 시간으로 옮깁니다.
          </DialogDescription>
        </DialogHeader>
        {draft && checked ? (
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
            {checked.target.crossMonth ? (
              <p className="text-sm text-muted-foreground">
                {monthLabel(checked.target.targetMonth)} 수업으로 잡혀요. 출석과 선생님 급여도{" "}
                {monthLabel(checked.target.targetMonth)}에 들어가요.
              </p>
            ) : null}
            {checked.warnings.length > 0 ? (
              <div className="grid gap-2 rounded-md border border-warning/40 bg-warning-soft p-3 text-sm text-warning-soft-foreground">
                <ul className="grid gap-1">
                  {checked.warnings.map((warning) => (
                    <li key={warning}>{warning}</li>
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
