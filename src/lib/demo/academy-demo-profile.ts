import { validateAcademyProfileInput, type AcademyProfile } from "@/domain/academy-profile";

import type { DemoAcademyState } from "./academy-demo-state";

export function readDemoAcademyProfile(state: DemoAcademyState): AcademyProfile {
  return { name: state.academyName, operatingWeekdays: [...state.operatingWeekdays] };
}

/** 학원 정보 저장. 서버 RPC(`set_academy_profile`)와 같은 검사를 한다. */
export function saveDemoAcademyProfile(
  state: DemoAcademyState,
  input: AcademyProfile,
): { state: DemoAcademyState; profile: AcademyProfile } {
  const validation = validateAcademyProfileInput(input);
  if (!validation.ok) throw new Error(validation.reason);
  const { profile } = validation;

  return {
    state: { ...state, academyName: profile.name, operatingWeekdays: profile.operatingWeekdays },
    profile,
  };
}
