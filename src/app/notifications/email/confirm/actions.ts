"use server";

import { redirect } from "next/navigation";

import { confirmNotificationEmail, type NotificationSettingsSupabaseClient } from "@/lib/api/notification-settings";
import { hashEmailToken } from "@/lib/notifications/notification-email-change";
import { createSupabaseServiceRoleClient } from "@/lib/supabase/service-role";

/** 확인 메일의 버튼. 로그인 없이 다른 기기에서 열 수 있어 서버(service_role)가 토큰 해시로 확인한다. */
export async function confirmNotificationEmailAction(formData: FormData) {
  const token = String(formData.get("token") ?? "");
  const client = createSupabaseServiceRoleClient();
  if (!client) {
    redirect("/notifications/email/confirm?result=unavailable");
  }

  const email = token
    ? await confirmNotificationEmail(client as unknown as NotificationSettingsSupabaseClient, hashEmailToken(token))
    : null;

  redirect(`/notifications/email/confirm?result=${email ? "done" : "invalid"}`);
}
