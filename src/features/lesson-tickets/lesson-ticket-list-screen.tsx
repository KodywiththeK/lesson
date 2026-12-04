"use client";

import { useMemo, useState, type ComponentProps } from "react";
import {
  useMutation,
  useQuery,
  useQueryClient,
  type QueryKey,
} from "@tanstack/react-query";
import { RotateCcw, TicketPlus, Undo2 } from "lucide-react";
import { toast } from "sonner";

import {
  ListFilterSelect,
  ListSearchField,
  ListStatusAlert,
} from "@/components/management/list-controls";
import { SectionCard } from "@/components/shared/section-card";
import { EmptyState } from "@/components/shared/empty-state";
import { ListPagination } from "@/components/management/list-pagination";
import { useListPaging } from "@/components/management/use-list-paging";
import { StatusTabs } from "@/components/management/status-tabs";
import {
  PageHeaderActionFallback,
  usePageHeaderActions,
} from "@/components/layout/page-actions";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Tabs, TabsContent } from "@/components/ui/tabs";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import type { CardFeeRate } from "@/domain/card-fee";
import type { ListView } from "@/domain/common-list";
import {
  DEFAULT_LESSON_TICKET_STATUS_THRESHOLDS,
  describeLessonTicketRemainingDays,
  formatLessonTicketStatus,
  getLessonTicketDueOn,
  type BuildLessonTicketListOptions,
  type LessonTicketListRow,
  type LessonTicketListSort,
  type LessonTicketStatus,
  canSplitLessonTicket,
  getPaidRemainingCount,
} from "@/domain/lesson-ticket";
import { toUserMessage } from "@/lib/errors/user-message";
import {
  adjustLessonTicket as adjustLessonTicketRpc,
  createLessonTicketListQueryKey,
  createLessonTicketListQueryOptions,
  createLessonTicketRegistrationOptionsQueryOptions,
  deleteLessonTicket as deleteLessonTicketRpc,
  getLessonTicketRefundPreview as getLessonTicketRefundPreviewRpc,
  registerLessonTicket as registerLessonTicketRpc,
  revokeServiceLessonTicket as revokeServiceLessonTicketRpc,
  splitLessonTicketSessions,
  type SplitLessonTicketSessionsClient,
  type SplitLessonTicketSessionsInput,
  type AdjustLessonTicketInput,
  type AdjustLessonTicketResult,
  type AdjustLessonTicketSupabaseClient,
  type DeleteLessonTicketInput,
  type DeleteLessonTicketResult,
  type DeleteLessonTicketSupabaseClient,
  type LessonTicketListSupabaseClient,
  type LessonTicketCancellationHistoryRow,
  type LessonTicketRefundPreview,
  type LessonTicketRefundPreviewSupabaseClient,
  type LessonTicketRegistrationOptionsSupabaseClient,
  type LessonTicketRegistrationStudentOption,
  type RegisterLessonTicketInput,
  type RegisterLessonTicketResult,
  type RegisterLessonTicketSupabaseClient,
  type RevokeServiceLessonTicketClient,
  type RevokeServiceLessonTicketInput,
} from "@/lib/api/lesson-tickets";
import { invalidateAfterLessonTicketChange } from "@/lib/api/query-invalidation";
import { queryKeys } from "@/lib/api/query-keys";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import {
  createCardFeeRatesQueryOptions,
  type CardFeeRateClient,
  type CardFeeRatesQueryOptions,
} from "@/lib/api/card-fee-rates";

import { LessonTicketAdjustDialog } from "./lesson-ticket-adjust-dialog";
import {
  LessonTicketPaymentControl,
  type LessonTicketPaymentActionInput,
} from "./lesson-ticket-payment-control";
import {
  LESSON_TICKET_PAYMENT_CHANGE_MESSAGES,
  type LessonTicketPaymentChangeAction,
} from "@/domain/lesson-ticket-payment";
import {
  applyLessonTicketPaymentChange,
  type LessonTicketPaymentSupabaseClient,
} from "@/lib/api/lesson-tickets";
import { LessonTicketDeleteDialog } from "./lesson-ticket-delete-dialog";
import { LessonTicketRegistrationForm } from "./lesson-ticket-registration-form";
import { LessonTicketServiceRevokeDialog } from "./lesson-ticket-service-revoke-dialog";
import { LessonTicketSplitDialog } from "./lesson-ticket-split-dialog";
import { LessonTicketCancellationHistory } from "./lesson-ticket-cancellation-history";

