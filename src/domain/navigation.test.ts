import { describe, expect, it } from "vitest";

import { mainNavigation } from "./navigation";

describe("mainNavigation", () => {
  it("PDF 1차 범위의 핵심 운영 메뉴를 포함한다", () => {
    expect(mainNavigation.map((item) => item.label)).toEqual([
      "대시보드",
      "레슨 시간표",
      "회차권",
      "인원·거래처",
      "교재",
      "수입 관리",
      "설정",
    ]);
  });

  it("각 최상위 메뉴는 접근 가능한 경로와 설명을 가진다", () => {
    for (const item of mainNavigation) {
      expect(item.href).toMatch(/^\//);
      expect(item.description.length).toBeGreaterThan(0);
    }
  });

  it("인원·거래처 메뉴는 원생, 선생님, 휴원/퇴원, 거래처, 상담 하위 메뉴를 가진다", () => {
    const managementNavigation = mainNavigation.find(
      (item) => item.label === "인원·거래처",
    );

    expect(managementNavigation?.href).toBe("/management/students");
    expect(managementNavigation?.children?.map((item) => item.label)).toEqual([
      "원생",
      "선생님",
      "휴원/퇴원",
      "거래처",
      "상담",
    ]);
    expect(managementNavigation?.children?.map((item) => item.href)).toEqual([
      "/management/students",
      "/management/teachers",
      "/management/status",
      "/management/vendors",
      "/management/consultations",
    ]);
  });

  it("레슨 시간표 메뉴는 학원레슨표와 개인레슨표 하위 메뉴를 가진다", () => {
    const lessonNavigation = mainNavigation.find(
      (item) => item.label === "레슨 시간표",
    );

    expect(lessonNavigation?.href).toBe("/lessons/academy");
    expect(lessonNavigation?.children?.map((item) => item.label)).toEqual([
      "학원레슨표",
      "개인레슨표",
    ]);
    expect(lessonNavigation?.children?.map((item) => item.href)).toEqual([
      "/lessons/academy",
      "/lessons/private",
    ]);
  });

  it("교재 메뉴는 재고, 출고, 결제 완료, 발주·입고 하위 메뉴를 가진다", () => {
    const bookNavigation = mainNavigation.find((item) => item.label === "교재");

    expect(bookNavigation?.href).toBe("/books");
    expect(bookNavigation?.children?.map((item) => item.label)).toEqual(["재고", "출고", "결제 완료", "발주·입고"]);
    expect(bookNavigation?.children?.map((item) => item.href)).toEqual([
      "/books",
      "/books/shipments",
      "/books/paid",
      "/books/orders",
    ]);
  });

  it("수입 관리 메뉴는 학원 고정 수입, 입출입내역, 교재 내역, 선생님 월급, 전체 수입 순서의 하위 메뉴를 가진다", () => {
    const financeNavigation = mainNavigation.find(
      (item) => item.label === "수입 관리",
    );

    expect(financeNavigation?.href).toBe("/finance/lesson-income");
    expect(financeNavigation?.children?.map((item) => item.label)).toEqual([
      "학원 고정 수입",
      "입출입내역",
      "교재 내역",
      "선생님 월급",
      "전체 수입",
    ]);
    expect(financeNavigation?.children?.map((item) => item.href)).toEqual([
      "/finance/lesson-income",
      "/finance/ledger",
      "/finance/books",
      "/finance/payroll",
      "/finance/overview",
    ]);
  });

  it("설정 메뉴는 맨 위 알림 설정, 학원 설정 맨 앞 학원 정보·악기·수업과 기존 설정 하위 메뉴를 가진다", () => {
    const settingsNavigation = mainNavigation.find((item) => item.label === "설정");

    expect(settingsNavigation?.href).toBe("/settings/notifications");
    expect(settingsNavigation?.children?.map((item) => item.label)).toEqual(["알림 설정", "학원 정보", "악기·수업", "레슨시간표", "회차권 설정", "카드 수수료", "선생님", "직원 및 가입 신청"]);
    expect(settingsNavigation?.children?.map((item) => item.href)).toEqual(["/settings/notifications", "/settings/academy", "/settings/instruments", "/settings/lesson-schedule", "/settings/lesson-tickets", "/settings/card-fees", "/settings/teachers", "/settings/members"]);
    // 학원 정보·악기·수업은 레슨시간표 설정과 같이 원장·데스크가 연다(돈 항목이 아니다).
    expect(settingsNavigation?.children?.map((item) => item.feature)).toEqual(["my-notifications", "lesson-calendar-settings", "lesson-calendar-settings", "lesson-calendar-settings", "settings", "settings", "settings", "settings"]);
  });

  it("메뉴 설명은 악기를 고정하지 않고 '학원레슨'이라고 쓴다", () => {
    const descriptions = mainNavigation
      .flatMap((item) => [item, ...(item.children ?? [])])
      .map((item) => item.description);

    expect(descriptions.filter((description) => description.includes("학원 피아노"))).toEqual([]);
    expect(descriptions).toContain("학원레슨 정기/비정기 레슨표를 관리합니다.");
  });
});
