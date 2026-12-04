"use client";

import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import { ListStatusAlert } from "@/components/management/list-controls";
import { useListPaging } from "@/components/management/use-list-paging";
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@/components/ui/tabs";
import type {
  StatusManagementEntityType,
  StudentManagedStatus,
  TeacherManagedStatus,
} from "@/domain/status-management";
import { invalidateAfterPeopleChange } from "@/lib/api/query-invalidation";
import { updateStudentStatus as updateStudentStatusApi } from "@/lib/api/students";
import { updateTeacherStatus as updateTeacherStatusApi } from "@/lib/api/teachers";
import type {
  DemoStudentStatusInput,
  DemoTeacherStatusInput,
} from "@/lib/demo/academy-demo-state";
import { toUserMessage } from "@/lib/errors/user-message";

import { ManagedStatusPanel } from "./managed-status-panel";
import {
  createDefaultStudentQueryOptions,
  createDefaultTeacherQueryOptions,
  createMissingSupabaseClientState,
  createStatusManagementSupabaseClient,
  type StatusManagementQueryOptions,
  type StudentStatusOptions,
  type TeacherStatusOptions,
} from "./status-management-query-options";
import { StatusTransitionDialog } from "./status-transition-dialog";
import { requiresStatusReason, type PendingTransition } from "./status-transitions";

export type StatusManagementScreenProps = {
  academyId: string;
  academyName: string;
  studentQueryOptionsFactory?: (
    options: StudentStatusOptions,
  ) => StatusManagementQueryOptions;
  teacherQueryOptionsFactory?: (
    options: TeacherStatusOptions,
  ) => StatusManagementQueryOptions;
  updateStudentStatus?: (input: DemoStudentStatusInput) => void | Promise<void>;
  updateTeacherStatus?: (input: DemoTeacherStatusInput) => void | Promise<void>;
};

const studentStatusTabs = [
  { value: "suspended" as const, label: "휴원" },
  { value: "withdrawn" as const, label: "퇴원" },
];

const teacherStatusTabs = [
  { value: "on_leave" as const, label: "휴직" },
  { value: "resigned" as const, label: "퇴사" },
];

