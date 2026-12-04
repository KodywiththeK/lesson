import { getFinanceToday } from "@/domain/finance-date";
import {
  createLessonFeeDraftFromInstrument,
  getLessonFeeSubmission,
  type LessonFeeDraft,
} from "@/domain/lesson-fee-draft";
import type { StudentListInstrument, StudentListRow } from "@/domain/student-list";
import type { StudentEnrollmentFields, StudentFeeAppliesFrom } from "@/domain/student-enrollment-edit";
import { getLessonScheduleValidationError } from "@/domain/student-registration";
import type { TeacherListRow } from "@/domain/teacher-list";

import {
  getTeacherCandidates,
  toWeekdayLabel,
  toWeekdayValue,
  weekdayOptions,
} from "./student-form-options";
import { STUDENT_LESSON_TYPE_LABELS } from "./student-registration-instrument";
import type { WeeklyScheduleDraft } from "./student-weekly-schedule-fields";

/** 수정 폼에서 악기 하나가 들고 있는 입력 상태. */
export type InstrumentEditDraft = {
  teacherId: string;
  lessonType: "academy" | "private";
  schedules: WeeklyScheduleDraft[];
  fee: LessonFeeDraft;
  /** 요일·시간·선생님을 바꿀 때 새 시간표가 시작되는 날(YYYY-MM-DD). 기본 오늘. */
  scheduleEffectiveFrom: string;
  /** 수정 창을 연 때의 요일·시간·선생님·수업 형태. 바뀌었는지 비교한다. */
  initialScheduleKey: string;
  /** 학원레슨 레슨비를 바꿨을 때 고른 반영 시점. 고르기 전에는 빈 값이고 저장할 수 없다. */
  feeAppliesFrom: StudentFeeAppliesFrom | "";
  /** 수정 창을 연 때의 레슨비. 바뀌었는지 비교한다. */
  initialLessonFee: number;
};

/** 시간표를 다시 만드는 값(선생님·수업 형태·요일별 시간)만 모은 비교 키. 진도·레슨비는 빼고 본다. */
type ScheduleFields = Pick<InstrumentEditDraft, "teacherId" | "lessonType" | "schedules">;

/** 저장 값과 같은 정리(`toWeeklyScheduleChanges`)로 비교해 빈 시간·요일 순서 차이를 변경으로 보지 않는다. */
function toScheduleKey(draft: ScheduleFields) {
  return JSON.stringify([draft.teacherId, draft.lessonType, toWeeklyScheduleChanges(draft.schedules)]);
}

/** 요일·시간·선생님·수업 형태 중 하나라도 바꿨는지. 바꿨을 때만 변경 적용일을 묻고 보낸다. */
export function hasInstrumentScheduleChange(draft: InstrumentEditDraft) {
  return toScheduleKey(draft) !== draft.initialScheduleKey;
}

/**
 * 학원레슨 레슨비를 바꿨는지. 월 수강료 기록(고정 수입)은 학원레슨만 있어, 바꿨을 때만 반영 시점을 묻는다.
 * 할인만 바꾼 것은 서버가 이번 달 입금 전 수강료에 이미 자동 반영한다.
 */
export function hasInstrumentFeeChange(draft: InstrumentEditDraft) {
  return draft.lessonType === "academy" && draft.fee.lessonFee !== draft.initialLessonFee;
}

/** 기존 수강 하나를 고치는 저장 값. 악기(`instrumentId`)는 읽기 전용이라 그대로 보낸다. */
export type InstrumentUpdateFields = StudentEnrollmentFields & { studentInstrumentId: string };

/** 수정할 악기. 활성 악기를 모두 보여 주고, 활성 악기가 없으면 첫 악기를 대신 보여 준다. */
export function getEditableInstruments(student: StudentListRow): StudentListInstrument[] {
  const instruments = student.instruments ?? [];
  const activeInstruments = instruments.filter((instrument) => instrument.active);

  return activeInstruments.length > 0 ? activeInstruments : instruments.slice(0, 1);
}

/**
 * 폼 제목과 접근 가능한 이름에 쓰는 악기 구분 이름. 같은 악기를 학원·개인으로 함께 수강하면
 * 이름이 겹치므로 수업 형태를 덧붙인다.
 */
export function getInstrumentSectionLabels(instruments: StudentListInstrument[]): string[] {
  return instruments.map((instrument) => {
    const hasSameName =
      instruments.filter((other) => other.instrumentName === instrument.instrumentName).length > 1;

    return hasSameName
      ? `${instrument.instrumentName}(${formatLessonTypeLabel(instrument.lessonType)})`
      : instrument.instrumentName;
  });
}

export function createInstrumentEditDraft(
  student: StudentListRow,
  instrument: StudentListInstrument,
): InstrumentEditDraft {
  const schedule: ScheduleFields = {
    teacherId: instrument.teacherId ?? "",
    lessonType: instrument.lessonType === "private" ? "private" : "academy",
    schedules: toInitialSchedules(student, instrument),
  };

  return {
    ...schedule,
    fee: createLessonFeeDraftFromInstrument(instrument),
    scheduleEffectiveFrom: getFinanceToday(),
    initialScheduleKey: toScheduleKey(schedule),
    feeAppliesFrom: "",
    initialLessonFee: instrument.lessonFee,
  };
}

/** 학원레슨 레슨비를 바꿨는데 반영 시점을 고르지 않았으면 저장을 막는다. 안내는 반영 시점 선택지 옆에 둔다. */
export function getInstrumentFeeTimingError(draft: InstrumentEditDraft) {
  return hasInstrumentFeeChange(draft) && !draft.feeAppliesFrom
    ? "레슨비를 언제부터 반영할지 골라 주세요."
    : null;
}

