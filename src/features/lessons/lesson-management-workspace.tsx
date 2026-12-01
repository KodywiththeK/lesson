"use client";

import {
  QueryClient,
  QueryClientProvider,
  useMutation,
  useQuery,
  useQueryClient,
  type QueryKey,
} from "@tanstack/react-query";
import { CalendarPlus, Search, Send, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";

import { ListStatusAlert } from "@/components/management/list-controls";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { usePageHeaderActions } from "@/components/layout/page-actions";
import {
  checkAcademyLessonEditable,
  formatAcademyLessonOriginLabel,
  type DailyAcademyAttendanceRow,
  type DailyAcademyAttendanceSheet,
} from "@/domain/academy-lesson-attendance";
import {
  countAttendeesByDate,
  type AcademySheetsByDate,
} from "@/domain/academy-lesson-sheets";
import {
  findMakeupWindowMonths,
  findRegularWeekdays,
  recommendMakeupDates,
} from "@/domain/academy-makeup-recommendation";
import { buildWeekdayAttendanceSummary } from "@/domain/academy-weekday-summary";
import { compareKoreanNames } from "@/domain/common-list";
import { getDefaultInstrumentColor } from "@/domain/instrument-color";
import {
  buildMonthlyAcademyAbsences,
  buildMonthlyPrivateAbsences,
} from "@/domain/monthly-lesson-absence";
import { appendMonthlyMemoLine } from "@/domain/monthly-memo";
import { toUserMessage } from "@/lib/errors/user-message";
import type { AcademyLessonAttendanceSupabaseClient } from "@/lib/api/academy-lessons";
import {
  buildPrivateLessonSessionLabels,
  buildPrivateLessonStudentSearchResults,
  describePrivateAttendanceCancellation,
  type PrivateLesson,
  type PrivateLessonStatus,
} from "@/domain/private-lesson";
import type {
  CancelPrivateLessonAttendanceInput,
  CancelPrivateLessonAttendanceSupabaseClient,
  MarkPrivateLessonAttendanceSupabaseClient,
  PrivateLessonMutationSupabaseClient,
  RegisterPrivateLessonEventInput,
} from "@/lib/api/private-lessons";
import {
  cancelPrivateLessonAttendance,
  deletePrivateLessonEvent,
  markPrivateLessonAttendance,
  updatePrivateLessonEvent,
  savePrivateLessonWithHalfChange,
  type EditPrivateLessonInput,
  type PrivateLessonHalfChangeClient,
} from "@/lib/api/private-lessons";
import {
  createAssignedLessonTicketBalancesQueryOptions,
  type AssignedLessonTicketBalance,
  type AssignedLessonTicketBalanceSupabaseClient,
} from "@/lib/api/lesson-tickets";
import {
  createAcademyLessonEvent,
  createLessonWorkspaceQueryOptions,
  fetchPreparedAttendeeCounts,
  type CreateAcademyLessonEventInput,
  type LessonWorkspaceSupabaseClient,
  fetchKoreanHolidays,
} from "@/lib/api/lesson-workspace";
import {
  createLessonCalendarMemo,
  deleteLessonCalendarMemo,
  updateLessonCalendarMemo,
  type LessonCalendarMemo,
  type LessonMemoSupabaseClient,
  type LessonCalendarMemoPayload,
  type UpdateLessonCalendarMemoInput,
} from "@/lib/api/lesson-memos";
import { queryKeys } from "@/lib/api/query-keys";
import { fetchAcademyProfile, type AcademyProfileSupabaseClient } from "@/lib/api/academy-profile";
import { useOperatingWeekdays } from "@/features/settings/use-operating-weekdays";
import {
  fetchAcademyClosures, fetchAcademyInstrumentColors,
  type LessonCalendarSettingsClient,
} from "@/lib/api/lesson-calendar-settings";
import type { LessonWorkspaceDemoData } from "@/lib/demo/lesson-demo-data";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { AcademyAbsenceDialog } from "@/features/lessons/academy-absence-dialog";
import { AcademyAbsenceResolutionDialog } from "@/features/lessons/academy-absence-resolution-dialog";
import { AcademyDayAttendanceDialog } from "@/features/lessons/academy-day-attendance-dialog";
import { AcademyLessonDeleteDialog } from "@/features/lessons/academy-lesson-delete-dialog";
import { AcademyLessonEventDialog } from "@/features/lessons/academy-lesson-event-dialog";
import { AcademyLessonDayView } from "@/features/lessons/academy-lesson-day-view";
import { LessonStudentPresence } from "@/features/lessons/lesson-student-presence";
import { buildPresenceRoster } from "@/domain/student-presence";
import type { StudentPresenceSupabaseClient } from "@/lib/api/student-presence";
import { MoveAcademyLessonDialog } from "@/features/lessons/academy-move-dialog";
import { AcademyWeekdaySummary } from "@/features/lessons/academy-weekday-summary";
import { LessonMonthCalendar } from "@/features/lessons/lesson-month-calendar";
import { LessonAuditHistory } from "@/features/lessons/lesson-audit-history";
import { lessonAuditQueryKey, type LessonAuditSupabaseClient } from "@/lib/api/lesson-audit";
import { LessonMonthlyNoteDialog } from "@/features/lessons/lesson-monthly-note";
import { useAcademyLessonActions } from "@/features/lessons/use-academy-lesson-actions";
import { useLessonMonthlyNote } from "@/features/lessons/use-lesson-monthly-note";
import type { LessonMonthlyNoteSupabaseClient } from "@/lib/api/lesson-monthly-notes";
import {
  LessonToolbar,
  LessonViewTabs,
} from "@/features/lessons/lesson-toolbar";
import { PrivateAbsenceDialog } from "@/features/lessons/private-absence-dialog";
import { PrivateDayAttendanceDialog } from "@/features/lessons/private-day-attendance-dialog";
import { PrivateLessonDayView } from "@/features/lessons/private-lesson-day-view";
import { PrivateLessonEditDialog } from "@/features/lessons/private-lesson-edit-dialog";
import { ScheduleDialog } from "@/features/lessons/private-schedule-dialog";
import { PrivateLessonStudentSearchDialog } from "@/features/lessons/private-student-search-dialog";
import {
  indexSheets,
  appendAcademyAttendanceRow,
  createEmptySheet,
  updateSelectedDate,
  updateSelectedMonth,
  createEmptyWorkspaceData,
  toAcademyCalendarEvent,
  toPrivateCalendarEvent,
  compareCalendarEvents,
  compareAcademyAttendanceRows,
  comparePrivateLessonsByTime,
  toRegisteredPrivateLesson,
  describePrivateAttendanceMark,
  toPrivateAbsenceReason,
  toCalendarAriaLabel,
  getTodayDate,
  toSeoulDate,
  toSeoulHourMinute,
  createMoveLessonDraft,
  invalidateMovedLessonMonths,
} from "@/features/lessons/workspace-helpers";
import {
  getLessonMemosForDate,
  toMemoCountMap,
  toLocalLessonCalendarMemo,
  applyLessonCalendarMemoUpdate,
  toAcademyMemoTargetOptions,
  toPrivateMemoTargetOptions,
} from "@/features/lessons/workspace-memo-helpers";
import type {
  AbsenceResolutionDraft,
  DeleteLessonDraft,
  MoveLessonDraft,
  LessonTab,
  LessonView,
} from "@/features/lessons/workspace-types";

import { PrivateLessonRegistrationScreen } from "../private-lessons/private-lesson-registration-screen";

export type { LessonRouteKind } from "@/features/lessons/workspace-types";

type LessonManagementWorkspaceProps = {
  academyId: string;
  academyName: string;
  lessonKind?: LessonTab;
  initialDate?: string;
  /** false면 선생님처럼 학원 일정을 변경할 수 없는 역할이다. 쓰기 버튼을 숨기고 조회만 보여 준다. */
  canManage?: boolean;
  demoData?: LessonWorkspaceDemoData;
  onRegisterPrivateLesson?: (input: RegisterPrivateLessonEventInput) => Promise<void>;
  onMarkPrivateLessonAttendance?: (
    lessonId: string,
    status: "present" | "absent",
    /** 결석 사유(선택). 이미 결석인 레슨의 사유 수정도 같은 호출로 전달한다. */
    reason?: string,
  ) => void;
  /** 등원 확인을 취소해 예정 상태로 되돌리고 회차권 1회를 복구한다. */
  onCancelPrivateLessonAttendance?: (lessonId: string) => void;
  assignedTicketBalancesQueryFactory?: (academyId: string) => {
    queryKey: QueryKey;
    queryFn: () => Promise<AssignedLessonTicketBalance[]>;
  };
};

type LessonWorkspaceClient = LessonWorkspaceSupabaseClient &
  AcademyLessonAttendanceSupabaseClient &
  MarkPrivateLessonAttendanceSupabaseClient &
  CancelPrivateLessonAttendanceSupabaseClient &
  PrivateLessonMutationSupabaseClient &
  AssignedLessonTicketBalanceSupabaseClient &
  LessonMemoSupabaseClient &
  LessonAuditSupabaseClient &
  LessonMonthlyNoteSupabaseClient;

type SupabaseClientState =
  | {
      client: LessonWorkspaceClient;
      error: null;
    }
  | {
      client: null;
      error: Error;
    };

const internalQueryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: false,
    },
  },
});

