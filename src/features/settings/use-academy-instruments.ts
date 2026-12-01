"use client";

import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";

import {
  getSelectableInstruments,
  resolveAcademyInstruments,
  type AcademyInstrument,
} from "@/domain/academy-instruments";
import { queryKeys } from "@/lib/api/query-keys";

export type LoadAcademyInstruments = () => Promise<AcademyInstrument[]>;

/**
 * 학원 악기 표. 설정 '악기·수업'과 같은 캐시를 써서 저장하면 원생·상담·선생님 폼이 바로 따른다.
 * 읽을 방법이 없거나, 읽지 못했거나, 비었으면 지금처럼 기본 악기 4개다.
 * `instruments`는 보관한 악기까지(수업 형태 판단용), `selectable`·`selectableNames`는 새로 고를 수 있는 악기다.
 */
export function useAcademyInstruments(academyId: string, load: LoadAcademyInstruments | null) {
  const query = useQuery({
    queryKey: queryKeys.settings.academyInstruments(academyId),
    queryFn: () => load!(),
    enabled: Boolean(load),
  });
  const instruments = resolveAcademyInstruments(query.data);

  return useMemo(() => {
    const selectable = getSelectableInstruments(instruments);

    return { instruments, selectable, selectableNames: selectable.map((instrument) => instrument.name) };
  }, [instruments]);
}