export function getInstrumentScheduleError(draft: InstrumentEditDraft) {
  const scheduleError = getLessonScheduleValidationError({
    lessonType: draft.lessonType,
    ...(draft.lessonType === "private"
      ? {
          sessionsPerMonth: draft.fee.sessionsPerMonth || undefined,
          lessonDurationMinutes: draft.fee.minutes || undefined,
        }
      : {}),
    teacherId: draft.teacherId,
    weeklySchedules: draft.schedules,
  });
  if (scheduleError) return scheduleError;
  if (hasInstrumentScheduleChange(draft) && draft.scheduleEffectiveFrom < getFinanceToday()) {
    return "변경 적용일은 오늘 이후로 골라 주세요.";
  }
  if (draft.lessonType === "private" && draft.fee.minutes !== 40
    && draft.fee.minutes !== 60 && draft.fee.lessonFee <= 0) {
    return "수업 시간에 맞는 레슨비를 직접 입력해 주세요.";
  }
  return null;
}

export function buildInstrumentUpdate({
  instrument,
  draft,
  teachers,
  referenceMonth,
}: {
  instrument: StudentListInstrument;
  draft: InstrumentEditDraft;
  teachers: TeacherListRow[];
  referenceMonth: string;
}): InstrumentUpdateFields {
  const { options } = getEditTeacherChoices(instrument, teachers);
  const selectedTeacher = options.find((teacher) => teacher.teacherId === draft.teacherId);

  return {
    studentInstrumentId: instrument.studentInstrumentId,
    teacherId: selectedTeacher?.teacherId,
    teacherName: selectedTeacher?.name,
    instrumentId: (instrument.instrumentId || toInstrumentId(instrument.instrumentName)).trim(),
    instrumentName: instrument.instrumentName.trim(),
    lessonType: draft.lessonType,
    ...(draft.lessonType === "private"
      ? {
          sessionsPerMonth: draft.fee.sessionsPerMonth || undefined,
          lessonDurationMinutes: draft.fee.minutes || undefined,
        }
      : {}),
    weeklySchedules: toWeeklyScheduleChanges(draft.schedules),
    progress: draft.fee.progress,
    ...getLessonFeeSubmission(draft.fee, referenceMonth),
  };
}

/** 폼의 요일별 시간을 저장 값으로 바꾼다. 요일은 월~일 순서로 정렬하고 이름으로 보낸다. */
export function toWeeklyScheduleChanges(schedules: WeeklyScheduleDraft[]) {
  return sortWeeklySchedules(schedules).map((schedule) => ({
    weekdayLabel: toWeekdayLabel(schedule.weekday),
    startTime: schedule.startTime || undefined,
    endTime: schedule.endTime || undefined,
  }));
}

/**
 * 수정 폼의 담당 선생님 후보. 악기 파트와 같은 선생님을 보여 주고(없으면 전체),
 * 이미 담당 중인 선생님이 휴직·퇴사로 목록에 없어도 선택지로 남겨 조용히 바뀌지 않게 한다.
 */
export function getEditTeacherChoices(
  instrument: Pick<StudentListInstrument, "instrumentName" | "teacherId" | "teacherName">,
  teachers: TeacherListRow[],
) {
  const partTeachers = getTeacherCandidates(instrument.instrumentName, teachers);
  const isFallback = partTeachers.length === 0 && teachers.length > 0;
  const options = isFallback ? [...teachers] : [...partTeachers];
  const currentTeacherId = instrument.teacherId ?? undefined;

  if (currentTeacherId && !options.some((teacher) => teacher.teacherId === currentTeacherId)) {
    const currentTeacher = teachers.find((teacher) => teacher.teacherId === currentTeacherId);

    options.push(
      currentTeacher ??
        ({
          teacherId: currentTeacherId,
          name: instrument.teacherName || "기존 담당 선생님",
        } as TeacherListRow),
    );
  }

  return { options, isFallback };
}

/** 저장된 요일별 시간을 폼 상태로 바꾼다. 요일별 행이 없는 이전 데이터는 대표 시간을 모든 요일에 쓴다. */
function toInitialSchedules(
  student: StudentListRow,
  instrument: StudentListInstrument,
): WeeklyScheduleDraft[] {
  const storedSchedules = instrument.weeklySchedules ?? [];

  if (storedSchedules.length > 0) {
    return storedSchedules.map((schedule) => ({
      weekday: toWeekdayValue(schedule.weekdayLabel || schedule.weekday),
      startTime: schedule.startTime || undefined,
      endTime: schedule.endTime || undefined,
    }));
  }

  const labels = instrument.weekdayLabels?.length ? instrument.weekdayLabels : student.weekdayLabels;

  return labels.map((label) => ({
    weekday: toWeekdayValue(label),
    startTime: instrument.startTime || undefined,
    endTime: instrument.endTime || undefined,
  }));
}

function sortWeeklySchedules(schedules: WeeklyScheduleDraft[]) {
  const order = (weekday: string) => weekdayOptions.findIndex((option) => option.value === weekday);

  return [...schedules].sort((left, right) => order(left.weekday) - order(right.weekday));
}

function formatLessonTypeLabel(lessonType: string) {
  return STUDENT_LESSON_TYPE_LABELS[lessonType === "private" ? "private" : "academy"];
}

function toInstrumentId(value: string) {
  return value.trim().toLocaleLowerCase("en-US").replace(/\s+/g, "-");
}
