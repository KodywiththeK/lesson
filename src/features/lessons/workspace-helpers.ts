import type { QueryClient } from "@tanstack/react-query";
import { queryKeys } from "@/lib/api/query-keys";
import { type Dispatch, type SetStateAction } from "react";

import {
  DEFAULT_ABSENCE_REASON,
  formatAcademyLessonOriginLabel,
  type DailyAcademyAttendanceRow,
} from "@/domain/academy-lesson-attendance";
import type { MakeupLessonTimes } from "@/domain/academy-lesson-absence";
import { compareKoreanNames } from "@/domain/common-list";
import {
  comparePrivateLessonStartAt,
  describePrivateAttendanceChange,
  formatKoreanTimeLabel,
  type PrivateLesson,
  type PrivateLessonStudentSearchResult,
} from "@/domain/private-lesson";
import type { RegisterPrivateLessonEventInput } from "@/lib/api/private-lessons";
import type { LessonWorkspaceDemoData } from "@/lib/demo/lesson-demo-data";
import type {
  CalendarEvent,
  MoveLessonDraft,
  LessonView,
} from "@/features/lessons/workspace-types";

export {
  appendAcademyAttendanceRow,
  compareAcademyAttendanceRows,
  createEmptySheet,
  indexSheets,
  removeAcademyAttendanceRow,
  resetAttendanceSheets,
  updateAttendanceSheets,
} from "@/domain/academy-lesson-sheets";

const seoulFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Seoul",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

const hourMinuteFormatter = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Seoul",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

/** 일정을 옮긴 뒤 관련 달의 시간표와 급여를 새로 읽는다(다른 달 이동이면 두 달). */
export function invalidateMovedLessonMonths(queryClient: QueryClient, academyId: string, months: string[]) {
  for (const month of new Set(months)) {
    void queryClient.invalidateQueries({ queryKey: queryKeys.lessonWorkspace.month(academyId, month) });
  }
  void queryClient.invalidateQueries({ queryKey: queryKeys.finance.all(academyId) });
}

/** 이동 창의 첫 상태. 시간 미정 수업은 시간 칸을 비우고 시간 미정으로 연다. */
export function createMoveLessonDraft(
  row: DailyAcademyAttendanceRow,
  targetDate = row.date,
): MoveLessonDraft {
  const timeUnspecified = Boolean(row.timeUnspecified);

  return {
    row,
    targetDate,
    startTime: timeUnspecified ? "" : row.startTime,
    endTime: timeUnspecified ? "" : row.endTime,
    timeUnspecified,
    reason: "",
  };
}

/** 서버에 없는(데모) 이동 결과. 서버와 같이 시간 미정이면 00:00~00:01로 둔다. */
export function toMovedAcademyAttendanceRow(
  draft: MoveLessonDraft,
): DailyAcademyAttendanceRow {
  // 보강 일정을 옮겨도 보강 표시와 원래 결석 연결을 유지한다.
  const isMakeup = draft.row.origin === "makeup";
  const origin = isMakeup ? "makeup" : "rescheduled";
  const startTime = draft.timeUnspecified ? "00:00" : draft.startTime;
  const endTime = draft.timeUnspecified ? "00:01" : draft.endTime;

  return {
    ...draft.row,
    lessonEventId: `rescheduled-${draft.row.lessonEventId}-${draft.targetDate}-${startTime}`,
    date: draft.targetDate,
    startTime,
    endTime,
    status: "pending",
    origin,
    originLabel: formatAcademyLessonOriginLabel(origin),
    absenceReason: undefined,
    absenceResolution: undefined,
    timeUnspecified: draft.timeUnspecified || undefined,
    sourceLessonEventId: isMakeup ? draft.row.sourceLessonEventId : undefined,
    markedAt: undefined,
  };
}

/** 보강 확정 시 보강일에 새로 생기는 [보강 수업] 일정. 원본 결석 일정은 그대로 남는다. */
export function toMakeupAttendanceRow({
  source,
  lessonEventId,
  targetDate,
  times,
}: {
  source: DailyAcademyAttendanceRow;
  lessonEventId: string;
  targetDate: string;
  times: Extract<MakeupLessonTimes, { ok: true }>;
}): DailyAcademyAttendanceRow {
  return {
    academyId: source.academyId,
    lessonEventId,
    studentId: source.studentId,
    studentName: source.studentName,
    instrumentId: source.instrumentId,
    instrumentName: source.instrumentName,
    teacherId: source.teacherId,
    teacherName: source.teacherName,
    date: targetDate,
    startTime: times.startTime,
    endTime: times.endTime,
    status: "pending",
    origin: "makeup",
    originLabel: formatAcademyLessonOriginLabel("makeup"),
    timeUnspecified: times.timeUnspecified || undefined,
  };
}

export function updateSelectedDate(
  nextDate: string,
  options: {
    selectedMonth: string;
    setSelectedDate: Dispatch<SetStateAction<string>>;
    resetOverrides: () => void;
  },
) {
  if (nextDate.slice(0, 7) !== options.selectedMonth) {
    options.resetOverrides();
  }

  options.setSelectedDate(nextDate);
}

