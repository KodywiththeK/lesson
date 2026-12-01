import { describe, expect, it } from "vitest";

import {
  MAKEUP_RECOMMENDATION_LIMIT,
  findMakeupWindowMonths,
  findRegularWeekdays,
  formatMakeupDateLabel,
  recommendMakeupDates,
  type RecommendMakeupDatesInput,
} from "./academy-makeup-recommendation";
import { DEFAULT_OPERATING_WEEKDAYS } from "./academy-profile";

const WEDNESDAY = 3;
const FRIDAY = 5;

function recommendWithDefaultWeekdays(input: Omit<RecommendMakeupDatesInput, "operatingWeekdays">) {
  return recommendMakeupDates({ ...input, operatingWeekdays: DEFAULT_OPERATING_WEEKDAYS });
}

describe("recommendMakeupDates", () => {
  it("학원 운영 요일만 후보로 삼는다(토요일 운영 학원)", () => {
    // 8/12(수) 결석, 정규 수요일. 운영 요일이 화·토면 15(토) 18(화) 22(토) 25(화)만 후보다.
    const result = recommendMakeupDates({
      absentDate: "2026-08-12",
      regularWeekdays: [WEDNESDAY],
      operatingWeekdays: [2, 6],
      attendeeCountByDate: {},
    });

    expect(result.map((item) => item.label)).toEqual([
      "8/15 (토) · 0명",
      "8/18 (화) · 0명",
      "8/22 (토) · 0명",
      "8/25 (화) · 0명",
    ]);
  });

  it("운영 요일이어도 그 원생의 정규 등원 요일은 후보에서 뺀다", () => {
    const result = recommendMakeupDates({
      absentDate: "2026-08-12",
      regularWeekdays: [6],
      operatingWeekdays: [2, 6],
      attendeeCountByDate: {},
    });

    expect(result.map((item) => item.date)).toEqual(["2026-08-18", "2026-08-25"]);
  });

  it("기본 운영 요일(월~금)이면 결과가 운영 요일 설정 전과 완전히 같다", () => {
    const regularWeekdayCases = [[], [3], [1, 4], [2, 5], [1, 2, 3, 4], [0, 6], [1, 2, 3, 4, 5]];
    const attendeeCountByDate: Record<string, number> = {};

    for (let day = 0; day < 120; day += 1) {
      attendeeCountByDate[toDate(Date.UTC(2026, 7, 1) + day * DAY)] = (day * 7) % 5;
    }

    // 2026-08-01부터 100일 동안 매일 결석했다고 보고, 여러 정규 요일 조합마다 비교한다.
    for (let day = 0; day < 100; day += 1) {
      const absentDate = toDate(Date.UTC(2026, 7, 1) + day * DAY);

      for (const regularWeekdays of regularWeekdayCases) {
        expect(
          recommendMakeupDates({
            absentDate,
            regularWeekdays,
            operatingWeekdays: DEFAULT_OPERATING_WEEKDAYS,
            attendeeCountByDate,
          }),
        ).toEqual(legacyRecommendMakeupDates({ absentDate, regularWeekdays, attendeeCountByDate }));
      }
    }
  });

  it("결석일 다음 날부터 14일 이내 월~금 중 정규 등원 요일이 아닌 날만 후보로 삼는다", () => {
    const result = recommendWithDefaultWeekdays({
      absentDate: "2026-08-12",
      regularWeekdays: [WEDNESDAY, FRIDAY],
      attendeeCountByDate: {},
    });

    // 8/12(수) 결석: 13(목) 17(월) 18(화) 20(목) 24(월) 25(화) 후보. 14·21(금), 19·26(수), 주말은 제외.
    expect(result.map((item) => item.date)).toEqual([
      "2026-08-13",
      "2026-08-17",
      "2026-08-18",
      "2026-08-20",
      "2026-08-24",
    ]);
    expect(result).toHaveLength(MAKEUP_RECOMMENDATION_LIMIT);
  });

  it("결석일 당일과 15일째 이후는 후보가 아니다", () => {
    // 결석일 8/12(수)로부터 14일째는 8/26(수), 15일째는 8/27(목)이다.
    expect(
      recommendWithDefaultWeekdays({
        absentDate: "2026-08-12",
        regularWeekdays: [1, 2, 4, 5],
        attendeeCountByDate: {},
      }).map((item) => item.date),
    ).toEqual(["2026-08-19", "2026-08-26"]);
    expect(
      recommendWithDefaultWeekdays({
        absentDate: "2026-08-12",
        regularWeekdays: [1, 2, 3, 5],
        attendeeCountByDate: {},
      }).map((item) => item.date),
    ).toEqual(["2026-08-13", "2026-08-20"]);
  });

  it("그날 등원 인원이 적은 날을 먼저 추천한다", () => {
    const result = recommendWithDefaultWeekdays({
      absentDate: "2026-08-12",
      regularWeekdays: [WEDNESDAY],
      attendeeCountByDate: {
        "2026-08-13": 6,
        "2026-08-14": 1,
        "2026-08-17": 3,
        "2026-08-18": 0,
        "2026-08-20": 2,
        "2026-08-21": 4,
        "2026-08-24": 5,
        "2026-08-25": 7,
      },
    });

    expect(result.map((item) => [item.date, item.attendeeCount])).toEqual([
      ["2026-08-18", 0],
      ["2026-08-14", 1],
      ["2026-08-20", 2],
      ["2026-08-17", 3],
      ["2026-08-21", 4],
    ]);
  });

  it("인원이 같으면 결석일에 가까운 날을 먼저 추천하고 집계에 없는 날은 0명으로 본다", () => {
    const result = recommendWithDefaultWeekdays({
      absentDate: "2026-08-12",
      regularWeekdays: [WEDNESDAY],
      attendeeCountByDate: {
        "2026-08-13": 2,
        "2026-08-14": 2,
        "2026-08-17": 2,
        "2026-08-24": 2,
        "2026-08-25": 2,
      },
    });

    expect(result.slice(0, 3).map((item) => item.date)).toEqual([
      "2026-08-18",
      "2026-08-20",
      "2026-08-21",
    ]);
    expect(result.slice(0, 3).map((item) => item.attendeeCount)).toEqual([0, 0, 0]);
    expect(result.slice(3).map((item) => item.date)).toEqual([
      "2026-08-13",
      "2026-08-14",
    ]);
  });

  it("후보가 5개보다 적으면 있는 만큼만 돌려준다", () => {
    const result = recommendWithDefaultWeekdays({
      absentDate: "2026-08-12",
      regularWeekdays: [1, 2, 3, 4],
      attendeeCountByDate: {},
    });

    expect(result.map((item) => item.date)).toEqual(["2026-08-14", "2026-08-21"]);
  });

  it("후보가 하나도 없으면 빈 목록을 돌려준다", () => {
    expect(
      recommendWithDefaultWeekdays({
        absentDate: "2026-08-12",
        regularWeekdays: [1, 2, 3, 4, 5],
        attendeeCountByDate: {},
      }),
    ).toEqual([]);
  });

  it("다음 달로 넘어가는 날짜도 후보에 포함하고 날짜·요일·인원을 표시 문구로 만든다", () => {
    const result = recommendWithDefaultWeekdays({
      absentDate: "2026-08-28",
      regularWeekdays: [FRIDAY],
      attendeeCountByDate: { "2026-08-31": 4, "2026-09-01": 1 },
    });

    expect(result[0]).toEqual({
      date: "2026-09-02",
      weekdayLabel: "수",
      attendeeCount: 0,
      label: "9/2 (수) · 0명",
    });
    expect(result.map((item) => item.label)).toEqual([
      "9/2 (수) · 0명",
      "9/3 (목) · 0명",
      "9/7 (월) · 0명",
      "9/8 (화) · 0명",
      "9/9 (수) · 0명",
    ]);
  });

  it("연말을 넘겨도 날짜를 올바르게 계산한다", () => {
    const result = recommendWithDefaultWeekdays({
      absentDate: "2026-12-30",
      regularWeekdays: [],
      attendeeCountByDate: {},
    });

    expect(result[0]?.date).toBe("2026-12-31");
    expect(result.map((item) => item.date)).toContain("2027-01-04");
  });
});

