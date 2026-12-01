import { describe, expect, it } from "vitest";

import type { DailyAcademyAttendanceRow } from "@/domain/academy-lesson-attendance";
import {
  describePrivateAttendanceMark,
  formatLessonTimeRange,
  shiftDate,
  toAcademyCalendarEvent,
  toPrivateCalendarEvent,
  createMoveLessonDraft,
  toMovedAcademyAttendanceRow,
  toPrivateAbsenceReason,
} from "@/features/lessons/workspace-helpers";

function buildRow(overrides: Partial<DailyAcademyAttendanceRow> = {}): DailyAcademyAttendanceRow {
  return {
    academyId: "academy-1",
    lessonEventId: "lesson-1",
    studentId: "student-1",
    studentName: "김민지",
    instrumentId: "piano",
    instrumentName: "피아노",
    date: "2026-08-12",
    startTime: "15:00",
    endTime: "15:50",
    status: "pending",
    origin: "regular",
    originLabel: "정기",
    ...overrides,
  };
}

it("시간 미정 수업은 표와 출석 명단에 문구로 표시한다", () => {
  expect(formatLessonTimeRange(buildRow({ timeUnspecified: true }))).toBe("시간 미정");
});

it("패스와 취소 상태를 예정 일정으로 바꾸지 않는다", () => {
  expect(toAcademyCalendarEvent(buildRow({ status: "absent", absenceResolution: "pass" })).status).toBe("passed");
  expect(toPrivateCalendarEvent({
    id: "private-1", academyId: "academy-1", studentId: "student-1", studentName: "김민지",
    instrumentId: "piano", instrumentName: "피아노", teacherId: "teacher-1", teacherName: "이선생",
    startAt: "2026-10-16T10:00:00+09:00", endAt: "2026-10-16T11:00:00+09:00", status: "cancelled",
  }).status).toBe("cancelled");
});

describe("createMoveLessonDraft", () => {
  it("시간이 있는 일정은 원래 시간으로 이동 창을 연다", () => {
    expect(createMoveLessonDraft(buildRow(), "2026-09-02")).toMatchObject({
      targetDate: "2026-09-02",
      startTime: buildRow().startTime,
      endTime: buildRow().endTime,
      timeUnspecified: false,
    });
  });

  it("시간 미정 일정은 시간 칸을 비우고 시간 미정으로 연다", () => {
    expect(createMoveLessonDraft(buildRow({ timeUnspecified: true }))).toMatchObject({
      startTime: "",
      endTime: "",
      timeUnspecified: true,
    });
  });
});

describe("toMovedAcademyAttendanceRow", () => {
  it("정기 일정을 옮기면 이동 일정이 되고 처리 기록은 비운다", () => {
    const moved = toMovedAcademyAttendanceRow({
      row: buildRow(),
      targetDate: "2026-08-19",
      startTime: "16:00",
      endTime: "16:50",
      timeUnspecified: false,
      reason: "",
    });

    expect(moved).toMatchObject({ origin: "rescheduled", date: "2026-08-19", startTime: "16:00" });
    expect(moved.timeUnspecified).toBeUndefined();
  });

  it("보강 일정을 옮겨도 보강 표시와 원래 결석 연결을 유지한다", () => {
    const moved = toMovedAcademyAttendanceRow({
      row: buildRow({
        lessonEventId: "makeup-1",
        origin: "makeup",
        originLabel: "보강 수업",
        sourceLessonEventId: "absent-1",
      }),
      targetDate: "2026-08-19",
      startTime: "15:00",
      endTime: "15:50",
      timeUnspecified: false,
      reason: "",
    });

    expect(moved).toMatchObject({ origin: "makeup", originLabel: "보강 수업", sourceLessonEventId: "absent-1" });
  });

  it("시간 미정으로 옮기면 서버처럼 00:00~00:01 시간 미정 일정이 된다(정기 일정도)", () => {
    const moved = toMovedAcademyAttendanceRow({
      row: buildRow({ timeUnspecified: true }),
      targetDate: "2026-12-02",
      startTime: "",
      endTime: "",
      timeUnspecified: true,
      reason: "",
    });

    expect(moved).toMatchObject({ date: "2026-12-02", startTime: "00:00", endTime: "00:01", timeUnspecified: true });
  });
});

describe("describePrivateAttendanceMark", () => {
  it("이미 결석인 수업을 다시 결석으로 저장하면 사유만 수정했다고 알린다", () => {
    expect(describePrivateAttendanceMark("absent", "absent")).toBe("결석 사유를 수정했습니다.");
  });

  it("그 밖의 변경은 회차권 변화를 알리는 기존 문구를 쓴다", () => {
    expect(describePrivateAttendanceMark("scheduled", "absent")).toBe(
      "결석 처리했습니다. 회차권은 차감되지 않습니다.",
    );
    expect(describePrivateAttendanceMark("present", "absent")).toBe(
      "결석으로 바꾸고 회차권 1회를 복구했습니다.",
    );
    expect(describePrivateAttendanceMark("scheduled", "present")).toBe(
      "출석 처리하고 회차권 1회를 차감했습니다.",
    );
  });
});

describe("toPrivateAbsenceReason", () => {
  it("결석이면 입력한 사유, 비었으면 기본 문구를 쓴다", () => {
    expect(toPrivateAbsenceReason("absent", " 감기 ")).toBe("감기");
    expect(toPrivateAbsenceReason("absent", "  ")).toBe("결석 확인");
    expect(toPrivateAbsenceReason("absent", undefined)).toBe("결석 확인");
  });

  it("출석이나 예정이면 사유를 남기지 않는다", () => {
    expect(toPrivateAbsenceReason("present", "감기")).toBeUndefined();
    expect(toPrivateAbsenceReason("scheduled", undefined)).toBeUndefined();
  });
});

describe("shiftDate", () => {
  it("하루 앞뒤로 옮긴다", () => {
    expect(shiftDate("2026-08-21", 1)).toBe("2026-08-22");
    expect(shiftDate("2026-08-21", -1)).toBe("2026-08-20");
  });

  it("월·연 경계를 넘어도 올바른 날짜를 돌려준다", () => {
    expect(shiftDate("2026-08-31", 1)).toBe("2026-09-01");
    expect(shiftDate("2026-09-01", -1)).toBe("2026-08-31");
    expect(shiftDate("2026-12-31", 1)).toBe("2027-01-01");
    expect(shiftDate("2026-01-01", -1)).toBe("2025-12-31");
  });

  it("윤년의 2월 마지막 날을 지킨다", () => {
    expect(shiftDate("2028-02-28", 1)).toBe("2028-02-29");
    expect(shiftDate("2027-02-28", 1)).toBe("2027-03-01");
  });
});
