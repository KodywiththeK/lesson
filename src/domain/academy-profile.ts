/** 0=일 ... 6=토. `Date#getUTCDay`와 같은 번호다. */
export const WEEKDAY_LABELS = ["일", "월", "화", "수", "목", "금", "토"] as const;

/** 운영 요일 설정이 없는 학원의 기본값(월~금). DB 기본값과 같다. */
export const DEFAULT_OPERATING_WEEKDAYS: readonly number[] = [1, 2, 3, 4, 5];

/** 학원을 처음 만들 때와 같은 길이 제한이다. */
export const ACADEMY_NAME_MAX_LENGTH = 100;

/** 설정의 '학원 정보'. 학원 멤버 누구나 읽고, 원장·데스크가 고친다. */
export type AcademyProfile = {
  name: string;
  /** 일요일부터 순서대로, 중복 없이 하루 이상 */
  operatingWeekdays: number[];
};

export type AcademyProfileValidation =
  | { ok: true; profile: AcademyProfile }
  | { ok: false; reason: string };

/** 저장 전 검사. 서버 RPC(`set_academy_profile`)와 같은 규칙과 문구다. */
export function validateAcademyProfileInput(input: {
  name: string;
  operatingWeekdays: readonly number[];
}): AcademyProfileValidation {
  const name = input.name.trim();
  const nameError = getAcademyNameError(name);

  if (nameError) {
    return { ok: false, reason: nameError };
  }

  if (input.operatingWeekdays.length === 0) {
    return { ok: false, reason: "운영 요일을 하루 이상 골라 주세요." };
  }

  if (!input.operatingWeekdays.every(isWeekday)) {
    return { ok: false, reason: "운영 요일은 일요일부터 토요일 사이로 골라 주세요." };
  }

  const operatingWeekdays = [...new Set(input.operatingWeekdays)].sort((left, right) => left - right);

  return { ok: true, profile: { name, operatingWeekdays } };
}

/** 학원 이름 칸만의 검사. 화면이 이름 칸에 오류 표시를 붙일 때도 쓴다. */
export function getAcademyNameError(name: string): string | null {
  const trimmed = name.trim();

  if (!trimmed) return "학원 이름을 입력해 주세요.";
  if (trimmed.length > ACADEMY_NAME_MAX_LENGTH) return `학원 이름은 ${ACADEMY_NAME_MAX_LENGTH}자까지 쓸 수 있습니다.`;

  return null;
}

function isWeekday(value: number) {
  return Number.isInteger(value) && value >= 0 && value < WEEKDAY_LABELS.length;
}
