import type { LucideIcon } from "lucide-react";
import {
  Archive,
  Banknote,
  Bell,
  BookOpen,
  Building2,
  CalendarDays,
  CreditCard,
  Gauge,
  GraduationCap,
  Handshake,
  MessageSquareText,
  Music,
  ScrollText,
  Settings,
  UsersRound,
} from "lucide-react";

import type { FeatureKey } from "./permissions";

export type NavigationItem = {
  label: string;
  href: string;
  description: string;
  icon: LucideIcon;
  feature?: FeatureKey;
  children?: NavigationItem[];
};

export const mainNavigation: NavigationItem[] = [
  {
    label: "대시보드",
    href: "/",
    description: "자주 쓰는 메뉴로 바로 이동합니다.",
    icon: Gauge,
  },
  {
    label: "레슨 시간표",
    href: "/lessons/academy",
    description: "학원레슨 레슨표와 개인레슨 일정을 관리합니다.",
    icon: CalendarDays,
    children: [
      {
        label: "학원레슨표",
        href: "/lessons/academy",
        description: "학원레슨 정기/비정기 레슨표를 관리합니다.",
        icon: CalendarDays,
        feature: "lesson-schedule",
      },
      {
        label: "개인레슨표",
        href: "/lessons/private",
        description: "개인레슨 일정과 출석을 관리합니다.",
        icon: CalendarDays,
        feature: "lesson-schedule",
      },
    ],
  },
  {
    label: "회차권",
    href: "/passes",
    description: "회차권 등록, 추가, 수정, 차감, 잔여 부족 상태를 관리합니다.",
    icon: ScrollText,
    feature: "tickets",
  },
  {
    label: "인원·거래처",
    href: "/management/students",
    description: "원생, 선생님, 휴원/퇴원, 거래처, 상담을 한 영역에서 관리합니다.",
    icon: UsersRound,
    children: [
      {
        label: "원생",
        href: "/management/students",
        description: "원생 기본정보와 악기별 수강 설정을 관리합니다.",
        icon: UsersRound,
        feature: "students",
      },
      {
        label: "선생님",
        href: "/management/teachers",
        description: "선생님 프로필, 담당 파트, 급여 기준을 관리합니다.",
        icon: GraduationCap,
        feature: "teachers",
      },
      {
        label: "휴원/퇴원",
        href: "/management/status",
        description: "휴원, 퇴원, 휴직, 퇴사 대상을 분리해 관리합니다.",
        icon: Archive,
        feature: "status-management",
      },
      {
        label: "거래처",
        href: "/management/vendors",
        description: "교재, 조율, 운영 거래처 정보를 관리합니다.",
        icon: Handshake,
        feature: "vendors",
      },
      {
        label: "상담",
        href: "/management/consultations",
        description: "전화·문자 상담 기록을 남기고 원생 등록으로 이어갑니다.",
        icon: MessageSquareText,
        feature: "consultations",
      },
    ],
  },
  {
    label: "교재",
    href: "/books",
    description: "교재 재고, 출고, 결제 완료 상태를 관리합니다.",
    icon: BookOpen,
    children: [
      {
        label: "재고",
        href: "/books",
        description: "교재를 등록하고 재고 권수를 확인·수정합니다.",
        icon: BookOpen,
        feature: "books",
      },
      {
        label: "출고",
        href: "/books/shipments",
        description: "원생에게 교재를 출고하고 입금 전 출고 목록을 관리합니다.",
        icon: BookOpen,
        feature: "books",
      },
      {
        label: "결제 완료",
        href: "/books/paid",
        description: "입금이 확인된 교재 판매 기록을 확인합니다.",
        icon: BookOpen,
        feature: "books",
      },
      {
        label: "발주·입고",
        href: "/books/orders",
        description: "거래처 발주와 입고·지급 내역을 관리합니다.",
        icon: BookOpen,
        feature: "books",
      },
    ],
  },
  {
    label: "수입 관리",
    href: "/finance/lesson-income",
    description: "학원 고정 수입, 입출입내역, 교재 내역, 선생님 월급, 전체 수입을 확인합니다.",
    icon: Banknote,
    children: [
      {
        label: "학원 고정 수입",
        href: "/finance/lesson-income",
        description: "원생별 월 수강료와 입금·미납 상태를 관리합니다.",
        icon: Banknote,
        feature: "income-management",
      },
      {
        label: "입출입내역",
        href: "/finance/ledger",
        description: "학원 사업자 통장의 월별 입금·출금 내역을 관리합니다.",
        icon: Banknote,
        feature: "income-management",
      },
      {
        label: "교재 내역",
        href: "/finance/books",
        description: "결제 완료된 교재 판매 내역과 합계를 확인합니다.",
        icon: BookOpen,
        feature: "income-management",
      },
      {
        label: "선생님 월급",
        href: "/finance/payroll",
        description: "월별 선생님 급여 계산과 지급을 관리합니다.",
        icon: Banknote,
        feature: "income-management",
      },
      {
        label: "전체 수입",
        href: "/finance/overview",
        description: "연도별 수입·지출·순수익과 수납·미납 현황, 그래프를 확인합니다.",
        icon: Banknote,
        feature: "income-management",
      },
    ],
  },
  {
    label: "설정",
    href: "/settings/notifications",
    description: "내 알림과 학원 운영 규정을 설정합니다.",
    icon: Settings,
    children: [
      {
        label: "알림 설정",
        href: "/settings/notifications",
        description: "아침 메일, 푸시 알림, 방해 금지 시간을 내 기준으로 정합니다.",
        icon: Bell,
        feature: "my-notifications",
      },
      {
        label: "학원 정보",
        href: "/settings/academy",
        description: "학원 이름과 운영 요일을 설정합니다.",
        icon: Building2,
        feature: "lesson-calendar-settings",
      },
      {
        label: "악기·수업",
        href: "/settings/instruments",
        description: "가르치는 악기와 악기별 학원레슨·개인레슨을 설정합니다.",
        icon: Music,
        feature: "lesson-calendar-settings",
      },
      {
        label: "레슨시간표",
        href: "/settings/lesson-schedule",
        description: "악기 색상과 학원 휴원일을 설정합니다.",
        icon: CalendarDays,
        feature: "lesson-calendar-settings",
      },
      {
        label: "회차권 설정",
        href: "/settings/lesson-tickets",
        description: "회차권을 삭제할 때 적용할 환불 규정을 고릅니다.",
        icon: Settings,
        feature: "settings",
      },
      {
        label: "카드 수수료",
        href: "/settings/card-fees",
        description: "카드사별 수수료율을 정해 카드 입금 때 수수료를 함께 기록합니다.",
        icon: CreditCard,
        feature: "settings",
      },
      {
        label: "선생님",
        href: "/settings/teachers",
        description: "선생님 관련 설정과 정산 문자 템플릿을 관리합니다.",
        icon: GraduationCap,
        feature: "settings",
      },
      {
        label: "직원 및 가입 신청",
        href: "/settings/members",
        description: "가입 신청을 승인하고 직원 권한을 관리합니다.",
        icon: UsersRound,
        feature: "settings",
      },
    ],
  },
];
