"use client";

import { useState } from "react";

import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getPaidRemainingCount, type LessonTicketListRow } from "@/domain/lesson-ticket";

import { parseNumberInput } from "./parse-number-input";

/**
 * 회차권 목록 행의 "나누기". 결제 회차 1회를 반 회차 2개로 나눈다(예: 40분 1회 → 20분 2회).
 * 예약된 회차가 있으면 서버가 남은 수만큼만 허락하고 이유를 알려 준다.
 */
export function LessonTicketSplitDialog({ ticket, isSaving, onSplit }: {
  ticket: LessonTicketListRow;
  isSaving: boolean;
  onSplit: (count: number, reason: string, onSaved: () => void) => void;
}) {
  const [open, setOpen] = useState(false);
  const [countText, setCountText] = useState("1");
  const [reason, setReason] = useState("");
  const paidRemaining = getPaidRemainingCount(ticket);
  const count = parseNumberInput(countText);
  const valid = Number.isInteger(count) && count > 0 && count <= paidRemaining && reason.trim().length > 0;

  return <AlertDialog open={open} onOpenChange={setOpen}>
    <AlertDialogTrigger asChild>
      <Button type="button" variant="outline" size="sm"
        aria-label={`${ticket.studentName} ${ticket.instrumentName} 회차권 나누기`}>
        나누기
      </Button>
    </AlertDialogTrigger>
    <AlertDialogContent>
      <AlertDialogHeader>
        <AlertDialogTitle>회차 나누기</AlertDialogTitle>
        <AlertDialogDescription>
          {ticket.studentName} · {ticket.instrumentName}의 결제 회차 중 고른 회수만큼 1회를 반 회차 2개로 나눠요(예: 40분 1회 → 20분 2회).
          개인레슨을 등록할 때 &quot;반 회차로 사용&quot;을 고른 수업이 반 회차를 써요.
        </AlertDialogDescription>
      </AlertDialogHeader>
      <p className="text-sm text-muted-foreground">
        급여와 환불은 반 회차를 원래 1회의 절반으로 계산해요. 이미 예약된 회차는 나누지 않아요.
      </p>
      <label className="grid gap-1 text-sm">나눌 회수
        <Input aria-label="나눌 회수" type="number" min={1} max={paidRemaining} value={countText}
          onChange={(event) => setCountText(event.target.value)} />
      </label>
      <label className="grid gap-1 text-sm">나누는 사유
        <Input aria-label="나누는 사유" value={reason} placeholder="예: 20분 수업 두 번"
          onChange={(event) => setReason(event.target.value)} />
      </label>
      <AlertDialogFooter>
        <AlertDialogCancel disabled={isSaving}>취소</AlertDialogCancel>
        <AlertDialogAction disabled={!valid || isSaving}
          onClick={(event) => {
            event.preventDefault();
            onSplit(count, reason.trim(), () => setOpen(false));
          }}>나누기</AlertDialogAction>
      </AlertDialogFooter>
    </AlertDialogContent>
  </AlertDialog>;
}
