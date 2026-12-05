import { getFinanceToday } from "@/domain/finance-date";
import {
  getStudentEnrollmentValidationError,
  type StudentBasicInfoInput,
  type StudentEnrollmentChange,
  type StudentEnrollmentFields,
  type StudentEnrollmentSaveResult,
  type UpdateStudentEnrollmentsInput,
} from "@/domain/student-enrollment-edit";
import type { StudentDiscountKind } from "@/domain/lesson-pricing";

import type { SupabaseQueryResult } from "./rows";
import {
  normalizeOptionalText,
  resolveBirthYear,
  toDiscountPayload,
} from "./rpc-values";

// 등록된 원생 바꾸기: 기본 정보·수강 변경(`update_student_with_contacts`)과 재원·휴원·퇴원 상태 변경(`update_student_status`).

export type StudentUpdateSupabaseClient = {
  rpc(
    functionName: "update_student_with_contacts",
    payload: UpdateStudentEnrollmentsRpcPayload,
  ): PromiseLike<SupabaseQueryResult<UpdateStudentEnrollmentsRpcResult>>;
  rpc(
    functionName: "update_student_status",
    payload: {
      p_academy_id: string;
      p_student_id: string;
      p_status: "enrolled" | "suspended" | "withdrawn";
      p_changed_at: string;
      p_reason?: string | null;
    },
  ): PromiseLike<SupabaseQueryResult<null>>;
};

type EnrollmentRpcFields = {
  teacher_id: string | null;
  instrument_id: string;
  instrument_name: string;
  lesson_type: string;
  sessions_per_month: number | null;
  lesson_duration_minutes: number | null;
  progress: string;
  lesson_fee: number;
  discount_total: number;
  final_monthly_fee: number;
  weekly_schedules: Array<{ weekday: string; start_time: string | null; end_time: string | null }>;
  discount_kinds?: StudentDiscountKind[];
  referral_discount_month?: string | null;
  referral_discount_amount?: number;
  discount_label?: string | null;
};

type EnrollmentRpcChange =
  | ({
      action: "update";
      student_instrument_id: string;
      effective_from: string;
      /** 있을 때만 이번 달 입금 전 수강료를 새 레슨비로 바꾼다. 없으면 다음 달부터(기존 동작). */
      fee_applies_from?: "this_month";
    } & EnrollmentRpcFields)
  | ({ action: "add"; started_on: string } & EnrollmentRpcFields)
  | { action: "end"; student_instrument_id: string };

type UpdateStudentEnrollmentsRpcPayload = {
  p_academy_id: string;
  p_student_id: string;
  p_name: string;
  p_basic: {
    registered_on: string;
    age: number | null;
    birth_year: number | null;
    grade: string | null;
    school: string | null;
    occupation: string | null;
    contact_relationship: string;
    contact_phone: string;
    secondary_contact_relationship?: string;
    secondary_contact_phone?: string;
  } | null;
  p_instruments: EnrollmentRpcChange[];
};

type UpdateStudentEnrollmentsRpcResult = {
  added?: Array<{ student_instrument_id: string; instrument_id?: string }>;
  ended?: Array<{ student_instrument_id: string; remaining_event_count?: number }>;
  discount_snapshot_warning?: boolean;
  fee_paid_month_kept?: boolean;
};

/**
 * 이름·기본 정보·수강 변경(수정·추가·종료)을 RPC 한 번으로 저장한다. 서버가 한 트랜잭션으로 처리하므로
 * 실패하면 아무것도 저장되지 않는다. 악기는 바꿀 수 없고, 다른 악기로 바꾸려면 종료하고 추가한다.
 */
export async function updateStudentEnrollments(
  supabase: StudentUpdateSupabaseClient,
  input: UpdateStudentEnrollmentsInput,
): Promise<StudentEnrollmentSaveResult> {
  const validationError = getStudentEnrollmentValidationError(input);

  if (validationError) {
    throw new Error(validationError);
  }

  const { data, error } = await supabase.rpc("update_student_with_contacts", {
    p_academy_id: input.academyId,
    p_student_id: input.studentId,
    p_name: input.name.trim(),
    p_basic: input.basicInfo ? toBasicInfoPayload(input.basicInfo) : null,
    p_instruments: input.changes.map(toEnrollmentRpcChange),
  });

  if (error) {
    throw new Error(`원생 정보를 수정하지 못했습니다: ${error.message}`);
  }

  return {
    addedStudentInstrumentIds: (data?.added ?? []).map((added) => added.student_instrument_id),
    ended: (data?.ended ?? []).map((ended) => ({
      studentInstrumentId: ended.student_instrument_id,
      remainingEventCount: ended.remaining_event_count ?? 0,
    })),
    ...(data?.discount_snapshot_warning ? { discountSnapshotWarning: true } : {}),
    ...(data?.fee_paid_month_kept ? { feePaidMonthKept: true } : {}),
  };
}

