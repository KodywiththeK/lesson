import { act, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { getInstrumentColorTone } from "@/domain/instrument-color";

import { LessonMonthCalendar } from "./lesson-month-calendar";
import type { CalendarEvent } from "./workspace-types";

const events: CalendarEvent[] = [
  { id: "a", date: "2026-10-16", startTime: "16:00", endTime: "17:00", title: "결석 원생", subtitle: "피아노", status: "absent" },
  { id: "b", date: "2026-10-16", startTime: "17:00", endTime: "18:00", title: "정상 수업", subtitle: "첼로", status: "scheduled" },
  { id: "c", date: "2026-10-16", startTime: "18:00", endTime: "19:00", title: "패스 원생", subtitle: "피아노", status: "passed" },
  { id: "d", date: "2026-10-16", startTime: "19:00", endTime: "20:00", title: "취소 원생", subtitle: "첼로", status: "cancelled" },
];

describe("월간 레슨 캘린더", () => {
  it("공휴일·휴원일 이름과 상태색(예정 회색·등원 초록·결석 빨강), 악기 색 표시를 함께 보여 준다", () => {
    render(<LessonMonthCalendar
      ariaLabel="개인레슨 달력" selectedDate="2026-10-16"
      events={[
        { ...events[1], instrumentId: "cello", title: "예정 원생" },
        { ...events[1], id: "present", instrumentId: "cello", title: "등원 원생", status: "present" },
        { ...events[1], id: "absent", instrumentId: "cello", title: "결석 원생", status: "absent" },
      ]}
      memoCounts={new Map()} variant="private"
      holidays={[{ date: "2026-10-16", name: "특별 공휴일" }]}
      closures={[{ id: "closed", title: "학원 휴원", startsOn: "2026-10-16", endsOn: "2026-10-16", weekday: null, active: true }]}
      instrumentColors={new Map([["cello", "#246bb2"]])}
      onChangeMonth={vi.fn()} onSelectDate={vi.fn()}
    />);
    const day = screen.getByRole("gridcell", { selected: true });
    expect(within(day).getByText("특별 공휴일")).toBeInTheDocument();
    expect(within(day).getByText("학원 휴원")).toBeInTheDocument();
    expect(within(day).getByText("예정")).toBeInTheDocument();
    expect(within(day).getByText("등원")).toBeInTheDocument();
    expect(within(day).getByText("결석")).toBeInTheDocument();
    const planned = within(day).getByText("예정 원생").closest("div");
    const present = within(day).getByText("등원 원생").closest("div");
    const absent = within(day).getByText("결석 원생").closest("div");
    expect(planned).toHaveAttribute("data-tone", "neutral");
    expect(present).toHaveAttribute("data-tone", "success");
    expect(absent).toHaveAttribute("data-tone", "destructive");
    // 악기 색은 칩 배경이 아니라 왼쪽 띠로만 남는다.
    for (const chip of [planned, present, absent]) {
      expect(chip).toHaveStyle({ borderLeftColor: "#246bb2" });
      expect(chip).not.toHaveStyle({ backgroundColor: getInstrumentColorTone("#246bb2").background });
    }
  });
  it("악기색 일정의 회차 글자는 투명도로 흐리게 하지 않는다", () => {
    render(<LessonMonthCalendar ariaLabel="개인레슨 달력" selectedDate="2026-10-16"
      events={[{ ...events[1], instrumentId: "cello", detailLabel: "한서아 (첼로)", timeLabel: "17:00", sessionLabel: "1/4" }]}
      memoCounts={new Map()} variant="private" onChangeMonth={vi.fn()} onSelectDate={vi.fn()} />);
    expect(screen.getByText("1/4")).not.toHaveClass("opacity-80");
  });
  it("시간 미정 수업은 임시 자정 시각 대신 상태를 표시한다", () => {
    render(<LessonMonthCalendar
      ariaLabel="2026년 10월 학원레슨 캘린더"
      selectedDate="2026-10-16"
      events={[{ ...events[1], timeUnspecified: true, startTime: "00:00", endTime: "00:01" }]}
      memoCounts={new Map()}
      variant="academy"
      onChangeMonth={vi.fn()}
      onSelectDate={vi.fn()}
    />);
    const date = screen.getByRole("gridcell", { selected: true });
    expect(within(date).getByText(/시간 미정/)).toBeInTheDocument();
    expect(within(date).queryByText(/00:00/)).not.toBeInTheDocument();
  });

  it("결석은 기본으로 보이고 패스·취소는 기본 숨긴 뒤 전체 기록 보기로 확인한다", async () => {
    const user = userEvent.setup();
    render(
      <LessonMonthCalendar
        ariaLabel="2026년 10월 학원레슨 캘린더"
        selectedDate="2026-10-16"
        events={events}
        memoCounts={new Map()}
        variant="academy"
        onChangeMonth={vi.fn()}
        onSelectDate={vi.fn()}
      />,
    );

    const grid = screen.getByRole("grid", { name: "2026년 10월 학원레슨 캘린더" });
    expect(within(grid).getByText("결석 원생")).toBeInTheDocument();
    expect(within(grid).getByText("결석 원생").closest("div")).toHaveAttribute("data-tone", "destructive");
    expect(within(grid).getByText("정상 수업")).toBeInTheDocument();
    expect(within(grid).queryByText("패스 원생")).not.toBeInTheDocument();
    expect(within(grid).queryByText("취소 원생")).not.toBeInTheDocument();
    expect(screen.getByText("숨긴 일정 2건")).toBeInTheDocument();
    expect(screen.getByText(/패스 1건 · 취소 1건은 기본 달력에서 숨깁니다/)).toBeInTheDocument();
    expect(screen.getByText(/전체 기록 보기로 확인/)).toBeInTheDocument();

    await user.click(screen.getByRole("switch", { name: "전체 기록 보기" }));
    expect(within(grid).getByText("결석 원생")).toBeInTheDocument();
    expect(within(grid).getByText("패스 원생")).toBeInTheDocument();
    expect(within(grid).getByText("+1")).toBeInTheDocument();
  });

  it("학원레슨 칩은 출석 초록·결석 빨강·예정 회색 상태색과 상태 글자를 함께 쓴다", () => {
    render(
      <LessonMonthCalendar
        ariaLabel="2026년 10월 학원레슨 캘린더"
        selectedDate="2026-10-16"
        events={[
          { ...events[1], id: "planned", title: "예정 원생" },
          { ...events[1], id: "present", title: "출석 원생", status: "present" },
          { ...events[0], id: "absent", title: "결석 원생" },
        ]}
        memoCounts={new Map()}
        variant="academy"
        onChangeMonth={vi.fn()}
        onSelectDate={vi.fn()}
      />,
    );
    const day = screen.getByRole("gridcell", { selected: true });

    expect(within(day).getByText("예정 원생").closest("div")).toHaveAttribute("data-tone", "neutral");
    expect(within(day).getByText("출석 원생").closest("div")).toHaveAttribute("data-tone", "success");
    expect(within(day).getByText("출석 원생").closest("div")).toHaveTextContent("출석");
    expect(within(day).getByText("결석 원생").closest("div")).toHaveAttribute("data-tone", "destructive");
    expect(within(day).getByText("결석 원생").closest("div")).toHaveTextContent("결석");
  });

  it("취소된 개인레슨은 기본 숨김 후 기록 표시에서 확인한다", async () => {
    const user = userEvent.setup();
    render(<LessonMonthCalendar
      ariaLabel="2026년 10월 개인레슨 캘린더"
      selectedDate="2026-10-16"
      events={[events[3]]}
      memoCounts={new Map()}
      variant="private"
      onChangeMonth={vi.fn()}
      onSelectDate={vi.fn()}
    />);
    const grid = screen.getByRole("grid", { name: "2026년 10월 개인레슨 캘린더" });
    expect(within(grid).queryByText("취소 원생")).not.toBeInTheDocument();
    await user.click(screen.getByRole("switch", { name: "전체 기록 보기" }));
    expect(within(grid).getByText("취소 원생")).toBeInTheDocument();
    expect(within(grid).getByText("취소")).toBeInTheDocument();
  });

  it("오늘로 이동은 선택 날짜를 오늘로 돌린다", async () => {
    const user = userEvent.setup();
    const onToday = vi.fn();
    render(
      <LessonMonthCalendar
        ariaLabel="2026년 10월 학원레슨 캘린더"
        selectedDate="2026-10-16"
        events={events}
        memoCounts={new Map()}
        variant="academy"
        onChangeMonth={vi.fn()}
        onSelectDate={vi.fn()}
        onToday={onToday}
      />,
    );

    await user.click(screen.getByRole("button", { name: "오늘로 이동" }));
    expect(onToday).toHaveBeenCalledOnce();
  });

  it.each(["academy", "private"] as const)("%s 달력에서 일정 4건 이상인 날짜를 지연 호버하면 네 번째 일정까지 보여 준다", (variant) => {
    vi.useFakeTimers();
    try {
      const crowded = Array.from({ length: 4 }, (_, index) => ({
        ...events[1], id: `crowded-${index}`, title: `원생 ${index + 1}`,
        movable: true,
      }));
      render(<LessonMonthCalendar ariaLabel="레슨 달력" selectedDate="2026-10-16"
        events={crowded} memoCounts={new Map()} variant={variant}
        onChangeMonth={vi.fn()} onSelectDate={vi.fn()} onMoveEvent={vi.fn()} />);
      const day = screen.getByRole("gridcell", { selected: true });
      expect(within(day).queryByText("원생 4")).not.toBeInTheDocument();
      fireEvent.mouseEnter(day);
      act(() => vi.advanceTimersByTime(349));
      expect(screen.queryByRole("region", { name: "2026-10-16 전체 일정" })).not.toBeInTheDocument();
      act(() => vi.advanceTimersByTime(1));
      const expanded = screen.getByRole("region", { name: "2026-10-16 전체 일정" });
      expect(within(expanded).getByText("원생 4").closest("[draggable]"))
        .toHaveAttribute("draggable", "true");
    } finally {
      vi.useRealTimers();
    }
  });

  it.each(["academy", "private"] as const)("%s 달력의 확대 패널과 일정 클릭은 해당 날짜의 출석 확인을 연다", (variant) => {
    vi.useFakeTimers();
    try {
      const onSelectDate = vi.fn();
      const crowded = Array.from({ length: 4 }, (_, index) => ({
        ...events[1], id: `click-${index}`, title: `원생 ${index + 1}`,
      }));
      render(<LessonMonthCalendar ariaLabel="레슨 달력" selectedDate="2026-10-16"
        events={crowded} memoCounts={new Map()} variant={variant}
        onChangeMonth={vi.fn()} onSelectDate={onSelectDate} />);
      const day = screen.getByRole("gridcell", { name: "2026-10-16" });
      fireEvent.mouseEnter(day);
      act(() => vi.advanceTimersByTime(350));
      const expanded = screen.getByRole("region", { name: "2026-10-16 전체 일정" });

      fireEvent.click(within(expanded).getByText("원생 4"));
      expect(onSelectDate).toHaveBeenCalledExactlyOnceWith("2026-10-16");
      fireEvent.click(within(expanded).getByText("2026-10-16 · 일정 4건"));
      expect(onSelectDate).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it.each(["academy", "private"] as const)("%s 달력은 앞뒤 달의 흐린 날짜에 놓아도 그 날짜로 옮긴다", (variant) => {
    const onMoveEvent = vi.fn();
    render(<LessonMonthCalendar ariaLabel="레슨 달력" selectedDate="2026-10-16"
      events={[{ ...events[1], id: "edge", movable: true }]} memoCounts={new Map()} variant={variant}
      onChangeMonth={vi.fn()} onSelectDate={vi.fn()} onMoveEvent={onMoveEvent} />);
    const chip = screen.getByRole("gridcell", { name: "2026-10-16" }).querySelector("[draggable]");
    const target = screen.getByRole("gridcell", { name: "2026-11-01" });
    const dragData = new Map<string, string>();
    const dataTransfer = {
      setData: (type: string, value: string) => dragData.set(type, value),
      getData: (type: string) => dragData.get(type) ?? "",
      effectAllowed: "none", dropEffect: "none",
    };
    fireEvent.dragStart(chip!, { dataTransfer });
    fireEvent.dragOver(target, { dataTransfer });
    fireEvent.drop(target, { dataTransfer });

    expect(onMoveEvent).toHaveBeenCalledExactlyOnceWith("edge", "2026-11-01");
  });

  it.each(["academy", "private"] as const)("%s 달력의 확대 패널에서 네 번째 일정을 다른 날짜로 끌어 옮긴다", (variant) => {
    vi.useFakeTimers();
    try {
      const onMoveEvent = vi.fn();
      const onSelectDate = vi.fn();
      const crowded = Array.from({ length: 4 }, (_, index) => ({
        ...events[1], id: `drag-${index}`, title: `원생 ${index + 1}`, movable: true,
      }));
      render(<LessonMonthCalendar ariaLabel="레슨 달력" selectedDate="2026-10-16"
        events={crowded} memoCounts={new Map()} variant={variant}
        onChangeMonth={vi.fn()} onSelectDate={onSelectDate} onMoveEvent={onMoveEvent} />);
      const source = screen.getByRole("gridcell", { name: "2026-10-16" });
      const target = screen.getByRole("gridcell", { name: "2026-10-17" });
      fireEvent.mouseEnter(source);
      act(() => vi.advanceTimersByTime(350));
      const expanded = screen.getByRole("region", { name: "2026-10-16 전체 일정" });
      const fourth = within(expanded).getByText("원생 4").closest("[draggable]");
      const dragData = new Map<string, string>();
      const dataTransfer = {
        setData: (type: string, value: string) => dragData.set(type, value),
        getData: (type: string) => dragData.get(type) ?? "",
        effectAllowed: "none", dropEffect: "none",
      };
      fireEvent.dragStart(fourth!, { dataTransfer });
      fireEvent.mouseLeave(source);
      expect(expanded).toBeInTheDocument();
      expect(expanded).toHaveClass("opacity-0", "-z-10");
      fireEvent.dragOver(target, { dataTransfer });
      fireEvent.drop(target, { dataTransfer });

      expect(onMoveEvent).toHaveBeenCalledExactlyOnceWith("drag-3", "2026-10-17");
      expect(onSelectDate).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it("확대 패널은 날짜 칸 중앙을 기준으로 펼쳐지고 화면 경계에서만 위치를 보정한다", () => {
    vi.useFakeTimers();
    try {
      const crowded = Array.from({ length: 4 }, (_, index) => ({
        ...events[1], id: `center-${index}`, title: `원생 ${index + 1}`,
      }));
      render(<LessonMonthCalendar ariaLabel="레슨 달력" selectedDate="2026-10-16"
        events={crowded} memoCounts={new Map()} variant="private"
        onChangeMonth={vi.fn()} onSelectDate={vi.fn()} />);
      const day = screen.getByRole("gridcell", { name: "2026-10-16" });
      vi.spyOn(day, "getBoundingClientRect").mockReturnValue({
        left: 400, top: 200, width: 120, height: 140, right: 520, bottom: 340,
      } as DOMRect);
      fireEvent.mouseEnter(day);
      act(() => vi.advanceTimersByTime(350));
      const expanded = screen.getByRole("region", { name: "2026-10-16 전체 일정" });
      expect(expanded).toHaveStyle({ position: "fixed", left: "340px", top: "130px", width: "240px", height: "280px" });
      expect(expanded).toHaveClass("overflow-y-auto");

      fireEvent.mouseLeave(day);
      vi.spyOn(day, "getBoundingClientRect").mockReturnValue({
        left: 4, top: 4, width: 120, height: 140, right: 124, bottom: 144,
      } as DOMRect);
      fireEvent.mouseEnter(day);
      act(() => vi.advanceTimersByTime(350));
      expect(screen.getByRole("region", { name: "2026-10-16 전체 일정" }))
        .toHaveStyle({ left: "16px", top: "16px" });
    } finally {
      vi.useRealTimers();
    }
  });

  it("달력 헤더의 오늘로 이동 바로 옆에 받은 버튼을 둔다", () => {
    render(
      <LessonMonthCalendar
        ariaLabel="2026년 10월 학원레슨 캘린더"
        selectedDate="2026-10-16"
        events={events}
        memoCounts={new Map()}
        variant="academy"
        onChangeMonth={vi.fn()}
        onSelectDate={vi.fn()}
        onToday={vi.fn()}
        headerActions={<button type="button">10월 메모지</button>}
      />,
    );

    expect(screen.getByRole("button", { name: "오늘로 이동" }).nextElementSibling).toBe(
      screen.getByRole("button", { name: "10월 메모지" }),
    );
  });

  it("좁은 날짜 칸에는 예정·등원·결석 건수를 나눠 표시한다", () => {
    render(
      <LessonMonthCalendar
        ariaLabel="2026년 10월 학원레슨 캘린더"
        selectedDate="2026-10-16"
        events={[...events, {
          id: "c", date: "2026-10-16", startTime: "18:00", endTime: "19:00",
          title: "등원 원생", subtitle: "피아노", status: "present",
        }]}
        memoCounts={new Map()}
        variant="academy"
        onChangeMonth={vi.fn()}
        onSelectDate={vi.fn()}
      />,
    );

    const date = screen.getByRole("gridcell", { selected: true });
    expect(within(date).getByText("예정 1")).toBeInTheDocument();
    expect(within(date).getByText("등원 1")).toBeInTheDocument();
    expect(within(date).getByText("결석 1")).toBeInTheDocument();
  });
});
