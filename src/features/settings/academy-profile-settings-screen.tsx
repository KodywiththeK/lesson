"use client";

import { useId, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient, type QueryKey } from "@tanstack/react-query";
import { toast } from "sonner";

import { ListStatusAlert } from "@/components/management/list-controls";
import { EmptyState } from "@/components/shared/empty-state";
import { SectionCard, SectionHeader } from "@/components/shared/section-card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import {
  ACADEMY_NAME_MAX_LENGTH,
  WEEKDAY_LABELS,
  getAcademyNameError,
  validateAcademyProfileInput,
  type AcademyProfile,
} from "@/domain/academy-profile";
import {
  createAcademyProfileQueryOptions,
  saveAcademyProfile,
  type AcademyProfileSupabaseClient,
} from "@/lib/api/academy-profile";
import { queryKeys } from "@/lib/api/query-keys";
import { toUserMessage } from "@/lib/errors/user-message";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

type ProfileQueryOptions = {
  queryKey: QueryKey;
  queryFn: () => Promise<AcademyProfile>;
};

type AcademyProfileSettingsScreenProps = {
  academyId: string;
  /** 데모·테스트가 서버 대신 쓰는 읽기. 없으면 Supabase에서 읽는다. */
  queryOptions?: ProfileQueryOptions;
  saveProfile?: (profile: AcademyProfile) => Promise<AcademyProfile>;
};

/** 학원 이름과 운영 요일을 보고 고치는 설정 화면. 원장·데스크가 연다. */
export function AcademyProfileSettingsScreen({
  academyId,
  queryOptions,
  saveProfile,
}: AcademyProfileSettingsScreenProps) {
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState<AcademyProfile | null>(null);
  const supabase = useMemo(
    () => (queryOptions && saveProfile ? null : createProfileClient()),
    [queryOptions, saveProfile],
  );
  const clientUnavailable = supabase?.error ?? new Error("Supabase client 상태를 만들지 못했습니다.");
  const resolvedQueryOptions =
    queryOptions ??
    (supabase?.client
      ? createAcademyProfileQueryOptions(supabase.client, academyId)
      : failingQueryOptions(clientUnavailable));
  const profileQuery = useQuery({
    queryKey: resolvedQueryOptions.queryKey,
    queryFn: resolvedQueryOptions.queryFn,
  });
  const saveMutation = useMutation({
    mutationFn: (profile: AcademyProfile) => {
      if (saveProfile) return saveProfile(profile);
      if (!supabase?.client) throw clientUnavailable;

      return saveAcademyProfile(supabase.client, { academyId, ...profile });
    },
    onSuccess: (saved) => {
      toast.success("학원 정보를 저장했습니다.");
      setDraft(null);
      queryClient.setQueryData(resolvedQueryOptions.queryKey, saved);
      // 화면 위쪽(사이드바·헤더)의 학원 이름은 지금 학원 정보에서 온다.
      void queryClient.invalidateQueries({ queryKey: queryKeys.currentAcademy() });
    },
    onError: (error) => {
      toast.error("학원 정보 저장에 실패했습니다.", { description: toUserMessage(error) });
    },
  });
  const saved = profileQuery.data;

  return (
    <section aria-label="학원 정보" className="grid gap-4">
      <SectionCard className="grid gap-4">
        <SectionHeader
          title="학원 정보"
          description="학원 이름과 수업하는 요일입니다. 원장과 데스크가 고칠 수 있습니다."
        />

        {profileQuery.isLoading ? <EmptyState>학원 정보를 불러오는 중입니다.</EmptyState> : null}

        {profileQuery.isError ? (
          <ListStatusAlert message="학원 정보를 불러오지 못했습니다." detail={toUserMessage(profileQuery.error)} />
        ) : null}

        {saved ? (
          <AcademyProfileForm
            saved={saved}
            draft={draft ?? saved}
            isSaving={saveMutation.isPending}
            onChange={setDraft}
            onSave={(profile) => saveMutation.mutate(profile)}
          />
        ) : null}
      </SectionCard>
    </section>
  );
}

