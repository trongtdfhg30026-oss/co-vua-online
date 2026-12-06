import { describe, expect, it } from "vitest";
import { ChessGame } from "./chess.js";
import {
  classifyGameMoves,
  computeSacrifice,
  epdKey,
  formatEvalScore,
  type ClassifyGameInput,
  type PositionEval,
} from "./analysisPipeline.js";
import { gameAccuracy, moveAccuracy } from "./analysis.js";
import type { Color, EvalScore } from "./types.js";

/**
 * Nhãn mong đợi trong file này gắn với ĐIỂM MOCK đã chốt trong từng
 * test, không phải điểm của engine thật: Stockfish thật ở depth 16 có
 * thể cho điểm khác (đặc biệt ở các nước không phải nước tốt nhất) nên
 * nhãn thật có thể khác nhãn ở đây. Test này kiểm tra logic phân loại
 * (pipeline) chứ không kiểm tra engine.
 */

function ev(
  fen: string,
  best: PositionEval["best"],
  bestmove: string | null,
  second?: PositionEval["second"],
  pv: string[] = [],
): PositionEval {
  const out: PositionEval = {
    fen,
    bestmove,
    best,
    pv: pv.length > 0 ? pv : bestmove ? [bestmove] : [],
  };
  if (second !== undefined) out.second = second;
  return out;
}

interface BuildOpts {
  /** Điểm cp (theo bên đến lượt) tại mỗi vị trí P0..PN; null = dùng mate. */
  cps?: (number | null)[];
  /** mateIn (theo bên đến lượt) tại mỗi vị trí; ghi đè cps tại đó. */
  mates?: (number | null)[];
  /** Điểm nước tốt thứ hai tại mỗi vị trí; mặc định cp tốt nhất trừ 10. */
  seconds?: (EvalScore | null)[];
  /** Nước tốt nhất UCI tại mỗi vị trí P0..PN-1; mặc định = nước đã đi. */
  bestmoves?: (string | null)[];
  /** Tên khai cuộc tại vị trí sau mỗi nước; mặc định null. */
  theory?: (string | null)[];
  /** Ghi đè terminalAfter tự suy ra từ thế cờ. */
  terminalOverride?: (("checkmate" | "draw" | null) | undefined)[];
  /** Ghi đè eval tại vị trí sau mỗi nước (dùng cho fixture mate chậm). */
  evalAfterOverride?: (PositionEval | null | undefined)[];
}

/**
 * Dựng ClassifyGameInput từ SAN + điểm mock: FEN và số nước hợp lệ lấy
 * bằng cách chơi lại ván thật bằng ChessGame, điểm engine lấy từ mock.
 */
