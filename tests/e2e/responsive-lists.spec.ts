import { test, type Page } from "@playwright/test";

import { expectSameListAcrossWidths, type ResponsiveListCase } from "./helpers/responsive-list";

// 목록 화면이 PC 표·태블릿 행·폰 카드에서 같은 데이터와 액션을 주는지 본다(dev-backlog T1-3, 데모 데이터).
// 화면을 더할 때는 cases에 한 줄 넣는다. 폭마다 안 맞는 화면은 고치기 전까지 test.fixme로 두고 이유를 적는다.
const cases: ResponsiveListCase[] = [
  {
    name: "거래처",
    path: "/management/vendors",
    table: "거래처 목록",
    columns: ["거래처", "연락처", "종류", "비고"],
    rowActions: (row) => [`${row["거래처"]} 수정`, `${row["거래처"]} 삭제`],
  },
  {
    name: "교재 재고",
    path: "/books",
    table: "교재 재고 목록",
    columns: ["도서명", "가격", "권수", "입고일", "구입 거래처"],
    rowActions: (row) => [`${row["도서명"]} 수정`, `${row["도서명"]} 삭제`],
  },
  {
    name: "회차권",
    path: "/passes",
    table: "회차권 목록",
    columns: ["원생", "악기", "총 부여", "사용", "잔여", "등록일", "만료일", "남은 일수", "상태", "입금 상태"],
    // 수정·환불은 유료 회차가 있는 회차권에만 있다. 데모 회차권은 모두 유료다
    rowActions: (row) => [
      `${row["원생"]} ${row["악기"]} 회차권 수정`,
      `${row["원생"]} ${row["악기"]} 회차권 환불·취소`,
    ],
  },
];

for (const testCase of cases) {
  test(`${testCase.name} 목록은 PC 표·태블릿 행·폰 카드에서 같은 행·값·액션을 준다`, async ({ page }) => {
    await expectSameListAcrossWidths(page, testCase);
  });
}

// 도우미가 불일치를 실제로 잡는지 지키는 검사. 일부러 화면을 어긋나게 만들고 실패를 기대한다(test.fail)
const [vendors] = cases;

/** 특정 폭에서만 CSS를 덧씌워 폭별 불일치를 흉내 낸다. 앱 코드는 그대로다 */
async function injectStyle(page: Page, css: string) {
  await page.addInitScript((rule) => {
    document.addEventListener("DOMContentLoaded", () => {
      const style = document.createElement("style");
      style.textContent = rule;
      document.head.append(style);
    });
  }, css);
}

test.describe("도우미 자체 검사", () => {
  test.fail();

  test("폰에서만 숨은 열을 잡는다", async ({ page }) => {
    await injectStyle(page, '@media (max-width: 767px) { [data-label="비고"] { display: none !important; } }');
    await expectSameListAcrossWidths(page, vendors);
  });

  test("태블릿에서만 사라진 행 액션을 잡는다", async ({ page }) => {
    await injectStyle(
      page,
      '@media (min-width: 768px) and (max-width: 1023px) { [aria-label$=" 삭제"] { display: none !important; } }',
    );
    await expectSameListAcrossWidths(page, vendors);
  });

  test("폰에서만 빠진 행을 잡는다", async ({ page }) => {
    await injectStyle(page, '@media (max-width: 767px) { tbody tr:first-child { display: none !important; } }');
    await expectSameListAcrossWidths(page, vendors);
  });

  test("기대한 행 액션 이름이 없으면 잡는다", async ({ page }) => {
    await expectSameListAcrossWidths(page, { ...vendors, rowActions: (row) => [`${row["거래처"]} 보기`] });
  });
});
