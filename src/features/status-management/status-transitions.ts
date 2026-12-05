import type {
  ManagedStatus,
  StatusManagementEntityType,
  StatusManagementListItem,
} from "@/domain/status-management";

export type PendingTransition = {
  entityType: StatusManagementEntityType;
  entityId: string;
  name: string;
  fromStatus: ManagedStatus;
  toStatus: "enrolled" | "suspended" | "withdrawn" | "employed" | "on_leave" | "resigned";
  fromLabel: string;
  toLabel: string;
};

export function requiresStatusReason(
  status: PendingTransition["toStatus"],
) {
  return ["suspended", "withdrawn", "on_leave", "resigned"].includes(status);
}

export function getTransitions(item: StatusManagementListItem) {
  if (item.entityType === "student") {
    if (item.status === "suspended") {
      return [
        { toStatus: "enrolled" as const, toLabel: "재원" },
        { toStatus: "withdrawn" as const, toLabel: "퇴원" },
      ];
    }

    return [
      { toStatus: "enrolled" as const, toLabel: "재원" },
      { toStatus: "suspended" as const, toLabel: "휴원" },
    ];
  }

  if (item.status === "on_leave") {
    return [
      { toStatus: "employed" as const, toLabel: "재직" },
      { toStatus: "resigned" as const, toLabel: "퇴사" },
    ];
  }

  return [
    { toStatus: "employed" as const, toLabel: "재직" },
    { toStatus: "on_leave" as const, toLabel: "휴직" },
  ];
}
