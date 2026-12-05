import { describe, expect, it } from "vitest";

import {
  DEFAULT_ACADEMY_INSTRUMENTS,
  INSTRUMENT_NAME_MAX_LENGTH,
  getInstrumentLessonTypes,
  getSelectableInstruments,
  moveInstrument,
  resolveAcademyInstruments,
  validateAcademyInstrumentInput,
  type AcademyInstrument,
} from "./academy-instruments";

/** F1-2 전 코드의 상수와 판단을 그대로 옮긴 사본. 시드값이 이것과 같은 결과를 내야 한다. */
const LEGACY_INSTRUMENT_OPTIONS = [
  { id: "piano", name: "피아노" },
  { id: "violin", name: "바이올린" },
  { id: "cello", name: "첼로" },
  { id: "flute", name: "플루트" },
];

function legacyGetInstrumentLessonTypes(instrumentName: string) {
  return instrumentName === "피아노" ? ["academy", "private"] : ["private"];
}

function instrument(overrides: Partial<AcademyInstrument> & Pick<AcademyInstrument, "id" | "name">): AcademyInstrument {
  return { offersAcademy: false, offersPrivate: true, archived: false, ...overrides };
}

describe("기본 악기(시드값) = 옛 상수", () => {
  it("기본 악기는 옛 악기 선택지와 같은 id·이름·순서이고 모두 고를 수 있다", () => {
    expect(getSelectableInstruments(DEFAULT_ACADEMY_INSTRUMENTS).map(({ id, name }) => ({ id, name }))).toEqual(
      LEGACY_INSTRUMENT_OPTIONS,
    );
  });

  it("기본 악기에서 수업 형태 판단은 옛 '피아노만 학원레슨'과 같다(목록 밖 악기·옛 이름 포함)", () => {
    const probes = [
      ...LEGACY_INSTRUMENT_OPTIONS,
      { id: "unknown", name: "기타" },
      { id: "", name: "" },
      { id: "legacy-piano", name: "피아노" },
    ];

    for (const probe of probes) {
      expect(getInstrumentLessonTypes(DEFAULT_ACADEMY_INSTRUMENTS, probe), probe.name).toEqual(
        legacyGetInstrumentLessonTypes(probe.name),
      );
    }
  });

  it("표를 못 읽었거나 비었으면(고를 악기가 없으면) 기본 악기로 동작한다", () => {
    expect(resolveAcademyInstruments(undefined)).toBe(DEFAULT_ACADEMY_INSTRUMENTS);
    expect(resolveAcademyInstruments([])).toBe(DEFAULT_ACADEMY_INSTRUMENTS);
    expect(
      resolveAcademyInstruments([instrument({ id: "piano", name: "피아노", archived: true })]),
    ).toBe(DEFAULT_ACADEMY_INSTRUMENTS);

    const saved = [instrument({ id: "oboe", name: "오보에" })];
    expect(resolveAcademyInstruments(saved)).toBe(saved);
  });
});

describe("악기별 수업 형태", () => {
  const catalog = [
    instrument({ id: "piano", name: "피아노", offersAcademy: true, offersPrivate: false }),
    instrument({ id: "violin", name: "바이올린 (현악)", offersAcademy: true, offersPrivate: true }),
    instrument({ id: "cello", name: "첼로", archived: true }),
  ];

  it("표의 켜짐을 따르고, 학원레슨이 개인레슨보다 앞이다", () => {
    expect(getInstrumentLessonTypes(catalog, { id: "piano", name: "피아노" })).toEqual(["academy"]);
    expect(getInstrumentLessonTypes(catalog, { id: "violin", name: "바이올린" })).toEqual(["academy", "private"]);
  });

  it("이름을 바꿔도 id로 찾고, id가 없으면 이름으로 찾는다. 보관한 악기도 판단은 그대로다", () => {
    expect(getInstrumentLessonTypes(catalog, { id: "violin", name: "옛 이름" })).toEqual(["academy", "private"]);
    expect(getInstrumentLessonTypes(catalog, { id: "other", name: "피아노" })).toEqual(["academy"]);
    expect(getInstrumentLessonTypes(catalog, { id: "cello", name: "첼로" })).toEqual(["private"]);
  });

  it("표에 없는 악기는 옛 동작처럼 개인레슨만이다", () => {
    expect(getInstrumentLessonTypes(catalog, { id: "harp", name: "하프" })).toEqual(["private"]);
  });

  it("고를 수 있는 악기는 보관하지 않은 것만, 표 순서대로다", () => {
    expect(getSelectableInstruments(catalog).map((item) => item.id)).toEqual(["piano", "violin"]);
  });
});

