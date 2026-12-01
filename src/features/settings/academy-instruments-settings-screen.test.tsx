import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { DEFAULT_ACADEMY_INSTRUMENTS, type AcademyInstrument } from "@/domain/academy-instruments";
import type { AcademyInstrumentsAccess } from "@/lib/api/academy-instruments";

import { AcademyInstrumentsSettingsScreen } from "./academy-instruments-settings-screen";

const { toastMock } = vi.hoisted(() => ({ toastMock: { success: vi.fn(), error: vi.fn() } }));

vi.mock("sonner", () => ({ toast: toastMock }));

const savedInstruments: AcademyInstrument[] = [
  ...DEFAULT_ACADEMY_INSTRUMENTS.map((item) => ({ ...item })),
  { id: "harp", name: "하프", offersAcademy: false, offersPrivate: true, archived: true },
];

function renderScreen(overrides: Partial<AcademyInstrumentsAccess> = {}, instruments = savedInstruments) {
  const access: AcademyInstrumentsAccess = {
    load: vi.fn(async () => instruments),
    save: vi.fn(async () => instruments),
    setArchived: vi.fn(async () => instruments),
    reorder: vi.fn(async () => instruments),
    ...overrides,
  };
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });

  render(
    <QueryClientProvider client={client}>
      <AcademyInstrumentsSettingsScreen academyId="academy-1" access={access} />
    </QueryClientProvider>,
  );

  return access;
}

async function findInstrumentRows() {
  const table = await screen.findByRole("table", { name: "쓰는 악기" });

  return within(table).getAllByRole("row").slice(1);
}

