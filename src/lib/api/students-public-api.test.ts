// 내부 파일(`lib/api/students/…`) 직접 import 금지는 eslint.config.mjs의 `no-restricted-imports`가 지킨다.
import { describe, expect, expectTypeOf, it } from "vitest";

import * as studentsApi from "./students";
import type {
  FetchStudentListOptions,
  RegisterStudentEnrollmentInput,
  RegisterStudentEnrollmentInstrumentInput,
  RegisterStudentWeeklyScheduleInput,
  StudentBasicInfoInput,
  StudentContactSupabaseRow,
  StudentInstrumentSupabaseRow,
  StudentInstrumentWeeklyScheduleSupabaseRow,
  StudentListSupabaseClient,
  StudentRegistrationSupabaseClient,
  StudentRegistrationTeacherOptionRow,
  StudentSupabaseRow,
  StudentUpdateSupabaseClient,
} from "./students";

describe("원생 API 공개 경계", () => {
  it("화면이 쓰는 `@/lib/api/students` 진입점은 같은 함수 이름을 그대로 내보낸다", () => {
    expect(Object.keys(studentsApi).sort()).toEqual([
      "createStudentListQueryKey",
      "createStudentListQueryOptions",
      "createStudentOptionsQueryOptions",
      "createStudentStatusManagementQueryOptions",
      "fetchStudentList",
      "fetchStudentOptions",
      "fetchStudentStatusManagementList",
      "registerStudentEnrollment",
      "updateStudentEnrollments",
      "updateStudentStatus",
    ]);
  });

  it("행 타입·클라이언트 타입·입력 타입도 같은 진입점에서 가져온다", () => {
    expectTypeOf<StudentSupabaseRow["student_instruments"]>().toEqualTypeOf<
      StudentInstrumentSupabaseRow[] | null
    >();
    expectTypeOf<StudentInstrumentSupabaseRow["student_instrument_weekly_schedules"]>().toEqualTypeOf<
      StudentInstrumentWeeklyScheduleSupabaseRow[] | null | undefined
    >();
    expectTypeOf<StudentSupabaseRow["student_contacts"]>().toEqualTypeOf<
      StudentContactSupabaseRow[] | null | undefined
    >();
    expectTypeOf<StudentRegistrationTeacherOptionRow>().toHaveProperty("part");
    expectTypeOf<FetchStudentListOptions>().toHaveProperty("academyId");
    expectTypeOf<RegisterStudentEnrollmentInput["instruments"]>().toEqualTypeOf<
      RegisterStudentEnrollmentInstrumentInput[]
    >();
    expectTypeOf<RegisterStudentEnrollmentInstrumentInput["weeklySchedules"]>().toEqualTypeOf<
      RegisterStudentWeeklyScheduleInput[]
    >();
    expectTypeOf<StudentBasicInfoInput>().toHaveProperty("contactPhone");
    expectTypeOf<StudentListSupabaseClient>().toHaveProperty("from");
    expectTypeOf<StudentRegistrationSupabaseClient>().toHaveProperty("rpc");
    expectTypeOf<StudentUpdateSupabaseClient>().toHaveProperty("rpc");
  });
});
