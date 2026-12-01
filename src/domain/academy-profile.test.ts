import { describe, expect, it } from "vitest";

import {
  ACADEMY_NAME_MAX_LENGTH,
  DEFAULT_OPERATING_WEEKDAYS,
  validateAcademyProfileInput,
} from "./academy-profile";

describe("DEFAULT_OPERATING_WEEKDAYS", () => {
  it("설정이 없는 학원은 지금처럼 월~금을 운영 요일로 본다", () => {
    expect(DEFAULT_OPERATING_WEEKDAYS).toEqual([1, 2, 3, 4, 5]);
  });
});

describe("validateAcademyProfileInput", () => {
  it("이름 앞뒤 공백을 지우고 운영 요일을 일요일부터 순서대로, 중복 없이 맞춘다", () => {
    expect(
      validateAcademyProfileInput({ name: "  예시 음악학원 ", operatingWeekdays: [6, 1, 3, 1] }),
    ).toEqual({ ok: true, profile: { name: "예시 음악학원", operatingWeekdays: [1, 3, 6] } });
  });

  it("이름이 비어 있으면 저장하지 않는다", () => {
    expect(validateAcademyProfileInput({ name: "   ", operatingWeekdays: [1] })).toEqual({
      ok: false,
      reason: "학원 이름을 입력해 주세요.",
    });
  });

  it("이름이 너무 길면 저장하지 않는다", () => {
    expect(
      validateAcademyProfileInput({ name: "가".repeat(ACADEMY_NAME_MAX_LENGTH + 1), operatingWeekdays: [1] }),
    ).toEqual({ ok: false, reason: `학원 이름은 ${ACADEMY_NAME_MAX_LENGTH}자까지 쓸 수 있습니다.` });
    expect(
      validateAcademyProfileInput({ name: "가".repeat(ACADEMY_NAME_MAX_LENGTH), operatingWeekdays: [1] }).ok,
    ).toBe(true);
  });

  it("운영 요일을 하나도 고르지 않으면 저장하지 않는다", () => {
    expect(validateAcademyProfileInput({ name: "예시 음악학원", operatingWeekdays: [] })).toEqual({
      ok: false,
      reason: "운영 요일을 하루 이상 골라 주세요.",
    });
  });

  it("일(0)~토(6) 밖의 값은 거부한다", () => {
    for (const weekday of [-1, 7, 1.5]) {
      expect(validateAcademyProfileInput({ name: "예시 음악학원", operatingWeekdays: [weekday] })).toEqual({
        ok: false,
        reason: "운영 요일은 일요일부터 토요일 사이로 골라 주세요.",
      });
    }
  });
});
