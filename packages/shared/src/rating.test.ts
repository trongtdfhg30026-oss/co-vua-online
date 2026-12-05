import { describe, expect, it } from "vitest";
import {
  categoryForTimeControl,
  DEFAULT_RATING,
  scoreForColor,
  updateGlicko2,
} from "./rating.js";

describe("updateGlicko2 — bộ chuẩn Glickman", () => {
  it("người chơi (1500, RD 200, vol 0.06) đấu 3 ván: thắng 1400/RD30, thua 1550/RD100, thua 1700/RD300", () => {
    const updated = updateGlicko2(
      { rating: 1500, rd: 200, volatility: 0.06 },
      [
        { opponentRating: 1400, opponentRd: 30, score: 1 },
        { opponentRating: 1550, opponentRd: 100, score: 0 },
        { opponentRating: 1700, opponentRd: 300, score: 0 },
      ],
    );
    expect(updated.rating).toBeCloseTo(1464.06, 1);
    expect(updated.rd).toBeCloseTo(151.52, 1);
    expect(updated.volatility).toBeCloseTo(0.05999, 4);
  });
});

describe("updateGlicko2 — tính chất", () => {
  it("hòa 2 người bằng nhau thì rating gần như không đổi, RD giảm", () => {
    const updated = updateGlicko2(
      { rating: 1500, rd: 200, volatility: 0.06 },
      [{ opponentRating: 1500, opponentRd: 200, score: 0.5 }],
    );
    expect(Math.abs(updated.rating - 1500)).toBeLessThan(1);
    expect(updated.rd).toBeLessThan(200);
  });

  it("thắng người mạnh hơn (+200) tăng nhiều hơn thắng người yếu hơn (-200)", () => {
    const base = { rating: 1500, rd: 200, volatility: 0.06 };
    const beatStrong = updateGlicko2(base, [
      { opponentRating: 1700, opponentRd: 100, score: 1 },
    ]);
    const beatWeak = updateGlicko2(base, [
      { opponentRating: 1300, opponentRd: 100, score: 1 },
    ]);
    expect(beatStrong.rating - 1500).toBeGreaterThan(beatWeak.rating - 1500);
    expect(beatWeak.rating).toBeGreaterThan(1500);
  });

  it("RD giảm sau khi đấu", () => {
    const updated = updateGlicko2(
      { rating: 1500, rd: 350, volatility: 0.06 },
      [{ opponentRating: 1500, opponentRd: 100, score: 1 }],
    );
    expect(updated.rd).toBeLessThan(350);
  });

  it("không có ván đấu: rating và vol giữ nguyên, RD tăng theo công thức Glickman", () => {
    const player = { rating: 1500, rd: 200, volatility: 0.06 };
    const updated = updateGlicko2(player, []);
    expect(updated.rating).toBe(1500);
    expect(updated.volatility).toBe(0.06);
    // phi' = sqrt(phi^2 + sigma^2) ở thang chuẩn, đổi về thang gốc:
    // RD' = sqrt(RD^2 + (173.7178 * vol)^2).
    const expectedRd = Math.sqrt(200 * 200 + (173.7178 * 0.06) ** 2);
    expect(updated.rd).toBeCloseTo(expectedRd, 6);
    expect(updated.rd).toBeGreaterThan(200);
  });

  it("thua làm rating giảm, hòa người yếu hơn làm rating giảm nhẹ", () => {
    const lost = updateGlicko2(
      { rating: 1500, rd: 200, volatility: 0.06 },
      [{ opponentRating: 1500, opponentRd: 100, score: 0 }],
    );
    expect(lost.rating).toBeLessThan(1500);
    const drewWeak = updateGlicko2(
      { rating: 1500, rd: 200, volatility: 0.06 },
      [{ opponentRating: 1300, opponentRd: 100, score: 0.5 }],
    );
    expect(drewWeak.rating).toBeLessThan(1500);
  });
});

describe("categoryForTimeControl", () => {
  it("1+0 là bullet, 3+2 và 5+0 là blitz, 10+0 và 15+10 là rapid", () => {
    expect(categoryForTimeControl("1+0")).toBe("bullet");
    expect(categoryForTimeControl("3+2")).toBe("blitz");
    expect(categoryForTimeControl("5+0")).toBe("blitz");
    expect(categoryForTimeControl("10+0")).toBe("rapid");
    expect(categoryForTimeControl("15+10")).toBe("rapid");
  });

  it("thể thức không tồn tại thì throw", () => {
    expect(() => categoryForTimeControl("99+99")).toThrow();
  });
});

describe("scoreForColor", () => {
  it("mọi kết quả và màu", () => {
    expect(scoreForColor("1-0", "w")).toBe(1);
    expect(scoreForColor("1-0", "b")).toBe(0);
    expect(scoreForColor("0-1", "w")).toBe(0);
    expect(scoreForColor("0-1", "b")).toBe(1);
    expect(scoreForColor("1/2-1/2", "w")).toBe(0.5);
    expect(scoreForColor("1/2-1/2", "b")).toBe(0.5);
  });

  it('"*" throw vì chưa có kết quả', () => {
    expect(() => scoreForColor("*", "w")).toThrow();
    expect(() => scoreForColor("*", "b")).toThrow();
  });
});

describe("DEFAULT_RATING", () => {
  it("là 1500 / RD 350 / vol 0.06", () => {
    expect(DEFAULT_RATING).toEqual({ rating: 1500, rd: 350, volatility: 0.06 });
  });
});
