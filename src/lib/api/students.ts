// 원생 API 공개 진입점. 화면은 `@/lib/api/students`만 가져오고 `students/` 안 파일을 직접 가져오지 않는다
// (`students-public-api.test.ts`가 지킨다). 바뀌는 이유별로 나눈 파일:
// - rows: Supabase 원생 행 타입과 화면용 목록 행 변환
// - list-queries: 목록·드롭다운 후보·휴원/퇴원 목록 조회, query options·키
// - registration: 새 원생 등록 RPC
// - updates: 기본 정보·수강 변경 RPC, 재원·휴원·퇴원 상태 변경 RPC
// - rpc-values: 등록·수정 RPC가 함께 쓰는 입력값 다듬기(내부 전용)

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
