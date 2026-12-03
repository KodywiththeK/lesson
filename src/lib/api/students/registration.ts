import type { StudentListRow } from "@/domain/student-list";
import type { StudentDiscountKind } from "@/domain/lesson-pricing";
import {
  getLessonScheduleValidationError,
  type StudentInstrumentDiscountSelection,
} from "@/domain/student-registration";

import {
  toKoreanWeekdayLabel,
  uniqueNonEmpty,
  type SupabaseQueryResult,
} from "./rows";
import {
  getCurrentFinanceYear,
  normalizeOptionalText,
  normalizeOptionalTime,
  resolveBirthYear,
  toDiscountPayload,
} from "./rpc-values";

// 새 원생 등록: 입력 검증 → `register_student_with_contacts` RPC → 화면에 바로 넣을 목록 행.

export type RegisterStudentEnrollmentInput = {
  academyId: string;
  name: string;
  registeredAt: string;
  age?: number;
  birthYear?: number;
  grade?: string;
  school?: string;
  occupation?: string;
  contact: {
    relationship: string;
    phone: string;
  };
  secondaryContact?: { relationship: string; phone: string };
  instruments: RegisterStudentEnrollmentInstrumentInput[];
};

export type RegisterStudentEnrollmentInstrumentInput = StudentInstrumentDiscountSelection & {
  teacherId?: string | null;
  teacherName?: string;
  lessonType: "academy" | "private";
  sessionsPerMonth?: number;
  lessonDurationMinutes?: number;
  instrumentId: string;
  instrumentName: string;
  weeklySchedules: RegisterStudentWeeklyScheduleInput[];
  progress: string;
  lessonFee: number;
  discountTotal: number;
  discountLabel?: string;
  finalMonthlyFee: number;
};

export type RegisterStudentWeeklyScheduleInput = {
  weekday: string;
  startTime?: string;
  endTime?: string;
};

export type StudentRegistrationSupabaseClient = {
  rpc(
    functionName: "register_student_with_contacts",
    payload: RegisterStudentEnrollmentRpcPayload,
  ): PromiseLike<SupabaseQueryResult<string>>;
};

type RegisterStudentEnrollmentRpcPayload = {
  p_academy_id: string;
  p_name: string;
  p_registered_on: string;
  p_age: number | null;
  p_birth_year: number | null;
  p_grade: string | null;
  p_school: string | null;
  p_occupation: string | null;
  p_contact_relationship: string;
  p_contact_phone: string;
  p_secondary_contact: { relationship: string; phone: string } | null;
  p_enrollments: Array<{
    instrument_id: string;
    instrument_name: string;
    teacher_id: string | null;
    lesson_type: string;
    sessions_per_month: number | null;
    lesson_duration_minutes: number | null;
    progress: string;
    lesson_fee: number;
    discount_total: number;
    discount_label: string | null;
    discount_kinds: StudentDiscountKind[];
    referral_discount_month: string | null;
    referral_discount_amount: number;
    final_monthly_fee: number;
    weekly_schedules: Array<{
      weekday: string;
      start_time: string | null;
      end_time: string | null;
    }>;
  }>;
};