export function StatusManagementScreen({
  academyId,
  studentQueryOptionsFactory,
  teacherQueryOptionsFactory,
  updateStudentStatus,
  updateTeacherStatus,
}: StatusManagementScreenProps) {
  const queryClient = useQueryClient();
  const { page, pageSize, goToPage, changePageSize, resetPage } =
    useListPaging();
  const [search, setSearch] = useState("");
  const [entityType, setEntityType] =
    useState<StatusManagementEntityType>("student");
  const [studentStatus, setStudentStatus] =
    useState<StudentManagedStatus>("suspended");
  const [teacherStatus, setTeacherStatus] =
    useState<TeacherManagedStatus>("on_leave");
  const [pendingTransition, setPendingTransition] =
    useState<PendingTransition | null>(null);
  const [reason, setReason] = useState("");
  const hasInjectedFactories = Boolean(
    studentQueryOptionsFactory && teacherQueryOptionsFactory,
  );
  const supabaseClientState = useMemo(
    () =>
      hasInjectedFactories ? null : createStatusManagementSupabaseClient(),
    [hasInjectedFactories],
  );

  const listConditions = { academyId, search, page, pageSize };
  const studentOptions: StudentStatusOptions = {
    ...listConditions,
    status: studentStatus,
  };
  const teacherOptions: TeacherStatusOptions = {
    ...listConditions,
    status: teacherStatus,
  };
  const activeOptions =
    entityType === "student"
      ? studentQueryOptionsFactory?.(studentOptions) ??
        createDefaultStudentQueryOptions(
          studentOptions,
          supabaseClientState ?? createMissingSupabaseClientState(),
        )
      : teacherQueryOptionsFactory?.(teacherOptions) ??
        createDefaultTeacherQueryOptions(
          teacherOptions,
          supabaseClientState ?? createMissingSupabaseClientState(),
        );
  const activeListKind = `${entityType}:${
    entityType === "student" ? studentStatus : teacherStatus
  }`;
  const statusQuery = useQuery({
    queryKey: activeOptions.queryKey,
    queryFn: activeOptions.queryFn,
    enabled: hasInjectedFactories || !supabaseClientState?.error,
    meta: { listKind: activeListKind },
    // 같은 목록의 페이지·검색 이동 중에는 이전 결과를 유지하고, 다른 탭의 목록은 보여주지 않는다.
    placeholderData: (previousData, previousQuery) =>
      previousQuery?.meta?.listKind === activeListKind ? previousData : undefined,
  });

  const statusMutation = useMutation({
    mutationFn: async (transition: PendingTransition & { reason?: string }) => {
      const changedAt = new Date().toISOString();

      if (transition.entityType === "student") {
        const input = {
          academyId,
          studentId: transition.entityId,
          status: transition.toStatus as "enrolled" | "suspended" | "withdrawn",
          changedAt,
          reason: transition.reason,
        };

        if (updateStudentStatus) {
          await updateStudentStatus(input);
          return;
        }

        if (!supabaseClientState?.client) {
          throw new Error("Supabase client 상태를 만들지 못했습니다.");
        }

        await updateStudentStatusApi(supabaseClientState.client, input);
        return;
      }

      const input = {
        academyId,
        teacherId: transition.entityId,
        status: transition.toStatus as "employed" | "on_leave" | "resigned",
        changedAt,
        reason: transition.reason,
      };

      if (updateTeacherStatus) {
        await updateTeacherStatus(input);
        return;
      }

      if (!supabaseClientState?.client) {
        throw new Error("Supabase client 상태를 만들지 못했습니다.");
      }

      await updateTeacherStatusApi(supabaseClientState.client, input);
    },
    onSuccess: () => {
      setPendingTransition(null);
      setReason("");
      toast.success("상태를 변경했습니다.");
      invalidateAfterPeopleChange(queryClient, academyId);
    },
    onError: (error) => {
      toast.error("상태 변경에 실패했습니다.", {
        description: toUserMessage(error),
      });
    },
  });

  const hasSearch = search.trim() !== "";
  const sharedPanelProps = {
    search,
    onSearchChange: (nextSearch: string) => {
      setSearch(nextSearch);
      resetPage();
    },
    view: statusQuery.data,
    isLoading: statusQuery.isLoading,
    error: statusQuery.error,
    onPageChange: goToPage,
    onPageSizeChange: changePageSize,
    onTransition: setPendingTransition,
  };

  return (
    <section className="grid gap-4" aria-label="휴원/퇴원 관리">
      <Tabs
        value={entityType}
        onValueChange={(value) => {
          setEntityType(value as StatusManagementEntityType);
          resetPage();
        }}
      >
        <TabsList aria-label="관리 대상">
          <TabsTrigger value="student">원생</TabsTrigger>
          <TabsTrigger value="teacher">선생님</TabsTrigger>
        </TabsList>

        <TabsContent value="student" className="mt-4">
          <ManagedStatusPanel
            {...sharedPanelProps}
            tabs={studentStatusTabs}
            value={studentStatus}
            onValueChange={(nextStatus) => {
              setStudentStatus(nextStatus);
              resetPage();
            }}
            itemLabel="원생"
            emptyMessage={
              hasSearch
                ? "조건에 맞는 원생이 없습니다."
                : "휴원/퇴원 관리 대상 원생이 없습니다."
            }
          />
        </TabsContent>

        <TabsContent value="teacher" className="mt-4">
          <ManagedStatusPanel
            {...sharedPanelProps}
            tabs={teacherStatusTabs}
            value={teacherStatus}
            onValueChange={(nextStatus) => {
              setTeacherStatus(nextStatus);
              resetPage();
            }}
            itemLabel="선생님"
            emptyMessage={
              hasSearch
                ? "조건에 맞는 선생님이 없습니다."
                : "휴직/퇴사 관리 대상 선생님이 없습니다."
            }
          />
        </TabsContent>
      </Tabs>

      <StatusTransitionDialog
        transition={pendingTransition}
        reason={reason}
        isPending={statusMutation.isPending}
        onReasonChange={setReason}
        onOpenChange={(open) => {
          if (!open) {
            setPendingTransition(null);
            setReason("");
          }
        }}
        onConfirm={() => {
          if (!pendingTransition) {
            return;
          }

          statusMutation.mutate({
            ...pendingTransition,
            reason: requiresStatusReason(pendingTransition.toStatus)
              ? reason.trim() || undefined
              : undefined,
          });
        }}
      />

      {!hasInjectedFactories && supabaseClientState?.error ? (
        <ListStatusAlert
          message="휴원/퇴원 목록을 불러오지 못했습니다."
          detail={toUserMessage(supabaseClientState.error)}
        />
      ) : null}
    </section>
  );
}
