import type { QueryKey } from "@tanstack/react-query";

import type { ListView } from "@/domain/common-list";
import type {
  StatusManagementFetchOptions,
  StatusManagementListItem,
  StudentManagedStatus,
  TeacherManagedStatus,
} from "@/domain/status-management";
import { queryKeys } from "@/lib/api/query-keys";
import {
  createStudentStatusManagementQueryOptions,
  type StudentListSupabaseClient,
  type StudentUpdateSupabaseClient,
} from "@/lib/api/students";
import {
  createTeacherStatusManagementQueryOptions,
  type TeacherListSupabaseClient,
  type TeacherMutationSupabaseClient,
} from "@/lib/api/teachers";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

export type StatusManagementQueryOptions = {
  queryKey: QueryKey;
  queryFn: () => Promise<ListView<StatusManagementListItem>>;
};

export type StudentStatus = StudentManagedStatus;
export type TeacherStatus = TeacherManagedStatus;
export type StudentStatusOptions = StatusManagementFetchOptions<StudentStatus>;
export type TeacherStatusOptions = StatusManagementFetchOptions<TeacherStatus>;

type StatusManagementSupabaseClient = StudentListSupabaseClient &
  StudentUpdateSupabaseClient &
  TeacherListSupabaseClient &
  TeacherMutationSupabaseClient;

type SupabaseClientState =
  | {
      client: StatusManagementSupabaseClient;
      error: null;
    }
  | {
      client: null;
      error: Error;
    };

export function createDefaultStudentQueryOptions(
  options: StudentStatusOptions,
  supabaseClientState: SupabaseClientState,
): StatusManagementQueryOptions {
  if (supabaseClientState.error) {
    return {
      queryKey: queryKeys.statusManagement.list(options.academyId, {
        entityType: "student",
        status: options.status,
        q: options.search,
        page: String(options.page ?? 1),
        pageSize: String(options.pageSize ?? ""),
      }),
      queryFn: async () => {
        throw supabaseClientState.error;
      },
    };
  }

  return createStudentStatusManagementQueryOptions(
    supabaseClientState.client,
    options,
  );
}

export function createDefaultTeacherQueryOptions(
  options: TeacherStatusOptions,
  supabaseClientState: SupabaseClientState,
): StatusManagementQueryOptions {
  if (supabaseClientState.error) {
    return {
      queryKey: queryKeys.statusManagement.list(options.academyId, {
        entityType: "teacher",
        status: options.status,
        q: options.search,
        page: String(options.page ?? 1),
        pageSize: String(options.pageSize ?? ""),
      }),
      queryFn: async () => {
        throw supabaseClientState.error;
      },
    };
  }

  return createTeacherStatusManagementQueryOptions(
    supabaseClientState.client,
    options,
  );
}

export function createStatusManagementSupabaseClient(): SupabaseClientState {
  try {
    const client: unknown = createSupabaseBrowserClient();

    return {
      client: client as StatusManagementSupabaseClient,
      error: null,
    };
  } catch (error) {
    return {
      client: null,
      error: error instanceof Error ? error : new Error(String(error)),
    };
  }
}

export function createMissingSupabaseClientState(): SupabaseClientState {
  return {
    client: null,
    error: new Error("Supabase client 상태를 만들지 못했습니다."),
  };
}
