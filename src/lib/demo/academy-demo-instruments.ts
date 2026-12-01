import {
  getArchiveInstrumentError,
  isCompleteInstrumentOrder,
  validateAcademyInstrumentInput,
  type AcademyInstrument,
  type AcademyInstrumentInput,
} from "@/domain/academy-instruments";

import type { DemoAcademyState } from "./academy-demo-state";

type DemoInstrumentsChange = { state: DemoAcademyState; instruments: AcademyInstrument[] };

/** 서버 `get_academy_instruments`처럼 레슨시간표 설정의 악기 색을 붙여 돌려준다. */
export function readDemoAcademyInstruments(state: DemoAcademyState): AcademyInstrument[] {
  return state.instruments.map((instrument) => {
    const colorHex = state.instrumentColors.find((color) => color.instrumentId === instrument.id)?.colorHex;

    return colorHex ? { ...instrument, colorHex } : { ...instrument };
  });
}

/** 악기 추가·고치기. 서버 RPC(`save_academy_instrument`)와 같은 검사를 하고, 새 악기는 `newId`로 맨 뒤에 둔다. */
export function saveDemoAcademyInstrument(
  state: DemoAcademyState,
  input: AcademyInstrumentInput,
  newId: string,
): DemoInstrumentsChange {
  const validation = validateAcademyInstrumentInput(input, state.instruments);
  if (!validation.ok) throw new Error(validation.reason);
  const { id, name, offersAcademy, offersPrivate } = validation.input;
  const fields = { name, offersAcademy, offersPrivate };

  if (id === undefined) {
    return withInstruments(state, [...state.instruments, { id: newId, ...fields, archived: false }]);
  }
  if (!state.instruments.some((instrument) => instrument.id === id && !instrument.archived)) {
    throw new Error("고칠 악기를 찾지 못했습니다. 보관한 악기는 되살린 뒤 고쳐 주세요.");
  }

  return withInstruments(
    state,
    state.instruments.map((instrument) => (instrument.id === id ? { ...instrument, ...fields } : instrument)),
  );
}

/** 보관과 되살리기. 되살린 악기는 쓰는 악기 맨 뒤로 온다. */
export function setDemoAcademyInstrumentArchived(
  state: DemoAcademyState,
  { id, archived }: { id: string; archived: boolean },
): DemoInstrumentsChange {
  const target = state.instruments.find((instrument) => instrument.id === id);
  if (!target) throw new Error("악기를 찾지 못했습니다.");
  if (archived) {
    const error = getArchiveInstrumentError(state.instruments, id);
    if (error) throw new Error(error);
  } else if (!validateAcademyInstrumentInput({ ...target, id: undefined }, state.instruments).ok) {
    // 보관한 자신은 검사에서 빠지므로, 걸리면 쓰는 악기와 이름이 겹치는 경우뿐이다.
    throw new Error("같은 이름의 악기가 이미 있습니다. 쓰는 악기의 이름을 먼저 바꿔 주세요.");
  }

  const others = state.instruments.filter((instrument) => instrument.id !== id);

  return withInstruments(state, archived
    ? state.instruments.map((instrument) => (instrument.id === id ? { ...instrument, archived } : instrument))
    : [...others, { ...target, archived }]);
}

/** 쓰는 악기 순서 바꾸기. 보관한 악기는 그대로 뒤에 남는다. */
export function reorderDemoAcademyInstruments(state: DemoAcademyState, ids: string[]): DemoInstrumentsChange {
  if (!isCompleteInstrumentOrder(state.instruments, ids)) throw new Error("쓰는 악기 전체의 순서를 보내 주세요.");

  const byId = new Map(state.instruments.map((instrument) => [instrument.id, instrument]));

  return withInstruments(state, [
    ...ids.map((id) => byId.get(id)!),
    ...state.instruments.filter((instrument) => instrument.archived),
  ]);
}

function withInstruments(state: DemoAcademyState, instruments: AcademyInstrument[]): DemoInstrumentsChange {
  const next = { ...state, instruments };

  return { state: next, instruments: readDemoAcademyInstruments(next) };
}
