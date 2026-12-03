import {
  STUDENT_WEEKDAY_LABELS,
  type StudentInstrumentWeeklySchedule,
  type StudentListRow,
} from "@/domain/student-list";
import { STUDENT_DISCOUNTS, type StudentDiscountKind } from "@/domain/lesson-pricing";

// Supabase가 돌려주는 원생 행 모양과, 그 행을 화면용 `StudentListRow`로 바꾸는 매핑.

export type SupabaseQueryResult<TData> = {
  data: TData | null;
  error: Error | null;
};

export type StudentInstrumentSupabaseRow = {
  id?: string | null;
  teacher_id?: string | null;
  instrument_id?: string | null;
  instrument_name: string | null;
  lesson_type?: string | null;
  sessions_per_month?: number | null;
  lesson_duration_minutes?: number | null;
  schedule_effective_from?: string | null;
  weekdays: string[] | null;
  start_time?: string | null;
  end_time?: string | null;
  progress?: string | null;
  lesson_fee?: number | null;
  discount_total?: number | null;
  discount_label?: string | null;
  discount_kinds?: string[] | null;
  referral_discount_month?: string | null;
  referral_discount_amount?: number | null;
  final_monthly_fee?: number | null;
  active?: boolean | null;
  student_instrument_weekly_schedules?:
    | StudentInstrumentWeeklyScheduleSupabaseRow[]
    | null;
  teachers: {
    name: string | null;
  } | null;
};

export type StudentInstrumentWeeklyScheduleSupabaseRow = {
  id?: string | null;
  weekday: string | null;
  start_time?: string | null;
  end_time?: string | null;
};

export type StudentContactSupabaseRow = {
  id?: string | null;
  created_at?: string | null;
  relationship: string | null;
  phone: string | null;
  phone_last4?: string | null;
};

export type StudentRegistrationTeacherOptionRow = {
  id: string;
  academy_id: string;
  name: string;
  part: string;
};

export type StudentSupabaseRow = {
  id: string;
  academy_id: string;
  name: string;
  age?: number | null;
  birth_year?: number | null;
  age_as_of_year?: number | null;
  grade?: string | null;
  grade_as_of_year?: number | null;
  school?: string | null;
  occupation?: string | null;
  attendance_code?: string | null;
  registered_on?: string;
  status?: string;
  suspended_at?: string | null;
  withdrawn_at?: string | null;
  retention_until?: string | null;
  archived_at?: string | null;
  student_contacts?: StudentContactSupabaseRow[] | null;
  student_instruments: StudentInstrumentSupabaseRow[] | null;
};

const WEEKDAY_LABEL_ORDER: readonly string[] = STUDENT_WEEKDAY_LABELS;

function weekdayOrder(label: string) {
  const index = WEEKDAY_LABEL_ORDER.indexOf(label);

  return index === -1 ? WEEKDAY_LABEL_ORDER.length : index;
}

function sortWeekdayLabels(labels: string[]) {
  return [...labels].sort((left, right) => weekdayOrder(left) - weekdayOrder(right));
}

export function toKoreanWeekdayLabel(value: string) {
  const labels: Record<string, string> = {
    monday: "월",
    tuesday: "화",
    wednesday: "수",
    thursday: "목",
    friday: "금",
    saturday: "토",
    sunday: "일",
  };

  return labels[value] ?? value;
}

export function toStudentListRow(row: StudentSupabaseRow): StudentListRow {
  // 종료(비활성)한 수강은 목록·상세에 보이지 않는다. active가 비어 있는 이전 행은 수강 중으로 본다.
  const instruments = (row.student_instruments ?? []).filter((instrument) => instrument.active !== false);
  const mappedInstruments = instruments.map((instrument) =>
    toStudentListInstrument(instrument),
  );

  return {
    academyId: row.academy_id,
    studentId: row.id,
    name: row.name,
    age: row.age ?? undefined,
    birthYear: row.birth_year ?? undefined,
    ageAsOfYear: row.age_as_of_year ?? undefined,
    grade: row.grade ?? undefined,
    gradeAsOfYear: row.grade_as_of_year ?? undefined,
    school: row.school ?? undefined,
    occupation: row.occupation ?? undefined,
    attendanceCode: row.attendance_code ?? undefined,
    registeredOn: row.registered_on,
    status: row.status,
    suspendedAt: row.suspended_at ?? undefined,
    withdrawnAt: row.withdrawn_at ?? undefined,
    retentionUntil: row.retention_until ?? undefined,
    archivedAt: row.archived_at ?? undefined,
    contacts: [...(row.student_contacts ?? [])]
      .sort((left, right) =>
        (left.created_at ?? "").localeCompare(right.created_at ?? "") ||
        (left.id ?? "").localeCompare(right.id ?? ""),
      )
      .map((contact) => ({
      contactId: contact.id ?? "",
      relationship: contact.relationship ?? "",
      phone: contact.phone ?? "",
      phoneLast4: contact.phone_last4 ?? undefined,
    })),
    teacherNames: uniqueNonEmpty(
      instruments.map((instrument) => instrument.teachers?.name),
    ),
    instrumentNames: uniqueNonEmpty(
      instruments.map((instrument) => instrument.instrument_name),
    ),
    weekdayLabels: sortWeekdayLabels(
      uniqueNonEmpty(mappedInstruments.flatMap((instrument) => instrument.weekdayLabels)),
    ),
    instruments: mappedInstruments,
  };
}

