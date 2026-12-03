// 원생 API 공개 진입점. 화면은 `@/lib/api/students`만 가져오고 `students/` 안 파일을 직접 가져오지 않는다
// (`eslint.config.mjs`의 `no-restricted-imports`가 지킨다). 파일마다 맨 위 한 줄이 맡은 일을 적는다.

export type { StudentBasicInfoInput } from "@/domain/student-enrollment-edit";

export type {
  StudentContactSupabaseRow,
  StudentInstrumentSupabaseRow,
  StudentInstrumentWeeklyScheduleSupabaseRow,
  StudentRegistrationTeacherOptionRow,
  StudentSupabaseRow,
} from "./students/rows";

export {
  createStudentListQueryKey,
  createStudentListQueryOptions,
  createStudentOptionsQueryOptions,
  createStudentStatusManagementQueryOptions,
  fetchStudentList,
  fetchStudentOptions,
  fetchStudentStatusManagementList,
  type FetchStudentListOptions,
  type StudentListSupabaseClient,
} from "./students/list-queries";

export {
  registerStudentEnrollment,
  type RegisterStudentEnrollmentInput,
  type RegisterStudentEnrollmentInstrumentInput,
  type RegisterStudentWeeklyScheduleInput,
  type StudentRegistrationSupabaseClient,
} from "./students/registration";

export {
  updateStudentEnrollments,
  updateStudentStatus,
  type StudentUpdateSupabaseClient,
} from "./students/updates";