export function updateSelectedMonth(
  nextMonth: string,
  options: {
    selectedDate: string;
    setSelectedDate: Dispatch<SetStateAction<string>>;
    resetOverrides: () => void;
  },
) {
  if (!nextMonth) {
    return;
  }

  const selectedDay = Number(options.selectedDate.slice(8, 10));
  const nextDate = `${nextMonth}-${pad2(
    Math.min(selectedDay, getLastDayOfMonth(nextMonth)),
  )}`;

  if (nextMonth !== options.selectedDate.slice(0, 7)) {
    options.resetOverrides();
  }

  options.setSelectedDate(nextDate);
}

export function createEmptyWorkspaceData(): LessonWorkspaceDemoData {
  return {
    academySheets: [],
    privateLessons: [],
    ticketBalances: [],
    registrationOptions: {
      students: [],
      teachers: [],
    },
    privateRegistrationOptions: {
      students: [],
      teachers: [],
    },
    calendarMemos: [],
    academyMemo: "",
    privateMemo: "",
  };
}

export function toAcademyCalendarEvent(row: DailyAcademyAttendanceRow): CalendarEvent {
  return {
    id: row.lessonEventId,
    instrumentId: row.instrumentId,
    date: row.date,
    startTime: row.startTime,
    endTime: row.endTime,
    title: row.studentName,
    subtitle: row.instrumentName,
    status: row.absenceResolution === "pass" ? "passed" : row.status,
    origin: row.origin,
    originLabel: row.originLabel,
    timeUnspecified: row.timeUnspecified,
    movable: row.status === "pending",
  };
}

export function toPrivateCalendarEvent(
  lesson: PrivateLesson,
  sessionLabel?: string,
): CalendarEvent {
  const startTime = toSeoulHourMinute(lesson.startAt);

  return {
    id: lesson.id,
    instrumentId: lesson.instrumentId,
    date: toSeoulDate(lesson.startAt),
    startTime,
    timeLabel: formatKoreanTimeLabel(startTime),
    detailLabel: `${lesson.studentName} (${lesson.instrumentName}) - ${lesson.teacherName} 선생님`,
    sessionLabel,
    endTime: toSeoulHourMinute(lesson.endAt),
    title: lesson.studentName,
    subtitle: lesson.teacherName,
    status: lesson.status === "makeup" ? "scheduled" : lesson.status,
    origin: lesson.origin,
    originLabel: lesson.originLabel,
    movable: lesson.status === "scheduled",
  };
}

export function compareCalendarEvents(left: CalendarEvent, right: CalendarEvent) {
  return (
    left.date.localeCompare(right.date) ||
    left.startTime.localeCompare(right.startTime) ||
    compareKoreanNames(left.title, right.title)
  );
}

export function comparePrivateLessonsByTime(left: PrivateLesson, right: PrivateLesson) {
  return (
    comparePrivateLessonStartAt(left.startAt, right.startAt) ||
    compareKoreanNames(left.studentName, right.studentName) ||
    compareKoreanNames(left.id, right.id)
  );
}

/** 시간순처럼 이미 정해진 순서를 바꾸지 않고 현재 페이지만 자른다. 이름순 목록은 buildListView를 쓴다. */
export function toRegisteredPrivateLesson(
  input: RegisterPrivateLessonEventInput,
): PrivateLesson {
  return {
    id: `private-lesson-${Date.now()}`,
    academyId: input.academyId,
    studentId: input.studentId,
    studentName: input.studentName,
    instrumentId: input.instrumentId,
    instrumentName: input.instrumentName,
    teacherId: input.teacherId,
    teacherName: input.teacherName,
    startAt: input.startAt,
    endAt: input.endAt,
    status: "scheduled",
    origin: "private",
    originLabel: "개인레슨",
  };
}

export function buildCalendarDates(selectedDate: string) {
  const [year, month] = selectedDate.split("-").map(Number);
  const firstDay = new Date(year, month - 1, 1);
  const start = new Date(firstDay);
  start.setDate(firstDay.getDate() - firstDay.getDay());
  const dates: string[] = [];

  for (let index = 0; index < 42; index += 1) {
    const date = new Date(start);
    date.setDate(start.getDate() + index);
    dates.push(toDateInputValue(date));
  }

  return dates;
}

export function shiftMonth(month: string, delta: number) {
  const [year, monthIndex] = month.split("-").map(Number);
  const nextDate = new Date(Date.UTC(year, monthIndex - 1 + delta, 1));

  return `${nextDate.getUTCFullYear()}-${pad2(nextDate.getUTCMonth() + 1)}`;
}

/** `YYYY-MM-DD` 날짜를 `delta`일만큼 옮긴다. 월·연 경계와 윤년은 UTC 달력으로 계산한다. */
export function shiftDate(date: string, delta: number) {
  const [year, month, day] = date.split("-").map(Number);
  const next = new Date(Date.UTC(year, month - 1, day + delta));

  return `${next.getUTCFullYear()}-${pad2(next.getUTCMonth() + 1)}-${pad2(next.getUTCDate())}`;
}

