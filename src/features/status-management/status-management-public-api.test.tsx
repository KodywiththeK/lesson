// 폴더 안 파일(`features/status-management/…`)을 밖에서 직접 import하지 않는 것은 eslint.config.mjs의 `no-restricted-imports`가 지킨다.
import { describe, expect, expectTypeOf, it } from "vitest";

import type { StatusManagementListItem } from "@/domain/status-management";

import * as statusManagementScreen from "./status-management-screen";
import type { StatusManagementScreenProps } from "./status-management-screen";
import { getTransitions, requiresStatusReason } from "./status-transitions";

function buildItem(
  entityType: StatusManagementListItem["entityType"],
  status: StatusManagementListItem["status"],
): StatusManagementListItem {
  return {
    academyId: "academy-1",
    entityType,
    entityId: `${entityType}-1`,
    name: "데모",
    status,
    statusLabel: status,
    changedOn: "2026-09-01",
    archiveStateLabel: "보관 중",
  };
}

describe("휴원/퇴원 관리 화면 공개 경계", () => {
  it("페이지가 쓰는 진입점은 화면 하나만 내보낸다", () => {
    expect(Object.keys(statusManagementScreen)).toEqual(["StatusManagementScreen"]);
  });

  it("화면 props 타입도 같은 진입점에서 가져온다", () => {
    expectTypeOf<StatusManagementScreenProps>().toHaveProperty("academyId");
    expectTypeOf<StatusManagementScreenProps>().toHaveProperty("studentQueryOptionsFactory");
    expectTypeOf<StatusManagementScreenProps>().toHaveProperty("updateTeacherStatus");
  });
});

describe("상태 전환 규칙", () => {
  it.each([
    ["student", "suspended", ["enrolled:재원", "withdrawn:퇴원"]],
    ["student", "withdrawn", ["enrolled:재원", "suspended:휴원"]],
    ["teacher", "on_leave", ["employed:재직", "resigned:퇴사"]],
    ["teacher", "resigned", ["employed:재직", "on_leave:휴직"]],
  ] as const)("%s %s 에서 갈 수 있는 상태는 %j", (entityType, status, expected) => {
    const transitions = getTransitions(buildItem(entityType, status)).map(
      (transition) => `${transition.toStatus}:${transition.toLabel}`,
    );

    expect(transitions).toEqual(expected);
  });

  it.each([
    ["enrolled", false],
    ["employed", false],
    ["suspended", true],
    ["withdrawn", true],
    ["on_leave", true],
    ["resigned", true],
  ] as const)("%s 로 바꿀 때 메모 칸을 보이는지: %s", (toStatus, expected) => {
    expect(requiresStatusReason(toStatus)).toBe(expected);
  });
});