describe("AcademyInstrumentsSettingsScreen", () => {
  beforeEach(() => {
    toastMock.success.mockClear();
    toastMock.error.mockClear();
  });

  it("쓰는 악기를 순서대로 수업 형태와 함께 보여 주고, 보관한 악기는 따로 보여 준다", async () => {
    renderScreen();

    const rows = await findInstrumentRows();

    expect(rows.map((row) => within(row).getAllByRole("cell")[1].textContent)).toEqual([
      "피아노",
      "바이올린",
      "첼로",
      "플루트",
    ]);
    expect(within(rows[0]).getByText("학원레슨 · 개인레슨")).toBeInTheDocument();
    expect(within(rows[1]).getByText("개인레슨")).toBeInTheDocument();

    const archived = screen.getByRole("list", { name: "보관한 악기" });
    expect(within(archived).getByText("하프")).toBeInTheDocument();
  });

  it("맨 위는 위로, 맨 아래는 아래로 옮길 수 없고, 옮기면 바뀐 순서 전체를 저장한다", async () => {
    const user = userEvent.setup();
    const access = renderScreen();

    await findInstrumentRows();
    expect(screen.getByRole("button", { name: "피아노 위로" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "플루트 아래로" })).toBeDisabled();

    await user.click(screen.getByRole("button", { name: "첼로 위로" }));

    await waitFor(() => expect(access.reorder).toHaveBeenCalledWith(["piano", "cello", "violin", "flute"]));
  });

  it("새 악기를 추가한다. 개인레슨이 기본으로 켜져 있다", async () => {
    const user = userEvent.setup();
    const access = renderScreen();

    await findInstrumentRows();
    const form = screen.getByRole("form", { name: "악기 추가" });
    expect(within(form).getByRole("checkbox", { name: "개인레슨" })).toBeChecked();
    expect(within(form).getByRole("checkbox", { name: "학원레슨" })).not.toBeChecked();

    await user.type(within(form).getByRole("textbox", { name: "악기 이름" }), " 오보에 ");
    await user.click(within(form).getByRole("button", { name: "악기 추가" }));

    await waitFor(() =>
      expect(access.save).toHaveBeenCalledWith(
        expect.objectContaining({ name: "오보에", offersAcademy: false, offersPrivate: true }),
      ),
    );
    expect(toastMock.success).toHaveBeenCalledWith("악기를 추가했습니다.");
  });

  it("수정하면 이름과 수업 형태를 고치고 같은 악기(id)로 저장한다", async () => {
    const user = userEvent.setup();
    const access = renderScreen();

    await findInstrumentRows();
    await user.click(screen.getByRole("button", { name: "바이올린 수정" }));

    const form = screen.getByRole("form", { name: "악기 수정" });
    const name = within(form).getByRole("textbox", { name: "악기 이름" });
    expect(name).toHaveValue("바이올린");
    // 폼이 표 아래(폰에서는 화면 밖)에 있어 이름 칸으로 바로 옮겨 준다.
    expect(name).toHaveFocus();

    await user.clear(name);
    await user.type(name, "바이올린(성인)");
    await user.click(within(form).getByRole("checkbox", { name: "학원레슨" }));
    await user.click(within(form).getByRole("button", { name: "수정 저장" }));

    await waitFor(() =>
      expect(access.save).toHaveBeenCalledWith(
        expect.objectContaining({ id: "violin", name: "바이올린(성인)", offersAcademy: true, offersPrivate: true }),
      ),
    );
  });

  it("같은 이름이나 수업 형태가 없으면 이유를 보여 주고 저장하지 않는다", async () => {
    const user = userEvent.setup();
    const access = renderScreen();

    await findInstrumentRows();
    const form = screen.getByRole("form", { name: "악기 추가" });

    await user.type(within(form).getByRole("textbox", { name: "악기 이름" }), "첼로");
    expect(within(form).getByRole("alert")).toHaveTextContent("같은 이름의 악기가 이미 있습니다.");
    expect(within(form).getByRole("button", { name: "악기 추가" })).toBeDisabled();

    await user.clear(within(form).getByRole("textbox", { name: "악기 이름" }));
    await user.type(within(form).getByRole("textbox", { name: "악기 이름" }), "오보에");
    await user.click(within(form).getByRole("checkbox", { name: "개인레슨" }));
    expect(within(form).getByRole("alert")).toHaveTextContent("학원레슨과 개인레슨 중 하나 이상 켜 주세요.");
    expect(access.save).not.toHaveBeenCalled();
  });

  it("보관은 한 번 더 묻고, 보관한 악기는 되살릴 수 있다", async () => {
    const user = userEvent.setup();
    const access = renderScreen();

    await findInstrumentRows();
    await user.click(screen.getByRole("button", { name: "플루트 보관" }));
    const dialog = await screen.findByRole("alertdialog");
    expect(dialog).toHaveTextContent("이미 등록된 원생·일정의 악기는 그대로");
    await user.click(within(dialog).getByRole("button", { name: "보관" }));

    await waitFor(() => expect(access.setArchived).toHaveBeenCalledWith({ id: "flute", archived: true }));

    await user.click(screen.getByRole("button", { name: "하프 되살리기" }));
    await waitFor(() => expect(access.setArchived).toHaveBeenCalledWith({ id: "harp", archived: false }));
  });

  it("쓰는 악기가 하나뿐이면 보관할 수 없다", async () => {
    renderScreen({}, [DEFAULT_ACADEMY_INSTRUMENTS[0]]);

    await findInstrumentRows();
    expect(screen.getByRole("button", { name: "피아노 보관" })).toBeDisabled();
  });

  it("저장에 실패하면 오류를 알린다", async () => {
    const user = userEvent.setup();
    renderScreen({ reorder: vi.fn().mockRejectedValue(new Error("권한이 없습니다")) });

    await findInstrumentRows();
    await user.click(screen.getByRole("button", { name: "피아노 아래로" }));

    await waitFor(() =>
      expect(toastMock.error).toHaveBeenCalledWith("악기 설정 저장에 실패했습니다.", { description: "권한이 없습니다" }),
    );
  });

  it("악기가 하나도 없으면 기본 악기로 동작한다고 알린다", async () => {
    renderScreen({}, []);

    expect(await screen.findByText(/기본 악기\(피아노·바이올린·첼로·플루트\)로 동작합니다/)).toBeInTheDocument();
  });

  it("불러오지 못하면 오류를 보여 준다", async () => {
    renderScreen({ load: vi.fn().mockRejectedValue(new Error("permission denied")) });

    expect(await screen.findByText("악기 목록을 불러오지 못했습니다.")).toBeInTheDocument();
  });
});
