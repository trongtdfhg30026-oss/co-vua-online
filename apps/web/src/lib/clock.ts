import type { Color } from "@co-vua/shared";

export interface ClockState {
  w: number;
  b: number;
}

/**
 * Đồng hồ cờ thuần túy, nhận thời gian qua tham số nowMs nên test được
 * bằng thời gian giả. PlayPage chỉ gọi tick/applyMove với Date.now().
 * Increment cộng cho bên vừa đi ngay khi bên đó hoàn thành nước đi.
 */
export class LocalClock {
  private remaining: ClockState;
  private readonly incrementMs: number;
  private turn: Color;
  private lastTickMs: number | null;

  constructor(initialMs: number, incrementMs: number, turn: Color = "w") {
    this.remaining = { w: initialMs, b: initialMs };
    this.incrementMs = incrementMs;
    this.turn = turn;
    this.lastTickMs = null;
  }

  start(nowMs: number): void {
    this.lastTickMs = nowMs;
  }

  currentTurn(): Color {
    return this.turn;
  }

  snapshot(): ClockState {
    return { ...this.remaining };
  }

  remainingMs(color: Color): number {
    return this.remaining[color];
  }

  isFlagged(color: Color): boolean {
    return this.remaining[color] <= 0;
  }

  /** Trừ thời gian đã trôi của bên đang đến lượt, tính tới nowMs. */
  tick(nowMs: number): ClockState {
    if (this.lastTickMs === null) return this.snapshot();
    const elapsed = Math.max(0, nowMs - this.lastTickMs);
    this.lastTickMs = nowMs;
    this.remaining[this.turn] = Math.max(0, this.remaining[this.turn] - elapsed);
    return this.snapshot();
  }

  /**
   * Bên mover vừa đi một nước lúc nowMs: chốt thời gian đã trôi của mover,
   * cộng increment cho mover, đổi lượt sang đối thủ.
   */
  applyMove(mover: Color, nowMs: number): ClockState {
    this.tick(nowMs);
    this.remaining[mover] = this.remaining[mover] + this.incrementMs;
    this.turn = mover === "w" ? "b" : "w";
    this.lastTickMs = nowMs;
    return this.snapshot();
  }

  /** Khôi phục đồng hồ về một snapshot, dùng khi hoàn tác. */
  restore(state: ClockState, turn: Color, nowMs: number): ClockState {
    this.remaining = { ...state };
    this.turn = turn;
    this.lastTickMs = nowMs;
    return this.snapshot();
  }
}
