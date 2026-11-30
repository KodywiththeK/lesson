import { redirect } from "next/navigation";

/** 옛 주소. 이미 보낸 메일·푸시 링크가 계속 열리도록 설정 아래 새 주소로 보낸다. */
export default function LegacyMyNotificationsPage() {
  redirect("/settings/notifications");
}