type LessonTicketListQueryOptions = {
  queryKey: QueryKey;
  queryFn: () => Promise<ListView<LessonTicketListRow>>;
};

export type LessonTicketListQueryOptionsFactory = (
  options: BuildLessonTicketListOptions,
) => LessonTicketListQueryOptions;

type LessonTicketRegistrationOptionsQueryOptions = {
  queryKey: QueryKey;
  queryFn: () => Promise<LessonTicketRegistrationStudentOption[]>;
};

export type LessonTicketRegistrationOptionsQueryFactory = (
  academyId: string,
) => LessonTicketRegistrationOptionsQueryOptions;

type LessonTicketListScreenProps = {
  academyId: string;
  today: string;
  canRecordPayment: boolean;
  queryOptionsFactory?: LessonTicketListQueryOptionsFactory;
  registrationOptionsQueryFactory?: LessonTicketRegistrationOptionsQueryFactory;
  registerLessonTicket?: (
    input: RegisterLessonTicketInput,
  ) => Promise<RegisterLessonTicketResult>;
  adjustLessonTicket?: (
    input: AdjustLessonTicketInput,
  ) => Promise<AdjustLessonTicketResult>;
  getLessonTicketRefundPreview?: (
    ticketId: string,
  ) => Promise<LessonTicketRefundPreview>;
  deleteLessonTicket?: (
    input: DeleteLessonTicketInput,
  ) => Promise<DeleteLessonTicketResult>;
  cancellationHistory?: LessonTicketCancellationHistoryRow[];
  /** 입금 상태 전환(데모·테스트 주입용). 없으면 Supabase RPC를 부른다. */
  changeLessonTicketPayment?: (input: LessonTicketPaymentChange) => Promise<void>;
  /** 카드 입금 때 고를 카드사(데모·테스트 주입용). 없으면 Supabase에서 읽는다. */
  cardFeeRatesQueryOptions?: CardFeeRatesQueryOptions;
};

export type LessonTicketPaymentChange = {
  ticketId: string;
  action: LessonTicketPaymentChangeAction;
} & LessonTicketPaymentActionInput;


type LessonTicketSupabaseClient = LessonTicketListSupabaseClient &
  LessonTicketRegistrationOptionsSupabaseClient &
  RegisterLessonTicketSupabaseClient &
  AdjustLessonTicketSupabaseClient &
  LessonTicketRefundPreviewSupabaseClient &
  DeleteLessonTicketSupabaseClient;

type SupabaseClientState =
  | {
      client: LessonTicketSupabaseClient;
      error: null;
    }
  | {
      client: null;
      error: Error;
    };

