import { describe, expect, it } from "vitest";
import { ChessGame } from "@co-vua/shared";
import type { GameAnalysis } from "@co-vua/shared";
import {
  RECORDS_STORAGE_KEY,
  buildRecordPgn,
  createRecord,
  deleteRecord,
  findRecord,
  loadRecords,
  pgnRoundTrips,
  resultPoints,
  saveRecord,
  summaryFromAnalysis,
  updateRecord,
  type AnalysisSummary,
} from "./records";

const SANS = ["f3", "e5", "g4", "Qh4#"];

function makeAnalysis(): GameAnalysis {
  return {
    moves: [],
    whiteAccuracy: 42.5,
    blackAccuracy: 91.2,
    counts: {
      forced: 0,
      theory: 1,
      brilliant: 0,
      great: 0,
      best: 2,
      missed: 0,
      excellent: 0,
      good: 0,
      inaccuracy: 0,
      mistake: 0,
      blunder: 1,
    },
    openingName: null,
    turningPoints: [],
    engineVersion: "Stockfish 19 Lite",
    depth: 16,
    analysisConfigVersion: 3,
  };
}

describe("resultPoints", () => {
  it("thắng 1 / hòa 0.5 / thua 0 cho cả hai bên", () => {
    expect(resultPoints("1-0")).toEqual({ white: 1, black: 0 });
    expect(resultPoints("0-1")).toEqual({ white: 0, black: 1 });
    expect(resultPoints("1/2-1/2")).toEqual({ white: 0.5, black: 0.5 });
  });
});

describe("buildRecordPgn", () => {
  it("xây PGN có header chuẩn và movetext đánh số, nhập lại được bằng fromPgn", () => {
    const pgn = buildRecordPgn({
      whiteName: "An",
      blackName: "Bình",
      result: "0-1",
      sans: SANS,
      tournament: "Giải FCL",
      round: "1",
      board: "3",
      createdAt: "2026-12-09T14:25:00.000Z",
    });
    expect(pgn).toContain('[Event "Giải FCL"]');
    expect(pgn).toContain('[Site "Cờ vua online"]');
    expect(pgn).toContain('[Date "2026.12.09"]');
    expect(pgn).toContain('[Round "1"]');
    expect(pgn).toContain('[Board "3"]');
    expect(pgn).toContain('[White "An"]');
    expect(pgn).toContain('[Black "Bình"]');
    expect(pgn).toContain('[Result "0-1"]');
    expect(pgn).toContain("1. f3 e5 2. g4 Qh4# 0-1");
    const game = ChessGame.fromPgn(pgn);
    expect(game.history()).toEqual(SANS);
    expect(pgnRoundTrips(pgn)).toBe(true);
  });

  it("tên trống thì mặc định Trắng/Đen, giải trống thì Event là Ván tại chỗ", () => {
    const pgn = buildRecordPgn({
      whiteName: "   ",
      blackName: "",
      result: "1/2-1/2",
      sans: ["e4", "e5"],
      tournament: "",
      round: "",
      board: "",
      createdAt: "2026-12-09T14:25:00.000Z",
    });
    expect(pgn).toContain('[Event "Ván tại chỗ"]');
    expect(pgn).toContain('[White "Trắng"]');
    expect(pgn).toContain('[Black "Đen"]');
    expect(ChessGame.fromPgn(pgn).history()).toEqual(["e4", "e5"]);
    expect(pgnRoundTrips(pgn)).toBe(true);
  });
});