function toBasicInfoPayload(basicInfo: StudentBasicInfoInput) {
  const birthYear = resolveBirthYear(basicInfo.age, basicInfo.birthYear);

  return {
    registered_on: basicInfo.registeredOn,
    age: basicInfo.age ?? null,
    birth_year: birthYear ?? null,
    grade: normalizeOptionalText(basicInfo.grade),
    school: normalizeOptionalText(basicInfo.school),
    occupation: normalizeOptionalText(basicInfo.occupation),
    contact_relationship: basicInfo.contactRelationship.trim() || "본인",
    contact_phone: basicInfo.contactPhone.trim(),
    ...(basicInfo.secondaryContactRelationship !== undefined || basicInfo.secondaryContactPhone !== undefined
      ? {
          secondary_contact_relationship: basicInfo.secondaryContactRelationship?.trim() ?? "",
          secondary_contact_phone: basicInfo.secondaryContactPhone?.trim() ?? "",
        }
      : {}),
  };
}

function toEnrollmentRpcChange(change: StudentEnrollmentChange): EnrollmentRpcChange {
  if (change.action === "end") {
    return { action: "end", student_instrument_id: change.studentInstrumentId };
  }

  if (change.action === "update") {
    return {
      action: "update",
      student_instrument_id: change.studentInstrumentId,
      ...toEnrollmentRpcFields(change),
      effective_from: change.effectiveFrom ?? getFinanceToday(),
      ...(change.feeAppliesFrom === "this-month" ? { fee_applies_from: "this_month" as const } : {}),
      // 할인 종류를 고르지 않은 수정은 서버의 기존 할인 종류를 유지하도록 보내지 않는다.
      ...(change.discountKinds ? toDiscountRpcFields(change) : {}),
    };
  }

  return {
    action: "add",
    started_on: change.startedOn,
    ...toEnrollmentRpcFields(change),
    ...toDiscountRpcFields(change),
  };
}

function toEnrollmentRpcFields(fields: StudentEnrollmentFields) {
  return {
    teacher_id: fields.teacherId || null,
    instrument_id: fields.instrumentId,
    instrument_name: fields.instrumentName,
    lesson_type: fields.lessonType,
    sessions_per_month: fields.lessonType === "private" ? (fields.sessionsPerMonth ?? null) : null,
    lesson_duration_minutes: fields.lessonType === "private" ? (fields.lessonDurationMinutes ?? null) : null,
    progress: fields.progress,
    lesson_fee: fields.lessonFee,
    discount_total: fields.discountTotal,
    final_monthly_fee: fields.finalMonthlyFee,
    weekly_schedules: fields.weeklySchedules.map((schedule) => ({
      weekday: schedule.weekdayLabel,
      start_time: normalizeOptionalText(schedule.startTime),
      end_time: normalizeOptionalText(schedule.endTime),
    })),
  };
}

function toDiscountRpcFields(fields: StudentEnrollmentFields) {
  return {
    ...toDiscountPayload(fields),
    discount_label: normalizeOptionalText(fields.discountLabel),
  };
}

export async function updateStudentStatus(
  supabase: StudentUpdateSupabaseClient,
  input: {
    academyId: string;
    studentId: string;
    status: "enrolled" | "suspended" | "withdrawn";
    changedAt?: string;
    reason?: string;
  },
) {
  const { error } = await supabase.rpc("update_student_status", {
    p_academy_id: input.academyId,
    p_student_id: input.studentId,
    p_status: input.status,
    p_changed_at: input.changedAt ?? new Date().toISOString(),
    p_reason: input.reason ?? null,
  });

  if (error) {
    throw new Error(`원생 상태를 변경하지 못했습니다: ${error.message}`);
  }
}
