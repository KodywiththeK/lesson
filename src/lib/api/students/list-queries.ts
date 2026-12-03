import { compareKoreanNames, type ListView } from "@/domain/common-list";
import {
  buildStudentList,
  DEFAULT_STUDENT_SORT,
  type BuildStudentListOptions,
  type StudentListRow,
} from "@/domain/student-list";
import {
  buildStatusManagementList,
  type StatusManagementFetchOptions,
  type StatusManagementListItem,
} from "@/domain/status-management";

import { queryKeys } from "../query-keys";
import {
  toStudentListRow,
  type StudentSupabaseRow,
  type SupabaseQueryResult,
} from "./rows";

// 원생 목록·드롭다운 후보·휴원/퇴원 목록 조회와 그 query options·키.

type StudentListSelectBuilder =
  PromiseLike<SupabaseQueryResult<StudentSupabaseRow[]>> & {
    eq(column: string, value: string): StudentListSelectBuilder;
    is(column: string, value: null): StudentListSelectBuilder;
  };

type EntityStatusTransitionSupabaseRow = {
  entity_type: string | null;
  entity_id: string | null;
  to_status: string | null;
  reason: string | null;
  changed_at: string | null;
};

type EntityStatusTransitionSelectBuilder =
  PromiseLike<SupabaseQueryResult<EntityStatusTransitionSupabaseRow[]>> & {
    eq(column: string, value: string): EntityStatusTransitionSelectBuilder;
    order(
      column: string,
      options?: { ascending?: boolean },
    ): EntityStatusTransitionSelectBuilder;
  };

type StudentListFromBuilder = {
  select(select: string): StudentListSelectBuilder;
};

type EntityStatusTransitionFromBuilder = {
  select(select: string): EntityStatusTransitionSelectBuilder;
};

export type StudentListSupabaseClient = {
  from(table: "students"): StudentListFromBuilder;
  from(table: "entity_status_transitions"): EntityStatusTransitionFromBuilder;
};

export type FetchStudentListOptions = BuildStudentListOptions;

const STUDENT_LIST_SELECT =
  "id, academy_id, name, age, birth_year, age_as_of_year, grade, grade_as_of_year, school, occupation, attendance_code, registered_on, status, suspended_at, withdrawn_at, retention_until, archived_at, student_contacts!student_contacts_academy_student_fk(id, created_at, relationship, phone, phone_last4), student_instruments!student_instruments_academy_student_fk(id, teacher_id, instrument_id, instrument_name, lesson_type, sessions_per_month, lesson_duration_minutes, schedule_effective_from, weekdays, start_time, end_time, progress, lesson_fee, discount_total, discount_label, discount_kinds, referral_discount_month, referral_discount_amount, final_monthly_fee, active, student_instrument_weekly_schedules!student_iws_academy_instrument_fk(id, weekday, start_time, end_time), teachers!student_instruments_academy_teacher_fk(name))";
const STATUS_TRANSITION_SELECT =
  "entity_type, entity_id, to_status, reason, changed_at";

async function fetchEnrolledStudentRows(
  supabase: StudentListSupabaseClient,
  academyId: string,
): Promise<StudentListRow[]> {
  const { data, error } = await supabase
    .from("students")
    .select(STUDENT_LIST_SELECT)
    .eq("academy_id", academyId)
    .eq("status", "enrolled")
    .is("archived_at", null);

  if (error) {
    throw new Error(`원생 목록을 불러오지 못했습니다: ${error.message}`);
  }

  return (data ?? []).map(toStudentListRow);
}

export async function fetchStudentList(
  supabase: StudentListSupabaseClient,
  options: FetchStudentListOptions,
): Promise<ListView<StudentListRow>> {
  return buildStudentList(await fetchEnrolledStudentRows(supabase, options.academyId), options);
}

/** 드롭다운용. 페이지로 자르지 않고 재원 원생 전체를 가나다순으로 준다. */
export async function fetchStudentOptions(
  supabase: StudentListSupabaseClient,
  academyId: string,
): Promise<StudentListRow[]> {
  const rows = await fetchEnrolledStudentRows(supabase, academyId);

  return rows.sort(
    (left, right) =>
      compareKoreanNames(left.name, right.name) || compareKoreanNames(left.studentId, right.studentId),
  );
}