describe("lưu / tải / xóa biên bản", () => {
  it("lưu rồi tải lại đúng nội dung, mới nhất lên đầu, xóa thì hết", () => {
    localStorage.removeItem(RECORDS_STORAGE_KEY);
    const first = createRecord({
      whiteName: "An",
      blackName: "Bình",
      result: "0-1",
      timeControlId: "10+0",
      sans: SANS,
      tournament: "Giải FCL",
      round: "1",
      board: "3",
      notes: "Ván mở màn giải.",
      createdAt: "2026-12-09T14:25:00.000Z",
    });
    const second = createRecord({
      whiteName: "Cường",
      blackName: "Dũng",
      result: "1-0",
      timeControlId: "10+0",
      sans: ["e4", "e5"],
      tournament: "",
      round: "",
      board: "",
      notes: "",
      createdAt: "2026-12-09T15:00:00.000Z",
    });
    expect(first.pointsWhite).toBe(0);
    expect(first.pointsBlack).toBe(1);
    expect(first.pgn).toContain("Qh4#");
    expect(saveRecord(first).ok).toBe(true);
    expect(saveRecord(second).ok).toBe(true);
    // Lưu trùng cùng id thì từ chối, không nhân đôi.
    expect(saveRecord(first).ok).toBe(false);
    const loaded = loadRecords();
    expect(loaded.length).toBe(2);
    expect(loaded[0]?.id).toBe(second.id);
    expect(loaded[1]?.whiteName).toBe("An");
    expect(findRecord(first.id)?.notes).toBe("Ván mở màn giải.");
    expect(deleteRecord(first.id)).toBe(true);
    expect(deleteRecord(first.id)).toBe(false);
    expect(loadRecords().length).toBe(1);
    localStorage.removeItem(RECORDS_STORAGE_KEY);
  });

  it("payload hỏng thì tải ra danh sách rỗng, không ném lỗi", () => {
    localStorage.setItem(RECORDS_STORAGE_KEY, "{không phải json");
    expect(loadRecords()).toEqual([]);
    localStorage.setItem(RECORDS_STORAGE_KEY, JSON.stringify({ v: 99, records: [] }));
    expect(loadRecords()).toEqual([]);
    localStorage.removeItem(RECORDS_STORAGE_KEY);
  });
});

describe("tóm tắt phân tích trong biên bản", () => {
  it("cập nhật summary đúng record, không mất nước đi / ghi chú", () => {
    localStorage.removeItem(RECORDS_STORAGE_KEY);
    const record = createRecord({
      whiteName: "An",
      blackName: "Bình",
      result: "0-1",
      timeControlId: "10+0",
      sans: SANS,
      tournament: "",
      round: "",
      board: "",
      notes: "Ghi chú giữ lại.",
      createdAt: "2026-12-09T14:25:00.000Z",
    });
    expect(saveRecord(record).ok).toBe(true);
    const summary: AnalysisSummary = summaryFromAnalysis(
      makeAnalysis(),
      "2026-12-09T15:30:00.000Z",
    );
    const updated = updateRecord(record.id, { analysisSummary: summary });
    expect(updated.ok).toBe(true);
    const reloaded = findRecord(record.id);
    expect(reloaded?.analysisSummary?.whiteAccuracy).toBe(42.5);
    expect(reloaded?.analysisSummary?.blackAccuracy).toBe(91.2);
    expect(reloaded?.analysisSummary?.counts.blunder).toBe(1);
    expect(reloaded?.analysisSummary?.counts.best).toBe(2);
    expect(reloaded?.analysisSummary?.engineVersion).toBe("Stockfish 19 Lite");
    expect(reloaded?.analysisSummary?.depth).toBe(16);
    expect(reloaded?.analysisSummary?.analysisConfigVersion).toBe(3);
    expect(reloaded?.analysisSummary?.analyzedAt).toBe("2026-12-09T15:30:00.000Z");
    expect(reloaded?.sans).toEqual(SANS);
    expect(reloaded?.notes).toBe("Ghi chú giữ lại.");
    expect(reloaded?.pgn).toContain("Qh4#");
    localStorage.removeItem(RECORDS_STORAGE_KEY);
  });

  it("cập nhật ghi chú không làm mất summary đã lưu", () => {
    localStorage.removeItem(RECORDS_STORAGE_KEY);
    const record = createRecord({
      whiteName: "An",
      blackName: "Bình",
      result: "0-1",
      timeControlId: "10+0",
      sans: SANS,
      tournament: "",
      round: "",
      board: "",
      notes: "",
      createdAt: "2026-12-09T14:25:00.000Z",
    });
    expect(saveRecord(record).ok).toBe(true);
    expect(updateRecord(record.id, { analysisSummary: summaryFromAnalysis(makeAnalysis()) }).ok).toBe(
      true,
    );
    expect(updateRecord(record.id, { notes: "Ghi chú mới." }).ok).toBe(true);
    const reloaded = findRecord(record.id);
    expect(reloaded?.notes).toBe("Ghi chú mới.");
    expect(reloaded?.analysisSummary?.blackAccuracy).toBe(91.2);
    localStorage.removeItem(RECORDS_STORAGE_KEY);
  });
});