export function LessonTicketListScreen({
  academyId,
  today,
  canRecordPayment,
  queryOptionsFactory,
  registrationOptionsQueryFactory,
  registerLessonTicket,
  adjustLessonTicket,
  getLessonTicketRefundPreview,
  deleteLessonTicket,
  cancellationHistory,
  changeLessonTicketPayment,
  cardFeeRatesQueryOptions,
}: LessonTicketListScreenProps) {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [group, setGroup] = useState<"active" | "completed" | "cancelled">(
    "active",
  );
  const [activeStatus, setActiveStatus] = useState<
    "" | "normal" | "low-remaining"
  >("");
  const [sort, setSort] = useState<LessonTicketListSort>("name");
  const [isRegistrationOpen, setIsRegistrationOpen] = useState(false);
  const [deletingTicket, setDeletingTicket] =
    useState<LessonTicketListRow | null>(null);
  const { page, pageSize, goToPage, changePageSize, resetPage } =
    useListPaging();
  const hasInjectedQueryOptions = Boolean(queryOptionsFactory);
  const hasInjectedRegistrationOptions = Boolean(
    registrationOptionsQueryFactory,
  );
  const hasInjectedRegistrationMutation = Boolean(registerLessonTicket);
  const hasInjectedAdjustMutation = Boolean(adjustLessonTicket);
  const hasInjectedDeleteFlow = Boolean(
    getLessonTicketRefundPreview && deleteLessonTicket,
  );
  const supabaseClientState = useMemo(
    () =>
      hasInjectedQueryOptions &&
      hasInjectedRegistrationOptions &&
      hasInjectedRegistrationMutation &&
      hasInjectedAdjustMutation &&
      hasInjectedDeleteFlow
        ? null
        : createLessonTicketSupabaseClient(),
    [
      hasInjectedQueryOptions,
      hasInjectedRegistrationOptions,
      hasInjectedRegistrationMutation,
      hasInjectedAdjustMutation,
      hasInjectedDeleteFlow,
    ],
  );

  const currentOptions: BuildLessonTicketListOptions = {
    academyId,
    today,
    ...DEFAULT_LESSON_TICKET_STATUS_THRESHOLDS,
    search,
    filters: {
      group: group === "cancelled" ? undefined : group,
      activeStatus: group === "active" ? activeStatus || undefined : undefined,
      sort,
    },
    page,
    pageSize,
  };
  const queryOptions = queryOptionsFactory
    ? queryOptionsFactory(currentOptions)
    : createDefaultQueryOptions(
        currentOptions,
        supabaseClientState ?? createMissingSupabaseClientState(),
      );
  const lessonTicketListQuery = useQuery({
    queryKey: queryOptions.queryKey,
    queryFn: queryOptions.queryFn,
    enabled:
      group !== "cancelled" &&
      (hasInjectedQueryOptions || !supabaseClientState?.error),
  });
  const ticketListView = lessonTicketListQuery.data;
  const registrationOptionsQueryOptions = registrationOptionsQueryFactory
    ? registrationOptionsQueryFactory(academyId)
    : createDefaultRegistrationOptionsQueryOptions(
        academyId,
        supabaseClientState ?? createMissingSupabaseClientState(),
      );
  const registrationOptionsQuery = useQuery({
    queryKey: registrationOptionsQueryOptions.queryKey,
    queryFn: registrationOptionsQueryOptions.queryFn,
    enabled:
      isRegistrationOpen &&
      (hasInjectedRegistrationOptions || !supabaseClientState?.error),
  });
  const cardFeeRatesQuery = useQuery({
    ...(cardFeeRatesQueryOptions ??
      createCardFeeRatesQueryOptions(
        supabaseClientState?.client as unknown as CardFeeRateClient,
        academyId,
      )),
    enabled: Boolean(cardFeeRatesQueryOptions) || Boolean(supabaseClientState?.client),
  });
  function invalidateTicketRelatedQueries() {
    invalidateAfterLessonTicketChange(queryClient, academyId);
  }

  const registerMutation = useMutation({
    mutationFn: (input: RegisterLessonTicketInput) => {
      const register =
        registerLessonTicket ??
        createDefaultRegisterLessonTicket(
          supabaseClientState ?? createMissingSupabaseClientState(),
        );

      return register(input);
    },
    onSuccess: (result, input) => {
      setIsRegistrationOpen(false);
      toast.success(describeRegistration(result, input));
      invalidateTicketRelatedQueries();
    },
    onError: (error) => {
      toast.error("회차권 등록에 실패했습니다.", {
        description: toUserMessage(error),
      });
    },
  });
  const adjustMutation = useMutation({
    mutationFn: (input: AdjustLessonTicketInput) => {
      const adjust =
        adjustLessonTicket ??
        createDefaultAdjustLessonTicket(
          supabaseClientState ?? createMissingSupabaseClientState(),
        );

      return adjust(input);
    },
    onSuccess: () => {
      toast.success("회차권을 수정했습니다.");
      invalidateTicketRelatedQueries();
    },
    onError: (error) => {
      toast.error("회차권 수정에 실패했습니다.", {
        description: toUserMessage(error),
      });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (input: DeleteLessonTicketInput) => {
      const remove =
        deleteLessonTicket ??
        createDefaultDeleteLessonTicket(
          supabaseClientState ?? createMissingSupabaseClientState(),
        );

      return remove(input);
    },
    onSuccess: (result) => {
      setDeletingTicket(null);
      toast.success(describeDeletion(result));
      invalidateTicketRelatedQueries();
    },
    onError: (error) => {
      toast.error("회차권 환불·취소에 실패했습니다.", {
        description: toUserMessage(error),
      });
    },
  });
  const paymentMutation = useMutation({
    mutationFn: (input: LessonTicketPaymentChange) =>
      (changeLessonTicketPayment ??
        createDefaultChangeLessonTicketPayment(academyId, supabaseClientState ?? createMissingSupabaseClientState()))(input),
    onSuccess: (_result, input) => {
      toast.success(LESSON_TICKET_PAYMENT_CHANGE_MESSAGES[input.action]);
      invalidateTicketRelatedQueries();
    },
    onError: (error) => {
      toast.error("회차권 입금 상태를 바꾸지 못했습니다.", { description: toUserMessage(error) });
    },
  });
  const splitMutation = useMutation({
    mutationFn: (input: SplitLessonTicketSessionsInput) =>
      splitLessonTicketSessions(
        (supabaseClientState ?? createMissingSupabaseClientState())
          .client as unknown as SplitLessonTicketSessionsClient,
        input,
      ),
    onSuccess: (_result, input) => {
      toast.success(`결제 회차 ${input.count}회를 반 회차 ${input.count * 2}개로 나눴습니다.`);
      invalidateTicketRelatedQueries();
    },
    onError: (error) =>
      toast.error("회차 나누기에 실패했습니다.", { description: toUserMessage(error) }),
  });
  const serviceRevokeMutation = useMutation({
    mutationFn: (input: RevokeServiceLessonTicketInput) =>
      revokeServiceLessonTicketRpc(
        (supabaseClientState ?? createMissingSupabaseClientState())
          .client as unknown as RevokeServiceLessonTicketClient,
        input,
      ),
    onSuccess: (count) => {
      toast.success(`미사용 서비스 ${count}회를 회수했습니다.`);
      invalidateTicketRelatedQueries();
    },
    onError: (error) =>
      toast.error("서비스 회차 회수에 실패했습니다.", {
        description: toUserMessage(error),
      }),
  });
  const loadRefundPreview =
    getLessonTicketRefundPreview ??
    createDefaultRefundPreviewLoader(
      academyId,
      supabaseClientState ?? createMissingSupabaseClientState(),
    );

  const registrationAction = useMemo(
    () => (
      <Dialog open={isRegistrationOpen} onOpenChange={setIsRegistrationOpen}>
        <DialogTrigger asChild>
          <Button type="button">
            <TicketPlus aria-hidden="true" />
            회차권 등록
          </Button>
        </DialogTrigger>
        <DialogContent className="max-h-[min(90dvh,42rem)] w-[calc(100vw-2rem)] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>회차권 등록</DialogTitle>
            <DialogDescription>
              개인레슨 회차권을 새 구매 건으로 등록합니다.
            </DialogDescription>
          </DialogHeader>
          <LessonTicketRegistrationForm
            academyId={academyId}
            today={today}
            options={registrationOptionsQuery.data ?? []}
            isLoading={registrationOptionsQuery.isLoading}
            error={
              registrationOptionsQuery.isError
                ? registrationOptionsQuery.error
                : null
            }
            isSaving={registerMutation.isPending}
            canRecordPayment={canRecordPayment}
            onSubmit={(input) => registerMutation.mutate(input)}
          />
        </DialogContent>
      </Dialog>
    ),
    [
      academyId,
      canRecordPayment,
      isRegistrationOpen,
      registerMutation,
      registrationOptionsQuery.data,
      registrationOptionsQuery.error,
      registrationOptionsQuery.isError,
      registrationOptionsQuery.isLoading,
      today,
    ],
  );
  const isHeaderActionMounted = usePageHeaderActions(registrationAction);

  function changeSearch(nextSearch: string) {
    setSearch(nextSearch);
    resetPage();
  }

  function changeGroup(nextGroup: "active" | "completed" | "cancelled") {
    setGroup(nextGroup);
    setActiveStatus("");
    resetPage();
  }

  function resetFilters() {
    setSearch("");
    setGroup("active");
    setActiveStatus("");
    setSort("name");
    resetPage();
  }

  return (
    <section className="grid gap-4" aria-label="회차권 목록">
      <PageHeaderActionFallback isMounted={isHeaderActionMounted}>
        {registrationAction}
      </PageHeaderActionFallback>

      <SectionCard padded={false}>
        <Tabs
          value={group}
          onValueChange={(value) => changeGroup(value as typeof group)}
          className="gap-0"
        >
          <StatusTabs
            label="회차권 상태"
            className="mx-4 mt-4 w-[calc(100%-2rem)]"
            options={[
              {
                value: "active",
                label: "사용중",
                dotClassName: "bg-success",
              },
              {
                value: "completed",
                label: "사용완료",
                dotClassName: "bg-destructive",
              },
              {
                value: "cancelled",
                label: "사용취소",
                dotClassName: "bg-muted-foreground",
              },
            ]}
          />
          <TabsContent value={group} className="mt-0">
            {/* 폰에서는 검색·초기화를 한 줄 전체로, 두 선택 칸은 나란히 둔다. */}
            <div className="grid grid-cols-2 gap-3 border-b border-border p-4 lg:grid-cols-[minmax(12rem,1fr)_12rem_12rem_auto]">
              <div className="col-span-2 sm:col-span-1">
                <ListSearchField
                  label="회차권 검색"
                  value={search}
                  onChange={changeSearch}
                  placeholder="원생명, 악기, 등록일, 만료일, 상태"
                />
              </div>
              {group === "active" ? (
                <ListFilterSelect
                  label="사용중 상세 필터"
                  value={activeStatus}
                  options={[
                    { value: "normal", label: "정상" },
                    { value: "low-remaining", label: "잔여 부족" },
                  ]}
                  onChange={(value) => {
                    setActiveStatus(value as typeof activeStatus);
                    resetPage();
                  }}
                />
              ) : null}
              <Label className="grid gap-1 text-sm font-medium">
                <span>정렬</span>
                <NativeSelect
                  aria-label="정렬"
                  className="w-full"
                  value={sort}
                  onChange={(event) => {
                    setSort(event.target.value as LessonTicketListSort);
                    resetPage();
                  }}
                >
                  <NativeSelectOption value="name">이름순</NativeSelectOption>
                  <NativeSelectOption value="registered-desc">등록일 최신순</NativeSelectOption>
                  <NativeSelectOption value="registered-asc">등록일 오래된순</NativeSelectOption>
                </NativeSelect>
              </Label>
              <Button
                type="button"
                variant="outline"
                className="col-span-2 self-end sm:col-span-1"
                onClick={resetFilters}
              >
                <RotateCcw aria-hidden="true" />
                초기화
              </Button>
            </div>

            {!hasInjectedQueryOptions && supabaseClientState?.error ? (
              <ListStatusAlert
                message="회차권 목록을 불러오지 못했습니다."
                detail={toUserMessage(supabaseClientState.error)}
              />
            ) : null}

            {lessonTicketListQuery.isError ? (
              <ListStatusAlert
                message="회차권 목록을 불러오지 못했습니다."
                detail={toUserMessage(lessonTicketListQuery.error)}
              />
            ) : null}

            {lessonTicketListQuery.isLoading ? (
              <EmptyState>회차권 목록을 불러오는 중입니다.</EmptyState>
            ) : null}

            {group === "cancelled" ? (
              <LessonTicketCancellationHistory
                academyId={academyId}
                search={search}
                client={supabaseClientState?.client ?? null}
                rows={cancellationHistory}
                page={page}
                pageSize={pageSize}
                onPageChange={goToPage}
                onPageSizeChange={changePageSize}
              />
            ) : null}
            {group !== "cancelled" &&
            ticketListView &&
            !lessonTicketListQuery.isError ? (
              <>
                <LessonTicketTable
                  isChangingPayment={paymentMutation.isPending}
                  cardFeeRates={cardFeeRatesQuery.data}
                  cardFeeRatesUnavailable={cardFeeRatesQuery.isLoading || cardFeeRatesQuery.isError}
                  onChangePayment={(input) => paymentMutation.mutateAsync(input)}
                  tickets={ticketListView.items}
                  today={today}
                  isAdjusting={adjustMutation.isPending}
                  isRevokingService={serviceRevokeMutation.isPending}
                  // 데모(주입된 데이터)에서는 서버가 없어 나누기를 보여 주지 않는다.
                  onSplit={supabaseClientState ? (ticket, count, reason, onSaved) =>
                    splitMutation.mutate(
                      { academyId, ticketId: ticket.ticketId, count, reason },
                      { onSuccess: onSaved },
                    ) : undefined}
                  isSplitting={splitMutation.isPending}
                  onAdjust={(ticket, input, onSaved) =>
                    adjustMutation.mutate(
                      { ...input, academyId, ticketId: ticket.ticketId },
                      { onSuccess: onSaved },
                    )
                  }
                  onDelete={setDeletingTicket}
                  onRevokeService={(ticket, count, reason, onSaved) =>
                    serviceRevokeMutation.mutate(
                      { academyId, ticketId: ticket.ticketId, count, reason },
                      { onSuccess: onSaved },
                    )
                  }
                />
                <ListPagination
                  itemLabel="회차권"
                  countUnit="개"
                  view={ticketListView}
                  onPageChange={goToPage}
                  onPageSizeChange={changePageSize}
                />
              </>
            ) : null}
          </TabsContent>
        </Tabs>
      </SectionCard>

      <LessonTicketDeleteDialog
        ticket={deletingTicket}
        loadPreview={loadRefundPreview}
        isDeleting={deleteMutation.isPending}
        onClose={() => setDeletingTicket(null)}
        onConfirm={(ticket, mode) =>
          deleteMutation.mutate({ academyId, ticketId: ticket.ticketId, mode })
        }
      />
    </section>
  );
}

function createDefaultQueryOptions(
  options: BuildLessonTicketListOptions,
  supabaseClientState: SupabaseClientState,
): LessonTicketListQueryOptions {
  if (supabaseClientState.error) {
    return {
      queryKey: createLessonTicketListQueryKey(options),
      queryFn: async () => {
        throw supabaseClientState.error;
      },
    };
  }

  return createLessonTicketListQueryOptions(
    supabaseClientState.client,
    options,
  );
}

function createDefaultRegistrationOptionsQueryOptions(
  academyId: string,
  supabaseClientState: SupabaseClientState,
): LessonTicketRegistrationOptionsQueryOptions {
  if (supabaseClientState.error) {
    return {
      queryKey: queryKeys.lessonTickets.registrationOptions(academyId),
      queryFn: async () => {
        throw supabaseClientState.error;
      },
    };
  }

  return createLessonTicketRegistrationOptionsQueryOptions(
    supabaseClientState.client,
    academyId,
  );
}

function createDefaultRegisterLessonTicket(
  supabaseClientState: SupabaseClientState,
) {
  if (supabaseClientState.error) {
    return async (): Promise<RegisterLessonTicketResult> => {
      throw supabaseClientState.error;
    };
  }

  return (input: RegisterLessonTicketInput) =>
    registerLessonTicketRpc(supabaseClientState.client, input);
}

function createDefaultAdjustLessonTicket(
  supabaseClientState: SupabaseClientState,
) {
  if (supabaseClientState.error) {
    return async (): Promise<AdjustLessonTicketResult> => {
      throw supabaseClientState.error;
    };
  }

  return (input: AdjustLessonTicketInput) =>
    adjustLessonTicketRpc(supabaseClientState.client, input);
}

function createDefaultDeleteLessonTicket(
  supabaseClientState: SupabaseClientState,
) {
  if (supabaseClientState.error) {
    return async (): Promise<DeleteLessonTicketResult> => {
      throw supabaseClientState.error;
    };
  }

  return (input: DeleteLessonTicketInput) =>
    deleteLessonTicketRpc(supabaseClientState.client, input);
}

function createDefaultRefundPreviewLoader(
  academyId: string,
  supabaseClientState: SupabaseClientState,
) {
  if (supabaseClientState.error) {
    return async (): Promise<LessonTicketRefundPreview> => {
      throw supabaseClientState.error;
    };
  }

  return (ticketId: string) =>
    getLessonTicketRefundPreviewRpc(supabaseClientState.client, {
      academyId,
      ticketId,
    });
}

function describeDeletion(result: DeleteLessonTicketResult) {
  if (result.mode === "mistake") {
    return "회차권을 취소했습니다. 입금된 수입 내역이 있으면 함께 지웠습니다.";
  }

  const amount = result.refundAmount.toLocaleString("ko-KR");

  if (!result.refunded) {
    return "회차권을 환불 상태로 바꿨습니다. 환불할 금액이 없어 수입 내역은 그대로입니다.";
  }

  return result.ledgerChanged
    ? `회차권을 환불 처리했습니다. ${amount}원을 환불했습니다.`
    : `회차권을 환불 상태로 바꿨습니다. 입금 전이라 수입 내역은 그대로이며 규정상 환불 금액은 ${amount}원입니다.`;
}

function describeRegistration(
  result: RegisterLessonTicketResult,
  input: RegisterLessonTicketInput,
) {
  return `새 회차권 ${input.grantedCount}회를 등록했습니다. 만료일은 ${result.validUntil}입니다.`;
}

function createLessonTicketSupabaseClient(): SupabaseClientState {
  try {
    const client: unknown = createSupabaseBrowserClient();

    return {
      client: client as LessonTicketSupabaseClient,
      error: null,
    };
  } catch (error) {
    return {
      client: null,
      error: error instanceof Error ? error : new Error(String(error)),
    };
  }
}

function createMissingSupabaseClientState(): SupabaseClientState {
  return {
    client: null,
    error: new Error("Supabase client 상태를 만들지 못했습니다."),
  };
}

function LessonTicketTable({
  tickets,
  today,
  cardFeeRates,
  cardFeeRatesUnavailable,
  isChangingPayment,
  onChangePayment,
  isAdjusting,
  isRevokingService,
  onAdjust,
  onDelete,
  onRevokeService,
  onSplit,
  isSplitting = false,
}: {
  tickets: LessonTicketListRow[];
  today: string;
  cardFeeRates?: CardFeeRate[];
  cardFeeRatesUnavailable: boolean;
  isChangingPayment: boolean;
  onChangePayment: (input: LessonTicketPaymentChange) => Promise<unknown>;
  isAdjusting: boolean;
  isRevokingService: boolean;
  onAdjust: ComponentProps<typeof LessonTicketAdjustDialog>["onAdjust"];
  onDelete: (ticket: LessonTicketListRow) => void;
  onRevokeService: (
    ticket: LessonTicketListRow,
    count: number,
    reason: string,
    onSaved: () => void,
  ) => void;
  onSplit?: (
    ticket: LessonTicketListRow,
    count: number,
    reason: string,
    onSaved: () => void,
  ) => void;
  isSplitting?: boolean;
}) {
  if (tickets.length === 0) {
    return <EmptyState>조건에 맞는 회차권이 없습니다.</EmptyState>;
  }

  return (
    <Table aria-label="회차권 목록" className="lg:min-w-[60rem]" mobileLayout="compact">
      <TableHeader>
        <TableRow>
          <TableHead>원생</TableHead>
          <TableHead>악기</TableHead>
          <TableHead>총 부여</TableHead>
          <TableHead>사용</TableHead>
          <TableHead>잔여</TableHead>
          <TableHead>등록일</TableHead>
          <TableHead>만료일</TableHead>
          <TableHead>남은 일수</TableHead>
          <TableHead>상태</TableHead>
          <TableHead>입금 상태</TableHead>
          <TableHead>관리</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {tickets.map((ticket) => {
          const needsAttention = hasLowOrNoRemaining(ticket);
          // 서비스 회차가 없으면 '유료 n회 · 서비스 0회'는 같은 숫자를 한 번 더 쓰는 것이라 숨긴다.
          const hasService = (ticket.serviceTotalCount ?? 0) > 0;

          return (
            <TableRow
              key={ticket.ticketId}
              className={needsAttention ? "bg-destructive/5" : undefined}
            >
              <TableCell label="원생" mobile="title" className="font-medium">
                {ticket.studentName}
              </TableCell>
              <TableCell label="악기" mobile="subtitle">{ticket.instrumentName}</TableCell>
              <TableCell label="총 부여" mobile="third">
                {formatCount(ticket.totalGrantedCount)}
                {hasService ? (
                  <PaidServiceBreakdown
                    paid={ticket.totalGrantedCount - (ticket.serviceTotalCount ?? 0)}
                    service={ticket.serviceTotalCount ?? 0}
                  />
                ) : null}
              </TableCell>
              <TableCell label="사용" mobile="third">
                {formatCount(ticket.totalGrantedCount - ticket.remainingCount)}
              </TableCell>
              <TableCell
                label="잔여"
                mobile="third"
                className={
                  needsAttention ? "font-semibold text-destructive" : undefined
                }
              >
                {formatCount(ticket.remainingCount)}
                {hasService ? (
                  <PaidServiceBreakdown
                    paid={getPaidRemainingCount(ticket)}
                    service={ticket.serviceRemainingCount ?? 0}
                  />
                ) : null}
              </TableCell>
              <TableCell label="등록일" mobile="third">{ticket.registeredAt}</TableCell>
              <TableCell label="만료일" mobile="third">{ticket.validUntil}</TableCell>
              <TableCell label="남은 일수" mobile="third">
                {describeLessonTicketRemainingDays(ticket.validUntil, today)}
              </TableCell>
              <TableCell label="상태" mobile="aside">
                <span className="flex flex-wrap gap-1">
                  {ticket.statuses.length > 0 ? (
                    ticket.statuses.map((status) => (
                      <Badge key={status} variant={getStatusVariant(status)}>
                        {formatLessonTicketStatus(status)}
                      </Badge>
                    ))
                  ) : (
                    <Badge variant="secondary">정상</Badge>
                  )}
                </span>
              </TableCell>
              <TableCell label="입금 상태" mobile="full">
                <LessonTicketPaymentControl
                  ticket={{
                    ticketId: ticket.ticketId,
                    studentName: ticket.studentName,
                    instrumentName: ticket.instrumentName,
                    paymentStatus: ticket.paymentStatus ?? "paid",
                    dueOn: getLessonTicketDueOn(ticket),
                    isService: ticket.totalGrantedCount === (ticket.serviceTotalCount ?? 0),
                    legacyMerged: ticket.legacyMerged,
                    paymentMethod: ticket.paymentMethod,
                  }}
                  today={today}
                  canManage
                  cardFeeRates={cardFeeRates}
                  cardFeeRatesUnavailable={cardFeeRatesUnavailable}
                  pending={isChangingPayment}
                  onAction={async (action, input) => {
                    await onChangePayment({ ticketId: ticket.ticketId, action, ...input });
                  }}
                />
              </TableCell>
              <TableCell label="관리" mobile="full">
                <span className="flex flex-wrap gap-2">
                  {ticket.totalGrantedCount >
                  (ticket.serviceTotalCount ?? 0) ? (
                    <LessonTicketAdjustDialog
                      ticket={ticket}
                      isSaving={isAdjusting}
                      onAdjust={onAdjust}
                    />
                  ) : null}
                  {onSplit && canSplitLessonTicket(ticket) ? (
                    <LessonTicketSplitDialog
                      ticket={ticket}
                      isSaving={isSplitting}
                      onSplit={(count, reason, onSaved) => onSplit(ticket, count, reason, onSaved)}
                    />
                  ) : null}
                  {(ticket.serviceRemainingCount ?? 0) > 0 ? (
                    <LessonTicketServiceRevokeDialog
                      ticket={ticket}
                      isSaving={isRevokingService}
                      onRevoke={(count, reason, onSaved) =>
                        onRevokeService(ticket, count, reason, onSaved)
                      }
                    />
                  ) : null}
                  {ticket.totalGrantedCount >
                  (ticket.serviceTotalCount ?? 0) ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      aria-label={`${ticket.studentName} ${ticket.instrumentName} 회차권 환불·취소`}
                      onClick={() => onDelete(ticket)}
                    >
                      <Undo2 aria-hidden="true" />
                      환불·취소
                    </Button>
                  ) : null}
                </span>
              </TableCell>
            </TableRow>
          );
        })}
      </TableBody>
    </Table>
  );
}

function PaidServiceBreakdown({ paid, service }: { paid: number; service: number }) {
  return (
    <span className="block text-xs font-normal whitespace-normal text-muted-foreground">
      유료 {formatCount(paid)} · 서비스 {formatCount(service)}
    </span>
  );
}

/** 잔여 부족·소진·이미 만료된 회차권만 강조한다. */
function hasLowOrNoRemaining(ticket: LessonTicketListRow) {
  return (
    ticket.statuses.includes("low-remaining") ||
    ticket.statuses.includes("exhausted") ||
    ticket.statuses.includes("expired")
  );
}

function getStatusVariant(status: LessonTicketStatus) {
  return status === "expired" ? "secondary" : "destructive";
}

function formatCount(count: number) {
  return `${count}회`;
}

function createDefaultChangeLessonTicketPayment(academyId: string, state: SupabaseClientState) {
  return async (input: LessonTicketPaymentChange) => {
    if (!state.client) {
      throw state.error;
    }

    await applyLessonTicketPaymentChange(state.client as unknown as LessonTicketPaymentSupabaseClient, { academyId, ...input });
  };
}
