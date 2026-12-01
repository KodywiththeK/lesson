/** 악기가 지원하는 수업 형태. 학원레슨은 같은 시간에 여러 원생이 함께, 개인레슨은 한 명씩 한다. */
export type InstrumentLessonType = "academy" | "private";

/** 설정 '악기·수업'의 악기 하나. id는 기존 표들이 글자로 저장한 악기 id(piano 등)와 같고, 이름을 바꿔도 그대로다. */
export type AcademyInstrument = {
  id: string;
  name: string;
  offersAcademy: boolean;
  offersPrivate: boolean;
  /** 보관하면 새로 고르는 선택지에서만 빠진다. 이미 등록한 원생·일정은 그대로다. */
  archived: boolean;
  /** 레슨시간표 설정에서 고른 색. 고르지 않았으면 없다. */
  colorHex?: string;
};

export type AcademyInstrumentInput = {
  /** 없으면 새 악기다. */
  id?: string;
  name: string;
  offersAcademy: boolean;
  offersPrivate: boolean;
};

export type AcademyInstrumentValidation =
  | { ok: true; input: AcademyInstrumentInput }
  | { ok: false; reason: string };

/** 서버 표(`academy_instruments.name`)와 같은 길이 제한이다. */
export const INSTRUMENT_NAME_MAX_LENGTH = 20;

/**
 * 악기 표가 비었거나 읽지 못했을 때 쓰는 기본 악기. F1-2 전 코드 상수(피아노·바이올린·첼로·플루트, 피아노만 학원레슨)이며,
 * 마이그레이션이 기존 학원에 넣은 시드와 같다.
 */
export const DEFAULT_ACADEMY_INSTRUMENTS: readonly AcademyInstrument[] = [
  { id: "piano", name: "피아노", offersAcademy: true, offersPrivate: true, archived: false },
  { id: "violin", name: "바이올린", offersAcademy: false, offersPrivate: true, archived: false },
  { id: "cello", name: "첼로", offersAcademy: false, offersPrivate: true, archived: false },
  { id: "flute", name: "플루트", offersAcademy: false, offersPrivate: true, archived: false },
];

export const LESSON_TYPE_ORDER: readonly InstrumentLessonType[] = ["academy", "private"];

export const INSTRUMENT_LESSON_TYPE_LABELS: Record<InstrumentLessonType, string> = {
  academy: "학원레슨",
  private: "개인레슨",
};

/** 악기 하나가 켠 수업 형태, 학원레슨·개인레슨 순서. */
export function getOfferedLessonTypes(instrument: AcademyInstrument): InstrumentLessonType[] {
  return LESSON_TYPE_ORDER.filter((lessonType) =>
    lessonType === "academy" ? instrument.offersAcademy : instrument.offersPrivate,
  );
}

/** 표 선택지 뒤에 표에 없는 저장값(보관·옛 값)을 붙인다. 이미 저장한 값을 화면에서 잃지 않게 한다. */
export function withSavedNames(names: readonly string[], saved: readonly string[]): string[] {
  return [...new Set([...names, ...saved])];
}

/** 읽은 표에 쓰는 악기가 하나도 없으면(새 학원, 읽기 실패) 기본 악기로 동작한다. */
export function resolveAcademyInstruments(
  instruments: readonly AcademyInstrument[] | undefined,
): readonly AcademyInstrument[] {
  return instruments?.some((instrument) => !instrument.archived) ? instruments : DEFAULT_ACADEMY_INSTRUMENTS;
}

/** 새로 고를 수 있는 악기(보관 제외), 표 순서대로. */
export function getSelectableInstruments(instruments: readonly AcademyInstrument[]): AcademyInstrument[] {
  return instruments.filter((instrument) => !instrument.archived);
}

/**
 * 악기가 지원하는 수업 형태. 이름을 바꿔도 같은 악기로 보도록 id로 먼저 찾고, 없으면 이름으로 찾는다(보관한 악기 포함).
 * 표에 없는 악기는 F1-2 전처럼 개인레슨만이다.
 */
export function getInstrumentLessonTypes(
  instruments: readonly AcademyInstrument[],
  target: { id: string; name: string },
): InstrumentLessonType[] {
  const instrument =
    instruments.find((candidate) => candidate.id === target.id) ??
    instruments.find((candidate) => candidate.name === target.name);

  return instrument ? getOfferedLessonTypes(instrument) : ["private"];
}

/** 저장 전 검사. 서버 RPC(`save_academy_instrument`)와 같은 규칙과 문구다. */
export function validateAcademyInstrumentInput(
  input: AcademyInstrumentInput,
  instruments: readonly AcademyInstrument[],
): AcademyInstrumentValidation {
  const name = input.name.trim();

  if (!name) return { ok: false, reason: "악기 이름을 입력해 주세요." };
  if (name.length > INSTRUMENT_NAME_MAX_LENGTH) {
    return { ok: false, reason: `악기 이름은 ${INSTRUMENT_NAME_MAX_LENGTH}자까지 쓸 수 있습니다.` };
  }
  if (!input.offersAcademy && !input.offersPrivate) {
    return { ok: false, reason: "학원레슨과 개인레슨 중 하나 이상 켜 주세요." };
  }
  if (
    instruments.some(
      (instrument) =>
        !instrument.archived &&
        instrument.id !== input.id &&
        instrument.name.trim().toLowerCase() === name.toLowerCase(),
    )
  ) {
    return { ok: false, reason: "같은 이름의 악기가 이미 있습니다." };
  }

  return { ok: true, input: { ...input, name } };
}

/** 보관할 수 없는 이유. 쓰는 악기가 하나도 남지 않게 되면 막는다(서버 RPC와 같은 문구). */
export function getArchiveInstrumentError(instruments: readonly AcademyInstrument[], id: string): string | null {
  return getSelectableInstruments(instruments).some((instrument) => instrument.id !== id)
    ? null
    : "쓰는 악기가 하나는 있어야 합니다.";
}

/** 순서 바꾸기가 쓰는 악기 전부를 한 번씩 담았는지. 서버 RPC(`reorder_academy_instruments`)와 같은 기준이다. */
export function isCompleteInstrumentOrder(instruments: readonly AcademyInstrument[], ids: readonly string[]) {
  const activeIds = getSelectableInstruments(instruments).map((instrument) => instrument.id);

  return ids.length === activeIds.length && new Set(ids).size === ids.length && activeIds.every((id) => ids.includes(id));
}

/** 목록에서 한 칸 위(-1)·아래(1)로 옮긴 순서. 끝이거나 없는 id면 그대로다. */
export function moveInstrument(ids: readonly string[], id: string, offset: -1 | 1): string[] {
  const from = ids.indexOf(id);
  const to = from + offset;

  if (from < 0 || to < 0 || to >= ids.length) return [...ids];

  const next = [...ids];
  [next[from], next[to]] = [next[to], next[from]];

  return next;
}
