"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowDown, ArrowUp, Archive, Pencil, RotateCcw } from "lucide-react";
import { toast } from "sonner";

import { ListStatusAlert } from "@/components/management/list-controls";
import { FinanceConfirmDialog } from "@/components/management/payment-dialog";
import { EmptyState } from "@/components/shared/empty-state";
import { SectionCard, SectionHeader } from "@/components/shared/section-card";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
  DEFAULT_ACADEMY_INSTRUMENTS,
  INSTRUMENT_LESSON_TYPE_LABELS,
  INSTRUMENT_NAME_MAX_LENGTH,
  getOfferedLessonTypes,
  getSelectableInstruments,
  moveInstrument,
  validateAcademyInstrumentInput,
  type AcademyInstrument,
  type AcademyInstrumentInput,
} from "@/domain/academy-instruments";
import { getDefaultInstrumentColor, resolveInstrumentColorPreset } from "@/domain/instrument-color";
import {
  createAcademyInstrumentsAccess,
  type AcademyInstrumentsAccess,
  type AcademyInstrumentsSupabaseClient,
} from "@/lib/api/academy-instruments";
import { queryKeys } from "@/lib/api/query-keys";
import { toUserMessage } from "@/lib/errors/user-message";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

type AcademyInstrumentsSettingsScreenProps = {
  academyId: string;
  /** 데모·테스트가 서버 대신 쓰는 읽기·쓰기. 없으면 Supabase를 쓴다. */
  access?: AcademyInstrumentsAccess;
};

type InstrumentChange = {
  run: (access: AcademyInstrumentsAccess) => Promise<AcademyInstrument[]>;
  successMessage?: string;
};

const EMPTY_DRAFT: AcademyInstrumentInput = { name: "", offersAcademy: false, offersPrivate: true };
const DEFAULT_INSTRUMENT_NAMES = DEFAULT_ACADEMY_INSTRUMENTS.map((instrument) => instrument.name).join("·");

/**
 * 학원이 가르치는 악기와 악기별 수업 형태(학원레슨·개인레슨) 설정. 원장·데스크가 연다.
 * 원생 등록·상담·선생님 담당 파트의 악기 선택지가 이 목록을 따른다. 지우지 않고 보관만 한다.
 */
