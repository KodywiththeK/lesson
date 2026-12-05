import type { QuietHours } from "@/domain/notification-quiet-hours";
import type { NotificationPreferences } from "@/domain/notification-settings";

type SupabaseQueryResult<TData> = {
  data: TData | null;
  /** PostgREST 오류. `code`는 SQLSTATE(예: 1분 안 재요청 `PT429`). */
  error: { message: string; code?: string } | null;
};

/** DB 알림 설정 열. 내 설정 조회와 서버의 받는 사람 조회가 같은 열을 돌려준다. */
export type NotificationPreferenceColumns = {
  morning_email: boolean;
  email_join_request: boolean;
  push_lesson_change: boolean;
  push_consultation: boolean;
  push_join_request: boolean;
  push_morning_brief: boolean;
  quiet_hours_enabled: boolean;
  /** `HH:mm` */
  quiet_start: string;
  quiet_end: string;
};

type NotificationPreferenceRow = NotificationPreferenceColumns & {
  email: string | null;
  last_morning_email_at: string | null;
};

export function toNotificationPreferences(row: NotificationPreferenceColumns): NotificationPreferences {
  return {
    morningEmail: row.morning_email,
    emailJoinRequest: row.email_join_request,
    pushLessonChange: row.push_lesson_change,
    pushConsultation: row.push_consultation,
    pushJoinRequest: row.push_join_request,
    pushMorningBrief: row.push_morning_brief,
  };
}

export function toQuietHours(row: NotificationPreferenceColumns): QuietHours {
  return { enabled: row.quiet_hours_enabled, start: row.quiet_start, end: row.quiet_end };
}

export type PushSubscriptionKeys = {
  endpoint: string;
  p256dh: string;
  auth: string;
};

type NotificationRpcArgs = {
  get_my_notification_preferences: { p_academy_id: string };
  set_my_notification_preferences: {
    p_academy_id: string;
    p_morning_email: boolean;
    p_push_lesson_change: boolean;
    p_push_consultation: boolean;
    p_push_join_request: boolean;
    p_push_morning_brief: boolean;
    p_quiet_hours_enabled: boolean;
    p_quiet_start: string;
    p_quiet_end: string;
    p_email_join_request: boolean;
  };
  save_push_subscription: {
    p_academy_id: string;
    p_endpoint: string;
    p_p256dh: string;
    p_auth: string;
    p_user_agent: string | null;
  };
  delete_push_subscription: { p_endpoint: string };
  get_my_notification_email: Record<string, never>;
  reset_my_notification_email: Record<string, never>;
  request_my_notification_email_change: { p_email: string; p_token_hash: string };
  confirm_notification_email: { p_token_hash: string };
};

type NotificationRpcResult = {
  get_my_notification_preferences: NotificationPreferenceRow[];
  set_my_notification_preferences: unknown;
  save_push_subscription: unknown;
  delete_push_subscription: unknown;
  get_my_notification_email: Array<{
    email: string | null;
    account_email: string | null;
    pending_email: string | null;
    pending_expires_at: string | null;
  }>;
  reset_my_notification_email: unknown;
  request_my_notification_email_change: unknown;
  confirm_notification_email: string | null;
};

export type NotificationSettingsSupabaseClient = {
  rpc<TName extends keyof NotificationRpcArgs>(
    name: TName,
    args: NotificationRpcArgs[TName],
  ): PromiseLike<SupabaseQueryResult<NotificationRpcResult[TName]>>;
};

export type MyNotificationSettings = {
  email: string | null;
  preferences: NotificationPreferences;
  quietHours: QuietHours;
  /** 마지막으로 아침 메일을 보낸 시각. 없으면 null. */
  lastMorningEmailAt: string | null;
};

export async function fetchMyNotificationSettings(
  supabase: NotificationSettingsSupabaseClient,
  input: { academyId: string },
): Promise<MyNotificationSettings> {
  const { data, error } = await supabase.rpc("get_my_notification_preferences", { p_academy_id: input.academyId });

  if (error) {
    throw new Error(`알림 설정을 불러오지 못했습니다: ${error.message}`);
  }

  const row = data?.[0];
  if (!row) {
    throw new Error("알림 설정을 불러오지 못했습니다.");
  }

  return {
    email: row.email,
    preferences: toNotificationPreferences(row),
    quietHours: toQuietHours(row),
    lastMorningEmailAt: row.last_morning_email_at,
  };
}

