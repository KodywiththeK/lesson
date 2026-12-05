import {
  validateAcademyInstrumentInput,
  type AcademyInstrument,
  type AcademyInstrumentInput,
} from "@/domain/academy-instruments";

type SupabaseQueryResult<TData> = {
  data: TData | null;
  error: Error | null;
};

type AcademyInstrumentRow = {
  instrument_id: string;
  name: string;
  offers_academy: boolean;
  offers_private: boolean;
  sort_order: number;
  archived_at: string | null;
  color_hex: string | null;
};

type InstrumentRowsResult = PromiseLike<SupabaseQueryResult<AcademyInstrumentRow[]>>;

export type AcademyInstrumentsSupabaseClient = {
  rpc(functionName: "get_academy_instruments", payload: { p_academy_id: string }): InstrumentRowsResult;
  rpc(
    functionName: "save_academy_instrument",
    payload: {
      p_academy_id: string;
      p_instrument_id: string | null;
      p_name: string;
      p_offers_academy: boolean;
      p_offers_private: boolean;
    },
  ): InstrumentRowsResult;
  rpc(
    functionName: "set_academy_instrument_archived",
    payload: { p_academy_id: string; p_instrument_id: string; p_archived: boolean },
  ): InstrumentRowsResult;
  rpc(
    functionName: "reorder_academy_instruments",
    payload: { p_academy_id: string; p_instrument_ids: string[] },
  ): InstrumentRowsResult;
};

/**
 * 설정 '악기·수업'의 읽기·쓰기. 쓰기는 모두 바뀐 뒤 전체 목록을 돌려준다.
 * 화면은 이 모양만 알고, Supabase와 데모가 각각 이 모양을 만든다.
 */
export type AcademyInstrumentsAccess = {
  load(): Promise<AcademyInstrument[]>;
  /** `catalog`는 저장 전 검사(같은 이름)에 쓰는 지금 목록이다. */
  save(input: AcademyInstrumentInput & { catalog: readonly AcademyInstrument[] }): Promise<AcademyInstrument[]>;
  setArchived(input: { id: string; archived: boolean }): Promise<AcademyInstrument[]>;
  reorder(ids: string[]): Promise<AcademyInstrument[]>;
};

export function createAcademyInstrumentsAccess(
  supabase: AcademyInstrumentsSupabaseClient,
  academyId: string,
): AcademyInstrumentsAccess {
  return {
    load: async () =>
      toInstruments(
        await supabase.rpc("get_academy_instruments", { p_academy_id: academyId }),
        "악기 목록을 불러오지 못했습니다",
      ),
    async save({ catalog, ...input }) {
      const validation = validateAcademyInstrumentInput(input, catalog);
      if (!validation.ok) throw new Error(validation.reason);

      return toInstruments(
        await supabase.rpc("save_academy_instrument", {
          p_academy_id: academyId,
          p_instrument_id: validation.input.id ?? null,
          p_name: validation.input.name,
          p_offers_academy: validation.input.offersAcademy,
          p_offers_private: validation.input.offersPrivate,
        }),
      );
    },
    setArchived: async ({ id, archived }) =>
      toInstruments(
        await supabase.rpc("set_academy_instrument_archived", {
          p_academy_id: academyId,
          p_instrument_id: id,
          p_archived: archived,
        }),
      ),
    reorder: async (ids) =>
      toInstruments(
        await supabase.rpc("reorder_academy_instruments", { p_academy_id: academyId, p_instrument_ids: ids }),
      ),
  };
}

/** 원생·상담·선생님 화면이 쓰는 악기 표 읽기. Supabase client가 없으면(데모·연결 실패) null이라 기본 악기로 동작한다. */
export function loadInstrumentsFrom(
  supabase: AcademyInstrumentsSupabaseClient | null | undefined,
  academyId: string,
): (() => Promise<AcademyInstrument[]>) | null {
  return supabase ? createAcademyInstrumentsAccess(supabase, academyId).load : null;
}

function toInstruments(
  { data, error }: SupabaseQueryResult<AcademyInstrumentRow[]>,
  failure = "악기 설정을 저장하지 못했습니다",
): AcademyInstrument[] {
  if (error) throw new Error(`${failure}: ${error.message}`);

  return (data ?? []).map((row) => ({
    id: row.instrument_id,
    name: row.name,
    offersAcademy: row.offers_academy,
    offersPrivate: row.offers_private,
    archived: row.archived_at !== null,
    ...(row.color_hex ? { colorHex: row.color_hex } : {}),
  }));
}
