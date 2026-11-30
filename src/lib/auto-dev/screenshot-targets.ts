import { mainNavigation, type NavigationItem } from "@/domain/navigation";

// 자동 개발이 화면 전후를 볼 때 찍는 대상(docs/auto-dev/dev-team.md '매일 하는 순서' 3).
// 메뉴에서 뽑아서, 메뉴가 늘면 따로 고치지 않아도 같이 찍힌다.

export type ScreenshotTarget = { name: string; path: string };

// 폭: 폰 375, 태블릿 768(Tailwind md), PC 1280(Tailwind xl)
export const screenshotViewports = [
  { name: "mobile", width: 375, height: 812 },
  { name: "tablet", width: 768, height: 1024 },
  { name: "desktop", width: 1280, height: 800 },
] as const;

const nameOf = (path: string) => (path === "/" ? "dashboard" : path.slice(1).replaceAll("/", "-"));

export function screenshotTargets(
  navigation: NavigationItem[] = mainNavigation,
  // 메뉴에 없지만 직원이 매일 보는 화면
  extras: string[] = ["/me/inbox"],
): ScreenshotTarget[] {
  const leaves = navigation.flatMap((item) => item.children?.map((child) => child.href) ?? [item.href]);
  return [...new Set([...leaves, ...extras])].map((path) => ({ name: nameOf(path), path }));
}
