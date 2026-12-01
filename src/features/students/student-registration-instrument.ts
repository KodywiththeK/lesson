import {
  createLessonFeeDraft,
  getLessonFeeSubmission,
  isReferralMonthMissing,
  type LessonFeeDraft,
} from "@/domain/lesson-fee-draft";
import type { InstrumentLessonType } from "@/domain/academy-instruments";
import { getLessonScheduleValidationError } from "@/domain/student-registration";
import type { TeacherListRow } from "@/domain/teacher-list";

import { getDefaultTeacherId } from "./student-form-options";

export type StudentLessonType = InstrumentLessonType;

/** 악기 표의 악기 하나 중 원생 폼이 쓰는 칸. 수업 형태는 `getInstrumentLessonTypes`로 표에서 따로 읽는다. */
export type InstrumentOption = { id: string; name: string };

/** 원생 등록과 수정 화면의 악기 추가가 함께 쓰는, 악기 하나의 입력 상태. */
export type StudentRegistrationInstrumentDraft = {
  instrumentId: string;
  instrumentName: string;
  teacherId: string;
  lessonType: StudentLessonType;
  weeklySchedules: Array<{
    weekday: string;
    startTime?: string;
    endTime?: string;
  }>;
  fee: LessonFeeDraft;
};

export const STUDENT_LESSON_TYPE_LABELS: Record<StudentLessonType, string> = {
  academy: "학원레슨",
  private: "개인레슨",
};

/** 수업 형태는 악기 표(`getInstrumentLessonTypes`)에서 고른 것 중 하나를 넘긴다. 보통 첫 번째다. */
export function createRegistrationInstrumentDraft(
  instrument: InstrumentOption,
  teachers: TeacherListRow[],
  lessonType: StudentLessonType,
): StudentRegistrationInstrumentDraft {
  return {
    instrumentId: instrument.id,
    instrumentName: instrument.name,
    teacherId: getDefaultTeacherId(instrument.name, teachers),
    lessonType,
    weeklySchedules: [],
    fee: createLessonFeeDraft({ instrumentName: instrument.name, lessonType, weekdayCount: 0 }),
  };
}

/** 담당 선생님을 고르지 않았으면 악기 파트의 유일한 선생님으로 정한다. */
function getEffectiveTeacherId(draft: StudentRegistrationInstrumentDraft, teachers: TeacherListRow[]) {
  return draft.teacherId || getDefaultTeacherId(draft.instrumentName, teachers);
}

export function isRegistrationInstrumentReady(
  draft: StudentRegistrationInstrumentDraft,
  teachers: TeacherListRow[],
  referenceMonth: string,
) {
  return (
    draft.weeklySchedules.length > 0 &&
    (draft.lessonType !== "private" || draft.fee.sessionsPerMonth > 0) &&
    draft.fee.lessonFee > 0 &&
    !isReferralMonthMissing(draft.fee, referenceMonth) &&
    !getLessonScheduleValidationError({
      lessonType: draft.lessonType,
      teacherId: getEffectiveTeacherId(draft, teachers),
      sessionsPerMonth: draft.fee.sessionsPerMonth,
      lessonDurationMinutes: draft.fee.minutes || undefined,
      weeklySchedules: draft.weeklySchedules,
    })
  );
}

/** 입력 상태를 저장 값으로 바꾼다. 진도를 비우면 "신규 등록"으로 저장한다. */
export function buildRegistrationInstrument(
  draft: StudentRegistrationInstrumentDraft,
  teachers: TeacherListRow[],
  referenceMonth: string,
) {
  const teacherId = getEffectiveTeacherId(draft, teachers);
  const teacher = teachers.find((option) => option.teacherId === teacherId);

  return {
    instrumentId: draft.instrumentId,
    instrumentName: draft.instrumentName,
    teacherId,
    teacherName: teacher?.name ?? "",
    lessonType: draft.lessonType,
    ...(draft.lessonType === "private"
      ? {
          sessionsPerMonth: draft.fee.sessionsPerMonth || undefined,
          lessonDurationMinutes: draft.fee.minutes || undefined,
        }
      : {}),
    weeklySchedules: draft.weeklySchedules,
    progress: draft.fee.progress.trim() || "신규 등록",
    ...getLessonFeeSubmission(draft.fee, referenceMonth),
  };
}
