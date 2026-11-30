import { describe, expect, it } from "vitest";

import { DEFAULT_OPERATING_WEEKDAYS } from "./academy-profile";
import { buildWeekdayAttendanceSummary } from "./academy-weekday-summary";
import { compareKoreanNames } from "./common-list";

type Row = Parameters<typeof buildWeekdayAttendanceSummary>[0][number];

function row(studentId: string, studentName: string, date: string, origin?: Row["origin"]): Row {
  return { studentId, studentName, date, origin };
}

function summarize(rows: Row[], month = "2026-08") {
  return buildWeekdayAttendanceSummary(rows, month, DEFAULT_OPERATING_WEEKDAYS);
}

describe("buildWeekdayAttendanceSummary", () => {
  it("월~금을 항상 순서대로 돌려주고 등원이 없는 요일은 0명이다", () => {
    const summary = summarize([]);

    expect(summary.weekdays.map((day) => [day.label, day.count])).toEqual([
      ["월", 0],
      ["화", 0],
      ["수", 0],
      ["목", 0],
      ["금", 0],
    ]);
    expect(summary.totalCount).toBe(0);
  });

  it("같은 원생의 매주 반복 일정은 요일마다 한 명으로 센다", () => {
    const summary = summarize([
      row("s1", "김민지", "2026-08-03", "regular"),
      row("s1", "김민지", "2026-08-10", "regular"),
      row("s1", "김민지", "2026-08-17", "regular"),
      row("s2", "이서윤", "2026-08-10", "regular"),
    ]);

    const monday = summary.weekdays[0];
    expect(monday.count).toBe(2);
    expect(monday.students.map((student) => student.studentName)).toEqual(["김민지", "이서윤"]);
  });

  it("전체 인원은 여러 요일에 다니는 원생을 한 번만 센다", () => {
    const summary = summarize([
      row("s1", "김민지", "2026-08-03", "regular"),
      row("s1", "김민지", "2026-08-05", "regular"),
      row("s2", "이서윤", "2026-08-05", "regular"),
    ]);

    expect(summary.weekdays.map((day) => day.count)).toEqual([1, 0, 2, 0, 0]);
    expect(summary.totalCount).toBe(2);
  });

  it("이름은 가나다 순으로 보여 주고 동명이인은 별도 인원으로 센다", () => {
    const summary = summarize([
      row("s3", "하늘", "2026-08-04", "regular"),
      row("s2", "가온", "2026-08-04", "regular"),
      row("s1", "가온", "2026-08-04", "regular"),
    ]);

    expect(summary.weekdays[1].students.map((student) => student.studentId)).toEqual([
      "s1",
      "s2",
      "s3",
    ]);
    expect(summary.totalCount).toBe(3);
  });

  it("선택한 달의 정규 일정만 센다. 보강·이동·비정기 일정과 다른 달 일정은 제외한다", () => {
    const summary = summarize([
      row("s1", "김민지", "2026-08-03", "regular"),
      row("s2", "이서윤", "2026-08-04", "makeup"),
      row("s3", "박지호", "2026-08-05", "rescheduled"),
      row("s4", "강도현", "2026-08-06", "manual"),
      row("s5", "정하린", "2026-08-07", "special"),
      row("s6", "한서아", "2026-09-07", "regular"),
    ]);

    expect(summary.weekdays.map((day) => day.count)).toEqual([1, 0, 0, 0, 0]);
    expect(summary.totalCount).toBe(1);
  });

  it("운영 요일이 아닌 날(기본값이면 주말)의 정규 일정은 요일별 인원확인에 넣지 않는다", () => {
    const summary = summarize([
      row("s1", "김민지", "2026-08-08", "regular"),
      row("s1", "김민지", "2026-08-09", "regular"),
    ]);

    expect(summary.totalCount).toBe(0);
  });

  it("출처가 비어 있는 일정은 정규 일정으로 본다", () => {
    const summary = summarize([row("s1", "김민지", "2026-08-03")]);

    expect(summary.weekdays[0].count).toBe(1);
  });

  it("학원이 고른 운영 요일만 일요일부터 순서대로 보여 주고 그 요일 원생만 센다", () => {
    // 2026-08-08 토, 2026-08-09 일, 2026-08-10 월
    const summary = buildWeekdayAttendanceSummary(
      [
        row("s1", "김민지", "2026-08-08", "regular"),
        row("s2", "이서윤", "2026-08-09", "regular"),
        row("s3", "박지호", "2026-08-10", "regular"),
      ],
      "2026-08",
      [0, 6],
    );

    expect(summary.weekdays.map((day) => [day.weekday, day.label, day.count])).toEqual([
      [0, "일", 1],
      [6, "토", 1],
    ]);
    expect(summary.totalCount).toBe(2);
  });

  it("기본 운영 요일(월~금)이면 결과가 운영 요일 설정 전과 완전히 같다", () => {
    const origins: Array<Row["origin"]> = [undefined, "regular", "makeup", "rescheduled", "manual", "special"];
    const names = ["김민지", "이서윤", "박지호", "가온", "가온", "하늘"];
    const rows: Row[] = [];

    // 7월 말~9월 초 모든 날짜에 여러 원생·출처를 섞어 넣는다.
    for (let day = 0; day < 45; day += 1) {
      const date = new Date(Date.UTC(2026, 6, 25 + day)).toISOString().slice(0, 10);
      for (let index = 0; index < names.length; index += 1) {
        if ((day + index) % 3 === 0) {
          rows.push(row(`s${index}`, names[index], date, origins[(day + index) % origins.length]));
        }
      }
    }

    for (const month of ["2026-07", "2026-08", "2026-09"]) {
      expect(buildWeekdayAttendanceSummary(rows, month, DEFAULT_OPERATING_WEEKDAYS)).toEqual(
        legacyBuildWeekdayAttendanceSummary(rows, month),
      );
    }
  });
});

/** 운영 요일 설정 전(월~금 고정) 구현을 그대로 옮긴 기준. 기본값 결과가 같은지 비교하는 데만 쓴다. */
function legacyBuildWeekdayAttendanceSummary(rows: readonly Row[], month: string) {
  const legacyWeekdays = [
    { weekday: 1, label: "월" },
    { weekday: 2, label: "화" },
    { weekday: 3, label: "수" },
    { weekday: 4, label: "목" },
    { weekday: 5, label: "금" },
  ];
  const regularRows = rows.filter(
    (item) => item.date.startsWith(month) && (item.origin === undefined || item.origin === "regular"),
  );
  const allStudentIds = new Set<string>();
  const weekdays = legacyWeekdays.map(({ weekday, label }) => {
    const students = new Map<string, { studentId: string; studentName: string }>();

    for (const item of regularRows) {
      const [year, monthNumber, day] = item.date.split("-").map(Number);
      if (new Date(Date.UTC(year, monthNumber - 1, day)).getUTCDay() === weekday) {
        students.set(item.studentId, { studentId: item.studentId, studentName: item.studentName });
        allStudentIds.add(item.studentId);
      }
    }

    const sortedStudents = [...students.values()].sort(
      (left, right) =>
        compareKoreanNames(left.studentName, right.studentName) ||
        compareKoreanNames(left.studentId, right.studentId),
    );

    return { weekday, label, students: sortedStudents, count: sortedStudents.length };
  });

  return { weekdays, totalCount: allStudentIds.size };
}