export function createStudentOptionsQueryOptions(
  supabase: StudentListSupabaseClient,
  academyId: string,
) {
  return {
    queryKey: queryKeys.students.options(academyId),
    queryFn: () => fetchStudentOptions(supabase, academyId),
  };
}

type StudentStatusManagementOptions = StatusManagementFetchOptions<
  "suspended" | "withdrawn"
>;

export async function fetchStudentStatusManagementList(
  supabase: StudentListSupabaseClient,
  options: StudentStatusManagementOptions,
): Promise<ListView<StatusManagementListItem>> {
  const { data, error } = await supabase
    .from("students")
    .select(STUDENT_LIST_SELECT)
    .eq("academy_id", options.academyId)
    .eq("status", options.status)
    .is("archived_at", null);

  if (error) {
    throw new Error(`휴원/퇴원 원생 목록을 불러오지 못했습니다: ${error.message}`);
  }

  const statusReasons = await fetchLatestStatusReasonMap(supabase, {
    academyId: options.academyId,
    entityType: "student",
    status: options.status,
  });

  return buildStatusManagementList(
    (data ?? []).map((row) => {
      const student = toStudentListRow(row);

      return {
        academyId: student.academyId,
        entityType: "student",
        entityId: student.studentId,
        name: student.name,
        status: options.status,
        changedAt:
          options.status === "withdrawn"
            ? student.withdrawnAt
            : student.suspendedAt,
        retentionUntil: student.retentionUntil,
        archivedAt: student.archivedAt,
        primaryInfo: formatJoinedValue(student.instrumentNames),
        secondaryInfo: formatJoinedValue(student.teacherNames),
        detailSummary: formatJoinedValue(student.weekdayLabels),
        statusReason: statusReasons.get(student.studentId),
      };
    }),
    {
      ...options,
      entityType: "student",
    },
  );
}

async function fetchLatestStatusReasonMap(
  supabase: StudentListSupabaseClient,
  options: {
    academyId: string;
    entityType: "student";
    status: "suspended" | "withdrawn";
  },
) {
  const { data, error } = await supabase
    .from("entity_status_transitions")
    .select(STATUS_TRANSITION_SELECT)
    .eq("academy_id", options.academyId)
    .eq("entity_type", options.entityType)
    .eq("to_status", options.status)
    .order("changed_at", { ascending: false });

  if (error) {
    throw new Error(`원생 상태 변경 메모를 불러오지 못했습니다: ${error.message}`);
  }

  return buildLatestReasonMap(data ?? []);
}

export function createStudentListQueryOptions(
  supabase: StudentListSupabaseClient,
  options: FetchStudentListOptions,
) {
  return {
    queryKey: createStudentListQueryKey(options),
    queryFn: () => fetchStudentList(supabase, options),
  };
}

/** 학원·검색·필터·페이지에 정렬 기준을 이어 붙인다. `queryKeys.students.list`에 정렬 항목이 없어 뒤에 덧붙인다. */
export function createStudentListQueryKey(options: FetchStudentListOptions) {
  const sort = options.sort ?? DEFAULT_STUDENT_SORT;

  return [
    ...queryKeys.students.list(options.academyId, {
      q: options.search,
      teacherName: options.filters?.teacherName,
      instrumentName: options.filters?.instrumentName,
      weekdayLabel: options.filters?.weekdayLabel,
      page: String(options.page ?? 1),
      pageSize: String(options.pageSize ?? ""),
    }),
    "sort",
    sort.key,
    sort.direction,
  ] as const;
}

export function createStudentStatusManagementQueryOptions(
  supabase: StudentListSupabaseClient,
  options: StudentStatusManagementOptions,
) {
  return {
    queryKey: queryKeys.statusManagement.list(options.academyId, {
      entityType: "student",
      status: options.status,
      q: options.search,
      page: String(options.page ?? 1),
      pageSize: String(options.pageSize ?? ""),
    }),
    queryFn: () => fetchStudentStatusManagementList(supabase, options),
  };
}

function buildLatestReasonMap(rows: EntityStatusTransitionSupabaseRow[]) {
  const reasons = new Map<string, string | undefined>();

  for (const row of rows) {
    const entityId = row.entity_id;
    const reason = row.reason?.trim();

    if (!entityId || reasons.has(entityId)) {
      continue;
    }

    reasons.set(entityId, reason || undefined);
  }

  return reasons;
}

function formatJoinedValue(values: string[]) {
  return values.length > 0 ? values.join(", ") : "-";
}
