import { describe, expect, it } from "vitest";
import { Matchmaker, ratingBoundForWait } from "./matchmaking.js";
import type { MatchEntry } from "./matchmaking.js";

function entry(
  userId: string,
  rating: number,
  joinedAt: number,
  timeControlId = "10+0",
  socketId?: string,
): MatchEntry {
  return {
    userId,
    guestId: `guest-${userId}`,
    socketId: socketId ?? `socket-${userId}`,
    timeControlId,
    rating,
    joinedAt,
  };
}

describe("ratingBoundForWait", () => {
  it("<15s → 100, <30s → 200, >=30s → 400", () => {
    expect(ratingBoundForWait(0)).toBe(100);
    expect(ratingBoundForWait(14999)).toBe(100);
    expect(ratingBoundForWait(15000)).toBe(200);
    expect(ratingBoundForWait(29999)).toBe(200);
    expect(ratingBoundForWait(30000)).toBe(400);
    expect(ratingBoundForWait(120000)).toBe(400);
  });
});

describe("Matchmaker", () => {
  it("ghép 2 người gần rating trong cùng thể thức", () => {
    const mm = new Matchmaker();
    mm.enqueue(entry("u1", 1500, 1000));
    mm.enqueue(entry("u2", 1550, 2000));
    const pairs = mm.findMatches(5000);
    expect(pairs).toHaveLength(1);
    expect(pairs[0]?.timeControlId).toBe("10+0");
    expect([pairs[0]?.a.userId, pairs[0]?.b.userId].sort()).toEqual([
      "u1",
      "u2",
    ]);
    expect(mm.size).toBe(0);
  });

  it("không ghép khi chênh quá biên", () => {
    const mm = new Matchmaker();
    mm.enqueue(entry("u1", 1500, 1000));
    mm.enqueue(entry("u2", 1800, 2000));
    expect(mm.findMatches(5000)).toHaveLength(0);
    expect(mm.size).toBe(2);
  });

  it("nới biên theo thời gian chờ: chênh 150 không ghép lúc 5s nhưng ghép lúc 20s", () => {
    const mm = new Matchmaker();
    mm.enqueue(entry("u1", 1500, 1000));
    mm.enqueue(entry("u2", 1650, 2000));
    expect(mm.findMatches(6000)).toHaveLength(0);
    // Cả hai đã chờ >15s (người chờ lâu nhất 19s) → biên 200.
    expect(mm.findMatches(21000)).toHaveLength(1);
  });

  it("chênh 350 chỉ ghép khi đã chờ >=30s", () => {
    const mm = new Matchmaker();
    mm.enqueue(entry("u1", 1500, 1000));
    mm.enqueue(entry("u2", 1850, 2000));
    expect(mm.findMatches(21000)).toHaveLength(0);
    expect(mm.findMatches(32000)).toHaveLength(1);
  });

  it("chặn tự ghép cùng userId kể cả 2 socket khác nhau", () => {
    const mm = new Matchmaker();
    // enqueue lần 2 cùng userId bị từ chối.
    expect(mm.enqueue(entry("u1", 1500, 1000, "10+0", "socket-a"))).toBe(true);
    expect(mm.enqueue(entry("u1", 1500, 2000, "10+0", "socket-b"))).toBe(false);
    expect(mm.size).toBe(1);
    expect(mm.findMatches(5000)).toHaveLength(0);
  });

  it("hủy hàng đợi theo user và theo socket", () => {
    const mm = new Matchmaker();
    mm.enqueue(entry("u1", 1500, 1000));
    mm.enqueue(entry("u2", 1500, 2000));
    expect(mm.isQueued("u1")).toBe(true);
    expect(mm.cancelByUser("u1")).toBe(true);
    expect(mm.isQueued("u1")).toBe(false);
    expect(mm.cancelByUser("u1")).toBe(false);
    expect(mm.cancelBySocket("socket-u2")).toBe(true);
    expect(mm.size).toBe(0);
    expect(mm.findMatches(5000)).toHaveLength(0);
  });

  it("không ghép khi 1 bên đã rời hàng đợi", () => {
    const mm = new Matchmaker();
    mm.enqueue(entry("u1", 1500, 1000));
    mm.enqueue(entry("u2", 1500, 2000));
    mm.cancelByUser("u2");
    expect(mm.findMatches(5000)).toHaveLength(0);
    expect(mm.size).toBe(1);
  });

  it("ghép người chờ lâu trước; thể thức khác nhau không ghép chung", () => {
    const mm = new Matchmaker();
    mm.enqueue(entry("u1", 1500, 1000, "10+0"));
    mm.enqueue(entry("u2", 1500, 2000, "3+2"));
    mm.enqueue(entry("u3", 1500, 3000, "10+0"));
    const pairs = mm.findMatches(5000);
    expect(pairs).toHaveLength(1);
    expect([pairs[0]?.a.userId, pairs[0]?.b.userId].sort()).toEqual([
      "u1",
      "u3",
    ]);
    expect(mm.size).toBe(1);
    expect(mm.isQueued("u2")).toBe(true);
  });

  it("ghép người gần rating nhất khi có nhiều ứng viên", () => {
    const mm = new Matchmaker();
    mm.enqueue(entry("u1", 1500, 1000));
    mm.enqueue(entry("u2", 1590, 2000));
    mm.enqueue(entry("u3", 1510, 3000));
    const pairs = mm.findMatches(5000);
    expect(pairs).toHaveLength(1);
    expect([pairs[0]?.a.userId, pairs[0]?.b.userId].sort()).toEqual([
      "u1",
      "u3",
    ]);
    expect(mm.isQueued("u2")).toBe(true);
  });

  it("enqueue trùng user trả false và không tạo entry trùng", () => {
    const mm = new Matchmaker();
    expect(mm.enqueue(entry("u1", 1500, 1000))).toBe(true);
    expect(mm.enqueue(entry("u1", 1600, 2000))).toBe(false);
    expect(mm.size).toBe(1);
  });
});