function buildInput(sans: readonly string[], opts: BuildOpts = {}): ClassifyGameInput {
  const n = sans.length;
  const fensBefore: string[] = [];
  const fensAfter: string[] = [];
  const legalMoveCounts: number[] = [];
  const terminalAfter: ("checkmate" | "draw" | null)[] = [];
  const game = new ChessGame();
  for (let i = 0; i < n; i += 1) {
    fensBefore.push(game.fen());
    legalMoveCounts.push(game.allLegalMoves().length);
    const played = game.moveSan(sans[i] ?? "");
    if (!played) throw new Error(`SAN không hợp lệ trong fixture: ${sans[i]}`);
    fensAfter.push(game.fen());
    const status = game.status();
    terminalAfter.push(
      status.checkmate ? "checkmate" : status.gameOver ? "draw" : null,
    );
  }
  const fens = [new ChessGame().fen(), ...fensAfter];
  const playedUci: string[] = [];
  {
    const replay = new ChessGame();
    for (const san of sans) {
      const m = replay.moveSan(san);
      if (!m) throw new Error(`SAN không hợp lệ: ${san}`);
      playedUci.push(`${m.from}${m.to}${m.promotion ?? ""}`);
    }
  }
  const evals: PositionEval[] = fens.map((fen, k) => {
    const mate = opts.mates?.[k];
    const cp = opts.cps?.[k];
    const best =
      mate !== undefined && mate !== null
        ? { mateIn: mate }
        : { cp: cp ?? 0 };
    const bestmove =
      k < n ? (opts.bestmoves?.[k] ?? playedUci[k] ?? null) : null;
    const second =
      opts.seconds?.[k] !== undefined && opts.seconds[k] !== null
        ? opts.seconds[k]
        : { cp: (cp ?? 0) - 10 };
    return ev(fen, best, bestmove, second);
  });
  const evalsBefore = evals.slice(0, n);
  const evalsAfter = evals.slice(1).map((e, i) => {
    if (opts.evalAfterOverride?.[i] !== undefined) return opts.evalAfterOverride[i] ?? null;
    return terminalAfter[i] === null ? e : null;
  });
  const terminal = terminalAfter.map((t, i) =>
    opts.terminalOverride !== undefined && opts.terminalOverride[i] !== undefined
      ? opts.terminalOverride[i]
      : t,
  );
  return {
    sans: [...sans],
    fensBefore,
    fensAfter,
    legalMoveCounts,
    evalsBefore,
    evalsAfter,
    terminalAfter: terminal,
    theory: sans.map((_, i) => opts.theory?.[i] ?? null),
    engineVersion: "Stockfish 19 Lite (mock)",
    depth: 16,
  };
}

describe("epdKey và formatEvalScore", () => {
  it("bỏ trường en passant, chuẩn hóa thành '-'", () => {
    // Sau 1.e4, chess.js ghi ô e3 vào FEN; khóa tra cứu phải bỏ nó.
    expect(
      epdKey("rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1"),
    ).toBe("rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq -");
  });

  it("formatEvalScore: cp có dấu, mate có M, chiếu hết là #", () => {
    expect(formatEvalScore({ cp: 120 })).toBe("+1.2");
    expect(formatEvalScore({ cp: -80 })).toBe("-0.8");
    expect(formatEvalScore({ cp: 0 })).toBe("0.0");
    expect(formatEvalScore({ mateIn: 3 })).toBe("M3");
    expect(formatEvalScore({ mateIn: -2 })).toBe("-M2");
    expect(formatEvalScore({ mateIn: 0 })).toBe("#");
  });
});

describe("computeSacrifice: thí quân", () => {
  it("Hậu ăn tốt f7 rồi bị Vua bắt lại: thí 8 điểm", () => {
    // Vị trí sau 1.e4 e5 2.Qh5 Nc6 (KHÔNG có Tượng c4: nếu có Bc4 thì
    // Tượng bảo vệ f7, Vua không bắt lại được và Qxf7 không phải thí).
    const fenBefore =
      "r1bqkbnr/pppp1ppp/2n5/4p2Q/4P3/8/PPPP1PPP/RNB1KBNR w KQkq - 0 1";
    const fenAfter =
      "r1bqkbnr/pppp1Qpp/2n5/4p3/4P3/8/PPPP1PPP/RNB1KBNR b KQkq - 0 1";
    const info = computeSacrifice(
      fenBefore,
      fenAfter,
      { from: "h5", to: "f7", piece: "q", captured: "p" },
      [],
      null,
    );
    expect(info.sacrificePoints).toBe(8);
    expect(info.isRecapture).toBe(false);
    expect(info.isEqualExchange).toBe(false);
    expect(info.isDoomedPiece).toBe(false);
  });

  it("thí tốt không tính điểm, dù tốt bị bắt lại", () => {
    const fenBefore =
      "rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2";
    const fenAfter =
      "rnbqkbnr/pppp1ppp/8/4P3/8/8/PPPP1PPP/RNBQKBNR b KQkq - 0 2";
    const info = computeSacrifice(
      fenBefore,
      fenAfter,
      { from: "e4", to: "e5", piece: "p" },
      [],
      null,
    );
    expect(info.sacrificePoints).toBe(0);
  });
});