function toStudentListInstrument(instrument: StudentInstrumentSupabaseRow) {
  const weeklySchedules = normalizeWeeklySchedulesForRow(instrument);

  const lessonDurationMinutes: number | undefined =
    Number.isInteger(instrument.lesson_duration_minutes) &&
      (instrument.lesson_duration_minutes ?? 0) >= 5 && (instrument.lesson_duration_minutes ?? 0) <= 240
      ? instrument.lesson_duration_minutes ?? undefined
      : undefined;

  return {
    studentInstrumentId: instrument.id ?? "",
    teacherId: instrument.teacher_id ?? null,
    teacherName: instrument.teachers?.name ?? "",
    instrumentId: instrument.instrument_id ?? "",
    instrumentName: instrument.instrument_name ?? "",
    lessonType: instrument.lesson_type ?? "academy",
    sessionsPerMonth: instrument.sessions_per_month ?? undefined,
    lessonDurationMinutes,
    scheduleEffectiveFrom: instrument.schedule_effective_from ?? undefined,
    weekdayLabels: uniqueNonEmpty(
      weeklySchedules.map((schedule) => schedule.weekdayLabel),
    ),
    startTime: weeklySchedules[0]?.startTime ?? normalizeTimeForInput(instrument.start_time),
    endTime: weeklySchedules[0]?.endTime ?? normalizeTimeForInput(instrument.end_time),
    progress: instrument.progress ?? "",
    lessonFee: instrument.lesson_fee ?? 0,
    discountTotal: instrument.discount_total ?? 0,
    discountLabel: instrument.discount_label ?? undefined,
    discountKinds: toKnownDiscountKinds(instrument.discount_kinds),
    referralDiscountMonth: instrument.referral_discount_month?.slice(0, 7),
    referralDiscountAmount: instrument.referral_discount_amount ?? 0,
    finalMonthlyFee: instrument.final_monthly_fee ?? 0,
    active: instrument.active ?? true,
    weeklySchedules,
  };
}

function normalizeWeeklySchedulesForRow(
  instrument: StudentInstrumentSupabaseRow,
): StudentInstrumentWeeklySchedule[] {
  const scheduleRows = instrument.student_instrument_weekly_schedules ?? [];
  const schedules: StudentInstrumentWeeklySchedule[] =
    scheduleRows.length > 0
      ? scheduleRows.map((schedule) => ({
          scheduleId: schedule.id ?? undefined,
          weekday: toWeekdayValue(schedule.weekday ?? ""),
          weekdayLabel: toKoreanWeekdayLabel(schedule.weekday ?? ""),
          startTime: normalizeTimeForInput(schedule.start_time),
          endTime: normalizeTimeForInput(schedule.end_time),
        }))
      : (instrument.weekdays ?? []).map((weekday) => ({
          weekday: toWeekdayValue(weekday),
          weekdayLabel: toKoreanWeekdayLabel(weekday),
          startTime: normalizeTimeForInput(instrument.start_time),
          endTime: normalizeTimeForInput(instrument.end_time),
        }));

  return [...schedules].sort(
    (left, right) =>
      weekdayOrder(left.weekdayLabel) - weekdayOrder(right.weekdayLabel),
  );
}

const KNOWN_DISCOUNT_KINDS: readonly string[] = STUDENT_DISCOUNTS.map((discount) => discount.kind);

function toKnownDiscountKinds(kinds: string[] | null | undefined): StudentDiscountKind[] {
  return (kinds ?? []).filter((kind): kind is StudentDiscountKind =>
    KNOWN_DISCOUNT_KINDS.includes(kind),
  );
}

function normalizeTimeForInput(value: string | null | undefined) {
  return value?.slice(0, 5) ?? "";
}

export function uniqueNonEmpty(values: Array<string | null | undefined>) {
  return [
    ...new Set(
      values.flatMap((value) => {
        const trimmedValue = value?.trim();

        return trimmedValue ? [trimmedValue] : [];
      }),
    ),
  ];
}

function toWeekdayValue(value: string) {
  const weekdays: Record<string, string> = {
    월: "monday",
    화: "tuesday",
    수: "wednesday",
    목: "thursday",
    금: "friday",
    토: "saturday",
    일: "sunday",
    monday: "monday",
    tuesday: "tuesday",
    wednesday: "wednesday",
    thursday: "thursday",
    friday: "friday",
    saturday: "saturday",
    sunday: "sunday",
  };

  return weekdays[value] ?? value;
}
