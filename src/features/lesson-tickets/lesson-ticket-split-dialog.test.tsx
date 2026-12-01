import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import type { LessonTicketListRow } from "@/domain/lesson-ticket";

import { LessonTicketSplitDialog } from "./lesson-ticket-split-dialog";

const ticket = {
  ticketId: "t1",
  studentName: "한서아",
  instrumentName: "바이올린",
  totalGrantedCount: 8,
  remainingCount: 4,
  serviceTotalCount: 0,
  serviceRemainingCount: 0,
} as LessonTicketListRow;

describe("회차권 나누기 창", () => {
  it("나누는 방식과 급여·환불 기준을 알려 주고, 회수와 사유를 넣어야 나눈다", async () => {
    const user = userEvent.setup();
    const onSplit = vi.fn();
    render(<LessonTicketSplitDialog ticket={ticket} isSaving={false} onSplit={onSplit} />);

    await user.click(screen.getByRole("button", { name: "한서아 바이올린 회차권 나누기" }));
    expect(screen.getByText(/1회를 반 회차 2개로 나눠요/)).toBeInTheDocument();
    expect(screen.getByText(/급여와 환불은 반 회차를 원래 1회의 절반으로 계산해요/)).toBeInTheDocument();

    const confirm = screen.getByRole("button", { name: "나누기" });
    expect(confirm).toBeDisabled();
    await user.type(screen.getByLabelText("나누는 사유"), "20분 수업 두 번");
    expect(confirm).toBeEnabled();

    await user.clear(screen.getByLabelText("나눌 회수"));
    await user.type(screen.getByLabelText("나눌 회수"), "5");
    expect(confirm).toBeDisabled();

    await user.clear(screen.getByLabelText("나눌 회수"));
    await user.type(screen.getByLabelText("나눌 회수"), "2");
    await user.click(confirm);
    expect(onSplit).toHaveBeenCalledWith(2, "20분 수업 두 번", expect.any(Function));
  });
});
