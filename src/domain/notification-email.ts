const EMAIL_PATTERN = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

/** 알림 받을 메일 입력을 소문자·앞뒤 공백 없이 다듬는다. 형식이 틀리면 null. DB 검사와 같은 규칙이다. */
export function normalizeEmailAddress(value: unknown): string | null {
  if (typeof value !== "string") {
    return null;
  }

  const email = value.trim().toLowerCase();

  return email.length <= 254 && EMAIL_PATTERN.test(email) ? email : null;
}
