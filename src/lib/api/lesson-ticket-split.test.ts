import { describe, expect, it, vi } from "vitest";

import { splitLessonTicketSessions } from "./lesson-tickets";

describe("splitLessonTicketSessions", () => {
  it("회차권과 나눌 회수·사유(앞뒤 공백 제거)를 보낸다", async () => {
    const rpc = vi.fn().mockResolvedValue({
      data: { ticket_id: "t1", split_count: 1, total_granted_count: 9, remaining_count: 3 },
      error: null,
    });

    await expect(
      splitLessonTicketSessions({ rpc }, { academyId: "a1", ticketId: "t1", count: 1, reason: " 짧은 수업 " }),
    ).resolves.toBeUndefined();
    expect(rpc).toHaveBeenCalledWith("split_lesson_ticket_sessions", {
      p_academy_id: "a1",
      p_ticket_id: "t1",
      p_count: 1,
      p_reason: "짧은 수업",
    });
  });

  it("실패하면 서버 문구를 담아 알린다", async () => {
    const rpc = vi.fn().mockResolvedValue({
      data: null,
      error: { message: "나눌 수 있는 결제 회차가 부족합니다. 예약되지 않은 결제 회차는 1회입니다." },
    });

    await expect(
      splitLessonTicketSessions({ rpc }, { academyId: "a1", ticketId: "t1", count: 2, reason: "x" }),
    ).rejects.toThrow("회차를 나누지 못했습니다: 나눌 수 있는 결제 회차가 부족합니다.");
  });
});