describe("findRegularWeekdays", () => {
  const rows = [
    { studentId: "student-1", date: "2026-08-12", origin: "regular" as const },
    { studentId: "student-1", date: "2026-08-14", origin: "regular" as const },
    { studentId: "student-1", date: "2026-08-17", origin: "makeup" as const },
    { studentId: "student-1", date: "2026-08-18", origin: "manual" as const },
    { studentId: "student-1", date: "2026-08-19", origin: "rescheduled" as const },
    { studentId: "student-2", date: "2026-08-13", origin: "regular" as const },
    { studentId: "student-1", date: "2026-08-20" },
  ];

  it("그 원생의 정규 일정에서 등원 요일을 모은다", () => {
    expect(findRegularWeekdays(rows, "student-1")).toEqual([3, 4, 5]);
  });

  it("정규 일정이 없는 원생은 빈 목록이다", () => {
    expect(findRegularWeekdays(rows, "student-9")).toEqual([]);
  });
});

describe("formatMakeupDateLabel", () => {
  it("날짜를 월/일 (요일) 형식으로 보여 준다", () => {
    expect(formatMakeupDateLabel("2026-08-25")).toBe("8/25 (화)");
    expect(formatMakeupDateLabel("2026-12-31")).toBe("12/31 (목)");
  });
});

