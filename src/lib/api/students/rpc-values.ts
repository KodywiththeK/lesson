import { getFinanceToday } from "@/domain/finance-date";
import type { StudentDiscountKind } from "@/domain/lesson-pricing";
import type { StudentInstrumentDiscountSelection } from "@/domain/student-registration";

// 등록(registration)과 수정(updates) RPC가 함께 쓰는 입력값 다듬기. 두 RPC의 저장 형식이 같이 바뀐다.

export function normalizeOptionalTime(value: string | undefined) {
  return value?.trim() || null;
}

export function normalizeOptionalText(value: string | undefined) {
  return value?.trim() || null;
}

export function getCurrentFinanceYear() {
  return Number(getFinanceToday().slice(0, 4));
}

export function resolveBirthYear(age: number | undefined, birthYear: number | undefined) {
  return birthYear ?? (age === undefined ? undefined : getCurrentFinanceYear() - age + 1);
}

const REFERRAL_DISCOUNT_KIND: StudentDiscountKind = "referral";

/** 소개 달·소개 할인액은 지인 소개 할인을 고른 경우에만 보낸다. 서버에는 그 달 1일(`YYYY-MM-01`)로 저장한다. */
export function toDiscountPayload(selection: StudentInstrumentDiscountSelection) {
  const discountKinds = selection.discountKinds ?? [];
  const hasReferral = discountKinds.includes(REFERRAL_DISCOUNT_KIND);

  return {
    discount_kinds: discountKinds,
    referral_discount_month:
      hasReferral && selection.referralDiscountMonth
        ? `${selection.referralDiscountMonth}-01`
        : null,
    referral_discount_amount: hasReferral ? (selection.referralDiscountAmount ?? 0) : 0,
  };
}