describe("classifyGameMoves với điểm mock: Fool's mate", () => {
  const fools = ["f3", "e5", "g4", "Qh4#"];
  const input = buildInput(fools, {
    cps: [20, 30, 25, null],
    mates: [null, null, null, 1],
    // Nước tốt nhất tại P2 là d4 (Nf3 bất hợp pháp vì tốt đã lên f3).
    bestmoves: ["e2e4", "e7e5", "d2d4", "d8h4"],
  });

  it("g4 là blunder vì bỏ mặc Hậu chiếu hết, có giải thích nêu d4", () => {
    const result = classifyGameMoves(input);
    const g4 = result.moves[2];
    expect(g4).toBeDefined();
    expect(g4?.san).toBe("g4");
    expect(g4?.label).toBe("blunder");
    expect(g4?.playedWinPct).toBe(0);
    expect(g4?.explanation).toContain("d4");
    expect(g4?.explanation).toContain("M1");
  });

  it("Qh4# chiếu hết và là nước tốt nhất: nhãn Tốt nhất, không gán Lý thuyết hay Tuyệt vời", () => {
    // Nước chiếu hết mà là nước tốt nhất thì luôn nhận nhãn Tốt nhất
    // (quy tắc mới trong determinePrimaryLabel), đặt trước cả Lý thuyết
    // lẫn Tuyệt vời: Qh4# đủ điều kiện Tuyệt vời (nước thứ hai mock cp
    // -10 kém hơn 0.10 win%) nhưng vẫn là Tốt nhất.
    const result = classifyGameMoves(input);
    const mate = result.moves[3];
    expect(mate?.label).toBe("best");
    expect(mate?.loss).toBe(0);
    // Đã chiếu hết (mateIn 0) trong khi nước tốt nhất là mate trong 1:
    // mateSlowerBy = 0 - 1 = -1 (nhanh hơn, không chậm hơn).
    expect(mate?.mateSlowerBy).toBe(-1);
    expect(mate?.playedWinPct).toBe(1);
    expect(mate?.playedScore).toEqual({ mateIn: 0 });
  });

  it("độ chính xác Đen cao hơn Trắng (Trắng có blunder g4)", () => {
    const result = classifyGameMoves(input);
    expect(result.blackAccuracy).toBeGreaterThan(result.whiteAccuracy);
    expect(result.whiteAccuracy).toBeGreaterThan(15);
    expect(result.whiteAccuracy).toBeLessThan(40);
    expect(result.blackAccuracy).toBeGreaterThan(80);
    expect(result.counts["blunder"]).toBe(1);
    // e5 (đúng nước tốt nhất mock) và Qh4# (chiếu hết, nước tốt nhất)
    // đều là Tốt nhất.
    expect(result.counts["best"]).toBe(2);
    expect(result.turningPoints[0]?.san).toBe("g4");
  });

  it("mate chậm hơn (mock): tốt nhất M1, đã đi M3 → xuất sắc, loss 0", () => {
    // Fixture cố ý: giả lập engine báo nước đã đi chiếu hết trong 3
    // nước trong khi nước tốt nhất chiếu hết trong 1 nước. Vị trí thật
    // sau Qh4# đã là chiếu hết nên đây chỉ là fixture kiểm tra nhánh
    // mateSlowerBy, không phải điểm engine thật.
    const slowInput = buildInput(fools, {
      cps: [20, 30, 25, null],
      mates: [null, null, null, 1],
      // Nước thứ hai cũng là mate (trong 2 nước) để loại nhánh Tuyệt
      // vời, chỉ còn nhánh mate chậm hơn được kiểm tra.
      seconds: [null, null, null, { mateIn: 2 }],
      bestmoves: ["e2e4", "e7e5", "d2d4", "d8h4"],
      terminalOverride: [null, null, null, null],
      evalAfterOverride: [
        undefined,
        undefined,
        undefined,
        {
          fen: "rnb1kbnr/pppp1ppp/8/4p2q/6P1/5P2/PPPPP2P/RNBQKBNR w KQkq - 1 3",
          bestmove: null,
          best: { mateIn: -3 },
          pv: [],
        },
      ],
    });
    const result = classifyGameMoves(slowInput);
    const mate = result.moves[3];
    expect(mate?.label).toBe("excellent");
    expect(mate?.mateSlowerBy).toBe(2);
    expect(mate?.loss).toBe(0);
  });
});