describe("findMakeupWindowMonths", () => {
  it("결석일 뒤 14일이 같은 달 안이면 그 달만 돌려준다", () => {
    expect(findMakeupWindowMonths("2026-08-10")).toEqual(["2026-08"]);
    expect(findMakeupWindowMonths("2026-08-17")).toEqual(["2026-08"]);
  });

  it("결석일 뒤 14일이 다음 달로 넘어가면 다음 달도 함께 돌려준다", () => {
    expect(findMakeupWindowMonths("2026-08-18")).toEqual(["2026-08", "2026-09"]);
    expect(findMakeupWindowMonths("2026-12-30")).toEqual(["2026-12", "2027-01"]);
  });
});

const DAY = 24 * 60 * 60 * 1000;

function toDate(time: number) {
  return new Date(time).toISOString().slice(0, 10);
}

/** 운영 요일 설정 전(월~금 고정) 구현을 그대로 옮긴 기준. 기본값 결과가 같은지 비교하는 데만 쓴다. */
function legacyRecommendMakeupDates(input: {
  absentDate: string;
  regularWeekdays: readonly number[];
  attendeeCountByDate: Readonly<Record<string, number>>;
}) {
  const [year, month, day] = input.absentDate.split("-").map(Number);
  const absentTime = Date.UTC(year, month - 1, day);
  const candidates: Array<{ date: string; weekdayLabel: string; attendeeCount: number; label: string }> = [];

  for (let offset = 1; offset <= 14; offset += 1) {
    const candidate = new Date(absentTime + offset * DAY);
    const weekday = candidate.getUTCDay();
    const isSchoolDay = weekday >= 1 && weekday <= 5;

    if (!isSchoolDay || input.regularWeekdays.includes(weekday)) {
      continue;
    }

    const date = toDate(candidate.getTime());
    const attendeeCount = input.attendeeCountByDate[date] ?? 0;

    candidates.push({
      date,
      weekdayLabel: ["일", "월", "화", "수", "목", "금", "토"][weekday],
      attendeeCount,
      label: `${formatMakeupDateLabel(date)} · ${attendeeCount}명`,
    });
  }

  return candidates.sort((left, right) => left.attendeeCount - right.attendeeCount).slice(0, 5);
}
