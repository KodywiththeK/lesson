import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import type { PrivateLesson } from "@/domain/private-lesson";

import { PrivateLessonEditDialog } from "./private-lesson-edit-dialog";

const lesson: PrivateLesson = {
  id: "e1", academyId: "a1", studentId: "s1", studentName: "김민지",
  instrumentId: "violin", instrumentName: "바이올린", teacherId: "t1", teacherName: "박선생",
  startAt: "2026-10-20T14:00:00+09:00", endAt: "2026-10-20T14:40:00+09:00", status: "scheduled",
};

function renderDialog(target: PrivateLesson, canChangeHalfSession = true) {
  const onSave = vi.fn();
  render(<PrivateLessonEditDialog
    lesson={target}
    teachers={[{ teacherId: "t1", teacherName: "박선생", part: "바이올린" }]}
    canChangeHalfSession={canChangeHalfSession}
    isSaving={false} onClose={vi.fn()} onSave={onSave} onDelete={vi.fn()}
  />);
  return { onSave };
}

describe("개인레슨 일정 수정 반 회차", () => {
  it("이 수업 회차를 반으로 나누면 레슨 시간을 절반으로 줄이고 나누기로 저장한다", async () => {
    const user = userEvent.setup();
    const { onSave } = renderDialog(lesson);

    await user.click(screen.getByRole("checkbox", { name: "이 수업 회차를 반으로 나누기" }));
    expect(screen.getByText(/이 수업이 쓰는 1회를 반 회차 2개로 나눠요/)).toBeInTheDocument();
    expect(screen.getByLabelText("레슨 시간(분)")).toHaveValue(20);

    await user.click(screen.getByRole("button", { name: "수정 저장" }));
    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({
      endAt: "2026-10-20T14:20:00+09:00",
      halfChange: { kind: "split" },
    }));
  });

  it("나머지 반 회차 일정도 같이 잡으면 같은 길이로 그 일정을 함께 보낸다", async () => {
    const user = userEvent.setup();
    const { onSave } = renderDialog(lesson);

    await user.click(screen.getByRole("checkbox", { name: "이 수업 회차를 반으로 나누기" }));
    await user.click(screen.getByRole("checkbox", { name: "나머지 반 회차 일정도 잡기" }));
    expect(screen.getByRole("button", { name: "수정 저장" })).toBeDisabled();

    const secondDate = screen.getByRole("textbox", { name: "나머지 반 회차 날짜" });
    await user.clear(secondDate);
    await user.type(secondDate, "2026-10-22");
    const secondTime = screen.getByRole("textbox", { name: "나머지 반 회차 시작 시간" });
    await user.clear(secondTime);
    await user.type(secondTime, "15:00");
    await user.click(screen.getByRole("button", { name: "수정 저장" }));

    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({
      halfChange: {
        kind: "split",
        second: { startAt: "2026-10-22T15:00:00+09:00", endAt: "2026-10-22T15:20:00+09:00" },
      },
    }));
  });

  it("반 회차 수업은 일반 1회로 되돌릴 수 있다(나머지 반을 안 썼을 때만이라고 알린다)", async () => {
    const user = userEvent.setup();
    const { onSave } = renderDialog({ ...lesson, halfSession: true, endAt: "2026-10-20T14:20:00+09:00" });

    expect(screen.queryByRole("checkbox", { name: "이 수업 회차를 반으로 나누기" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("checkbox", { name: "일반 1회로 되돌리기" }));
    expect(screen.getByText(/나머지 반 회차를 아직 예약·사용하지 않았을 때만/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "수정 저장" }));

    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ halfChange: { kind: "merge" } }));
  });

  it("반 회차를 바꾸지 않으면 나누기 정보 없이 저장한다", async () => {
    const user = userEvent.setup();
    const { onSave } = renderDialog(lesson);
    await user.click(screen.getByRole("button", { name: "수정 저장" }));
    expect(onSave.mock.calls[0][0].halfChange).toBeUndefined();
  });

  it("데모처럼 반 회차를 바꿀 수 없으면 선택지를 보여 주지 않는다", () => {
    renderDialog(lesson, false);
    expect(screen.queryByRole("checkbox", { name: "이 수업 회차를 반으로 나누기" })).not.toBeInTheDocument();
  });
});