export function AcademyInstrumentsSettingsScreen({ academyId, access }: AcademyInstrumentsSettingsScreenProps) {
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState<AcademyInstrumentInput>(EMPTY_DRAFT);
  const [archiving, setArchiving] = useState<AcademyInstrument | null>(null);
  const archiveHintId = useId();
  const supabase = useMemo(() => (access ? null : createAccessState(academyId)), [access, academyId]);
  const resolvedAccess = access ?? supabase?.access ?? null;
  const queryKey = queryKeys.settings.academyInstruments(academyId);
  const instrumentsQuery = useQuery({
    queryKey,
    queryFn: () => resolvedAccess!.load(),
    enabled: Boolean(resolvedAccess),
  });
  const change = useMutation({
    mutationFn: ({ run }: InstrumentChange) => {
      if (!resolvedAccess) throw supabase?.error ?? new Error("Supabase client를 만들지 못했습니다.");

      return run(resolvedAccess);
    },
    onSuccess: (instruments, { successMessage }) => {
      // 쓰기 RPC가 바뀐 전체 목록을 돌려주므로 다시 읽지 않는다. 원생·상담·선생님 폼도 같은 캐시를 읽는다.
      queryClient.setQueryData(queryKey, instruments);
      if (successMessage) toast.success(successMessage);
    },
    onError: (error) => toast.error("악기 설정 저장에 실패했습니다.", { description: toUserMessage(error) }),
  });
  const instruments = instrumentsQuery.data ?? [];
  const active = getSelectableInstruments(instruments);
  const archived = instruments.filter((instrument) => instrument.archived);
  const loadError = supabase?.error ?? instrumentsQuery.error;
  // 쓰는 악기가 하나뿐이면 보관할 수 없다(서버 RPC와 같은 규칙).
  const cannotArchive = active.length === 1;
  const move = (id: string, offset: -1 | 1) =>
    change.mutate({ run: (target) => target.reorder(moveInstrument(active.map((item) => item.id), id, offset)) });

  return (
    <section aria-label="악기·수업" className="grid gap-4">
      <SectionCard className="grid gap-4">
        <SectionHeader
          title="악기·수업"
          description="원생 등록·상담·선생님 담당 파트에서 고르는 악기와 악기별 수업 형태입니다. 원장과 데스크가 고칠 수 있습니다. 악기 색은 레슨시간표 설정에서 바꿉니다."
        />

        {loadError ? (
          <ListStatusAlert message="악기 목록을 불러오지 못했습니다." detail={toUserMessage(loadError)} />
        ) : null}
        {instrumentsQuery.isLoading ? <EmptyState>악기 목록을 불러오는 중입니다.</EmptyState> : null}
        {instrumentsQuery.isSuccess && active.length === 0 ? (
          <EmptyState>
            등록한 악기가 없어 기본 악기({DEFAULT_INSTRUMENT_NAMES})로 동작합니다. 악기를 추가하면 추가한 악기만 고를 수 있습니다.
          </EmptyState>
        ) : null}

        {active.length > 0 ? (
          <Table aria-label="쓰는 악기">
            <TableHeader>
              <TableRow>
                <TableHead>순서</TableHead>
                <TableHead>악기</TableHead>
                <TableHead>수업 형태</TableHead>
                <TableHead>관리</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {active.map((instrument, index) => (
                <TableRow key={instrument.id}>
                  <TableCell label="순서">
                    <span className="flex items-center gap-1">
                      <span className="w-6 tabular-nums text-muted-foreground">{index + 1}</span>
                      <MoveButton
                        instrument={instrument}
                        direction="up"
                        disabled={index === 0 || change.isPending}
                        onMove={() => move(instrument.id, -1)}
                      />
                      <MoveButton
                        instrument={instrument}
                        direction="down"
                        disabled={index === active.length - 1 || change.isPending}
                        onMove={() => move(instrument.id, 1)}
                      />
                    </span>
                  </TableCell>
                  <TableCell label="악기" className="font-medium">
                    <span className="flex items-center gap-2">
                      <span
                        aria-hidden="true"
                        className="size-3 shrink-0 rounded-sm border border-border"
                        style={{ backgroundColor: resolveInstrumentColorPreset(instrument.colorHex ?? getDefaultInstrumentColor(instrument.id)) }}
                      />
                      {instrument.name}
                    </span>
                  </TableCell>
                  <TableCell label="수업 형태">{describeLessonTypes(instrument)}</TableCell>
                  <TableCell label="관리">
                    <span className="flex flex-wrap gap-2">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        aria-label={`${instrument.name} 수정`}
                        onClick={() => setDraft(toDraft(instrument))}
                      >
                        <Pencil aria-hidden="true" />
                        수정
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        aria-label={`${instrument.name} 보관`}
                        aria-describedby={cannotArchive ? archiveHintId : undefined}
                        disabled={cannotArchive || change.isPending}
                        onClick={() => setArchiving(instrument)}
                      >
                        <Archive aria-hidden="true" />
                        보관
                      </Button>
                    </span>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        ) : null}
        {cannotArchive ? (
          <p id={archiveHintId} className="text-sm text-muted-foreground">
            쓰는 악기가 하나뿐이라 보관할 수 없습니다.
          </p>
        ) : null}

        {instrumentsQuery.isSuccess ? (
          <InstrumentForm
            draft={draft}
            instruments={instruments}
            isSaving={change.isPending}
            onChange={setDraft}
            onCancel={() => setDraft(EMPTY_DRAFT)}
            onSave={(input) => change.mutate(
              {
                run: (target) => target.save({ ...input, catalog: instruments }),
                successMessage: input.id ? "악기를 수정했습니다." : "악기를 추가했습니다.",
              },
              { onSuccess: () => setDraft(EMPTY_DRAFT) },
            )}
          />
        ) : null}
      </SectionCard>

      {archived.length > 0 ? (
        <SectionCard className="grid gap-3">
          <SectionHeader
            as="h3"
            title="보관한 악기"
            description="새로 고르는 선택지에서만 빠졌습니다. 되살리면 쓰는 악기 맨 뒤에 다시 나옵니다."
          />
          <ul aria-label="보관한 악기" className="grid gap-2">
            {archived.map((instrument) => (
              <li key={instrument.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border p-3">
                <span className="text-sm font-medium">{instrument.name}</span>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  aria-label={`${instrument.name} 되살리기`}
                  disabled={change.isPending}
                  onClick={() => change.mutate({
                    run: (target) => target.setArchived({ id: instrument.id, archived: false }),
                    successMessage: "악기를 되살렸습니다.",
                  })}
                >
                  <RotateCcw aria-hidden="true" />
                  되살리기
                </Button>
              </li>
            ))}
          </ul>
        </SectionCard>
      ) : null}

      <FinanceConfirmDialog
        open={archiving !== null}
        title={`${archiving?.name ?? "악기"}를 보관할까요?`}
        description="원생 등록·상담·선생님 담당 파트에서 더 고를 수 없습니다. 이미 등록된 원생·일정의 악기는 그대로 남고, 언제든 되살릴 수 있습니다."
        confirmLabel="보관"
        pending={change.isPending}
        onConfirm={() => archiving && change.mutate(
          {
            run: (target) => target.setArchived({ id: archiving.id, archived: true }),
            successMessage: "악기를 보관했습니다.",
          },
          { onSettled: () => setArchiving(null) },
        )}
        onOpenChange={(open) => !open && setArchiving(null)}
      />
    </section>
  );
}

function InstrumentForm({
  draft,
  instruments,
  isSaving,
  onChange,
  onCancel,
  onSave,
}: {
  draft: AcademyInstrumentInput;
  instruments: readonly AcademyInstrument[];
  isSaving: boolean;
  onChange: (draft: AcademyInstrumentInput) => void;
  onCancel: () => void;
  onSave: (input: AcademyInstrumentInput) => void;
}) {
  const nameId = useId();
  const helpId = useId();
  const errorId = useId();
  const isEditing = draft.id !== undefined;
  const editingName = instruments.find((instrument) => instrument.id === draft.id)?.name;
  const validation = validateAcademyInstrumentInput(draft, instruments);
  const hasInput = draft.name.trim() !== "";
  const formError = hasInput && !validation.ok ? validation.reason : null;
  const nameInputRef = useRef<HTMLInputElement>(null);

  // 표에서 '수정'을 누르면 폼이 아래(폰에서는 화면 밖)에 있으므로 이름 칸으로 옮겨 바로 고치게 한다.
  useEffect(() => {
    if (draft.id !== undefined) nameInputRef.current?.focus();
  }, [draft.id]);

  return (
    <form
      aria-label={isEditing ? "악기 수정" : "악기 추가"}
      className="grid gap-3 border-t border-border pt-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (validation.ok) onSave(validation.input);
      }}
    >
      <SectionHeader as="h3" title={isEditing ? `${editingName} 수정` : "악기 추가"} />
      <div className="flex flex-wrap items-end gap-x-6 gap-y-3">
        <div className="grid w-full gap-1 sm:w-64">
          <Label htmlFor={nameId} className="text-sm font-medium">
            악기 이름
          </Label>
          <Input
            ref={nameInputRef}
            id={nameId}
            value={draft.name}
            maxLength={INSTRUMENT_NAME_MAX_LENGTH}
            placeholder="예: 오보에, 성악"
            aria-invalid={formError !== null}
            aria-describedby={isEditing ? helpId : undefined}
            onChange={(event) => onChange({ ...draft, name: event.target.value })}
          />
        </div>
        <fieldset className="flex h-10 items-center gap-4">
          <legend className="sr-only">수업 형태</legend>
          <LessonTypeCheckbox
            label={INSTRUMENT_LESSON_TYPE_LABELS.academy}
            checked={draft.offersAcademy}
            onCheckedChange={(offersAcademy) => onChange({ ...draft, offersAcademy })}
          />
          <LessonTypeCheckbox
            label={INSTRUMENT_LESSON_TYPE_LABELS.private}
            checked={draft.offersPrivate}
            onCheckedChange={(offersPrivate) => onChange({ ...draft, offersPrivate })}
          />
        </fieldset>
        <span className="flex gap-2">
          {isEditing ? (
            <Button type="button" variant="outline" onClick={onCancel}>
              취소
            </Button>
          ) : null}
          <Button
            type="submit"
            disabled={!validation.ok || isSaving}
            aria-describedby={formError ? errorId : undefined}
          >
            {isEditing ? "수정 저장" : "악기 추가"}
          </Button>
        </span>
      </div>
      {isEditing ? (
        <p id={helpId} className="text-sm text-muted-foreground">
          이름을 바꿔도 이미 등록된 원생·일정은 같은 악기로 이어집니다. 선생님 담당 파트는 새 이름으로 다시 골라 주세요.
          수업 형태를 끄면 새로 등록할 때만 고를 수 없고, 이미 수강 중인 원생은 그대로입니다.
        </p>
      ) : null}
      {formError ? (
        <p id={errorId} role="alert" className="text-sm text-destructive">
          {formError}
        </p>
      ) : null}
    </form>
  );
}

function LessonTypeCheckbox({
  label,
  checked,
  onCheckedChange,
}: {
  label: string;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
}) {
  return (
    <Label className="flex items-center gap-2 text-sm">
      <Checkbox aria-label={label} checked={checked} onCheckedChange={(value) => onCheckedChange(value === true)} />
      <span>{label}</span>
    </Label>
  );
}

function MoveButton({
  instrument,
  direction,
  disabled,
  onMove,
}: {
  instrument: AcademyInstrument;
  direction: "up" | "down";
  disabled: boolean;
  onMove: () => void;
}) {
  const Icon = direction === "up" ? ArrowUp : ArrowDown;

  return (
    <Button
      type="button"
      size="icon-sm"
      variant="ghost"
      aria-label={`${instrument.name} ${direction === "up" ? "위로" : "아래로"}`}
      disabled={disabled}
      onClick={onMove}
    >
      <Icon aria-hidden="true" />
    </Button>
  );
}

function describeLessonTypes(instrument: AcademyInstrument) {
  return getOfferedLessonTypes(instrument)
    .map((lessonType) => INSTRUMENT_LESSON_TYPE_LABELS[lessonType])
    .join(" · ");
}

function toDraft(instrument: AcademyInstrument): AcademyInstrumentInput {
  const { id, name, offersAcademy, offersPrivate } = instrument;

  return { id, name, offersAcademy, offersPrivate };
}

function createAccessState(academyId: string):
  | { access: AcademyInstrumentsAccess; error: null }
  | { access: null; error: Error } {
  try {
    const client = createSupabaseBrowserClient() as unknown as AcademyInstrumentsSupabaseClient;

    return { access: createAcademyInstrumentsAccess(client, academyId), error: null };
  } catch (error) {
    return { access: null, error: error instanceof Error ? error : new Error(String(error)) };
  }
}
