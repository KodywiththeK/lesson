import { expect, type Locator, type Page } from "@playwright/test";

import { screenshotViewports } from "../../../src/lib/auto-dev/screenshot-targets";

// 목록 표가 폭마다 같은 데이터와 액션을 주는지 보는 공용 도우미(dev-backlog T1-3).
// 기준은 docs/engineering/design-system.md '표의 반응형 표현': 1024px 이상 표, 768~1023px 행, 767px 이하 카드.
// 사용법은 docs/harness/commands.md의 `pnpm test:e2e responsive-lists`.

/** 데모 데이터가 몰려 있는 평일 낮. 스크린샷(tests/screenshots)과 같은 시각이라 '남은 일수' 같은 값이 날마다 바뀌지 않는다 */
const demoNow = new Date("2026-08-21T12:00:00+09:00");

// 폭은 스크린샷과 같은 값을 쓴다. 기준인 PC 표를 맨 앞에 둔다
const layoutNames = { desktop: "PC 표", tablet: "태블릿 행", mobile: "폰 카드" } as const;
const listViewports = [...screenshotViewports]
  .reverse()
  .map((viewport) => ({ ...viewport, name: layoutNames[viewport.name] }));

type ListValues = Record<string, string>;

export type ResponsiveListCase = {
  /** 테스트 이름에 쓰는 화면 이름 */
  name: string;
  path: string;
  /** 목록 표의 접근 가능한 이름(`<Table aria-label>`) */
  table: string;
  /** 행마다 비교할 열. 데스크톱 머리글이자 좁은 화면 항목명(`TableCell label`) */
  columns: string[];
  /** 행마다 반드시 있어야 하는 버튼·링크의 접근 가능한 이름. 행의 열 값으로 만든다 */
  rowActions: (values: ListValues) => string[];
};

type ListRowSnapshot = {
  values: ListValues;
  /** 행 안에서 보이는 버튼·링크 전부(`button "이름"` 꼴). 폭마다 하나라도 다르면 잡는다 */
  actions: string[];
};

/** 보이지 않는 칸은 이 값으로 적어, 한 폭에서만 숨은 열을 불일치로 드러낸다 */
const HIDDEN_CELL = "(숨김)";

async function readRowValues(row: Locator, columns: string[]): Promise<ListValues> {
  return row.evaluate(
    (tr: HTMLTableRowElement, { columns, hidden }) => {
      const table = tr.closest("table")!;
      // 좁은 화면에서도 머리글은 화면 밖에 남아 있어 열 순서를 그대로 알려 준다
      const headers = Array.from(table.tHead?.rows[0]?.cells ?? [], (cell) => cell.textContent?.trim() ?? "");
      const values: Record<string, string> = {};

      for (const column of columns) {
        const cell = tr.cells[headers.indexOf(column)];
        if (!cell) {
          values[column] = `(열 없음: ${column})`;
          continue;
        }
        const label = cell.dataset.label;
        // 좁은 화면의 항목명이 머리글과 다르면 같은 값이라도 다른 정보로 읽힌다
        const labelNote = label === column ? "" : ` [항목명: ${label ?? "없음"}]`;
        // innerText는 CSS ::before 항목명을 빼고 사람이 보는 글자만 준다. 줄바꿈은 폭마다 달라 한 칸으로 모은다
        const text = cell.checkVisibility() ? cell.innerText.replace(/\s+/g, " ").trim() : hidden;
        values[column] = text + labelNote;
      }
      return values;
    },
    { columns, hidden: HIDDEN_CELL },
  );
}

async function readRowActions(row: Locator) {
  const snapshot = await row.ariaSnapshot();
  return Array.from(snapshot.matchAll(/- (button|link) "([^"]*)"/g), ([, role, name]) => `${role} "${name}"`);
}

/** 한 폭에서 목록을 열어 보이는 행마다 열 값과 액션을 읽는다 */
async function readListSnapshot(
  page: Page,
  testCase: ResponsiveListCase,
  viewport: (typeof listViewports)[number],
): Promise<ListRowSnapshot[]> {
  await page.setViewportSize({ width: viewport.width, height: viewport.height });
  await page.goto(testCase.path);

  const table = page.getByRole("table", { name: testCase.table, exact: true });
  // 머리글 행에는 셀(td)이 없어 데이터 행만 남는다
  const rows = table.getByRole("row").filter({ has: page.locator("td") }).filter({ visible: true });
  // networkidle 대신 데이터 행이 보일 때까지 기다린다. 모든 폭에서 행이 있어야 비교할 수 있다
  await expect(rows.first(), `${viewport.name}에서 '${testCase.table}' 표에 데모 행이 보여야 한다`).toBeVisible();

  const snapshots: ListRowSnapshot[] = [];
  for (const row of await rows.all()) {
    snapshots.push({
      values: await readRowValues(row, testCase.columns),
      actions: await readRowActions(row),
    });
  }
  return snapshots;
}

/** 1280(표)·768(행)·375(카드)에서 행 수·열 값·행 액션이 PC 표와 같고, 정한 액션이 모든 행에 있는지 확인한다 */
export async function expectSameListAcrossWidths(page: Page, testCase: ResponsiveListCase) {
  await page.clock.setFixedTime(demoNow);

  const [reference, ...others] = listViewports;
  const expected = await readListSnapshot(page, testCase, reference);
  expect(expected.length, `${reference.name}에 데모 행이 있어야 비교할 수 있다`).toBeGreaterThan(0);

  for (const row of expected) {
    for (const action of testCase.rowActions(row.values)) {
      expect(row.actions, `${reference.name} 행에 '${action}' 버튼·링크가 있어야 한다`).toContainEqual(
        expect.stringContaining(`"${action}"`),
      );
    }
  }

  for (const viewport of others) {
    const actual = await readListSnapshot(page, testCase, viewport);
    expect(actual, `${viewport.name}(${viewport.width}px)이 ${reference.name}와 같은 행·값·액션을 줘야 한다`).toEqual(
      expected,
    );
  }
}
