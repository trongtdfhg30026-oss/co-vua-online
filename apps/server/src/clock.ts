import type { Color } from "@co-vua/shared";

export interface ClockSnapshot {
  w: number;
  b: number;
}

/** Bù trễ mạng tối đa cho mỗi nước đi (ms). Không cộng dồn vô hạn. */
export const MAX_LATENCY_COMPENSATION_MS = 300;

/**
 * Thời gian hiệu lực của một nước đi nhận được lúc receivedMs.
 * Server tự đo one-way latency (RTT/2), không tin số client gửi.
 * Bù tối đa MAX_LATENCY_COMPENSATION_MS cho mỗi nước đi.
 */
export function effectiveMoveTimeMs(
  receivedMs: number,
  oneWayMs: number,
  maxCompensationMs: number = MAX_LATENCY_COMPENSATION_MS,
): number {
  const compensation = Math.min(
    Math.max(0, oneWayMs),
    Math.max(0, maxCompensationMs),
  );
  return receivedMs - compensation;
}

/**
 * Đồng hồ server. Quy tắc Giai đoạn 2: đồng hồ CHỈ chạy sau khi mỗi bên
 * đã đi nước đầu (ply >= 2). Trước đó đồng hồ đứng yên ở mức ban đầu.
 * Nhận thời gian qua tham số nowMs nên test được bằng thời gian giả.
 */
export class ServerClock {
  private remaining: ClockSnapshot;
  private readonly incrementMs: number;
  private turn: Color;
  private lastTickMs: number | null;
  private clockStarted: boolean;

  constructor(initialMs: number, incrementMs: number, turn: Color = "w") {
    this.remaining = { w: initialMs, b: initialMs };
    this.incrementMs = incrementMs;
    this.turn = turn;
    this.lastTickMs = null;
    this.clockStarted = false;
  }

  /** Khôi phục từ snapshot DB khi server khởi động lại. Thời gian server
   *  ngừng hoạt động KHÔNG trừ vào đồng hồ: lastTick đặt bằng thời điểm
   *  khởi động lại. */
  static fromSnapshot(
    state: ClockSnapshot,
    turn: Color,
    started: boolean,
    restartNowMs: number,
  ): ServerClock {
    const clock = new ServerClock(state.w, state.b, turn);
    clock.remaining = { ...state };
    clock.clockStarted = started;
    clock.lastTickMs = started ? restartNowMs : null;
    return clock;
  }

  get started(): boolean {
    return this.clockStarted;
  }

  /** Toàn bộ trạng thái đồng hồ, để khôi phục khi ghi DB lỗi. */
  saveState(): {
    remaining: ClockSnapshot;
    turn: Color;
    lastTickMs: number | null;
    clockStarted: boolean;
  } {
    return {
      remaining: { ...this.remaining },
      turn: this.turn,
      lastTickMs: this.lastTickMs,
      clockStarted: this.clockStarted,
    };
  }

  restoreState(state: {
    remaining: ClockSnapshot;
    turn: Color;
    lastTickMs: number | null;
    clockStarted: boolean;
  }): void {
    this.remaining = { ...state.remaining };
    this.turn = state.turn;
    this.lastTickMs = state.lastTickMs;
    this.clockStarted = state.clockStarted;
  }

  currentTurn(): Color {
    return this.turn;
  }

  snapshot(): ClockSnapshot {
    return { ...this.remaining };
  }

  remainingMs(color: Color): number {
    return this.remaining[color];
  }

  isFlagged(color: Color): boolean {
    return this.remaining[color] <= 0;
  }

  /** Trừ thời gian đã trôi của bên đang đến lượt, tính tới nowMs. */
  tick(nowMs: number): ClockSnapshot {
    if (!this.clockStarted || this.lastTickMs === null) {
      return this.snapshot();
    }
    const elapsed = Math.max(0, nowMs - this.lastTickMs);
    this.lastTickMs = nowMs;
    // Giữ đồng hồ ở số nguyên ms: nowMs có thể mang phần lẻ (bù trễ
    // RTT/2), để số lẻ lọt vào snapshot thì cột integer của PostgreSQL
    // sẽ từ chối nước đi. Sai số làm tròn < 1ms, không ảnh hưởng hiển thị.
    this.remaining[this.turn] = Math.max(0, Math.round(this.remaining[this.turn] - elapsed));
    return this.snapshot();
  }

  /**
   * Bên mover vừa đi một nước lúc nowMs, ván đang ở plyAfter sau nước đi.
   * plyAfter 1: đồng hồ chưa chạy, chỉ đổi lượt.
   * plyAfter 2: đồng hồ bắt đầu chạy từ lúc này.
   * plyAfter > 2: chốt thời gian đã trôi của mover, cộng increment, đổi lượt.
   */
  applyMove(mover: Color, nowMs: number, plyAfter: number): ClockSnapshot {
    if (plyAfter === 2) {
      this.clockStarted = true;
      this.lastTickMs = nowMs;
      this.turn = mover === "w" ? "b" : "w";
      return this.snapshot();
    }
    if (plyAfter > 2) {
      this.tick(nowMs);
      this.remaining[mover] = this.remaining[mover] + this.incrementMs;
      this.turn = mover === "w" ? "b" : "w";
      this.lastTickMs = nowMs;
      return this.snapshot();
    }
    this.turn = mover === "w" ? "b" : "w";
    return this.snapshot();
  }

  restore(state: ClockSnapshot, turn: Color, started: boolean, nowMs: number): ClockSnapshot {
    this.remaining = { ...state };
    this.turn = turn;
    this.clockStarted = started;
    this.lastTickMs = started ? nowMs : null;
    return this.snapshot();
  }
}
