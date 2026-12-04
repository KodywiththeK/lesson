import {
  ListSearchField,
  ListStatusAlert,
} from "@/components/management/list-controls";
import { ListPagination } from "@/components/management/list-pagination";
import { EmptyState } from "@/components/shared/empty-state";
import { SectionCard } from "@/components/shared/section-card";
import {
  Tabs,
  TabsList,
  TabsTrigger,
} from "@/components/ui/tabs";
import type { ListView, PageSizeOption } from "@/domain/common-list";
import type { StatusManagementListItem } from "@/domain/status-management";
import { toUserMessage } from "@/lib/errors/user-message";

import type { StudentStatus, TeacherStatus } from "./status-management-query-options";
import { StatusManagementTable } from "./status-management-table";
import type { PendingTransition } from "./status-transitions";

export function ManagedStatusPanel<TStatus extends StudentStatus | TeacherStatus>({
  tabs,
  value,
  onValueChange,
  search,
  onSearchChange,
  view,
  isLoading,
  error,
  itemLabel,
  emptyMessage,
  onPageChange,
  onPageSizeChange,
  onTransition,
}: {
  tabs: Array<{ value: TStatus; label: string }>;
  value: TStatus;
  onValueChange: (value: TStatus) => void;
  search: string;
  onSearchChange: (search: string) => void;
  view: ListView<StatusManagementListItem> | undefined;
  isLoading: boolean;
  error: Error | null;
  itemLabel: string;
  emptyMessage: string;
  onPageChange: (page: number) => void;
  onPageSizeChange: (pageSize: PageSizeOption) => void;
  onTransition: (transition: PendingTransition) => void;
}) {
  return (
    <SectionCard padded={false}>
      <div className="grid gap-3 border-b border-border p-4 md:grid-cols-[auto_minmax(12rem,20rem)] md:items-end md:justify-between">
        <Tabs value={value} onValueChange={(next) => onValueChange(next as TStatus)}>
          <TabsList aria-label="상태">
            {tabs.map((tab) => (
              <TabsTrigger key={tab.value} value={tab.value}>
                {tab.label}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
        <ListSearchField
          label="이름 검색"
          value={search}
          onChange={onSearchChange}
          placeholder="이름, 처리 메모"
        />
      </div>

      {error ? (
        <ListStatusAlert
          message="상태 관리 목록을 불러오지 못했습니다."
          detail={toUserMessage(error)}
        />
      ) : null}
      {isLoading ? (
        <EmptyState>
          관리 목록을 불러오는 중입니다.
        </EmptyState>
      ) : null}
      {view && !error ? (
        <>
          <StatusManagementTable
            items={view.items}
            emptyMessage={emptyMessage}
            onTransition={onTransition}
          />
          <ListPagination
            itemLabel={itemLabel}
            countUnit="명"
            view={view}
            onPageChange={onPageChange}
            onPageSizeChange={onPageSizeChange}
          />
        </>
      ) : null}
    </SectionCard>
  );
}
