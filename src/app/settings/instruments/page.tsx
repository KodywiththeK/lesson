"use client";

import { ListStatusAlert } from "@/components/management/list-controls";
import { canAccessFeature } from "@/domain/permissions";
import { AcademySessionGate } from "@/features/auth/academy-session-gate";
import { AcademyInstrumentsSettingsScreen } from "@/features/settings/academy-instruments-settings-screen";
import { useDemoAcademy } from "@/lib/demo/academy-demo-provider";

import { AppShell } from "../../app-shell";

export default function AcademyInstrumentsSettingsPage() {
  const demo = useDemoAcademy();
  const useTestDemo =
    process.env.NODE_ENV === "test" ||
    process.env.NEXT_PUBLIC_E2E_DEMO === "1";

  return (
    <AcademySessionGate>
      {(academy) => (
        <AppShell academyName={academy.academyName} permissionContext={academy.permissionContext} pageTitle="설정">
          {/* 메뉴와 같은 기준(학원 정보·레슨시간표 설정과 같은 원장·데스크)으로 연다. */}
          {canAccessFeature(academy.permissionContext, "lesson-calendar-settings") ? (
            <AcademyInstrumentsSettingsScreen
              academyId={academy.academyId}
              access={useTestDemo ? demo.academyInstruments : undefined}
            />
          ) : (
            <ListStatusAlert message="악기·수업 설정을 볼 권한이 없습니다." detail="원장에게 문의해 주세요." />
          )}
        </AppShell>
      )}
    </AcademySessionGate>
  );
}
