import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { AppProviders } from "../../providers";
import MyNotificationsPage from "./page";

describe("MyNotificationsPage", () => {
  it("설정 아래 개인 알림 설정 화면이고, 헤더 종은 알림함으로 간다", async () => {
    window.history.pushState(null, "", "/settings/notifications");
    render(
      <AppProviders>
        <MyNotificationsPage />
      </AppProviders>,
    );

    expect(screen.getByRole("heading", { level: 1, name: "설정" })).toBeInTheDocument();
    const subNavigation = screen.getByRole("navigation", { name: "설정 하위 메뉴" });
    expect(within(subNavigation).getByRole("link", { name: "알림 설정" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("link", { name: "알림함" })).toHaveAttribute("href", "/me/inbox");
    const preferences = await screen.findByRole("region", { name: "받을 알림" });
    expect(await within(preferences).findByRole("switch", { name: "아침 브리핑 메일" })).toBeChecked();
    expect(screen.getByRole("region", { name: "이 기기 알림" })).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "앱 설치" })).toBeInTheDocument();
    expect(await screen.findByRole("region", { name: "방해 금지 시간" })).toBeInTheDocument();
  });
});
