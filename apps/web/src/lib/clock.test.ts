import { describe, expect, it } from "vitest";
import { LocalClock } from "./clock";

describe("LocalClock", () => {
  it("sau 5 giây lượt Trắng thì đồng hồ Trắng giảm đúng 5 giây, Đen không đổi", () => {
    const clock = new LocalClock(600000, 0);
    clock.start(0);
    const state = clock.tick(5000);
    expect(state.w).toBe(595000);
    expect(state.b).toBe(600000);
    expect(clock.tick(7000).w).toBe(593000);
  });

  it("đi một nước ở 3+2 thì bên vừa đi được cộng đúng 2 giây và đổi lượt", () => {
    const clock = new LocalClock(180000, 2000);
    clock.start(0);
    const afterMove = clock.applyMove("w", 5000);
    expect(afterMove.w).toBe(177000);
    expect(afterMove.b).toBe(180000);
    expect(clock.currentTurn()).toBe("b");
    const afterBlack = clock.tick(8000);
    expect(afterBlack.b).toBe(177000);
    expect(afterBlack.w).toBe(177000);
  });

  it("đồng hồ về 0 thì hết giờ, không âm", () => {
    const clock = new LocalClock(3000, 0);
    clock.start(0);
    expect(clock.tick(5000).w).toBe(0);
    expect(clock.isFlagged("w")).toBe(true);
    expect(clock.isFlagged("b")).toBe(false);
  });

  it("không tick khi chưa bắt đầu", () => {
    const clock = new LocalClock(600000, 0);
    expect(clock.tick(5000).w).toBe(600000);
  });

  it("khôi phục snapshot khi hoàn tác", () => {
    const clock = new LocalClock(600000, 0);
    clock.start(0);
    clock.tick(5000);
    const restored = clock.restore({ w: 600000, b: 600000 }, "w", 5000);
    expect(restored).toEqual({ w: 600000, b: 600000 });
    expect(clock.currentTurn()).toBe("w");
  });
});