export async function saveMyNotificationPreferences(
  supabase: NotificationSettingsSupabaseClient,
  input: { academyId: string; preferences: NotificationPreferences; quietHours: QuietHours },
): Promise<void> {
  const { preferences, quietHours } = input;
  const { error } = await supabase.rpc("set_my_notification_preferences", {
    p_academy_id: input.academyId,
    p_morning_email: preferences.morningEmail,
    p_push_lesson_change: preferences.pushLessonChange,
    p_push_consultation: preferences.pushConsultation,
    p_push_join_request: preferences.pushJoinRequest,
    p_push_morning_brief: preferences.pushMorningBrief,
    p_quiet_hours_enabled: quietHours.enabled,
    p_quiet_start: quietHours.start,
    p_quiet_end: quietHours.end,
    p_email_join_request: preferences.emailJoinRequest,
  });

  if (error) {
    throw new Error(`알림 설정을 저장하지 못했습니다: ${error.message}`);
  }
}

export async function savePushSubscription(
  supabase: NotificationSettingsSupabaseClient,
  input: { academyId: string; subscription: PushSubscriptionKeys; userAgent: string | null },
): Promise<void> {
  const { error } = await supabase.rpc("save_push_subscription", {
    p_academy_id: input.academyId,
    p_endpoint: input.subscription.endpoint,
    p_p256dh: input.subscription.p256dh,
    p_auth: input.subscription.auth,
    p_user_agent: input.userAgent,
  });

  if (error) {
    throw new Error(`이 기기 알림을 켜지 못했습니다: ${error.message}`);
  }
}

export async function deletePushSubscription(
  supabase: NotificationSettingsSupabaseClient,
  input: { endpoint: string },
): Promise<void> {
  const { error } = await supabase.rpc("delete_push_subscription", { p_endpoint: input.endpoint });

  if (error) {
    throw new Error(`이 기기 알림을 끄지 못했습니다: ${error.message}`);
  }
}

/** 알림 받을 메일. `email`이 실제 받는 주소이고, 따로 확인한 주소가 없으면 로그인 메일과 같다. */
export type MyNotificationEmail = {
  email: string | null;
  accountEmail: string | null;
  /** 확인 메일을 보냈지만 아직 누르지 않은 주소(만료 전만). */
  pendingEmail: string | null;
  pendingExpiresAt: string | null;
};

export async function fetchMyNotificationEmail(supabase: NotificationSettingsSupabaseClient): Promise<MyNotificationEmail> {
  const { data, error } = await supabase.rpc("get_my_notification_email", {});

  if (error) {
    throw new Error(`알림 받을 메일을 불러오지 못했습니다: ${error.message}`);
  }

  const row = data?.[0];

  return {
    email: row?.email ?? null,
    accountEmail: row?.account_email ?? null,
    pendingEmail: row?.pending_email ?? null,
    pendingExpiresAt: row?.pending_expires_at ?? null,
  };
}

/** 로그인 메일로 되돌린다(따로 확인한 알림 메일과 대기 중인 요청을 지운다). */
export async function resetMyNotificationEmail(supabase: NotificationSettingsSupabaseClient) {
  const { error } = await supabase.rpc("reset_my_notification_email", {});

  if (error) {
    throw new Error(`로그인 메일로 되돌리지 못했습니다: ${error.message}`);
  }
}

/** 알림 메일 변경 요청을 저장한다(서버 route가 만든 토큰의 해시만). 거절되면 DB 오류(code·문구)를 돌려준다. */
export async function requestMyNotificationEmailChange(
  supabase: NotificationSettingsSupabaseClient,
  input: { email: string; tokenHash: string },
) {
  const { error } = await supabase.rpc("request_my_notification_email_change", {
    p_email: input.email,
    p_token_hash: input.tokenHash,
  });

  return error;
}

/** 확인 메일의 토큰 해시로 알림 메일을 확정한다(service_role 전용). 바뀐 주소 또는 null(만료·사용됨). */
export async function confirmNotificationEmail(supabase: NotificationSettingsSupabaseClient, tokenHash: string) {
  const { data, error } = await supabase.rpc("confirm_notification_email", { p_token_hash: tokenHash });

  if (error) {
    throw new Error(`알림 메일을 확인하지 못했습니다: ${error.message}`);
  }

  return data;
}
