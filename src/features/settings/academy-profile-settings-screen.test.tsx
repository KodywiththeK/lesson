import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { AcademyProfile } from "@/domain/academy-profile";
import { queryKeys } from "@/lib/api/query-keys";

import { AcademyProfileSettingsScreen } from "./academy-profile-settings-screen";

const { toastMock } = vi.hoisted(() => ({ toastMock: { success: vi.fn(), error: vi.fn() } }));

vi.mock("sonner", () => ({ toast: toastMock }));

const savedProfile: AcademyProfile = { name: "예시 음악학원", operatingWeekdays: [1, 2, 3, 4, 5] };

function renderScreen({
  profile = savedProfile,
  loadError,
  saveProfile = vi.fn(async (input: AcademyProfile) => input),
}: {
  profile?: AcademyProfile;
  loadError?: Error;
  saveProfile?: (input: AcademyProfile) => Promise<AcademyProfile>;
} = {}) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const invalidateSpy = vi.spyOn(client, "invalidateQueries");

  render(
    <QueryClientProvider client={client}>
      <AcademyProfileSettingsScreen
        academyId="academy-1"
        queryOptions={{
          queryKey: queryKeys.settings.academyProfile("academy-1"),
          queryFn: async () => {
            if (loadError) throw loadError;
            return profile;
          },
        }}
        saveProfile={saveProfile}
      />
    </QueryClientProvider>,
  );

  return { saveProfile, client, invalidateSpy };
}

describe("AcademyProfileSettingsScreen", () => {
  beforeEach(() => {
    toastMock.success.mockClear();
    toastMock.error.mockClear();
  });

  it("저장된 학원 이름과 운영 요일을 보여 준다. 요일은 일~토 일곱 개 누름 버튼이다", async () => {
    renderScreen();

    expect(await screen.findByRole("textbox", { name: "학원 이름" })).toHaveValue("예시 음악학원");
    const weekdays = screen.getByRole("group", { name: "운영 요일" });
    const buttons = within(weekdays).getAllByRole("button");

    expect(buttons.map((button) => button.getAttribute("aria-label"))).toEqual([
      "일요일",
      "월요일",
      "화요일",
      "수요일",
      "목요일",
      "금요일",
      "토요일",
    ]);
    expect(buttons.map((button) => button.getAttribute("aria-pressed"))).toEqual([
      "false",
      "true",
      "true",
      "true",
      "true",
      "true",
      "false",
    ]);
  });

  it("바꾸기 전에는 저장할 수 없고, 이름과 요일을 바꿔 저장하면 정리한 값으로 저장하고 안내한다", async () => {
    const user = userEvent.setup();
    const { saveProfile } = renderScreen();
    const save = await screen.findByRole("button", { name: "저장" });

    expect(save).toBeDisabled();

    const name = screen.getByRole("textbox", { name: "학원 이름" });
    await user.clear(name);
    await user.type(name, " 새 예시학원 ");
    await user.click(screen.getByRole("button", { name: "토요일" }));
    await user.click(screen.getByRole("button", { name: "월요일" }));
    await user.click(save);

    await waitFor(() =>
      expect(saveProfile).toHaveBeenCalledWith({ name: "새 예시학원", operatingWeekdays: [2, 3, 4, 5, 6] }),
    );
    expect(toastMock.success).toHaveBeenCalledWith("학원 정보를 저장했습니다.");
    await waitFor(() => expect(screen.getByRole("button", { name: "저장" })).toBeDisabled());
  });

  it("운영 요일을 모두 끄면 이유를 알려 주고 저장할 수 없다", async () => {
    const user = userEvent.setup();
    const { saveProfile } = renderScreen({ profile: { name: "예시 음악학원", operatingWeekdays: [3] } });

    await user.click(await screen.findByRole("button", { name: "수요일" }));

    const save = screen.getByRole("button", { name: "저장" });
    expect(save).toBeDisabled();
    expect(save).toHaveAccessibleDescription("운영 요일을 하루 이상 골라 주세요.");
    expect(saveProfile).not.toHaveBeenCalled();
  });

  it("학원 이름을 비우면 이유를 알려 주고 저장할 수 없다", async () => {
    const user = userEvent.setup();
    renderScreen();

    await user.clear(await screen.findByRole("textbox", { name: "학원 이름" }));

    expect(screen.getByRole("button", { name: "저장" })).toHaveAccessibleDescription("학원 이름을 입력해 주세요.");
    expect(screen.getByRole("textbox", { name: "학원 이름" })).toHaveAttribute("aria-invalid", "true");
  });

  it("저장하면 화면 위쪽 학원 이름도 새로 읽게 지금 학원 정보를 다시 불러온다", async () => {
    const user = userEvent.setup();
    const { invalidateSpy } = renderScreen();

    await user.click(await screen.findByRole("button", { name: "토요일" }));
    await user.click(screen.getByRole("button", { name: "저장" }));

    await waitFor(() =>
      expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: queryKeys.currentAcademy() }),
    );
  });

  it("저장에 실패하면 고친 값을 그대로 두고 오류를 알린다", async () => {
    const user = userEvent.setup();
    renderScreen({ saveProfile: vi.fn().mockRejectedValue(new Error("권한이 없습니다")) });

    await user.click(await screen.findByRole("button", { name: "토요일" }));
    await user.click(screen.getByRole("button", { name: "저장" }));

    await waitFor(() =>
      expect(toastMock.error).toHaveBeenCalledWith("학원 정보 저장에 실패했습니다.", { description: "권한이 없습니다" }),
    );
    expect(screen.getByRole("button", { name: "토요일" })).toHaveAttribute("aria-pressed", "true");
  });

  it("불러오지 못하면 오류를 보여 준다", async () => {
    renderScreen({ loadError: new Error("permission denied") });

    expect(await screen.findByText("학원 정보를 불러오지 못했습니다.")).toBeInTheDocument();
  });
});
