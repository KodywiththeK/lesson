import { describe, expect, it } from "vitest";

import { DEFAULT_ACADEMY_INSTRUMENTS } from "@/domain/academy-instruments";

import {
  readDemoAcademyInstruments,
  reorderDemoAcademyInstruments,
  saveDemoAcademyInstrument,
  setDemoAcademyInstrumentArchived,
} from "./academy-demo-instruments";
import { createInitialDemoAcademyState } from "./academy-demo-state";

describe("데모 악기 표", () => {
  it("처음에는 시드와 같은 기본 악기 4개이고, 레슨시간표에서 고른 색을 함께 보여 준다", () => {
    const state = {
      ...createInitialDemoAcademyState(),
      instrumentColors: [{ instrumentId: "violin", colorHex: "#16817d" }],
    };
    const instruments = readDemoAcademyInstruments(state);

    expect(instruments.map(({ id, name, offersAcademy, offersPrivate, archived }) => ({
      id, name, offersAcademy, offersPrivate, archived,
    }))).toEqual(DEFAULT_ACADEMY_INSTRUMENTS);
    expect(instruments.find((item) => item.id === "violin")?.colorHex).toBe("#16817d");
    expect(instruments.find((item) => item.id === "piano")?.colorHex).toBeUndefined();
  });

  it("새 악기는 새 id로 맨 뒤에, 고치면 id는 그대로 이름·수업 형태만 바뀐다", () => {
    const initial = createInitialDemoAcademyState();
    const added = saveDemoAcademyInstrument(initial, { name: "오보에", offersAcademy: false, offersPrivate: true }, "oboe-1");

    expect(added.instruments.at(-1)).toMatchObject({ id: "oboe-1", name: "오보에" });

    const renamed = saveDemoAcademyInstrument(
      added.state,
      { id: "piano", name: "클래식 피아노", offersAcademy: true, offersPrivate: false },
      "unused",
    );

    expect(renamed.instruments[0]).toMatchObject({ id: "piano", name: "클래식 피아노", offersPrivate: false });
  });

  it("서버와 같은 검사로 같은 이름을 막는다", () => {
    expect(() =>
      saveDemoAcademyInstrument(
        createInitialDemoAcademyState(),
        { name: "첼로", offersAcademy: false, offersPrivate: true },
        "x",
      ),
    ).toThrow("같은 이름의 악기가 이미 있습니다.");
  });

  it("보관·되살리기, 마지막 하나는 보관할 수 없다", () => {
    const initial = createInitialDemoAcademyState();
    const archived = setDemoAcademyInstrumentArchived(initial, { id: "flute", archived: true });

    expect(archived.instruments.find((item) => item.id === "flute")?.archived).toBe(true);
    expect(
      setDemoAcademyInstrumentArchived(archived.state, { id: "flute", archived: false }).instruments.find(
        (item) => item.id === "flute",
      )?.archived,
    ).toBe(false);

    const onlyPiano = ["violin", "cello", "flute"].reduce(
      (state, id) => setDemoAcademyInstrumentArchived(state, { id, archived: true }).state,
      initial,
    );
    expect(() => setDemoAcademyInstrumentArchived(onlyPiano, { id: "piano", archived: true })).toThrow(
      "쓰는 악기가 하나는 있어야 합니다.",
    );
  });

  it("쓰는 악기 순서를 바꾼다. 전부가 아니면 막는다", () => {
    const initial = createInitialDemoAcademyState();
    const reordered = reorderDemoAcademyInstruments(initial, ["violin", "piano", "cello", "flute"]);

    expect(reordered.instruments.map((item) => item.id)).toEqual(["violin", "piano", "cello", "flute"]);
    expect(() => reorderDemoAcademyInstruments(initial, ["violin", "piano"])).toThrow(
      "쓰는 악기 전체의 순서를 보내 주세요.",
    );
  });
});