function AcademyProfileForm({
  saved,
  draft,
  isSaving,
  onChange,
  onSave,
}: {
  saved: AcademyProfile;
  draft: AcademyProfile;
  isSaving: boolean;
  onChange: (draft: AcademyProfile) => void;
  onSave: (profile: AcademyProfile) => void;
}) {
  const weekdayLabelId = useId();
  const nameHelpId = useId();
  const weekdayHelpId = useId();
  const errorId = useId();
  const validation = validateAcademyProfileInput(draft);
  const isDirty = validation.ok && !isSameProfile(validation.profile, saved);
  const formError = validation.ok ? null : validation.reason;
  const isNameInvalid = getAcademyNameError(draft.name) !== null;

  return (
    <form
      aria-label="학원 정보 수정"
      className="grid max-w-xl gap-5"
      onSubmit={(event) => {
        event.preventDefault();
        if (validation.ok && isDirty) onSave(validation.profile);
      }}
    >
      <div className="grid gap-1">
        <Label htmlFor={`${nameHelpId}-input`} className="text-sm font-medium">
          학원 이름
        </Label>
        <Input
          id={`${nameHelpId}-input`}
          value={draft.name}
          maxLength={ACADEMY_NAME_MAX_LENGTH}
          aria-invalid={isNameInvalid}
          aria-describedby={nameHelpId}
          onChange={(event) => onChange({ ...draft, name: event.target.value })}
        />
        <p id={nameHelpId} className="text-xs text-muted-foreground">
          메뉴 위쪽과 선생님 스케줄 문자 머리말에 이 이름이 나옵니다.
        </p>
      </div>

      <div className="grid gap-1">
        <span id={weekdayLabelId} className="text-sm font-medium">
          운영 요일
        </span>
        <ToggleGroup
          type="multiple"
          // Radix 기본 role(toolbar) 대신 입력 묶음으로 읽히게 한다.
          role="group"
          variant="outline"
          size="lg"
          aria-labelledby={weekdayLabelId}
          aria-describedby={weekdayHelpId}
          className="w-full sm:w-fit"
          value={draft.operatingWeekdays.map(String)}
          onValueChange={(values) => onChange({ ...draft, operatingWeekdays: values.map(Number) })}
        >
          {WEEKDAY_LABELS.map((label, weekday) => (
            <ToggleGroupItem
              key={label}
              value={String(weekday)}
              aria-label={`${label}요일`}
              // 고른 요일이 한눈에 보이게 켜짐은 주 색으로 채운다(선택 상태는 aria-pressed로도 읽힌다).
              className="flex-1 data-[state=on]:bg-primary data-[state=on]:text-primary-foreground data-[state=on]:hover:bg-primary/90 data-[state=on]:hover:text-primary-foreground sm:w-12 sm:flex-none"
            >
              {label}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
        <p id={weekdayHelpId} className="text-xs text-muted-foreground">
          요일별 인원확인과 보강일 추천에는 고른 요일만 나옵니다.
        </p>
      </div>

      {formError ? (
        <p id={errorId} role="alert" className="text-sm text-destructive">
          {formError}
        </p>
      ) : null}

      <div className="flex justify-end">
        <Button
          type="submit"
          disabled={!isDirty || isSaving}
          aria-describedby={formError ? errorId : undefined}
        >
          {isSaving ? "저장 중" : "저장"}
        </Button>
      </div>
    </form>
  );
}

function isSameProfile(left: AcademyProfile, right: AcademyProfile) {
  return left.name === right.name && left.operatingWeekdays.join() === right.operatingWeekdays.join();
}

function failingQueryOptions(error: Error): ProfileQueryOptions {
  return {
    queryKey: ["settings", "academy-profile", "unavailable"],
    queryFn: async () => {
      throw error;
    },
  };
}

function createProfileClient():
  | { client: AcademyProfileSupabaseClient; error: null }
  | { client: null; error: Error } {
  try {
    return { client: createSupabaseBrowserClient() as unknown as AcademyProfileSupabaseClient, error: null };
  } catch (error) {
    return { client: null, error: error instanceof Error ? error : new Error(String(error)) };
  }
}