export async function registerStudentEnrollment(
  supabase: StudentRegistrationSupabaseClient,
  input: RegisterStudentEnrollmentInput,
): Promise<StudentListRow> {
  const trimmedName = input.name.trim();
  const birthYear = resolveBirthYear(input.age, input.birthYear);

  if (!trimmedName) {
    throw new Error("원생명은 필수입니다.");
  }

  if (input.instruments.length === 0) {
    throw new Error("하나 이상의 수강 악기가 필요합니다.");
  }

  for (const instrument of input.instruments) {
    const scheduleError = getLessonScheduleValidationError(instrument);
    if (scheduleError) throw new Error(scheduleError);
  }

  const { data: studentId, error } = await supabase.rpc(
    "register_student_with_contacts",
    {
      p_academy_id: input.academyId,
      p_name: trimmedName,
      p_registered_on: input.registeredAt,
      p_age: input.age ?? null,
      p_birth_year: birthYear ?? null,
      p_grade: normalizeOptionalText(input.grade),
      p_school: normalizeOptionalText(input.school),
      p_occupation: normalizeOptionalText(input.occupation),
      p_contact_relationship: input.contact.relationship.trim() || "본인",
      p_contact_phone: input.contact.phone.trim(),
      p_secondary_contact: input.secondaryContact ?? null,
      p_enrollments: input.instruments.map((instrument) => ({
        instrument_id: instrument.instrumentId,
        instrument_name: instrument.instrumentName,
        teacher_id: instrument.teacherId || null,
        lesson_type: instrument.lessonType,
        sessions_per_month: instrument.lessonType === "private" ? (instrument.sessionsPerMonth ?? null) : null,
        lesson_duration_minutes: instrument.lessonType === "private" ? (instrument.lessonDurationMinutes ?? null) : null,
        progress: instrument.progress,
        lesson_fee: instrument.lessonFee,
        discount_total: instrument.discountTotal,
        discount_label: normalizeOptionalText(instrument.discountLabel),
        ...toDiscountPayload(instrument),
        final_monthly_fee: instrument.finalMonthlyFee,
        weekly_schedules: instrument.weeklySchedules.map((schedule) => ({
          weekday: toKoreanWeekdayLabel(schedule.weekday),
          start_time: normalizeOptionalTime(schedule.startTime),
          end_time: normalizeOptionalTime(schedule.endTime),
        })),
      })),
    },
  );

  if (error) {
    throw new Error(`원생을 등록하지 못했습니다: ${error.message}`);
  }

  if (!studentId) {
    throw new Error("원생을 등록했지만 반환된 데이터가 없습니다.");
  }

  const instruments = input.instruments.map((instrument) => {
    const discount = toDiscountPayload(instrument);

    return {
      studentInstrumentId: "",
      teacherId: instrument.teacherId ?? null,
      teacherName: instrument.teacherName ?? "",
      instrumentId: instrument.instrumentId,
      instrumentName: instrument.instrumentName,
      lessonType: instrument.lessonType,
      sessionsPerMonth: instrument.sessionsPerMonth,
      lessonDurationMinutes: instrument.lessonDurationMinutes,
      weekdayLabels: uniqueNonEmpty(
        instrument.weeklySchedules.map((schedule) =>
          toKoreanWeekdayLabel(schedule.weekday),
        ),
      ),
      startTime: instrument.weeklySchedules[0]?.startTime ?? "",
      endTime: instrument.weeklySchedules[0]?.endTime ?? "",
      progress: instrument.progress,
      lessonFee: instrument.lessonFee,
      discountTotal: instrument.discountTotal,
      discountLabel: instrument.discountLabel,
      discountKinds: discount.discount_kinds,
      referralDiscountMonth: discount.referral_discount_month?.slice(0, 7),
      referralDiscountAmount: discount.referral_discount_amount,
      finalMonthlyFee: instrument.finalMonthlyFee,
      active: true,
      weeklySchedules: instrument.weeklySchedules.map((schedule) => ({
        weekday: schedule.weekday,
        weekdayLabel: toKoreanWeekdayLabel(schedule.weekday),
        startTime: schedule.startTime ?? "",
        endTime: schedule.endTime ?? "",
      })),

    };
  });

  return {
    academyId: input.academyId,
    studentId,
    name: trimmedName,
    age: input.age,
    birthYear,
    ageAsOfYear: input.age === undefined ? undefined : getCurrentFinanceYear(),
    grade: input.grade,
    gradeAsOfYear: input.grade ? getCurrentFinanceYear() : undefined,
    school: input.school,
    occupation: input.occupation,
    registeredOn: input.registeredAt,
    status: "enrolled",
    contacts: [
      {
        contactId: "",
        relationship: input.contact.relationship,
        phone: input.contact.phone,
        phoneLast4: getPhoneLast4(input.contact.phone),
      },
    ],
    teacherNames: uniqueNonEmpty(input.instruments.map((item) => item.teacherName)),
    instrumentNames: uniqueNonEmpty(input.instruments.map((item) => item.instrumentName)),
    weekdayLabels: uniqueNonEmpty(
      instruments.flatMap((instrument) => instrument.weekdayLabels),
    ),
    instruments,
  };
}

function getPhoneLast4(phone: string) {
  return phone.replace(/\D/g, "").slice(-4) || undefined;
}
