import { describe, expect, it } from "vitest";

import type { NavigationItem } from "@/domain/navigation";

import { screenshotTargets } from "./screenshot-targets";

const icon = (() => null) as unknown as NavigationItem["icon"];

describe("screenshotTargets", () => {
  it("하위 메뉴가 있으면 하위 화면만, 없으면 자기 화면을 한 번씩 찍는다", () => {
    const nav: NavigationItem[] = [
      { label: "대시보드", href: "/", description: "", icon },
      {
        label: "관리",
        href: "/management/students",
        description: "",
        icon,
        children: [
          { label: "원생", href: "/management/students", description: "", icon },
          { label: "선생님", href: "/management/teachers", description: "", icon },
        ],
      },
    ];

    expect(screenshotTargets(nav, [])).toEqual([
      { name: "dashboard", path: "/" },
      { name: "management-students", path: "/management/students" },
      { name: "management-teachers", path: "/management/teachers" },
    ]);
  });

  it("메뉴 밖 화면을 더하고 같은 경로는 한 번만 둔다", () => {
    const nav: NavigationItem[] = [{ label: "알림함", href: "/me/inbox", description: "", icon }];

    expect(screenshotTargets(nav, ["/me/inbox", "/me/notifications"])).toEqual([
      { name: "me-inbox", path: "/me/inbox" },
      { name: "me-notifications", path: "/me/notifications" },
    ]);
  });

  it("실제 메뉴로 만든 목록은 겹치지 않고 메뉴 밖 알림함을 담는다", () => {
    const paths = screenshotTargets().map((target) => target.path);

    expect(paths).toEqual(expect.arrayContaining(["/", "/finance/payroll", "/me/inbox"]));
    expect(new Set(paths).size).toBe(paths.length);
  });
});