describe("validateAcademyInstrumentInput", () => {
  const catalog = [
    instrument({ id: "piano", name: "피아노", offersAcademy: true }),
    instrument({ id: "cello", name: "Cello" }),
    instrument({ id: "old", name: "하프", archived: true }),
  ];

  it("이름 앞뒤 공백을 지우고 통과시킨다", () => {
    expect(
      validateAcademyInstrumentInput({ name: "  오보에 ", offersAcademy: false, offersPrivate: true }, catalog),
    ).toEqual({ ok: true, input: { name: "오보에", offersAcademy: false, offersPrivate: true } });
  });

  it("이름이 비었거나 너무 길면 막는다", () => {
    expect(validateAcademyInstrumentInput({ name: " ", offersAcademy: false, offersPrivate: true }, catalog)).toEqual({
      ok: false,
      reason: "악기 이름을 입력해 주세요.",
    });
    expect(
      validateAcademyInstrumentInput(
        { name: "가".repeat(INSTRUMENT_NAME_MAX_LENGTH + 1), offersAcademy: false, offersPrivate: true },
        catalog,
      ),
    ).toEqual({ ok: false, reason: `악기 이름은 ${INSTRUMENT_NAME_MAX_LENGTH}자까지 쓸 수 있습니다.` });
  });

  it("수업 형태를 하나도 켜지 않으면 막는다", () => {
    expect(validateAcademyInstrumentInput({ name: "오보에", offersAcademy: false, offersPrivate: false }, catalog)).toEqual({
      ok: false,
      reason: "학원레슨과 개인레슨 중 하나 이상 켜 주세요.",
    });
  });

  it("쓰는 악기와 이름이 같으면(대소문자·공백 무시) 막고, 자기 자신과 보관한 악기는 괜찮다", () => {
    const duplicate = { ok: false, reason: "같은 이름의 악기가 이미 있습니다." };

    expect(validateAcademyInstrumentInput({ name: "피아노 ", offersAcademy: false, offersPrivate: true }, catalog)).toEqual(duplicate);
    expect(validateAcademyInstrumentInput({ name: "cello", offersAcademy: false, offersPrivate: true }, catalog)).toEqual(duplicate);
    expect(
      validateAcademyInstrumentInput({ id: "piano", name: "피아노", offersAcademy: true, offersPrivate: true }, catalog).ok,
    ).toBe(true);
    expect(validateAcademyInstrumentInput({ name: "하프", offersAcademy: false, offersPrivate: true }, catalog).ok).toBe(true);
  });
});

describe("moveInstrument", () => {
  it("한 칸 위·아래로 옮기고, 끝에서는 그대로다", () => {
    expect(moveInstrument(["a", "b", "c"], "b", -1)).toEqual(["b", "a", "c"]);
    expect(moveInstrument(["a", "b", "c"], "b", 1)).toEqual(["a", "c", "b"]);
    expect(moveInstrument(["a", "b", "c"], "a", -1)).toEqual(["a", "b", "c"]);
    expect(moveInstrument(["a", "b", "c"], "c", 1)).toEqual(["a", "b", "c"]);
    expect(moveInstrument(["a", "b", "c"], "x", 1)).toEqual(["a", "b", "c"]);
  });
});
