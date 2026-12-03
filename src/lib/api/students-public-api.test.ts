import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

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

const SRC_DIR = path.resolve(__dirname, "../..");

function listSourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const fullPath = path.join(dir, entry.name);

    if (entry.isDirectory()) return listSourceFiles(fullPath);

    return /\.tsx?$/.test(entry.name) ? [fullPath] : [];
  });
}

/** `@/…`와 상대 경로만 실제 파일 경로로 푼다. 패키지 import는 빈 문자열. */
function resolveSourceImport(importer: string, specifier: string) {
  if (specifier.startsWith("@/")) return path.join(SRC_DIR, specifier.slice(2));
  if (specifier.startsWith(".")) return path.resolve(path.dirname(importer), specifier);

  return "";
}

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

  it("원생 API 바깥 코드는 내부 파일(`lib/api/students/…`)을 직접 가져오지 않는다", () => {
    const internalDir = path.join(SRC_DIR, "lib/api/students") + path.sep;
    const publicEntry = path.join(SRC_DIR, "lib/api/students.ts");

    const importsInternalFile = (file: string) =>
      [...readFileSync(file, "utf8").matchAll(/from\s+["']([^"']+)["']/g)].some(([, specifier]) =>
        resolveSourceImport(file, specifier).startsWith(internalDir),
      );

    const offenders = listSourceFiles(SRC_DIR)
      .filter((file) => file !== publicEntry && !file.startsWith(internalDir))
      .filter(importsInternalFile)
      .map((file) => path.relative(SRC_DIR, file));

    expect(offenders).toEqual([]);
  });
});