describe("classifyGameMoves với điểm mock: Italian Game 16 nước", () => {
  const italian = [
    "e4", "e5", "Nf3", "Nc6", "Bc4", "Bc5", "c3", "Nf6",
    "d3", "d6", "O-O", "O-O", "Re1", "a6", "Bb3", "Ba7",
  ];
  const theoryNames = [
    "King's Pawn Game",
    "King's Pawn Game: King's Knight Opening",
    "Italian Game",
    "Italian Game: Giuoco Piano",
    "Italian Game: Giuoco Piano",
    "Italian Game: Giuoco Piano",
    "Italian Game: Giuoco Piano",
    "Italian Game: Giuoco Piano",
  ];
  const input = buildInput(italian, {
    cps: [10, 15, 12, 18, 14, 20, 16, 22, 18, 24, 20, 26, 22, 28, 24, 30, 26],
    theory: theoryNames,
  });

  it("lý thuyết thắng nước tốt nhất ở 8 nước đầu", () => {
    const result = classifyGameMoves(input);
    expect(result.moves).toHaveLength(16);
    for (let i = 0; i < 8; i += 1) {
      expect(result.moves[i]?.label).toBe("theory");
      expect(result.moves[i]?.isTheory).toBe(true);
    }
    expect(result.counts["theory"]).toBe(8);
    expect(result.openingName).toBe("Italian Game: Giuoco Piano");
  });

  it("không có sai lầm hay blunder khi điểm mock chỉ lệch nhẹ", () => {
    const result = classifyGameMoves(input);
    expect(result.counts["mistake"] ?? 0).toBe(0);
    expect(result.counts["blunder"] ?? 0).toBe(0);
    expect(result.turningPoints).toHaveLength(0);
    expect(result.whiteAccuracy).toBeGreaterThan(80);
    expect(result.blackAccuracy).toBeGreaterThan(80);
    expect(result.analysisConfigVersion).toBe(3);
    expect(result.depth).toBe(16);
  });

  it("gameAccuracy từng màu dùng cùng công thức với analysis.ts", () => {
    const result = classifyGameMoves(input);
    const whiteAccs = result.moves
      .filter((m) => m.color === ("w" as Color))
      .map((m) => m.accuracy);
    expect(result.whiteAccuracy).toBeCloseTo(gameAccuracy(whiteAccs), 10);
    expect(moveAccuracy(0)).toBeCloseTo(100, 1);
  });
});

describe("classifyGameMoves: bắt buộc và bỏ lỡ mate", () => {
  it("chỉ 1 nước hợp lệ thì nhãn bắt buộc", () => {
    // Ván ngắn tới thế chỉ còn 1 nước hợp lệ: dùng Fool's mate nhưng
    // ép legalMoveCount của nước cuối về 1.
    const input = buildInput(["f3", "e5", "g4", "Qh4#"], {
      cps: [20, 30, 25, null],
      mates: [null, null, null, 1],
      bestmoves: ["e2e4", "e7e5", "d2d4", "d8h4"],
    });
    const forced = classifyGameMoves({
      ...input,
      legalMoveCounts: [20, 20, 20, 1],
    });
    expect(forced.moves[3]?.label).toBe("forced");
  });
});
