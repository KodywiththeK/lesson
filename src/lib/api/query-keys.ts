type StudentListFilters = {
  status?: "active" | "suspended" | "withdrawn";
  q?: string;
  teacherName?: string;
  instrumentName?: string;
  weekdayLabel?: string;
  page?: string;
  pageSize?: string;
};

type TeacherListFilters = {
  page?: string;
  pageSize?: string;
  q?: string;
  part?: string;
  payType?: string;
  status?: string;
};

type VendorListFilters = {
  page?: string;
  pageSize?: string;
  q?: string;
  kind?: string;
};

type ConsultationListFilters = {
  page?: string;
  pageSize?: string;
  q?: string;
  instrumentName?: string;
};

type BookListFilters = {
  page?: string;
  pageSize?: string;
  q?: string;
};

type BookStockListFilters = BookListFilters & { sort?: string };

type BookPaidListFilters = BookListFilters & { month?: string };

type FinanceLedgerListFilters = {
  page?: string;
  pageSize?: string;
  q?: string;
  type?: string;
  source?: string;
  category?: string;
  from?: string;
  to?: string;
  sort?: string;
};

type LessonTicketListFilters = {
  today?: string;
  page?: string;
  pageSize?: string;
  q?: string;
  status?: string;
  group?: string;
  activeStatus?: string;
  sort?: string;
};

type StatusManagementListFilters = {
  entityType: "student" | "teacher";
  status: "suspended" | "withdrawn" | "on_leave" | "resigned";
  q?: string;
  page?: string;
  pageSize?: string;
};