function getLastDayOfMonth(month: string) {
  const [year, monthIndex] = month.split("-").map(Number);

  return new Date(Date.UTC(year, monthIndex, 0)).getUTCDate();
}

export function formatMonthLabel(month: string) {
  const [year, monthIndex] = month.split("-").map(Number);

  return `${year}년 ${monthIndex}월`;
}

export function toCalendarAriaLabel(selectedDate: string, label: string) {
  const [year, month] = selectedDate.split("-").map(Number);
  return `${year}년 ${month}월 ${label}`;
}

function toDateInputValue(date: Date) {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

/** 수업 시간이 정해지지 않은 일정은 실제 시각처럼 보이지 않게 표시한다. */
export function formatLessonTimeRange(
  row: Pick<DailyAcademyAttendanceRow, "startTime" | "endTime" | "timeUnspecified">,
) {
  return row.timeUnspecified ? "시간 미정" : `${row.startTime}-${row.endTime}`;
}

export function getTodayDate() {
  return toSeoulDate(new Date().toISOString());
}

export function toSeoulDate(value: string) {
  return seoulFormatter.format(new Date(value));
}

export function toSeoulHourMinute(value: string) {
  return hourMinuteFormatter.format(new Date(value));
}

/** 달력 일정 칩의 상태 색. 개인·학원 레슨이 같은 규칙을 쓴다(예정 회색, 등원·출석 초록, 결석 빨강). */
export type CalendarEventTone = "neutral" | "success" | "destructive" | "muted";

export function getCalendarEventTone(status: CalendarEvent["status"]): CalendarEventTone {
  if (status === "present") return "success";
  if (status === "absent") return "destructive";
  if (status === "passed" || status === "cancelled") return "muted";

  return "neutral";
}

const CALENDAR_EVENT_TONE_CLASSES: Record<CalendarEventTone, string> = {
  neutral: "bg-secondary text-secondary-foreground",
  success: "bg-success-soft text-success-soft-foreground",
  destructive: "bg-destructive-soft text-destructive-soft-foreground",
  muted: "bg-muted text-muted-foreground",
};

export function getEventToneClassName(tone: CalendarEventTone) {
  return CALENDAR_EVENT_TONE_CLASSES[tone];
}

/** 패스·취소는 일어나지 않은 수업이라 기본 달력에서 숨기고, 결석은 색으로 구분해 기본으로 보여 준다. */
export function isHiddenCalendarRecord(event: CalendarEvent) {
  return event.status === "passed" || event.status === "cancelled";
}

const CALENDAR_EVENT_STATUS_LABELS: Record<CalendarEvent["status"], string> = {
  scheduled: "예정",
  pending: "출석 대기",
  present: "출석",
  absent: "결석",
  passed: "패스",
  cancelled: "취소",
};

export function getCalendarEventStatusLabel(status: CalendarEvent["status"]) {
  return CALENDAR_EVENT_STATUS_LABELS[status];
}

/**
 * 출석 처리 결과 문구. 이미 결석인 수업을 다시 결석으로 저장하는 것은 사유 수정이므로
 * "이미 결석 처리된 수업" 대신 사유를 고쳤다고 알린다.
 */
export function describePrivateAttendanceMark(
  previous: PrivateLesson["status"],
  next: "present" | "absent",
) {
  return previous === "absent" && next === "absent"
    ? "결석 사유를 수정했습니다."
    : describePrivateAttendanceChange(previous, next);
}

/** 화면에 반영할 결석 사유. 결석이면 입력한 사유 또는 기본 문구, 그 밖의 상태는 사유가 없다. */
export function toPrivateAbsenceReason(status: PrivateLesson["status"], reason?: string) {
  return status === "absent" ? reason?.trim() || DEFAULT_ABSENCE_REASON : undefined;
}

export function formatPrivateLessonStatus(status: PrivateLesson["status"]) {
  const labels: Record<PrivateLesson["status"], string> = {
    scheduled: "예정",
    present: "출석",
    absent: "결석",
    cancelled: "취소",
    makeup: "보강",
  };

  return labels[status];
}

export function toLessonView(value: string): LessonView {
  return value === "table" ? "table" : "calendar";
}

export function toControlId(value: string) {
  return value.replace(/\s+/g, "-");
}

export function formatRecentPrivateLesson(
  recentLesson: PrivateLessonStudentSearchResult["recentLesson"],
) {
  if (!recentLesson) {
    return "최근 레슨: 없음";
  }

  return `최근 레슨: ${recentLesson.date} ${recentLesson.instrumentName} ${recentLesson.statusLabel}`;
}

function pad2(value: number) {
  return String(value).padStart(2, "0");
}

export function toSeoulIsoOffset(value: string) {
  return `${value}:00+09:00`;
}
