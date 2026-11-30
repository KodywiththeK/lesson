import { validateAcademyProfileInput, type AcademyProfile } from "@/domain/academy-profile";

import { queryKeys } from "./query-keys";

type SupabaseQueryResult<TData> = {
  data: TData | null;
  error: Error | null;
};

type AcademyProfileRow = {
  name: string;
  operating_weekdays: number[];
};

export type AcademyProfileSupabaseClient = {
  rpc(
    functionName: "get_academy_profile",
    payload: { p_academy_id: string },
  ): PromiseLike<SupabaseQueryResult<AcademyProfileRow[]>>;
  rpc(
    functionName: "set_academy_profile",
    payload: { p_academy_id: string; p_name: string; p_operating_weekdays: number[] },
  ): PromiseLike<SupabaseQueryResult<AcademyProfileRow[]>>;
};

/** 학원 이름과 운영 요일. 학원 멤버 누구나 읽는다(설정 행이 없으면 서버가 월~금으로 채운다). */
export async function fetchAcademyProfile(
  supabase: AcademyProfileSupabaseClient,
  academyId: string,
): Promise<AcademyProfile> {
  const { data, error } = await supabase.rpc("get_academy_profile", { p_academy_id: academyId });

  if (error) {
    throw new Error(`학원 정보를 불러오지 못했습니다: ${error.message}`);
  }

  return toAcademyProfile(data);
}

/** 원장·데스크가 학원 이름과 운영 요일을 저장한다. 검사에 걸리면 서버에 보내지 않는다. */
export async function saveAcademyProfile(
  supabase: AcademyProfileSupabaseClient,
  input: { academyId: string; name: string; operatingWeekdays: readonly number[] },
): Promise<AcademyProfile> {
  const validation = validateAcademyProfileInput(input);

  if (!validation.ok) {
    throw new Error(validation.reason);
  }

  const { data, error } = await supabase.rpc("set_academy_profile", {
    p_academy_id: input.academyId,
    p_name: validation.profile.name,
    p_operating_weekdays: validation.profile.operatingWeekdays,
  });

  if (error) {
    throw new Error(`학원 정보를 저장하지 못했습니다: ${error.message}`);
  }

  return toAcademyProfile(data);
}

/** 설정 화면과 데모가 같이 쓰는 읽기 모양. */
export type AcademyProfileQueryOptions = {
  queryKey: readonly unknown[];
  queryFn: () => Promise<AcademyProfile>;
};

export function createAcademyProfileQueryOptions(
  supabase: AcademyProfileSupabaseClient,
  academyId: string,
): AcademyProfileQueryOptions {
  return {
    queryKey: queryKeys.settings.academyProfile(academyId),
    queryFn: () => fetchAcademyProfile(supabase, academyId),
  };
}

function toAcademyProfile(rows: AcademyProfileRow[] | null): AcademyProfile {
  const row = rows?.[0];

  if (!row) {
    throw new Error("학원 정보를 찾지 못했습니다.");
  }

  return { name: row.name, operatingWeekdays: row.operating_weekdays };
}
