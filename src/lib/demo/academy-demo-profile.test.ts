import { describe, expect, it } from "vitest";

import { DEFAULT_OPERATING_WEEKDAYS } from "@/domain/academy-profile";

import { readDemoAcademyProfile, saveDemoAcademyProfile } from "./academy-demo-profile";
import { createInitialDemoAcademyState } from "./academy-demo-state";

describe("데모 학원 정보", () => {
  it("처음에는 데모 학원 이름과 기본 운영 요일(월~금)이다", () => {
    expect(readDemoAcademyProfile(createInitialDemoAcademyState())).toEqual({
      name: "더 클래식",
      operatingWeekdays: [...DEFAULT_OPERATING_WEEKDAYS],
    });
  });

  it("서버와 같은 검사를 거쳐 이름과 운영 요일을 저장한다", () => {
    const { state, profile } = saveDemoAcademyProfile(createInitialDemoAcademyState(), {
      name: " 예시 음악학원 ",
      operatingWeekdays: [6, 1],
    });

    expect(profile).toEqual({ name: "예시 음악학원", operatingWeekdays: [1, 6] });
    expect(readDemoAcademyProfile(state)).toEqual(profile);
  });

  it("규칙에 어긋나면 서버와 같은 한국어 오류를 던진다", () => {
    expect(() =>
      saveDemoAcademyProfile(createInitialDemoAcademyState(), { name: "예시 음악학원", operatingWeekdays: [] }),
    ).toThrow("운영 요일을 하루 이상 골라 주세요.");
  });
});
