import { describe, expect, it, vi } from "vitest";

import { savePrivateLessonWithHalfChange } from "./private-lessons";

const lesson = {
  academyId: "a1",
  eventId: "e1",
  teacherId: "t1",
  startAt: "2026-10-20T14:00:00+09:00",
  endAt: "2026-10-20T14:20:00+09:00",
  reason: " ",
};
const lessonPayload = {
  p_academy_id: "a1",
  p_event_id: "e1",
  p_teacher_id: "t1",
  p_starts_at: "2026-10-20T14:00:00+09:00",
  p_ends_at: "2026-10-20T14:20:00+09:00",
  p_reason: null,
};

describe("savePrivateLessonWithHalfChange", () => {
  it("나누기는 이 수업 수정 값과 나머지 반 회차 일정을 한 번에 split RPC로 보낸다", async () => {
    const rpc = vi.fn().mockResolvedValue({ data: {}, error: null });

    await savePrivateLessonWithHalfChange({ rpc }, {
      ...lesson,
      halfChange: { kind: "split", second: { startAt: "2026-10-22T15:00:00+09:00", endAt: "2026-10-22T15:20:00+09:00" } },
    });

    expect(rpc).toHaveBeenCalledWith("split_private_lesson_session", {
      ...lessonPayload,
      p_second_starts_at: "2026-10-22T15:00:00+09:00",
      p_second_ends_at: "2026-10-22T15:20:00+09:00",
    });
  });

  it("나머지 일정 없이 나누면 일정 칸을 비워 보낸다", async () => {
    const rpc = vi.fn().mockResolvedValue({ data: {}, error: null });
    await savePrivateLessonWithHalfChange({ rpc }, { ...lesson, halfChange: { kind: "split" } });
    expect(rpc).toHaveBeenCalledWith("split_private_lesson_session", {
      ...lessonPayload, p_second_starts_at: null, p_second_ends_at: null,
    });
  });

  it("되돌리기는 merge RPC로 보내고 실패하면 서버 문구를 알린다", async () => {
    const rpc = vi.fn().mockResolvedValue({
      data: null,
      error: { message: "나머지 반 회차를 이미 예약했거나 사용해서 되돌릴 수 없습니다." },
    });

    await expect(savePrivateLessonWithHalfChange({ rpc }, { ...lesson, halfChange: { kind: "merge" } })).rejects.toThrow(
      "반 회차를 바꾸지 못했습니다: 나머지 반 회차를 이미 예약했거나 사용해서 되돌릴 수 없습니다.",
    );
    expect(rpc).toHaveBeenCalledWith("merge_private_lesson_session", lessonPayload);
  });
});
