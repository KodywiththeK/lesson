"use client";

import { useQuery } from "@tanstack/react-query";

import { DEFAULT_OPERATING_WEEKDAYS, type AcademyProfile } from "@/domain/academy-profile";
import { queryKeys } from "@/lib/api/query-keys";

/**
 * 학원 운영 요일. 설정 화면과 같은 캐시(`settings.academyProfile`)를 써서 저장하면 바로 바뀐다.
 * 읽는 중에는 `isLoading`이고, 읽을 방법이 없거나 읽지 못하면 지금처럼 월~금(기본값)이다.
 */
export function useOperatingWeekdays(
  academyId: string,
  loadProfile: (() => Promise<AcademyProfile>) | null,
): { operatingWeekdays: readonly number[]; isLoading: boolean } {
  const query = useQuery({
    queryKey: queryKeys.settings.academyProfile(academyId),
    queryFn: () => loadProfile!(),
    enabled: Boolean(loadProfile),
  });

  return {
    operatingWeekdays: query.data?.operatingWeekdays ?? DEFAULT_OPERATING_WEEKDAYS,
    isLoading: Boolean(loadProfile) && query.isPending,
  };
}
