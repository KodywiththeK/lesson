import { WEEKDAY_LABELS } from "./academy-profile";
import { compareKoreanNames } from "./common-list";

export type WeekdaySummaryRow = {
  studentId: string;
  studentName: string;
  date: string;
  origin?: string;
};

export type WeekdaySummaryStudent = {
  studentId: string;
  studentName: string;
};

export type WeekdayAttendance = {
  /** 0=일 ... 6=토. 이 요약에는 학원 운영 요일만 나온다. */
  weekday: number;
  label: string;
  students: WeekdaySummaryStudent[];
  count: number;
};

export type WeekdayAttendanceSummary = {
  weekdays: WeekdayAttendance[];
  /** 요일을 합산하되 같은 원생은 한 번만 센 전체 인원 */
  totalCount: number;
};

/**
 * 선택한 달의 정규 일정 기준으로 학원 운영 요일별 등원 원생과 전체 인원을 만든다.
 * 운영 요일은 일요일부터 순서대로 정리된 목록(`AcademyProfile.operatingWeekdays`)을 받는다.
 * 보강·이동·비정기 일정은 정규 시간표가 아니므로 세지 않는다.
 */
export function buildWeekdayAttendanceSummary(
  rows: readonly WeekdaySummaryRow[],
  month: string,
  operatingWeekdays: readonly number[],
): WeekdayAttendanceSummary {
  const regularRows = rows.filter(
    (row) =>
      row.date.startsWith(month) && (row.origin === undefined || row.origin === "regular"),
  );
  const allStudentIds = new Set<string>();
  const weekdays = operatingWeekdays.map((weekday) => {
    const label = WEEKDAY_LABELS[weekday];
    const students = new Map<string, WeekdaySummaryStudent>();

    for (const row of regularRows) {
      if (toWeekday(row.date) === weekday) {
        students.set(row.studentId, { studentId: row.studentId, studentName: row.studentName });
        allStudentIds.add(row.studentId);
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

function toWeekday(date: string) {
  const [year, month, day] = date.split("-").map(Number);

  return new Date(Date.UTC(year, month - 1, day)).getUTCDay();
}
