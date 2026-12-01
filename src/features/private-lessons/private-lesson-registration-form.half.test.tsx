import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import type { PrivateLessonAvailability } from "@/lib/api/private-lessons";

import { PrivateLessonRegistrationForm } from "./private-lesson-registration-form";

function renderForm(availability: PrivateLessonAvailability[]) {
  const onSubmit = vi.fn();
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <PrivateLessonRegistrationForm
        academyId="a1"
        initialDate="2026-10-20"
        options={{
          students: [{ studentId: "s1", studentName: "김민지", instruments: [{ studentInstrumentId: "si1", instrumentId: "violin", instrumentName: "바이올린", lessonMinutes: 40 }] }],
          teachers: [{ teacherId: "t1", teacherName: "박선생", part: "바이올린" }],
        }}
        fetchAvailability={async () => availability}
        isLoading={false}
        error={null}
        isSaving={false}
        onSubmit={onSubmit}
        onCancel={vi.fn()}
      />
    </QueryClientProvider>,
  );
  return { onSubmit };
}

async function pickStudentAndTime(user: ReturnType<typeof userEvent.setup>) {
  await screen.findByRole("option", { name: "바이올린" });
  await user.selectOptions(screen.getByLabelText("악기"), "violin");
  await user.selectOptions(screen.getByLabelText("원생"), "s1");
  const start = screen.getByRole("textbox", { name: "시작 시간" });
  await user.clear(start);
  await user.type(start, "15:00");
}

describe("개인레슨 등록 반 회차", () => {
  it("나눈 반 회차만 남아 있어도 원생을 고를 수 있고, 반 회차로 등록한다", async () => {
    const user = userEvent.setup();
    const { onSubmit } = renderForm([
      { studentId: "s1", instrumentId: "violin", remainingCount: 2, reservedCount: 0, availableCount: 0, halfAvailableCount: 2 },
    ]);

    await pickStudentAndTime(user);
    const half = screen.getByRole("checkbox", { name: "반 회차로 사용 (남은 반 회차 2개)" });
    expect(half).toBeChecked();
    expect(half).toBeDisabled();

    await user.click(screen.getByRole("button", { name: "완료" }));
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ halfSession: true }));
  });

  it("일반 회차도 남아 있으면 평소 길이의 절반 이하일 때만 반 회차가 미리 켜진다", async () => {
    const user = userEvent.setup();
    const { onSubmit } = renderForm([
      { studentId: "s1", instrumentId: "violin", remainingCount: 4, reservedCount: 0, availableCount: 2, halfAvailableCount: 2 },
    ]);

    await pickStudentAndTime(user);
    const half = screen.getByRole("checkbox", { name: "반 회차로 사용 (남은 반 회차 2개)" });
    expect(half).not.toBeChecked();

    const minutes = screen.getByLabelText(/레슨 시간|수업 시간/);
    await user.clear(minutes);
    await user.type(minutes, "20");
    expect(half).toBeChecked();

    await user.click(screen.getByRole("button", { name: "완료" }));
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ halfSession: true }));
  });

  it("반 회차가 없으면 선택지를 보여 주지 않고 일반 회차로 등록한다", async () => {
    const user = userEvent.setup();
    const { onSubmit } = renderForm([
      { studentId: "s1", instrumentId: "violin", remainingCount: 4, reservedCount: 0, availableCount: 4 },
    ]);

    await pickStudentAndTime(user);
    expect(screen.queryByRole("checkbox", { name: /반 회차로 사용/ })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "완료" }));
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ halfSession: false }));
  });
});
