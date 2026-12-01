import { describe, expect, it, vi } from "vitest";

import {
  createAcademyInstrumentsAccess,
  type AcademyInstrumentsSupabaseClient,
} from "./academy-instruments";

const rows = [
  {
    instrument_id: "piano",
    name: "피아노",
    offers_academy: true,
    offers_private: true,
    sort_order: 1,
    archived_at: null,
    color_hex: "#246bb2",
  },
  {
    instrument_id: "cello",
    name: "첼로",
    offers_academy: false,
    offers_private: true,
    sort_order: 2,
    archived_at: "2026-12-01T00:00:00Z",
    color_hex: null,
  },
];

const expected = [
  { id: "piano", name: "피아노", offersAcademy: true, offersPrivate: true, archived: false, colorHex: "#246bb2" },
  { id: "cello", name: "첼로", offersAcademy: false, offersPrivate: true, archived: true },
];

function createClient(result: { data: unknown; error: Error | null } = { data: rows, error: null }) {
  const rpc = vi.fn(async () => result);

  return { client: { rpc } as unknown as AcademyInstrumentsSupabaseClient, rpc };
}

describe("academy instruments API", () => {
  it("읽기: 학원 악기를 화면 모양으로 바꾼다(보관 여부, 색이 없으면 비움)", async () => {
    const { client, rpc } = createClient();

    await expect(createAcademyInstrumentsAccess(client, "academy-1").load()).resolves.toEqual(expected);
    expect(rpc).toHaveBeenCalledWith("get_academy_instruments", { p_academy_id: "academy-1" });
  });

  it("저장: 새 악기는 id 없이, 고칠 때는 id와 함께 정리한 이름을 보내고 바뀐 목록을 돌려받는다", async () => {
    const { client, rpc } = createClient();
    const access = createAcademyInstrumentsAccess(client, "academy-1");

    await expect(
      access.save({ catalog: expected, name: " 오보에 ", offersAcademy: false, offersPrivate: true }),
    ).resolves.toEqual(expected);
    expect(rpc).toHaveBeenLastCalledWith("save_academy_instrument", {
      p_academy_id: "academy-1",
      p_instrument_id: null,
      p_name: "오보에",
      p_offers_academy: false,
      p_offers_private: true,
    });

    await access.save({ catalog: expected, id: "piano", name: "피아노", offersAcademy: false, offersPrivate: true });
    expect(rpc).toHaveBeenLastCalledWith("save_academy_instrument", {
      p_academy_id: "academy-1",
      p_instrument_id: "piano",
      p_name: "피아노",
      p_offers_academy: false,
      p_offers_private: true,
    });
  });

  it("저장 전 검사에 걸리면 서버에 보내지 않는다", async () => {
    const { client, rpc } = createClient();

    await expect(
      createAcademyInstrumentsAccess(client, "academy-1").save({
        catalog: expected,
        name: "피아노",
        offersAcademy: false,
        offersPrivate: true,
      }),
    ).rejects.toThrow("같은 이름의 악기가 이미 있습니다.");
    expect(rpc).not.toHaveBeenCalled();
  });

  it("보관·되살리기와 순서 바꾸기는 각 RPC로 보낸다", async () => {
    const { client, rpc } = createClient();
    const access = createAcademyInstrumentsAccess(client, "academy-1");

    await access.setArchived({ id: "cello", archived: false });
    expect(rpc).toHaveBeenLastCalledWith("set_academy_instrument_archived", {
      p_academy_id: "academy-1",
      p_instrument_id: "cello",
      p_archived: false,
    });

    await access.reorder(["cello", "piano"]);
    expect(rpc).toHaveBeenLastCalledWith("reorder_academy_instruments", {
      p_academy_id: "academy-1",
      p_instrument_ids: ["cello", "piano"],
    });
  });

  it("서버 오류는 무엇을 못 했는지 붙여 알린다", async () => {
    const { client } = createClient({ data: null, error: new Error("permission denied") });
    const access = createAcademyInstrumentsAccess(client, "academy-1");

    await expect(access.load()).rejects.toThrow("악기 목록을 불러오지 못했습니다: permission denied");
    await expect(access.reorder(["piano"])).rejects.toThrow("악기 설정을 저장하지 못했습니다: permission denied");
  });
});
