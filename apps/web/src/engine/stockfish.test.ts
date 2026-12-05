import { describe, expect, it } from "vitest";
import { analysisCacheKey, hashMoves } from "./analyzeGame";
import { lookupOpening } from "./openings";
import {
  parseBestmoveLine,
  parseInfoLine,
  parseScoreTokens,
  validateFen,
} from "./stockfish";

describe("parseScoreTokens", () => {
  it("đọc score cp và score mate", () => {
    expect(parseScoreTokens(["info", "depth", "16", "score", "cp", "35"])).toEqual({ cp: 35 });
    expect(parseScoreTokens(["info", "score", "mate", "3"])).toEqual({ mateIn: 3 });
    expect(parseScoreTokens(["info", "score", "mate", "-2"])).toEqual({ mateIn: -2 });
    expect(parseScoreTokens(["info", "depth", "16"])).toBeNull();
  });
});

describe("parseInfoLine", () => {
  it("đọc dòng info multipv 1 và 2 ở depth 16", () => {
    const line1 =
      "info depth 16 seldepth 24 multipv 1 score cp 35 nodes 12345 nps 500000 time 25 pv e2e4 e7e5";
    const parsed1 = parseInfoLine(line1);
    expect(parsed1).toEqual({
      depth: 16,
      multipv: 1,
      score: { cp: 35 },
      pv: ["e2e4", "e7e5"],
    });
    const line2 =
      "info depth 16 seldepth 24 multipv 2 score mate 3 pv d1h5 e7e6 h5f7";
    expect(parseInfoLine(line2)).toEqual({
      depth: 16,
      multipv: 2,
      score: { mateIn: 3 },
      pv: ["d1h5", "e7e6", "h5f7"],
    });
  });

  it("bỏ dòng không phải info hoặc thiếu score", () => {
    expect(parseInfoLine("Stockfish 19 Lite")).toBeNull();
    expect(parseInfoLine("info depth 16 multipv 1 nodes 10")).toBeNull();
  });
});

describe("parseBestmoveLine", () => {
  it("đọc bestmove, bỏ (none) và dòng khác", () => {
    expect(parseBestmoveLine("bestmove e2e4 ponder e7e5")).toBe("e2e4");
    expect(parseBestmoveLine("bestmove e7e8q")).toBe("e7e8q");
    expect(parseBestmoveLine("bestmove (none)")).toBeNull();
    expect(parseBestmoveLine("info depth 16 score cp 10")).toBeNull();
  });
});

describe("validateFen", () => {
  it("FEN đúng thì qua, FEN sai thì ném lỗi (không gửi engine)", () => {
    expect(() =>
      validateFen("rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1"),
    ).not.toThrow();
    expect(() => validateFen("khong-phai-fen")).toThrow("FEN không hợp lệ");
    expect(() => validateFen("8/8/8/8/8/8/8/8 w - - 0 1")).toThrow("FEN không hợp lệ");
  });
});

describe("lookupOpening", () => {
  it("tra theo EPD 3 trường đầu, bỏ trường en passant", () => {
    const table = {
      "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq -": "King's Pawn Game",
    };
    expect(
      lookupOpening(
        "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1",
        table,
      ),
    ).toBe("King's Pawn Game");
    expect(
      lookupOpening(
        "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1",
        table,
      ),
    ).toBeNull();
    expect(lookupOpening("rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1", null)).toBeNull();
  });
});

describe("analysisCacheKey", () => {
  it("cùng ván thì cùng khóa, khác ván thì khác khóa, gồm version + depth", () => {
    const a = ["f3", "e5", "g4", "Qh4#"];
    const b = ["e4", "e5", "Nf3", "Nc6"];
    expect(analysisCacheKey(a, 16)).toBe(analysisCacheKey(a, 16));
    expect(analysisCacheKey(a, 16)).not.toBe(analysisCacheKey(b, 16));
    expect(analysisCacheKey(a, 16)).not.toBe(analysisCacheKey(a, 18));
    expect(analysisCacheKey(a, 16)).toContain("covua-analysis-v1:");
    expect(analysisCacheKey(a, 16)).toContain(":sf19:d16");
    expect(hashMoves(a)).toMatch(/^[0-9a-f]{8}$/);
  });
});
