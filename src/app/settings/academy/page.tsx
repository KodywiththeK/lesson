"use client";

import { ListStatusAlert } from "@/components/management/list-controls";
import { canAccessFeature } from "@/domain/permissions";
import { AcademySessionGate } from "@/features/auth/academy-session-gate";
import { AcademyProfileSettingsScreen } from "@/features/settings/academy-profile-settings-screen";
import { useDemoAcademy } from "@/lib/demo/academy-demo-provider";

import { AppShell } from "../../app-shell";

export default function AcademyProfileSettingsPage() {
  const demo = useDemoAcademy();
  const useTestDemo =
    process.env.NODE_ENV === "test" ||
    process.env.NEXT_PUBLIC_E2E_DEMO === "1";

  return (
    <AcademySessionGate>
      {(academy) => (
        <AppShell academyName={academy.academyName} permissionContext={academy.permissionContext} pageTitle="설정">
          {/* 메뉴와 같은 기준(레슨시간표 설정과 같은 원장·데스크)으로 연다. */}
          {canAccessFeature(academy.permissionContext, "lesson-calendar-settings") ? (
            <AcademyProfileSettingsScreen
              academyId={academy.academyId}
              queryOptions={useTestDemo ? demo.createAcademyProfileQueryOptions(academy.academyId) : undefined}
              saveProfile={useTestDemo ? demo.saveAcademyProfile : undefined}
            />
          ) : (
            <ListStatusAlert message="학원 정보를 볼 권한이 없습니다." detail="원장에게 문의해 주세요." />
          )}
        </AppShell>
      )}
    </AcademySessionGate>
  );
}
