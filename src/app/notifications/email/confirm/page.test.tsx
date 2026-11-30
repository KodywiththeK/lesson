import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("./actions", () => ({ confirmNotificationEmailAction: vi.fn() }));

import NotificationEmailConfirmPage from "./page";

async function renderPage(searchParams: { token?: string; result?: string }) {
  render(await NotificationEmailConfirmPage({ searchParams: Promise.resolve(searchParams) }));
}

describe("NotificationEmailConfirmPage", () => {
  it("링크를 열기만 해서는 바뀌지 않고, 버튼을 눌러야 확인한다", async () => {
    await renderPage({ token: "token-1" });

    expect(screen.getByRole("heading", { name: "알림 받을 메일 확인" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "이 주소로 알림 받기" })).toBeInTheDocument();
    expect(document.querySelector('input[name="token"]')).toHaveValue("token-1");
  });

  it("확인 결과(완료·만료)를 알려 준다", async () => {
    await renderPage({ result: "done" });
    expect(screen.getByRole("heading", { name: "알림 받을 메일을 바꿨습니다" })).toBeInTheDocument();
  });

  it("토큰 없이 열거나 만료됐으면 다시 요청하라고 안내한다", async () => {
    await renderPage({ result: "invalid" });
    expect(screen.getByText(/알림 설정에서 다시 요청해 주세요/)).toBeInTheDocument();
  });
});
