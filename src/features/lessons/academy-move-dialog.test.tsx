import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import type { MoveLessonDraft } from "@/features/lessons/workspace-types";

import { MoveAcademyLessonDialog } from "./academy-move-dialog";

const row = {
  academyId: "a1",
  lessonEventId: "e1",
  studentId: "s1",
  studentName: "이시은",
  teacherId: "t1",
  teacherName: "박선생",
  instrumentId: "piano",
  instrumentName: "피아노",
  date: "2026-11-30",
  startTime: "16:00",
  endTime: "16:40",
  status: "pending" as const,
  origin: "regular" as const,
};

function buildDraft(overrides: Partial<MoveLessonDraft> = {}): MoveLessonDraft {
  return {
    row,
    targetDate: "2026-11-27",
    startTime: "16:00",
    endTime: "16:40",
    timeUnspecified: false,
    reason: "",
    ...overrides,
  };
}

function renderDialog(draft: MoveLessonDraft, extra: Partial<Parameters<typeof MoveAcademyLessonDialog>[0]> = {}) {
  const onConfirm = vi.fn();
  const onChange = vi.fn();
  render(
    <MoveAcademyLessonDialog
      draft={draft}
      today="2026-11-20"
      onChange={onChange}
      onClose={vi.fn()}
      onConfirm={onConfirm}
      {...extra}
    />,
  );
  return { onConfirm, onChange };
}

describe("학원레슨 일정 이동 창", () => {
  it("다른 달로도 옮길 수 있고 그 달 출석·급여로 잡힌다고 알려 준다", async () => {
    const user = userEvent.setup();
    const draft = buildDraft({ targetDate: "2026-12-02" });
    const { onConfirm } = renderDialog(draft);

    expect(screen.getByText("2026년 12월 수업으로 잡혀요. 출석과 선생님 급여도 2026년 12월에 들어가요.")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "이동 저장" }));
    expect(onConfirm).toHaveBeenCalledWith(draft);
  });

  it("같은 달이면 달 안내를 보이지 않는다", () => {
    renderDialog(buildDraft());
    expect(screen.queryByText(/수업으로 잡혀요/)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "이동 저장" })).toBeEnabled();
  });

  it.each([
    ["오늘보다 앞선 날짜", "2026-11-19", "오늘보다 앞선 날짜예요."],
    ["원래 달에서 두 달 넘게 떨어진 날짜", "2027-03-02", "원래 날짜(2026년 11월)에서 2달 넘게 떨어진 날짜예요."],
  ])("%s는 한 번 더 확인해야 저장된다", async (_label, targetDate, warning) => {
    const user = userEvent.setup();
    const { onConfirm } = renderDialog(buildDraft({ targetDate }));

    expect(screen.getByText(warning)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "이동 저장" })).toBeDisabled();
    await user.click(screen.getByRole("checkbox", { name: "위 내용을 확인하고 옮기기" }));
    await user.click(screen.getByRole("button", { name: "이동 저장" }));
    expect(onConfirm).toHaveBeenCalled();
  });

  it("공휴일로 옮기면 공휴일 이름을 보여 주고 확인받는다", async () => {
    const user = userEvent.setup();
    renderDialog(buildDraft({ targetDate: "2026-12-25" }), {
      holidays: [{ date: "2026-12-25", name: "기독탄신일" }],
    });

    expect(screen.getByText("공휴일: 기독탄신일")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "이동 저장" })).toBeDisabled();
    await user.click(screen.getByRole("checkbox", { name: "위 내용을 확인하고 옮기기" }));
    expect(screen.getByRole("button", { name: "이동 저장" })).toBeEnabled();
  });

  it("시간 미정 수업은 시간 칸 없이 시간 미정 그대로 옮긴다", async () => {
    const user = userEvent.setup();
    const draft = buildDraft({ targetDate: "2026-12-02", startTime: "", endTime: "", timeUnspecified: true });
    const { onConfirm } = renderDialog(draft);

    expect(screen.getByRole("checkbox", { name: "시간 미정" })).toBeChecked();
    expect(screen.queryByLabelText("시작 시간")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "이동 저장" }));
    expect(onConfirm).toHaveBeenCalledWith(draft);
  });

  it("시간 미정을 끄면 시간을 입력해야 저장된다", async () => {
    const user = userEvent.setup();
    const { onChange } = renderDialog(
      buildDraft({ startTime: "", endTime: "", timeUnspecified: true }),
    );

    await user.click(screen.getByRole("checkbox", { name: "시간 미정" }));
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ timeUnspecified: false }));
  });

  it("시간을 고르는 중에는 종료가 시작보다 늦어야 저장된다", () => {
    renderDialog(buildDraft({ startTime: "17:00", endTime: "16:00" }));
    expect(screen.getByRole("button", { name: "이동 저장" })).toBeDisabled();
  });
});
