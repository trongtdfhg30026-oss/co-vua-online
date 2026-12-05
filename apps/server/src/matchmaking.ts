/**
 * Ghép trận (matchmaking) thuần logic — không socket, không timer, test
 * được trực tiếp. Hàng đợi riêng theo timeControlId; biên chênh rating
 * nới theo thời gian chờ LÂU HƠN của cặp: <15s → ±100, <30s → ±200,
 * >=30s → ±400. findMatches không tạo ván, chỉ trả cặp.
 */
export interface MatchEntry {
  userId: string;
  guestId: string;
  socketId: string;
  timeControlId: string;
  rating: number;
  joinedAt: number;
  username?: string;
  displayName?: string;
}

export interface MatchPair {
  a: MatchEntry;
  b: MatchEntry;
  timeControlId: string;
}

/** Biên chênh rating cho phép theo thời gian chờ lâu hơn của cặp (ms). */
export function ratingBoundForWait(waitMs: number): number {
  if (waitMs < 15000) return 100;
  if (waitMs < 30000) return 200;
  return 400;
}

export class Matchmaker {
  private entries: MatchEntry[] = [];

  /** Số người đang chờ (phục vụ test/giám sát). */
  get size(): number {
    return this.entries.length;
  }

  /**
   * Cho một người vào hàng đợi. Trả false nếu user đã trong hàng đợi
   * (mỗi user chỉ 1 entry, kể cả mở 2 tab/socket khác nhau).
   */
  enqueue(entry: MatchEntry): boolean {
    if (this.isQueued(entry.userId)) return false;
    this.entries.push(entry);
    return true;
  }

  cancelByUser(userId: string): boolean {
    const before = this.entries.length;
    this.entries = this.entries.filter((e) => e.userId !== userId);
    return this.entries.length < before;
  }

  cancelBySocket(socketId: string): boolean {
    const before = this.entries.length;
    this.entries = this.entries.filter((e) => e.socketId !== socketId);
    return this.entries.length < before;
  }

  isQueued(userId: string): boolean {
    return this.entries.some((e) => e.userId === userId);
  }

  /**
   * Tìm các cặp tương thích tại thời điểm nowMs. Duyệt theo joinedAt
   * (chờ lâu trước); mỗi entry ghép với entry tương thích gần rating
   * nhất trong cùng hàng đợi. Cặp đã ghép bị xóa khỏi hàng đợi.
   * Không bao giờ ghép 2 entry cùng userId.
   */
  findMatches(nowMs: number): MatchPair[] {
    const sorted = [...this.entries].sort((x, y) => x.joinedAt - y.joinedAt);
    const used = new Set<MatchEntry>();
    const pairs: MatchPair[] = [];
    for (const a of sorted) {
      if (used.has(a)) continue;
      let best: MatchEntry | null = null;
      let bestDiff = Number.POSITIVE_INFINITY;
      for (const b of sorted) {
        if (b === a || used.has(b)) continue;
        if (b.timeControlId !== a.timeControlId) continue;
        if (b.userId === a.userId) continue;
        const wait = Math.max(nowMs - a.joinedAt, nowMs - b.joinedAt);
        const bound = ratingBoundForWait(wait);
        const diff = Math.abs(a.rating - b.rating);
        if (
          diff <= bound &&
          (diff < bestDiff ||
            (diff === bestDiff && b.joinedAt < (best?.joinedAt ?? Infinity)))
        ) {
          best = b;
          bestDiff = diff;
        }
      }
      if (best !== null) {
        used.add(a);
        used.add(best);
        pairs.push({ a, b: best, timeControlId: a.timeControlId });
      }
    }
    if (used.size > 0) {
      this.entries = this.entries.filter((e) => !used.has(e));
    }
    return pairs;
  }
}
