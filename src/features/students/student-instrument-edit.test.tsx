import { describe, expect, it } from "vitest";

import type { StudentListInstrument } from "@/domain/student-list";

import { getFinanceToday } from "@/domain/finance-date";

import {
  createInstrumentEditDraft,
  getEditableInstruments,
  getInstrumentScheduleError,
  getInstrumentSectionLabels,
  hasInstrumentScheduleChange,
} from "./student-instrument-edit";

function instrument(
  id: string,
  instrumentName: string,
  options: Partial<StudentListInstrument> = {},
): StudentListInstrument {
  return {
    studentInstrumentId: id,
    teacherId: null,
    teacherName: "",
    instrumentId: instrumentName,
    instrumentName,
    lessonType: "academy",
    weekdayLabels: [],
    startTime: "",
    endTime: "",
    progress: "",
    lessonFee: 0,
    discountTotal: 0,
    finalMonthlyFee: 0,
    active: true,
    ...options,
  };
}

const studentWith = (instruments: StudentListInstrument[] | undefined) => ({
  academyId: "academy-1",
  studentId: "s1",
  name: "한소희",
  teacherNames: [],
  instrumentNames: [],
  weekdayLabels: [],
  instruments,
});

describe("getEditableInstruments", () => {
  it("활성 악기를 모두 돌려주고 수강을 끝낸 악기는 뺀다", () => {
    const editable = getEditableInstruments(
      studentWith([
        instrument("a", "피아노"),
        instrument("b", "첼로", { active: false }),
        instrument("c", "바이올린"),
      ]),
    );

    expect(editable.map((item) => item.studentInstrumentId)).toEqual(["a", "c"]);
  });

  it("활성 악기가 없으면 첫 악기를 대신 보여 주고, 악기가 없으면 빈 목록이다", () => {
    expect(
      getEditableInstruments(
        studentWith([instrument("a", "피아노", { active: false }), instrument("b", "첼로", { active: false })]),
      ).map((item) => item.studentInstrumentId),
    ).toEqual(["a"]);
    expect(getEditableInstruments(studentWith(undefined))).toEqual([]);
  });
});

describe("getInstrumentSectionLabels", () => {
  it("악기 이름이 서로 다르면 악기 이름을 그대로 쓴다", () => {
    expect(
      getInstrumentSectionLabels([instrument("a", "피아노"), instrument("b", "바이올린")]),
    ).toEqual(["피아노", "바이올린"]);
  });

  it("같은 악기를 학원·개인으로 함께 수강하면 수업 형태를 덧붙여 구분한다", () => {
    expect(
      getInstrumentSectionLabels([
        instrument("a", "피아노", { lessonType: "academy" }),
        instrument("b", "피아노", { lessonType: "private" }),
      ]),
    ).toEqual(["피아노(학원레슨)", "피아노(개인레슨)"]);
  });
});

describe("변경 적용일", () => {
  const pianoRow = instrument("si-piano", "피아노", {
    teacherId: "t1",
    weekdayLabels: ["월"],
    startTime: "16:00",
    endTime: "16:50",
  });
  const student = { ...studentWith([pianoRow]), weekdayLabels: ["월"] };

  it("수정 창을 열면 적용일은 오늘이고 요일·시간·선생님은 아직 바뀌지 않았다", () => {
    const draft = createInstrumentEditDraft(student, pianoRow);

    expect(draft.scheduleEffectiveFrom).toBe(getFinanceToday());
    expect(hasInstrumentScheduleChange(draft)).toBe(false);
  });

  it("요일·시간·선생님·수업 형태 중 하나라도 바뀌면 바뀐 것으로 본다(진도·레슨비는 아님)", () => {
    const draft = createInstrumentEditDraft(student, pianoRow);

    expect(hasInstrumentScheduleChange({ ...draft, teacherId: "t2" })).toBe(true);
    expect(hasInstrumentScheduleChange({ ...draft, lessonType: "private" })).toBe(true);
    expect(
      hasInstrumentScheduleChange({ ...draft, schedules: [{ ...draft.schedules[0], startTime: "17:00" }] }),
    ).toBe(true);
    expect(hasInstrumentScheduleChange({ ...draft, fee: { ...draft.fee, progress: "체르니30" } })).toBe(false);
  });

  it("바뀐 요일을 오늘보다 앞선 날짜부터 적용하려 하면 막는다", () => {
    const draft = createInstrumentEditDraft(student, pianoRow);
    const changed = { ...draft, teacherId: "t2", scheduleEffectiveFrom: "2000-01-01" };

    expect(getInstrumentScheduleError(changed)).toBe("변경 적용일은 오늘 이후로 골라 주세요.");
    expect(getInstrumentScheduleError({ ...changed, scheduleEffectiveFrom: getFinanceToday() })).toBeNull();
    // 요일·시간·선생님이 그대로면 적용일을 보지 않는다.
    expect(getInstrumentScheduleError({ ...draft, scheduleEffectiveFrom: "2000-01-01" })).toBeNull();
  });
});
