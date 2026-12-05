import { describe, expect, it } from "vitest";
import { effectiveMoveTimeMs, ServerClock } from "./clock.js";

describe("effectiveMoveTimeMs (bù trễ mạng, tối đa 300ms)", () => {
  it("không có trễ thì không bù", () => {
    expect(effectiveMoveTimeMs(10000, 0)).toBe(10000);
  });

  it("RTT 200ms (one-way 100ms) thì bù đúng 100ms", () => {
    expect(effectiveMoveTimeMs(10000, 100)).toBe(9900);
  });

  it("RTT 800ms (one-way 400ms) thì chỉ bù tối đa 300ms", () => {
    expect(effectiveMoveTimeMs(10000, 400)).toBe(9700);
  });

  it("trễ âm hoặc không hợp lệ thì không bù", () => {
    expect(effectiveMoveTimeMs(10000, -50)).toBe(10000);
  });
});

describe("ServerClock", () => {
  it("đồng hồ đứng yên trước khi cả hai bên đi nước đầu", () => {
    const clock = new ServerClock(60000, 0);
    clock.applyMove("w", 1000, 1);
    expect(clock.snapshot()).toEqual({ w: 60000, b: 60000 });
    expect(clock.tick(30000)).toEqual({ w: 60000, b: 60000 });
    expect(clock.started).toBe(false);
  });

  it("đồng hồ chỉ chạy sau nước đầu của cả hai bên", () => {
    const clock = new ServerClock(60000, 0);
    clock.applyMove("w", 1000, 1);
    clock.applyMove("b", 5000, 2);
    expect(clock.started).toBe(true);
    expect(clock.tick(8000)).toEqual({ w: 57000, b: 60000 });
  });

  it("cộng increment cho bên vừa đi", () => {
    const clock = new ServerClock(180000, 2000);
    clock.applyMove("w", 1000, 1);
    clock.applyMove("b", 5000, 2);
    const after = clock.applyMove("w", 8000, 3);
    expect(after.w).toBe(180000 - 3000 + 2000);
    expect(after.b).toBe(180000);
  });

  it("hết giờ về 0, không âm", () => {
    const clock = new ServerClock(1000, 0);
    clock.applyMove("w", 0, 1);
    clock.applyMove("b", 0, 2);
    expect(clock.tick(5000)).toEqual({ w: 0, b: 1000 });
    expect(clock.isFlagged("w")).toBe(true);
  });

  it("khôi phục từ snapshot và không trừ thời gian ngừng hoạt động", () => {
    const clock = new ServerClock(60000, 0);
    clock.applyMove("w", 1000, 1);
    clock.applyMove("b", 5000, 2);
    const saved = clock.snapshot();
    // Server ngừng 100 giây rồi khởi động lại lúc 100000: thời gian ngừng
    // không trừ vào đồng hồ, chỉ 3 giây sau khởi động lại mới bị trừ.
    const restored = ServerClock.fromSnapshot(saved, "w", true, 100000);
    expect(restored.tick(103000)).toEqual({ w: 57000, b: 60000 });
    expect(restored.started).toBe(true);
  });

  it("đồng hồ luôn giữ số nguyên ms dù thời gian vào có phần lẻ (hồi quy: cột integer của PostgreSQL từ chối 599866.5)", () => {
    const clock = new ServerClock(600000, 0);
    clock.applyMove("w", 1000, 1);
    // lastTick = 5000.5 (phần lẻ từ bù trễ RTT/2); nước sau vào lúc chẵn.
    clock.applyMove("b", 5000.5, 2);
    const after = clock.applyMove("w", 8000, 3);
    // Không làm tròn: 600000 - (8000 - 5000.5) = 597000.5 -> INSERT lỗi.
    expect(Number.isInteger(after.w)).toBe(true);
    expect(Number.isInteger(after.b)).toBe(true);
    expect(after.w).toBe(597001);
    expect(after.b).toBe(600000);
  });
});