export function LessonManagementWorkspaceWithProviders(
  props: LessonManagementWorkspaceProps,
) {
  return (
    <QueryClientProvider client={internalQueryClient}>
      <LessonManagementWorkspace {...props} />
    </QueryClientProvider>
  );
}

export function LessonManagementWorkspace({
  academyId,
  academyName,
  lessonKind = "academy",
  initialDate = getTodayDate(),
  canManage = true,
  demoData,
  onRegisterPrivateLesson,
  onMarkPrivateLessonAttendance,
  onCancelPrivateLessonAttendance,
  assignedTicketBalancesQueryFactory,
}: LessonManagementWorkspaceProps) {
  const queryClient = useQueryClient();
  const [selectedDate, setSelectedDate] = useState(initialDate);
  const pendingLessonIdsRef = useRef(new Set<string>());
  const [pendingLessonIds, setPendingLessonIds] = useState<ReadonlySet<string>>(new Set());
  const beginPrivateAttendanceRequest = (lessonId: string) => {
    if (pendingLessonIdsRef.current.has(lessonId)) return false;
    pendingLessonIdsRef.current.add(lessonId);
    setPendingLessonIds(new Set(pendingLessonIdsRef.current));
    return true;
  };
  const finishPrivateAttendanceRequest = (lessonId: string) => {
    pendingLessonIdsRef.current.delete(lessonId);
    setPendingLessonIds(new Set(pendingLessonIdsRef.current));
  };
  const [academyView, setAcademyView] = useState<LessonView>("calendar");
  const [privateView, setPrivateView] = useState<LessonView>("calendar");
  const [instrumentFilters, setInstrumentFilters] = useState<Record<LessonTab, string[]>>({ academy: [], private: [] });
  const selectedMonth = selectedDate.slice(0, 7);
  const hasInjectedData = Boolean(demoData);
  const supabaseClientState = useMemo(
    () => (hasInjectedData ? null : createLessonSupabaseClient()),
    [hasInjectedData],
  );
  const settingsClient = supabaseClientState?.client as unknown as LessonCalendarSettingsClient | undefined;
  const colorQuery = useQuery({
    queryKey: [...queryKeys.academy(academyId), "instrument-colors"],
    queryFn: () => fetchAcademyInstrumentColors(settingsClient!, academyId),
    enabled: Boolean(settingsClient),
  });
  const closureQuery = useQuery({
    queryKey: [...queryKeys.academy(academyId), "closures"],
    queryFn: () => fetchAcademyClosures(settingsClient!, academyId),
    enabled: Boolean(settingsClient),
  });
  const profileClient = supabaseClientState?.client as unknown as AcademyProfileSupabaseClient | undefined;
  const academyProfile = useOperatingWeekdays(
    academyId,
    profileClient ? () => fetchAcademyProfile(profileClient, academyId) : null,
  );
  const operatingWeekdays = demoData?.operatingWeekdays ?? academyProfile.operatingWeekdays;
  const holidayQuery = useQuery({
    queryKey: ["korean-holidays", selectedMonth],
    queryFn: () => fetchKoreanHolidays(selectedMonth),
    enabled: !demoData,
    retry: false,
  });
  const emptyWorkspaceData = useMemo(() => createEmptyWorkspaceData(), []);
  const workspaceQueryOptions =
    !hasInjectedData && supabaseClientState && !supabaseClientState.error
      ? createLessonWorkspaceQueryOptions(supabaseClientState.client, {
          academyId,
          month: selectedMonth,
          canManage,
        })
      : null;
  const hasWorkspaceQuery = Boolean(workspaceQueryOptions);
  const workspaceQuery = useQuery({
    queryKey:
      workspaceQueryOptions?.queryKey ??
      queryKeys.lessonWorkspace.month(academyId, selectedMonth),
    queryFn: workspaceQueryOptions?.queryFn ?? (async () => emptyWorkspaceData),
    enabled: hasWorkspaceQuery && (Boolean(demoData) || holidayQuery.isFetched),
  });
  useEffect(() => {
    if (!hasWorkspaceQuery || !holidayQuery.isSuccess) return;
    void queryClient.invalidateQueries({ queryKey: queryKeys.lessonWorkspace.month(academyId, selectedMonth) });
  }, [academyId, selectedMonth, holidayQuery.dataUpdatedAt, holidayQuery.isSuccess, queryClient, hasWorkspaceQuery]);
  useEffect(() => {
    if (workspaceQuery.dataUpdatedAt === 0 || !canManage) return;
    void queryClient.invalidateQueries(
      { queryKey: lessonAuditQueryKey({ academyId, date: selectedDate, lessonKind }) },
      { cancelRefetch: false },
    );
  }, [academyId, canManage, lessonKind, queryClient, selectedDate, workspaceQuery.dataUpdatedAt]);
  useEffect(() => {
    // 일정 등록·수정·삭제로 레슨표가 다시 불리면 그날 오기로 한 학생(등하원 명단)도 바뀔 수 있다.
    if (workspaceQuery.dataUpdatedAt === 0) return;
    void queryClient.invalidateQueries(
      { queryKey: [...queryKeys.academy(academyId), "student-presence"] },
      { cancelRefetch: false },
    );
  }, [academyId, queryClient, workspaceQuery.dataUpdatedAt]);
  const assignedTicketQueryOptions = assignedTicketBalancesQueryFactory?.(academyId) ??
    (!canManage && !hasInjectedData && supabaseClientState?.client
      ? createAssignedLessonTicketBalancesQueryOptions(supabaseClientState.client, academyId)
      : null);
  const assignedTicketBalancesQuery = useQuery({
    queryKey: assignedTicketQueryOptions?.queryKey ??
      queryKeys.lessonTickets.assignedBalances(academyId),
    queryFn: assignedTicketQueryOptions?.queryFn ?? (async () => []),
    enabled: !canManage && Boolean(assignedTicketQueryOptions),
  });
  const monthlyNote = useLessonMonthlyNote({
    academyId,
    lessonKind,
    month: selectedMonth,
    client: supabaseClientState?.client ?? null,
    enabled: canManage,
  });
  const loadedWorkspaceData = demoData ?? workspaceQuery.data;
  const initialWorkspaceData = loadedWorkspaceData ?? emptyWorkspaceData;
  const indexedWorkspaceSheets = useMemo(
    () => indexSheets(initialWorkspaceData.academySheets),
    [initialWorkspaceData.academySheets],
  );
  const [academySheetsOverride, setAcademySheetsOverride] = useState<Record<
    string,
    DailyAcademyAttendanceSheet
  > | null>(null);
  const [privateLessonsOverride, setPrivateLessonsOverride] = useState<
    PrivateLesson[] | null
  >(null);
  const [calendarMemosOverride, setCalendarMemosOverride] = useState<
    LessonCalendarMemo[] | null
  >(null);
  const academySheets = academySheetsOverride ?? indexedWorkspaceSheets;
  const privateLessons =
    privateLessonsOverride ?? initialWorkspaceData.privateLessons;
  const instrumentColors = useMemo(() => {
    const activeIds = initialWorkspaceData.privateRegistrationOptions.students.flatMap((student) => student.instruments.map((item) => item.instrumentId));
    const ids = [...new Set([
      ...activeIds,
      ...privateLessons.map((lesson) => lesson.instrumentId),
    ])].sort();
    return new Map(ids.map((id) => [id,
      (demoData?.instrumentColors ?? colorQuery.data)?.find((item) => item.instrumentId === id)?.colorHex ??
        getDefaultInstrumentColor(id),
    ]));
  }, [colorQuery.data, demoData?.instrumentColors, initialWorkspaceData.privateRegistrationOptions.students, privateLessons]);
  const closures = useMemo(() => closureQuery.data ?? [], [closureQuery.data]);
  const calendarMemos =
    calendarMemosOverride ?? initialWorkspaceData.calendarMemos;
  const academyMemoCounts = useMemo(
    () => toMemoCountMap(calendarMemos, "academy"),
    [calendarMemos],
  );
  const privateMemoCounts = useMemo(
    () => toMemoCountMap(calendarMemos, "private"),
    [calendarMemos],
  );
  const [absentOpen, setAbsentOpen] = useState(false);
  const [privateAbsentOpen, setPrivateAbsentOpen] = useState(false);
  const [academyEventOpen, setAcademyEventOpen] = useState(false);
  const [academyDayOpen, setAcademyDayOpen] = useState(false);
  const [privateDayOpen, setPrivateDayOpen] = useState(false);
  const [privateRegisterOpen, setPrivateRegisterOpen] = useState(false);
  const [privateEditDraft, setPrivateEditDraft] = useState<{ lesson: PrivateLesson; targetDate?: string } | null>(null);
  const [headerPrivateRegisterOpen, setHeaderPrivateRegisterOpen] = useState(false);
  const [privateStudentSearchOpen, setPrivateStudentSearchOpen] =
    useState(false);
  const [scheduleOpen, setScheduleOpen] = useState(false);
  const [resolutionDraft, setResolutionDraft] =
    useState<AbsenceResolutionDraft | null>(null);
  const [moveLessonDraft, setMoveLessonDraft] = useState<MoveLessonDraft | null>(
    null,
  );
  // 다른 달로 옮길 때는 옮길 달의 공휴일을 따로 읽는다(같은 달이면 위 조회와 같은 캐시).
  const moveTargetMonth = moveLessonDraft?.targetDate.slice(0, 7) ?? selectedMonth;
  const moveTargetHolidayQuery = useQuery({
    queryKey: ["korean-holidays", moveTargetMonth],
    queryFn: () => fetchKoreanHolidays(moveTargetMonth),
    enabled: !demoData && Boolean(moveLessonDraft),
    retry: false,
  });
  const [deleteLessonDraft, setDeleteLessonDraft] =
    useState<DeleteLessonDraft | null>(null);
  const academyEvents = useMemo(
    () =>
      Object.values(academySheets)
        .flatMap((sheet) => sheet.rows.map(toAcademyCalendarEvent))
        .concat((initialWorkspaceData.hiddenCalendarEvents ?? [])
          .filter((event) => event.lessonKind === "academy"))
        .sort(compareCalendarEvents),
    [academySheets, initialWorkspaceData.hiddenCalendarEvents],
  );
  const privateSessionLabels = useMemo(
    () =>
      buildPrivateLessonSessionLabels(
        privateLessons,
        initialWorkspaceData.ticketBalances,
      ),
    [privateLessons, initialWorkspaceData.ticketBalances],
  );
  const privateEvents = useMemo(
    () =>
      privateLessons
        .map((lesson) =>
          toPrivateCalendarEvent(lesson, privateSessionLabels.get(lesson.id)),
        )
        .concat((initialWorkspaceData.hiddenCalendarEvents ?? [])
          .filter((event) => event.lessonKind === "private"))
        .sort(compareCalendarEvents),
    [privateLessons, privateSessionLabels, initialWorkspaceData.hiddenCalendarEvents],
  );
  const academyTableRows = useMemo(
    () =>
      Object.values(academySheets)
        .flatMap((sheet) => sheet.rows)
        .sort(compareAcademyAttendanceRows),
    [academySheets],
  );
  const selectedInstruments = instrumentFilters[lessonKind];
  const matchesInstrument = (id: string | undefined) => selectedInstruments.length === 0 || (id !== undefined && selectedInstruments.includes(id));
  const visibleInstrumentOptions = lessonKind === "academy"
    ? academyTableRows.map((row) => ({ id: row.instrumentId, name: row.instrumentName, date: row.date }))
    : privateLessons.map((lesson) => ({ id: lesson.instrumentId, name: lesson.instrumentName, date: toSeoulDate(lesson.startAt) }));
  const hiddenInstrumentOptions = (initialWorkspaceData.hiddenCalendarEvents ?? []).flatMap((event) =>
    event.lessonKind === lessonKind && event.instrumentId
      ? [{ id: event.instrumentId, name: event.subtitle, date: event.date }] : []);
  const allInstrumentOptions = [...visibleInstrumentOptions, ...hiddenInstrumentOptions];
  const isCalendar = lessonKind === "academy" ? academyView === "calendar" : privateView === "calendar";
  const instrumentOptions = [...new Map(allInstrumentOptions
    .filter((item) => isCalendar ? item.date.startsWith(selectedMonth) : item.date === selectedDate)
    .map((item) => [item.id, { id: item.id, name: item.name }])).values()];
  const filterOptions = [...new Map([...instrumentOptions, ...allInstrumentOptions
    .filter((item) => selectedInstruments.includes(item.id))].map((item) => [item.id, item])).values()];
  const selectedAcademySheet =
    academySheets[selectedDate] ?? createEmptySheet(academyId, selectedDate);
  const selectedAcademyEvents = selectedAcademySheet.rows.filter((row) => matchesInstrument(row.instrumentId)).sort(
    (left, right) =>
      left.startTime.localeCompare(right.startTime) ||
      compareKoreanNames(left.studentName, right.studentName),
  );
  const datePrivateLessons = privateLessons.filter((lesson) => toSeoulDate(lesson.startAt) === selectedDate);
  const selectedPrivateLessons = datePrivateLessons
    .filter((lesson) => matchesInstrument(lesson.instrumentId))
    .sort(comparePrivateLessonsByTime);
  const selectedAcademyMemos = getLessonMemosForDate(
    calendarMemos,
    "academy",
    selectedDate,
  );
  const selectedPrivateMemos = getLessonMemosForDate(
    calendarMemos,
    "private",
    selectedDate,
  );
  const selectedAcademyMemoTargets = toAcademyMemoTargetOptions(selectedAcademySheet.rows);
  const selectedPrivateMemoTargets = toPrivateMemoTargetOptions(datePrivateLessons);
  const monthlyAcademyAbsences = buildMonthlyAcademyAbsences(academyTableRows, selectedMonth);
  const monthlyPrivateAbsences = buildMonthlyPrivateAbsences(privateLessons, selectedMonth);
  const weekdaySummary = buildWeekdayAttendanceSummary(academyTableRows, selectedMonth, operatingWeekdays);
  const privateRegistrationOptions =
    initialWorkspaceData.privateRegistrationOptions;
  const registrationOptionsQueryFactory = useMemo(
    () =>
      demoData
        ? (targetAcademyId: string) => ({
            queryKey: [
              "demo",
              "private-registration-options",
              targetAcademyId,
            ] as QueryKey,
            queryFn: async () => demoData.privateRegistrationOptions,
          })
        : undefined,
    [demoData],
  );
  const savePrivateAttendanceMutation = useMutation({
    mutationFn: (input: Parameters<typeof markPrivateLessonAttendance>[1]) => {
      if (!supabaseClientState?.client) {
        throw new Error("Supabase client 상태를 만들지 못했습니다.");
      }

      return markPrivateLessonAttendance(supabaseClientState.client, input);
    },
    onSuccess: (_data, input) => {
      setPrivateLessonStatus(input.lessonEventId, input.status, input.reason);
      void queryClient.invalidateQueries({ queryKey: ["private-lesson-availability", academyId] });
      void queryClient.invalidateQueries({
        queryKey: queryKeys.lessonWorkspace.month(academyId, selectedMonth),
      });
      void queryClient.invalidateQueries({
        queryKey: [...queryKeys.academy(academyId), "lesson-tickets"],
      });
    },
    onError: (error) => {
      toast.error("개인레슨 출결 저장에 실패했습니다.", {
        description: toUserMessage(error),
      });
    },
    onSettled: (_data, _error, input) => finishPrivateAttendanceRequest(input.lessonEventId),
  });
  const setPrivateLessonStatus = (
    lessonId: string,
    status: PrivateLessonStatus,
    reason?: string,
  ) => {
    setPrivateLessonsOverride((current) =>
      (current ?? privateLessons).map((candidate) =>
        candidate.id === lessonId
          ? { ...candidate, status, absenceReason: toPrivateAbsenceReason(status, reason) }
          : candidate,
      ),
    );
  };
  const cancelPrivateAttendanceMutation = useMutation({
    mutationFn: (input: CancelPrivateLessonAttendanceInput) => {
      if (!supabaseClientState?.client) {
        throw new Error("Supabase client 상태를 만들지 못했습니다.");
      }

      return cancelPrivateLessonAttendance(supabaseClientState.client, input);
    },
    onSuccess: (result, input) => {
      if (result.cancelled) {
        setPrivateLessonStatus(input.lessonEventId, "scheduled");
      }
      void queryClient.invalidateQueries({ queryKey: ["private-lesson-availability", academyId] });
      void queryClient.invalidateQueries({
        queryKey: queryKeys.lessonWorkspace.month(academyId, selectedMonth),
      });
      void queryClient.invalidateQueries({
        queryKey: [...queryKeys.academy(academyId), "lesson-tickets"],
      });
      toast.success(describePrivateAttendanceCancellation(result));
    },
    onError: (error) => {
      toast.error("등원 확인 취소에 실패했습니다.", {
        description: toUserMessage(error),
      });
    },
    onSettled: (_data, _error, input) => finishPrivateAttendanceRequest(input.lessonEventId),
  });
  const updatePrivateLessonMutation = useMutation({
    mutationFn: async (input: EditPrivateLessonInput) => {
      if (demoData || onRegisterPrivateLesson) return;
      if (!supabaseClientState?.client) throw new Error("개인레슨 저장 연결을 확인해 주세요.");
      const { halfChange, ...lessonInput } = input;
      // 반 회차를 바꾸면 서버가 시간·선생님 수정까지 한 번에(한 트랜잭션) 처리한다.
      if (halfChange) {
        await savePrivateLessonWithHalfChange(
          supabaseClientState.client as unknown as PrivateLessonHalfChangeClient, { ...lessonInput, halfChange });
      } else {
        await updatePrivateLessonEvent(supabaseClientState.client, lessonInput);
      }
    },
    onSuccess: (_result, input) => {
      void queryClient.invalidateQueries({ queryKey: ["private-lesson-availability", academyId] });
      if (input.halfChange) {
        // 회차권 칸 수와 나머지 반 회차 수업이 바뀌므로 화면 임시 값을 버리고 서버에서 다시 읽는다.
        setPrivateLessonsOverride(null);
        void queryClient.invalidateQueries({ queryKey: [...queryKeys.academy(academyId), "lesson-tickets"] });
      } else {
        const teacher = privateRegistrationOptions.teachers.find((item) => item.teacherId === input.teacherId);
        setPrivateLessonsOverride((current) => (current ?? privateLessons).map((lesson) =>
          lesson.id === input.eventId ? {
            ...lesson, teacherId: input.teacherId, teacherName: teacher?.teacherName ?? lesson.teacherName,
            startAt: input.startAt, endAt: input.endAt,
          } : lesson));
      }
      setPrivateEditDraft(null);
      // 다른 달로 옮겼거나 나머지 반 회차를 다른 달에 잡았으면 그 달의 시간표와 급여도 새로 읽는다.
      const second = input.halfChange?.kind === "split" ? input.halfChange.second : undefined;
      invalidateMovedLessonMonths(queryClient, academyId, [
        selectedMonth,
        toSeoulDate(input.startAt).slice(0, 7),
        ...(second ? [toSeoulDate(second.startAt).slice(0, 7)] : []),
      ]);
      toast.success(!input.halfChange
        ? "개인레슨 일정을 수정했습니다."
        : input.halfChange.kind === "split"
          ? "이 수업 회차를 반 회차로 나눴습니다."
          : "반 회차 수업을 일반 1회로 되돌렸습니다.");
    },
    onError: (error) => toast.error("개인레슨 일정 수정에 실패했습니다.", { description: toUserMessage(error) }),
  });
  const deletePrivateLessonMutation = useMutation({
    mutationFn: async (lesson: PrivateLesson) => {
      if (demoData || onRegisterPrivateLesson) return;
      if (!supabaseClientState?.client) throw new Error("개인레슨 저장 연결을 확인해 주세요.");
      await deletePrivateLessonEvent(supabaseClientState.client, academyId, lesson.id);
    },
    onSuccess: (_result, lesson) => {
      void queryClient.invalidateQueries({ queryKey: ["private-lesson-availability", academyId] });
      setPrivateLessonsOverride((current) => (current ?? privateLessons).filter((row) => row.id !== lesson.id));
      setPrivateEditDraft(null);
      void queryClient.invalidateQueries({ queryKey: queryKeys.lessonWorkspace.month(academyId, selectedMonth) });
      toast.success("개인레슨 일정을 삭제했습니다.");
    },
    onError: (error) => toast.error("개인레슨 일정 삭제에 실패했습니다.", { description: toUserMessage(error) }),
  });
  const createMemoMutation = useMutation({
    mutationFn: (input: LessonCalendarMemoPayload) => {
      if (!supabaseClientState?.client) {
        throw new Error("Supabase client 상태를 만들지 못했습니다.");
      }

      return createLessonCalendarMemo(supabaseClientState.client, input);
    },
    onSuccess: (memo) => {
      setCalendarMemosOverride((current) => [...(current ?? calendarMemos), memo]);
      void queryClient.invalidateQueries({
        queryKey: queryKeys.lessonWorkspace.month(academyId, selectedMonth),
      });
      toast.success("메모를 등록했습니다.");
    },
    onError: (error) => {
      toast.error("메모 추가에 실패했습니다.", {
        description: toUserMessage(error),
      });
    },
  });
  const updateMemoMutation = useMutation({
    mutationFn: (input: UpdateLessonCalendarMemoInput) => {
      if (!supabaseClientState?.client) {
        throw new Error("Supabase client 상태를 만들지 못했습니다.");
      }

      return updateLessonCalendarMemo(supabaseClientState.client, input);
    },
    // 체크 줄처럼 연달아 저장해도 다음 수정이 최신 내용에서 계산되도록 화면에 먼저 반영하고, 실패하면 되돌린다.
    onMutate: (input) => {
      const previous = (calendarMemosOverride ?? calendarMemos).find((memo) => memo.id === input.memoId);
      setCalendarMemosOverride((current) =>
        (current ?? calendarMemos).map((memo) => (memo.id === input.memoId ? { ...memo, content: input.content } : memo)),
      );
      return { previous };
    },
    onSuccess: (memo) => {
      setCalendarMemosOverride((current) =>
        (current ?? calendarMemos).map((candidate) =>
          candidate.id === memo.id ? memo : candidate,
        ),
      );
      void queryClient.invalidateQueries({
        queryKey: queryKeys.lessonWorkspace.month(academyId, selectedMonth),
      });
      toast.success("메모를 수정했습니다.");
    },
    onError: (error, _input, context) => {
      const previous = context?.previous;
      if (previous) {
        setCalendarMemosOverride((current) =>
          (current ?? calendarMemos).map((memo) => (memo.id === previous.id ? previous : memo)),
        );
      }
      toast.error("메모 수정에 실패했습니다.", {
        description: toUserMessage(error),
      });
    },
  });
  const deleteMemoMutation = useMutation({
    mutationFn: (input: { academyId: string; memoId: string }) => {
      if (!supabaseClientState?.client) {
        throw new Error("Supabase client 상태를 만들지 못했습니다.");
      }

      return deleteLessonCalendarMemo(supabaseClientState.client, input);
    },
    onSuccess: (_data, input) => {
      setCalendarMemosOverride((current) =>
        (current ?? calendarMemos).filter((memo) => memo.id !== input.memoId),
      );
      void queryClient.invalidateQueries({
        queryKey: queryKeys.lessonWorkspace.month(academyId, selectedMonth),
      });
      toast.success("메모를 삭제했습니다.");
    },
    onError: (error) => {
      toast.error("메모 삭제에 실패했습니다.", {
        description: toUserMessage(error),
      });
    },
  });
  const createCalendarMemo = (input: LessonCalendarMemoPayload) => {
    if (!demoData && supabaseClientState?.client) {
      createMemoMutation.mutate(input);
      return;
    }

    setCalendarMemosOverride((current) => [
      ...(current ?? calendarMemos),
      toLocalLessonCalendarMemo(input),
    ]);
    toast.success("메모를 등록했습니다.");
  };
  const updateCalendarMemo = (input: UpdateLessonCalendarMemoInput) => {
    if (!demoData && supabaseClientState?.client) {
      updateMemoMutation.mutate(input);
      return;
    }

    setCalendarMemosOverride((current) =>
      (current ?? calendarMemos).map((memo) =>
        memo.id === input.memoId ? applyLessonCalendarMemoUpdate(memo, input) : memo,
      ),
    );
    toast.success("메모를 수정했습니다.");
  };
  const deleteCalendarMemo = async (memoId: string) => {
    if (!demoData && supabaseClientState?.client) {
      await deleteMemoMutation.mutateAsync({ academyId, memoId });
      return;
    }

    setCalendarMemosOverride((current) =>
      (current ?? calendarMemos).filter((memo) => memo.id !== memoId),
    );
    toast.success("메모를 삭제했습니다.");
  };
  const createAcademyEventMutation = useMutation({
    mutationFn: (input: CreateAcademyLessonEventInput) => {
      if (!supabaseClientState?.client) {
        throw new Error("Supabase client 상태를 만들지 못했습니다.");
      }

      return createAcademyLessonEvent(supabaseClientState.client, input);
    },
    onSuccess: (row) => {
      setAcademySheetsOverride((current) =>
        appendAcademyAttendanceRow(current ?? academySheets, academyId, row),
      );
      void queryClient.invalidateQueries({
        queryKey: queryKeys.lessonWorkspace.month(academyId, selectedMonth),
      });
      toast.success("학원 일정을 추가했습니다.");
    },
    onError: (error) => {
      toast.error("학원 일정 추가에 실패했습니다.", {
        description: toUserMessage(error),
      });
    },
  });
  const privateLessonStudentResults = useMemo(
    () =>
      buildPrivateLessonStudentSearchResults(
        privateRegistrationOptions.students.map((student) => ({
          academyId,
          studentId: student.studentId,
          studentName: student.studentName,
        })),
        initialWorkspaceData.ticketBalances,
        privateLessons,
        { academyId },
      ),
    [
      academyId,
      privateRegistrationOptions.students,
      initialWorkspaceData.ticketBalances,
      privateLessons,
    ],
  );

  const updateAcademySheets = (
    update: (sheets: AcademySheetsByDate) => AcademySheetsByDate,
  ) => setAcademySheetsOverride((current) => update(current ?? academySheets));
  const resetWorkspaceOverrides = () => {
    setAcademySheetsOverride(null);
    setPrivateLessonsOverride(null);
    setCalendarMemosOverride(null);
  };

  const academyActions = useAcademyLessonActions({
    academyId,
    selectedMonth,
    client: supabaseClientState?.client ?? null,
    updateSheets: updateAcademySheets,
    // 실서비스는 DB가 월별 메모에 자동 기록하고, 데모는 이 화면의 메모지에 한 줄을 더한다.
    onAbsenceResolved: supabaseClientState?.client
      ? undefined
      : (notice) =>
          monthlyNote.save(
            appendMonthlyMemoLine(monthlyNote.note?.content ?? "", notice.memoLine),
          ),
  });

  // 보강일 후보가 다음 달로 넘어가면 그 달 등원 인원은 따로 조회한다(데모는 가진 데이터로만 센다).
  const nextMonthToCount = resolutionDraft
    ? findMakeupWindowMonths(resolutionDraft.row.date)[1]
    : undefined;
  const attendeeCountsClient = supabaseClientState?.client ?? null;
  const currentMonthReadiness = useQuery({
    queryKey: [...queryKeys.lessonWorkspace.month(academyId, selectedMonth), "holiday-ready"],
    queryFn: async () => {
      if (!attendeeCountsClient) throw new Error("학원 연결을 확인해 주세요.");
      const result = await attendeeCountsClient.rpc("academy_holiday_month_ready", {
        p_academy_id: academyId, p_month: selectedMonth,
      });
      if (result.error) throw result.error;
      return result.data === true;
    },
    enabled: Boolean(attendeeCountsClient && resolutionDraft && holidayQuery.isFetched),
    retry: false,
  });
  const nextMonthAttendeeCounts = useQuery({
    queryKey: [
      ...queryKeys.lessonWorkspace.month(academyId, nextMonthToCount ?? selectedMonth),
      "attendee-counts",
    ],
    queryFn: async () => {
      if (!attendeeCountsClient || !nextMonthToCount) {
        throw new Error("Supabase client 상태를 만들지 못했습니다.");
      }
      // 공식 조회가 실패하더라도 서버에 이미 검증된 자료가 있거나 공휴일 제외가 꺼져 있으면 이용할 수 있다.
      return fetchPreparedAttendeeCounts(attendeeCountsClient, {
        academyId,
        month: nextMonthToCount,
      });
    },
    enabled: Boolean(attendeeCountsClient && nextMonthToCount),
  });
  const makeupRecommendations =
      resolutionDraft && !academyProfile.isLoading && (!attendeeCountsClient || currentMonthReadiness.data === true) && (!nextMonthToCount || !attendeeCountsClient || nextMonthAttendeeCounts.isSuccess)
        ? recommendMakeupDates({
            absentDate: resolutionDraft.row.date,
            regularWeekdays: findRegularWeekdays(
              academyTableRows,
              resolutionDraft.row.studentId,
            ),
            operatingWeekdays,
            attendeeCountByDate: {
              ...countAttendeesByDate(academyTableRows),
              ...nextMonthAttendeeCounts.data,
            },
          })
        : [];

  const retryHolidayData = async () => {
    const result = await holidayQuery.refetch();
    if (result.isSuccess) await workspaceQuery.refetch();
  };

  const changeSelectedMonth = (month: string) =>
    updateSelectedMonth(month, {
      selectedDate,
      setSelectedDate,
      resetOverrides: resetWorkspaceOverrides,
    });
  const selectDate = (date: string) =>
    updateSelectedDate(date, {
      selectedMonth,
      setSelectedDate,
      resetOverrides: resetWorkspaceOverrides,
    });
  const goToToday = () => selectDate(getTodayDate());
  const requestAcademyMove = (row: DailyAcademyAttendanceRow) => {
    const editable = checkAcademyLessonEditable(row, "move");

    if (!editable.ok) {
      toast.error(editable.reason);
      return;
    }

    setMoveLessonDraft(createMoveLessonDraft(row));
  };
  const requestAcademyDelete = (row: DailyAcademyAttendanceRow) => {
    const editable = checkAcademyLessonEditable(row, "delete");

    if (!editable.ok) {
      toast.error(editable.reason);
      return;
    }

    setDeleteLessonDraft({ row, reason: "" });
  };
  const confirmAcademyMove = async (draft: MoveLessonDraft) => {
    const moved = await academyActions.moveLesson(draft);

    if (moved) {
      setMoveLessonDraft(null);
      // 이동한 날짜를 이어서 보여 준다. 다른 달이면 그 달로 넘어가며 화면 임시 상태를 비운다.
      selectDate(moved.date);
    }
  };
  const dropAcademyEvent = (eventId: string, targetDate: string) => {
    const row = academyTableRows.find((candidate) => candidate.lessonEventId === eventId);

    if (row) {
      setMoveLessonDraft(createMoveLessonDraft(row, targetDate));
    }
  };
  const confirmAcademyDelete = async (draft: DeleteLessonDraft) => {
    if (await academyActions.deleteLesson(draft)) {
      setDeleteLessonDraft(null);
    }
  };
  const confirmAbsenceResolution = async (draft: AbsenceResolutionDraft) => {
    if (await academyActions.resolveAbsence(draft)) {
      setResolutionDraft(null);
    }
  };

  /** 저장에 성공했는지를 돌려준다. 실패하면 false라 호출한 쪽이 입력을 그대로 둘 수 있다(오류 토스트는 mutation이 띄운다). */
  const markPrivateLesson = async (
    lesson: PrivateLesson,
    status: "present" | "absent",
    reason?: string,
  ): Promise<boolean> => {
    if (!onMarkPrivateLessonAttendance && supabaseClientState?.client) {
      if (!beginPrivateAttendanceRequest(lesson.id)) return false;

      try {
        await savePrivateAttendanceMutation.mutateAsync({
          academyId,
          lessonEventId: lesson.id,
          studentId: lesson.studentId,
          instrumentId: lesson.instrumentId,
          instrumentName: lesson.instrumentName,
          status,
          markedAt: new Date().toISOString(),
          reason,
        });
      } catch {
        return false;
      }

      toast.success(describePrivateAttendanceMark(lesson.status, status));
      return true;
    }

    onMarkPrivateLessonAttendance?.(lesson.id, status, reason);
    setPrivateLessonStatus(lesson.id, status, reason);
    toast.success(describePrivateAttendanceMark(lesson.status, status));
    return true;
  };

  const cancelPrivateLessonCheckIn = (lesson: PrivateLesson) => {
    if (!onCancelPrivateLessonAttendance && supabaseClientState?.client) {
      if (!beginPrivateAttendanceRequest(lesson.id)) return;
      cancelPrivateAttendanceMutation.mutate({
        academyId,
        lessonEventId: lesson.id,
        studentId: lesson.studentId,
        instrumentId: lesson.instrumentId,
      });
      return;
    }

    onCancelPrivateLessonAttendance?.(lesson.id);
    setPrivateLessonStatus(lesson.id, "scheduled");
    toast.success(describePrivateAttendanceCancellation({
      cancelled: true,
      restoredTicket: lesson.status === "present",
    }));
  };

  const registerPrivateLessonLocally = useCallback(
    async (input: RegisterPrivateLessonEventInput) => {
      if (onRegisterPrivateLesson) {
        await onRegisterPrivateLesson(input);
      }
      return toRegisteredPrivateLesson(input);
    },
    [onRegisterPrivateLesson],
  );
  const addRegisteredPrivateLesson = useCallback(
    (lesson: PrivateLesson) => {
      setPrivateLessonsOverride((current) => [...(current ?? privateLessons), lesson]);
    },
    [privateLessons, setPrivateLessonsOverride],
  );
  const privateRegistrationProps = useMemo(
    () => ({
      academyId,
      academyName,
      initialDate: selectedDate,
      registrationOptionsQueryFactory,
      ticketBalances: initialWorkspaceData.ticketBalances,
      closures,
      existingLessons: privateLessons,
      registerPrivateLesson:
        demoData || onRegisterPrivateLesson ? registerPrivateLessonLocally : undefined,
      onRegistered: addRegisteredPrivateLesson,
    }),
    [
      academyId,
      academyName,
      selectedDate,
      addRegisteredPrivateLesson,
      demoData,
      initialWorkspaceData.ticketBalances,
      closures,
      onRegisterPrivateLesson,
      privateLessons,
      registerPrivateLessonLocally,
      registrationOptionsQueryFactory,
    ],
  );

  // 선생님은 학원 레슨표를 조회만 하므로 일정 추가·결석 처리 버튼을 두지 않는다.
  const academyHeaderActions = useMemo(
    () =>
      canManage ? (
        <>
          <Button type="button" onClick={() => setAcademyEventOpen(true)}>
            <CalendarPlus aria-hidden="true" />
            일정 추가
          </Button>
          <Button
            type="button"
            variant="destructive"
            onClick={() => setAbsentOpen(true)}
          >
            <X aria-hidden="true" />
            결석인원
          </Button>
        </>
      ) : null,
    [canManage, setAbsentOpen, setAcademyEventOpen],
  );
  const privateHeaderActions = useMemo(
    () => (
      <>
        {canManage ? (
          <PrivateLessonRegistrationScreen
            {...privateRegistrationProps}
            displayMode="button"
            open={headerPrivateRegisterOpen}
            onOpenChange={setHeaderPrivateRegisterOpen}
          />
        ) : null}
        <Button
          type="button"
          variant="destructive"
          onClick={() => setPrivateAbsentOpen(true)}
        >
          <X aria-hidden="true" />
          결석인원
        </Button>
        <Button
          type="button"
          variant="outline"
          onClick={() => setScheduleOpen(true)}
        >
          <Send aria-hidden="true" />
          레슨시간표 보내기
        </Button>
      </>
    ),
    [
      canManage,
      headerPrivateRegisterOpen,
      privateRegistrationProps,
      setPrivateAbsentOpen,
      setScheduleOpen,
    ],
  );
  const lessonHeaderActions =
    lessonKind === "academy" ? academyHeaderActions : privateHeaderActions;
  const isHeaderActionMounted = usePageHeaderActions(lessonHeaderActions);
  // 학원 레슨 메모는 원장·데스크만 읽을 수 있어 관리 권한이 없으면 메모지를 두지 않는다.
  // 등하원 현황은 일정별 출결과 별개라 학원·개인레슨 일별 화면에 같은 구획으로 붙는다. 데모만 화면 안 명단을 쓴다.
  const presenceRoster = useMemo(
    () =>
      hasInjectedData
        ? buildPresenceRoster({
            date: selectedDate,
            academyRows: (academySheets[selectedDate] ?? createEmptySheet(academyId, selectedDate)).rows,
            privateLessons,
          })
        : undefined,
    [academyId, academySheets, hasInjectedData, privateLessons, selectedDate],
  );
  const studentPresencePanel = (
    <LessonStudentPresence
      academyId={academyId}
      date={selectedDate}
      canManage={canManage}
      client={(supabaseClientState?.client as unknown as StudentPresenceSupabaseClient | undefined) ?? null}
      localRoster={presenceRoster}
    />
  );
  const monthlyNoteButton = canManage ? (
    <LessonMonthlyNoteDialog
      lessonKind={lessonKind}
      month={selectedMonth}
      note={monthlyNote.note}
      isLoading={monthlyNote.isLoading}
      isSaving={monthlyNote.isSaving}
      isMarkingRead={monthlyNote.isMarkingRead}
      loadErrorMessage={monthlyNote.loadErrorMessage}
      onSave={monthlyNote.save}
      onMarkRead={monthlyNote.markRead}
    />
  ) : null;

  // 변경 이력은 실서비스 연결이 있을 때만 읽을 수 있고, 출석 확인 다이얼로그의 탭으로 보여 준다.
  const historyClient = supabaseClientState?.client && canManage ? supabaseClientState.client : null;
  const renderHistory = (kind: "academy" | "private") =>
    historyClient ? (
      <LessonAuditHistory academyId={academyId} date={selectedDate} lessonKind={kind} client={historyClient} />
    ) : undefined;

  if (!hasInjectedData && supabaseClientState?.error) {
    return (
      <ListStatusAlert
        message="레슨관리표를 불러오지 못했습니다."
        detail={toUserMessage(supabaseClientState.error)}
      />
    );
  }

  if (!hasInjectedData && (holidayQuery.isLoading || workspaceQuery.isLoading)) {
    return (
      <p className="text-sm text-muted-foreground">
        레슨관리표를 불러오는 중입니다.
      </p>
    );
  }

  if (!hasInjectedData && workspaceQuery.isError) {
    return (
      <ListStatusAlert
        message="레슨관리표를 불러오지 못했습니다."
        detail={toUserMessage(workspaceQuery.error)}
      />
    );
  }

  const instrumentFilter = instrumentOptions.length > 1 || selectedInstruments.length > 0 ? <Popover>
    <PopoverTrigger asChild><Button type="button" variant="outline" className="w-fit">악기 필터 {selectedInstruments.length > 0 ? `(${selectedInstruments.length})` : "(전체)"}</Button></PopoverTrigger>
    <PopoverContent align="start" className="grid max-h-80 gap-3 overflow-y-auto">
      <Button type="button" variant="outline" size="sm" onClick={() => setInstrumentFilters((current) => ({ ...current, [lessonKind]: [] }))}>전체 보기</Button>
      {filterOptions.map((item) => <label key={item.id} className="flex items-center gap-2 text-sm">
        <Checkbox checked={selectedInstruments.includes(item.id)} onCheckedChange={(checked) => setInstrumentFilters((current) => ({
          ...current, [lessonKind]: checked ? [...current[lessonKind], item.id] : current[lessonKind].filter((id) => id !== item.id),
        }))} />{item.name}
      </label>)}
    </PopoverContent>
  </Popover> : null;

  return (
    <section className="grid gap-4" aria-label={`${academyName} 레슨 시간표 운영`}>
      {!isHeaderActionMounted && lessonHeaderActions ? (
        <LessonToolbar
          ariaLabel={lessonKind === "academy" ? "학원레슨 도구" : "개인레슨 도구"}
          actions={lessonHeaderActions}
        />
      ) : null}
      {holidayQuery.isError ? <Alert>
        <AlertDescription className="flex flex-wrap items-center gap-2">
          공휴일 자료를 불러오지 못했습니다. 공휴일 제외 설정이 켜져 있고 확인된 자료가 없으면 새 정기 일정 생성이 보류됩니다.
          <Button type="button" variant="outline" size="sm" onClick={() => void retryHolidayData()}>공휴일 다시 시도</Button>
        </AlertDescription>
      </Alert> : null}
      {closureQuery.isError || colorQuery.isError ? <ListStatusAlert
        message="시간표 설정을 불러오지 못했습니다."
        detail={toUserMessage(closureQuery.error ?? colorQuery.error)}
      /> : null}

      {lessonKind === "academy" ? (
        <div className="relative grid min-w-0 gap-4">
          <LessonViewTabs
            labelPrefix="학원레슨"
            value={academyView}
            onValueChange={setAcademyView}
            actions={instrumentFilter}
          />
          {canManage ? null : (
            <Alert>
              <AlertDescription>
                학원 레슨표는 조회만 할 수 있습니다. 출석 확인, 일정 이동·삭제, 결석 처리는 원장
                또는 데스크에서 해 주세요.
              </AlertDescription>
            </Alert>
          )}
          <AcademyWeekdaySummary month={selectedMonth} summary={weekdaySummary} />
          {academyView === "calendar" ? (
            <LessonMonthCalendar
              ariaLabel={toCalendarAriaLabel(selectedDate, "학원레슨 캘린더")}
              selectedDate={selectedDate}
              events={academyEvents.filter((event) => matchesInstrument(event.instrumentId))}
              memoCounts={academyMemoCounts}
              variant="academy"
              holidays={holidayQuery.data ?? []}
              closures={closures}
              onMoveEvent={canManage ? dropAcademyEvent : undefined}
              onChangeMonth={changeSelectedMonth}
              onToday={goToToday}
              headerActions={monthlyNoteButton}
              onSelectDate={(date) => {
                selectDate(date);
                setAcademyDayOpen(true);
              }}
            />
          ) : (
            <>
            <AcademyLessonDayView
              academyId={academyId}
              date={selectedDate}
              rows={selectedAcademyEvents}
              memos={selectedAcademyMemos}
              memoTargets={selectedAcademyMemoTargets}
              canManage={canManage}
              history={renderHistory("academy")}
              isBusy={academyActions.isBusy}
              onChangeDate={selectDate}
              onToday={goToToday}
              onConfirmAttendance={academyActions.saveAttendance}
              onReset={(row) =>
                void academyActions.resetAttendance([row], "출결을 초기화했습니다.")
              }
              onMove={requestAcademyMove}
              onDelete={requestAcademyDelete}
              onCreateMemo={createCalendarMemo}
              onUpdateMemo={updateCalendarMemo}
              onDeleteMemo={deleteCalendarMemo}
            />
            {studentPresencePanel}
            </>
          )}
        </div>
      ) : (
        <div className="relative grid min-w-0 gap-4">
          <LessonViewTabs
            labelPrefix="개인레슨"
            value={privateView}
            onValueChange={setPrivateView}
            actions={
              <>{instrumentFilter}<Button
                type="button"
                variant="outline"
                onClick={() => setPrivateStudentSearchOpen(true)}
              >
                <Search aria-hidden="true" />
                레슨원생 검색
              </Button></>
            }
          />
          {privateView === "calendar" ? (
            <LessonMonthCalendar
              ariaLabel={toCalendarAriaLabel(selectedDate, "개인레슨 캘린더")}
              selectedDate={selectedDate}
              events={privateEvents.filter((event) => matchesInstrument(event.instrumentId))}
              memoCounts={privateMemoCounts}
              variant="private"
              holidays={holidayQuery.data ?? []}
              closures={closures}
              instrumentColors={instrumentColors}
              onChangeMonth={changeSelectedMonth}
              onToday={goToToday}
              headerActions={monthlyNoteButton}
              onSelectDate={(date) => {
                selectDate(date);
                setPrivateDayOpen(true);
              }}
              onMoveEvent={canManage ? (eventId, targetDate) => {
                const lesson = privateLessons.find((item) => item.id === eventId);
                if (lesson?.status === "scheduled") {
                  setPrivateEditDraft({ lesson, targetDate });
                }
              } : undefined}
            />
          ) : (
            <>
            <PrivateLessonDayView
              academyId={academyId}
              date={selectedDate}
              lessons={selectedPrivateLessons}
              sessionLabels={privateSessionLabels}
              memos={selectedPrivateMemos}
              memoTargets={selectedPrivateMemoTargets}
              canManage={canManage}
              history={renderHistory("private")}
              pendingLessonIds={pendingLessonIds}
              assignedTicketBalances={assignedTicketBalancesQuery.data ?? []}
              onChangeDate={selectDate}
              onToday={goToToday}
              onMark={markPrivateLesson}
              onCancelAttendance={cancelPrivateLessonCheckIn}
              onEditLesson={canManage ? (lesson) => setPrivateEditDraft({ lesson }) : undefined}
              instrumentColors={instrumentColors}
              onRegisterOnDate={canManage ? () => setPrivateRegisterOpen(true) : undefined}
              onCreateMemo={createCalendarMemo}
              onUpdateMemo={updateCalendarMemo}
              onDeleteMemo={deleteCalendarMemo}
            />
            {studentPresencePanel}
            </>
          )}
        </div>
      )}

      <AcademyAbsenceDialog
        open={absentOpen}
        month={selectedMonth}
        absences={monthlyAcademyAbsences}
        isBusy={academyActions.isBusy}
        onOpenChange={setAbsentOpen}
        onChangeMonth={changeSelectedMonth}
        onConfirmAbsence={(row) =>
          setResolutionDraft({
            row,
            resolution: "",
            targetDate: "",
            startTime: "",
            reason: "",
          })
        }
        onCancelAbsence={(row) =>
          void academyActions.resetAttendance(
            [row],
            "결석을 취소하고 출결을 대기 상태로 되돌렸습니다.",
          )
        }
      />

      <AcademyAbsenceResolutionDialog
        draft={resolutionDraft}
        recommendations={makeupRecommendations}
        recommendationsLoading={academyProfile.isLoading || Boolean(attendeeCountsClient && (currentMonthReadiness.isLoading || (nextMonthToCount && nextMonthAttendeeCounts.isLoading)))}
        recommendationError={Boolean(attendeeCountsClient && (currentMonthReadiness.isError || currentMonthReadiness.data === false || nextMonthAttendeeCounts.isError))}
        onRetryRecommendations={() => {
          if (currentMonthReadiness.isError || currentMonthReadiness.data === false) {
            void retryHolidayData().then(() => currentMonthReadiness.refetch());
          }
          if (nextMonthToCount && attendeeCountsClient) void nextMonthAttendeeCounts.refetch();
        }}
        isSaving={academyActions.isBusy}
        onChange={setResolutionDraft}
        onClose={() => setResolutionDraft(null)}
        onConfirm={confirmAbsenceResolution}
      />

      <AcademyLessonDeleteDialog
        draft={deleteLessonDraft}
        isDeleting={academyActions.isBusy}
        onChange={setDeleteLessonDraft}
        onClose={() => setDeleteLessonDraft(null)}
        onConfirm={confirmAcademyDelete}
      />

      <AcademyLessonEventDialog
        open={academyEventOpen}
        academyId={academyId}
        selectedDate={selectedDate}
        options={initialWorkspaceData.registrationOptions}
        closures={closures}
        onOpenChange={setAcademyEventOpen}
        onSave={(input) => {
          if (!demoData && supabaseClientState?.client) {
            createAcademyEventMutation.mutate(input, {
              onSuccess: () => setAcademyEventOpen(false),
            });
            return;
          }

          setAcademySheetsOverride((current) =>
            appendAcademyAttendanceRow(current ?? academySheets, academyId, {
              academyId,
              lessonEventId: `academy-manual-${Date.now()}`,
              studentId: input.studentId,
              studentName: input.studentName,
              teacherId: input.teacherId,
              teacherName: input.teacherName,
              instrumentId: input.instrumentId,
              instrumentName: input.instrumentName,
              date: toSeoulDate(input.startAt),
              startTime: toSeoulHourMinute(input.startAt),
              endTime: toSeoulHourMinute(input.endAt),
              status: "pending",
              origin: input.origin,
              originLabel: formatAcademyLessonOriginLabel(input.origin),
            }),
          );
          setAcademyEventOpen(false);
          toast.success("학원 일정을 추가했습니다.");
        }}
      />

      <AcademyDayAttendanceDialog
        open={academyDayOpen}
        academyId={academyId}
        date={selectedDate}
        rows={selectedAcademyEvents}
        memos={selectedAcademyMemos}
        memoTargets={selectedAcademyMemoTargets}
        canManage={canManage}
        history={renderHistory("academy")}
        isBusy={academyActions.isBusy}
        onOpenChange={setAcademyDayOpen}
        onCreateMemo={(input) => createCalendarMemo(input)}
        onUpdateMemo={(input) => updateCalendarMemo(input)}
        onDeleteMemo={deleteCalendarMemo}
        onConfirmAttendance={academyActions.saveAttendance}
        onReset={(row) =>
          void academyActions.resetAttendance([row], "출결을 초기화했습니다.")
        }
        onMove={requestAcademyMove}
        onDelete={requestAcademyDelete}
      />

      <MoveAcademyLessonDialog
        draft={moveLessonDraft}
        today={getTodayDate()}
        closures={closures}
        holidays={moveTargetHolidayQuery.data ?? []}
        onChange={setMoveLessonDraft}
        onClose={() => setMoveLessonDraft(null)}
        onConfirm={confirmAcademyMove}
      />

      <PrivateDayAttendanceDialog
        open={privateDayOpen}
        academyId={academyId}
        date={selectedDate}
        lessons={selectedPrivateLessons}
        sessionLabels={privateSessionLabels}
        memos={selectedPrivateMemos}
        memoTargets={selectedPrivateMemoTargets}
        canManage={canManage}
        history={renderHistory("private")}
        pendingLessonIds={pendingLessonIds}
        assignedTicketBalances={assignedTicketBalancesQuery.data ?? []}
        onOpenChange={setPrivateDayOpen}
        onCreateMemo={(input) => createCalendarMemo(input)}
        onUpdateMemo={(input) => updateCalendarMemo(input)}
        onDeleteMemo={deleteCalendarMemo}
        onMark={markPrivateLesson}
        onCancelAttendance={cancelPrivateLessonCheckIn}
        onEditLesson={canManage ? (lesson) => { setPrivateDayOpen(false); setPrivateEditDraft({ lesson }); } : undefined}
        instrumentColors={instrumentColors}
        onRegisterOnDate={
          canManage
            ? () => {
                setPrivateDayOpen(false);
                setPrivateRegisterOpen(true);
              }
            : undefined
        }
      />

      {canManage && lessonKind === "private" ? (
        <PrivateLessonRegistrationScreen
          {...privateRegistrationProps}
          displayMode="dialog"
          open={privateRegisterOpen}
          onOpenChange={setPrivateRegisterOpen}
          initialDate={selectedDate}
        />
      ) : null}

      <ScheduleDialog
        academyName={academyName}
        open={scheduleOpen}
        lessons={privateLessons}
        registrationOptions={privateRegistrationOptions}
        selectedDate={selectedDate}
        onOpenChange={setScheduleOpen}
      />

      <PrivateAbsenceDialog
        open={privateAbsentOpen}
        month={selectedMonth}
        absences={monthlyPrivateAbsences}
        onOpenChange={setPrivateAbsentOpen}
        onChangeMonth={changeSelectedMonth}
        onCancelAbsence={cancelPrivateLessonCheckIn}
      />

      {privateEditDraft ? <PrivateLessonEditDialog
        key={privateEditDraft.lesson.id + (privateEditDraft.targetDate ?? "")}
        lesson={privateEditDraft.lesson}
        teachers={privateRegistrationOptions.teachers}
        existingLessons={privateLessons}
        closures={closures}
        initialDate={privateEditDraft.targetDate}
        canChangeHalfSession={!demoData && !onRegisterPrivateLesson && Boolean(supabaseClientState?.client)}
        isSaving={updatePrivateLessonMutation.isPending || deletePrivateLessonMutation.isPending}
        onClose={() => setPrivateEditDraft(null)}
        onSave={(input) => updatePrivateLessonMutation.mutate(input)}
        onDelete={() => deletePrivateLessonMutation.mutate(privateEditDraft.lesson)}
      /> : null}

      <PrivateLessonStudentSearchDialog
        open={privateStudentSearchOpen}
        results={privateLessonStudentResults}
        onOpenChange={setPrivateStudentSearchOpen}
      />
    </section>
  );
}

function createLessonSupabaseClient(): SupabaseClientState {
  try {
    const client: unknown = createSupabaseBrowserClient();

    return {
      client: client as LessonWorkspaceClient,
      error: null,
    };
  } catch (error) {
    return {
      client: null,
      error: error instanceof Error ? error : new Error(String(error)),
    };
  }
}
