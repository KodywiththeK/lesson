import { describe, expect, it } from "vitest";

import {
  createAcademyProfileQueryOptions,
  fetchAcademyProfile,
  saveAcademyProfile,
  type AcademyProfileSupabaseClient,
} from "./academy-profile";

type Result = { data: unknown; error: Error | null };

function createClient(result: Result) {
  const calls: Array<{ name: string; payload: unknown }> = [];
  const client: AcademyProfileSupabaseClient = {
    rpc: async (name: string, payload: unknown) => {
      calls.push({ name, payload });
      return result as never;
    },
  };

  return { client, calls };
}

describe("fetchAcademyProfile", () => {
  it("학원 이름과 운영 요일을 읽기 RPC로 가져온다", async () => {
    const { client, calls } = createClient({
      data: [{ name: "예시 음악학원", operating_weekdays: [1, 2, 3, 4, 5, 6] }],
      error: null,
    });

    await expect(fetchAcademyProfile(client, "academy-1")).resolves.toEqual({
      name: "예시 음악학원",
      operatingWeekdays: [1, 2, 3, 4, 5, 6],
    });
    expect(calls).toEqual([{ name: "get_academy_profile", payload: { p_academy_id: "academy-1" } }]);
  });

  it("학원을 찾지 못하면 오류로 알린다", async () => {
    const { client } = createClient({ data: [], error: null });

    await expect(fetchAcademyProfile(client, "academy-1")).rejects.toThrow("학원 정보를 찾지 못했습니다.");
  });

  it("조회 오류는 사용자에게 보일 문구로 감싼다", async () => {
    const { client } = createClient({ data: null, error: new Error("permission denied") });

    await expect(fetchAcademyProfile(client, "academy-1")).rejects.toThrow(
      "학원 정보를 불러오지 못했습니다: permission denied",
    );
  });
});

describe("saveAcademyProfile", () => {
  it("검사를 통과한 값만 저장 RPC로 보내고 저장된 값을 돌려준다", async () => {
    const { client, calls } = createClient({
      data: [{ name: "예시 음악학원", operating_weekdays: [1, 6] }],
      error: null,
    });

    await expect(
      saveAcademyProfile(client, { academyId: "academy-1", name: " 예시 음악학원 ", operatingWeekdays: [6, 1, 6] }),
    ).resolves.toEqual({ name: "예시 음악학원", operatingWeekdays: [1, 6] });
    expect(calls).toEqual([
      {
        name: "set_academy_profile",
        payload: { p_academy_id: "academy-1", p_name: "예시 음악학원", p_operating_weekdays: [1, 6] },
      },
    ]);
  });

  it("운영 요일이 비어 있으면 서버에 보내지 않고 안내 문구로 거부한다", async () => {
    const { client, calls } = createClient({ data: null, error: null });

    await expect(
      saveAcademyProfile(client, { academyId: "academy-1", name: "예시 음악학원", operatingWeekdays: [] }),
    ).rejects.toThrow("운영 요일을 하루 이상 골라 주세요.");
    expect(calls).toEqual([]);
  });

  it("저장 오류는 사용자에게 보일 문구로 감싼다", async () => {
    const { client } = createClient({ data: null, error: new Error("권한이 없습니다") });

    await expect(
      saveAcademyProfile(client, { academyId: "academy-1", name: "예시 음악학원", operatingWeekdays: [1] }),
    ).rejects.toThrow("학원 정보를 저장하지 못했습니다: 권한이 없습니다");
  });
});

describe("createAcademyProfileQueryOptions", () => {
  it("학원 설정 아래 학원 정보 키를 쓴다", () => {
    const { client } = createClient({ data: [], error: null });

    expect(createAcademyProfileQueryOptions(client, "academy-1").queryKey).toEqual([
      "academy",
      "academy-1",
      "settings",
      "academy-profile",
    ]);
  });
});