export const queryKeys = {
  academy: (academyId: string) => ["academy", academyId] as const,
  students: {
    options: (academyId: string) =>
      [...queryKeys.academy(academyId), "students", "options"] as const,
    list: (academyId: string, filters: StudentListFilters = {}) =>
      [
        ...queryKeys.academy(academyId),
        "students",
        "list",
        filters.status ?? "all",
        filters.q ?? "",
        filters.teacherName ?? "",
        filters.instrumentName ?? "",
        filters.weekdayLabel ?? "",
        filters.page ?? "",
        filters.pageSize ?? "",
      ] as const,
  },
  teachers: {
    options: (academyId: string) =>
      [...queryKeys.academy(academyId), "teachers", "options"] as const,
    list: (academyId: string, filters: TeacherListFilters = {}) =>
      [
        ...queryKeys.academy(academyId),
        "teachers",
        "list",
        filters.q ?? "",
        filters.part ?? "",
        filters.payType ?? "",
        filters.status ?? "",
        filters.page ?? "",
        filters.pageSize ?? "",
      ] as const,
  },
  statusManagement: {
    list: (academyId: string, filters: StatusManagementListFilters) =>
      [
        ...queryKeys.academy(academyId),
        "status-management",
        filters.entityType,
        filters.status,
        filters.q ?? "",
        filters.page ?? "",
        filters.pageSize ?? "",
      ] as const,
  },
  vendors: {
    list: (academyId: string, filters: VendorListFilters = {}) =>
      [
        ...queryKeys.academy(academyId),
        "vendors",
        "list",
        filters.q ?? "",
        filters.kind ?? "",
        filters.page ?? "",
        filters.pageSize ?? "",
      ] as const,
  },
  consultations: {
    all: (academyId: string) =>
      [...queryKeys.academy(academyId), "consultations"] as const,
    list: (academyId: string, filters: ConsultationListFilters = {}) =>
      [
        ...queryKeys.consultations.all(academyId),
        "list",
        filters.q ?? "",
        filters.instrumentName ?? "",
        filters.page ?? "",
        filters.pageSize ?? "",
      ] as const,
  },
  books: {
    all: (academyId: string) =>
      [...queryKeys.academy(academyId), "books"] as const,
    stockList: (academyId: string, filters: BookStockListFilters = {}) =>
      [
        ...queryKeys.books.all(academyId),
        "stock",
        filters.q ?? "",
        filters.sort ?? "",
        filters.page ?? "",
        filters.pageSize ?? "",
      ] as const,
    /** 출고 폼의 도서 선택지(보관하지 않은 교재 전체, 페이지 없음). */
    options: (academyId: string) =>
      [...queryKeys.books.all(academyId), "options"] as const,
    pendingList: (academyId: string, filters: BookListFilters = {}) =>
      [
        ...queryKeys.books.all(academyId),
        "pending",
        filters.q ?? "",
        filters.page ?? "",
        filters.pageSize ?? "",
      ] as const,
    paidList: (academyId: string, filters: BookPaidListFilters = {}) =>
      [
        ...queryKeys.books.all(academyId),
        "paid",
        filters.month ?? "",
        filters.q ?? "",
        filters.page ?? "",
        filters.pageSize ?? "",
      ] as const,
  },
  finance: {
    all: (academyId: string) =>
      [...queryKeys.academy(academyId), "finance"] as const,
    ledgerList: (academyId: string, filters: FinanceLedgerListFilters = {}) =>
      [
        ...queryKeys.finance.all(academyId),
        "ledger-list",
        filters.q ?? "",
        filters.type ?? "",
        filters.source ?? "",
        filters.category ?? "",
        filters.from ?? "",
        filters.to ?? "",
        filters.sort ?? "",
        filters.page ?? "",
        filters.pageSize ?? "",
      ] as const,
  },
  lessonTickets: {
    list: (academyId: string, filters: LessonTicketListFilters = {}) =>
      [
        ...queryKeys.academy(academyId),
        "lesson-tickets",
        "list",
        filters.today ?? "",
        filters.q ?? "",
        filters.status ?? "",
        filters.group ?? "",
        filters.activeStatus ?? "",
        filters.sort ?? "",
        filters.page ?? "",
        filters.pageSize ?? "",
      ] as const,
    refundPreview: (academyId: string, ticketId: string) =>
      [...queryKeys.academy(academyId), "lesson-tickets", "refund-preview", ticketId] as const,
    registrationOptions: (academyId: string) =>
      [
        ...queryKeys.academy(academyId),
        "lesson-tickets",
        "registration-options",
      ] as const,
    summary: (academyId: string) =>
      [...queryKeys.academy(academyId), "lesson-tickets", "summary"] as const,
    assignedBalances: (academyId: string) =>
      [...queryKeys.academy(academyId), "lesson-tickets", "assigned-balances"] as const,
  },
  privateLessons: {
    registrationOptions: (academyId: string) =>
      [
        ...queryKeys.academy(academyId),
        "private-lessons",
        "registration-options",
      ] as const,
  },
  academyLessons: {
    dailyAttendance: (academyId: string, date: string) =>
      [
        ...queryKeys.academy(academyId),
        "academy-lessons",
        "daily-attendance",
        date,
      ] as const,
  },
  lessonWorkspace: {
    month: (academyId: string, month: string) =>
      [...queryKeys.academy(academyId), "lesson-workspace", month] as const,
  },
  /** 로그인한 사람의 지금 학원(이름·역할). 앱 셸의 학원 이름이 여기서 온다. */
  currentAcademy: () => ["current-academy"] as const,
  settings: {
    /** 학원 이름·운영 요일. 학원 멤버 누구나 읽는다. */
    academyProfile: (academyId: string) =>
      [...queryKeys.academy(academyId), "settings", "academy-profile"] as const,
    /** 악기 표(악기·수업 설정). 학원 멤버 누구나 읽고 원생·상담·선생님 폼이 함께 쓴다. */
    academyInstruments: (academyId: string) =>
      [...queryKeys.academy(academyId), "settings", "academy-instruments"] as const,
    lessonTicketRefundPolicy: (academyId: string) =>
      [...queryKeys.academy(academyId), "settings", "lesson-ticket-refund-policy"] as const,
    cardFeeRates: (academyId: string) =>
      [...queryKeys.academy(academyId), "settings", "card-fee-rates"] as const,
  },
  notifications: {
    /** 내 알림 설정(사람별). */
    mySettings: (academyId: string) => [...queryKeys.academy(academyId), "notifications", "my-settings"] as const,
    /** 알림 받을 메일(사람별, 학원과 무관). */
    email: () => ["notification-email"] as const,
    /** 이 브라우저(기기)의 푸시 지원·구독 상태. 서버 데이터가 아니라 기기 상태다. */
    device: () => ["notification-device"] as const,
    /** 알림함(최근 30일). */
    inbox: (academyId: string) => [...queryKeys.academy(academyId), "notifications", "inbox"] as const,
    /** 헤더 종 점 표시용 안 읽은 알림 수(지금 학원). */
    unreadCount: (academyId: string) => [...queryKeys.academy(academyId), "notifications", "unread-count"] as const,
  },
  dailyTasks: {
    all: (academyId: string) => [...queryKeys.academy(academyId), "daily-tasks"] as const,
    source: (academyId: string, date: string) =>
      [...queryKeys.dailyTasks.all(academyId), "source", date] as const,
    states: (academyId: string) => [...queryKeys.dailyTasks.all(academyId), "states"] as const,
  },
};
