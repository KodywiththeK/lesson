import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { getVisibleNavigation } from "@/components/layout/visible-navigation";

import { DashboardShortcuts } from "./dashboard-shortcuts";

describe("DashboardShortcuts", () => {
  it("역할이 볼 수 있는 메뉴를 사이드바 순서대로 이름·주소 그대로 둔다", () => {
    const permissionContext = { role: "owner" as const };
    render(<DashboardShortcuts permissionContext={permissionContext} />);

    const links = within(screen.getByRole("region", { name: "바로가기" })).getAllByRole("link");
    const expected = getVisibleNavigation(permissionContext).filter((item) => item.href !== "/");

    expect(links.map((link) => link.getAttribute("href"))).toEqual(expected.map((item) => item.href));
    expected.forEach((item, index) => {
      expect(within(links[index]).getByText(item.label)).toBeInTheDocument();
    });
  });

  it("설명은 링크 이름에 남아 스크린리더가 읽는다(폰에서 화면에 숨기는 것은 e2e가 본다)", () => {
    render(<DashboardShortcuts permissionContext={{ role: "owner" }} />);

    expect(screen.getByRole("link", { name: /회차권.*잔여 부족 상태를 관리합니다/ })).toHaveAttribute("href", "/passes");
  });
});
