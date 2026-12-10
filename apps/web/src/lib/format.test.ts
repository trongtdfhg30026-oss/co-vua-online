import { describe, expect, it } from "vitest";
import { ChessGame } from "@co-vua/shared";
import {
  capturedPieces,
  formatClock,
  formatRatingDelta,
  localDateString,
  outcomeFor,
  reasonVi,
} from "./format";

describe("formatClock", () => {
  it("đổi mili giây thành phút giây", () => {
    expect(formatClock(600000)).toBe("10:00");
    expect(formatClock(61000)).toBe("01:01");
    expect(formatClock(5000)).toBe("00:05");
    expect(formatClock(0)).toBe("00:00");
    expect(formatClock(-100)).toBe("00:00");
  });
});

describe("capturedPieces", () => {
  it("đầu ván không ăn quân nào", () => {
    const result = capturedPieces(new ChessGame());
    expect(result.capturedByWhite).toEqual([]);
    expect(result.capturedByBlack).toEqual([]);
    expect(result.materialDiffWhite).toBe(0);
  });

  it("sau khi ăn tốt thì tính đúng quân đã ăn và chênh lệch", () => {
    const game = ChessGame.fromMoves(["e4", "d5", "exd5"]);
    const result = capturedPieces(game);
    expect(result.capturedByWhite).toEqual(["bp"]);
    expect(result.capturedByBlack).toEqual([]);
    expect(result.materialDiffWhite).toBe(1);
  });

  it("sau khi đổi tượng thì chênh lệch bằng 0", () => {
    const game = ChessGame.fromMoves(["e4", "e5", "Nf3", "Nc6", "Bb5", "a6", "Bxc6", "dxc6"]);
    const result = capturedPieces(game);
    expect(result.materialDiffWhite).toBe(0);
    expect(result.capturedByWhite).toContain("bn");
    expect(result.capturedByBlack).toContain("wb");
  });

  it("phong cấp không ăn quân: không tính thêm quân đã ăn, chênh lệch tăng đúng", () => {
    const game = ChessGame.fromMoves(["a4", "b5", "axb5", "Nc6", "b6", "Nf6", "bxa7", "Rb8", "a8=Q"]);
    const result = capturedPieces(game);
    // Hai tốt đen bị ăn trên đường đi, nước phong cấp a8=Q không ăn thêm quân nào.
    expect(result.capturedByWhite).toEqual(["bp", "bp"]);
    expect(result.capturedByBlack).toEqual([]);
    // Trắng hơn 2 tốt đã ăn (2 điểm) + tốt a phong cấp thành Hậu (9 - 1 = 8 điểm) = 10 (tốt b2 vẫn còn trên bàn).
    expect(result.materialDiffWhite).toBe(10);
  });

  it("phong cấp kèm ăn quân: vừa ghi quân bị ăn vừa tính Hậu phong cấp", () => {
    const game = ChessGame.fromMoves(["a4", "b5", "axb5", "Nc6", "b6", "Nf6", "bxa7", "Rb8", "axb8=Q"]);
    const result = capturedPieces(game);
    expect(result.capturedByWhite).toEqual(["bp", "bp", "br"]);
    expect(result.capturedByBlack).toEqual([]);
    // Bàn còn Trắng 47, Đen 32.
    expect(result.materialDiffWhite).toBe(15);
  });

  it("bắt tốt qua đường ghi đúng tốt bị bắt", () => {
    const game = ChessGame.fromMoves(["e4", "a6", "e5", "d5", "exd6"]);
    const result = capturedPieces(game);
    expect(result.capturedByWhite).toEqual(["bp"]);
    expect(result.capturedByBlack).toEqual([]);
    expect(result.materialDiffWhite).toBe(1);
  });

  it("ăn quân đã phong cấp: ghi Hậu, không ghi Tốt", () => {
    const game = ChessGame.fromMoves([
      "a4", "b5", "axb5", "Nc6", "b6", "Nf6", "bxa7", "Rb8", "a8=Q", "Rxa8",
    ]);
    const result = capturedPieces(game);
    expect(result.capturedByWhite).toEqual(["bp", "bp"]);
    // Xe đen ăn Hậu trắng vừa phong cấp ở a8, không phải ăn Tốt.
    expect(result.capturedByBlack).toEqual(["wq"]);
    // Bàn còn Trắng 38, Đen 37 (tốt b2 vẫn còn trên bàn).
    expect(result.materialDiffWhite).toBe(1);
  });

  it("hoàn tác trả lại đúng danh sách quân đã ăn", () => {
    const game = ChessGame.fromMoves(["e4", "d5", "exd5"]);
    expect(capturedPieces(game).capturedByWhite).toEqual(["bp"]);
    game.undo();
    const result = capturedPieces(game);
    expect(result.capturedByWhite).toEqual([]);
    expect(result.materialDiffWhite).toBe(0);
  });
});

describe("formatRatingDelta", () => {
  it("đổi biến động Elo thành +12 / −8 / —", () => {
    expect(formatRatingDelta(12)).toBe("+12");
    expect(formatRatingDelta(-8)).toBe("−8");
    expect(formatRatingDelta(0)).toBe("0");
    expect(formatRatingDelta(null)).toBe("—");
  });
});

describe("outcomeFor", () => {
  it("tính thắng/thua/hòa từ góc nhìn người xem", () => {
    expect(outcomeFor("1-0", "w")).toBe("win");
    expect(outcomeFor("1-0", "b")).toBe("loss");
    expect(outcomeFor("0-1", "b")).toBe("win");
    expect(outcomeFor("1/2-1/2", "w")).toBe("draw");
    expect(outcomeFor(null, "w")).toBe("none");
  });
});

describe("reasonVi", () => {
  it("dịch lý do kết thúc sang tiếng Việt", () => {
    expect(reasonVi("checkmate")).toBe("Chiếu hết");
    expect(reasonVi("resign")).toBe("Đầu hàng");
    expect(reasonVi("timeout")).toBe("Hết giờ");
    expect(reasonVi("draw-agreement")).toBe("Hòa theo thỏa thuận");
    expect(reasonVi("stalemate")).toBe("Hết nước đi");
    expect(reasonVi(null)).toBe("");
  });
});

describe("localDateString", () => {
  it("trả ngày theo giờ địa phương, không phải ngày UTC", () => {
    // 00:30 giờ địa phương ngày 10/12: theo UTC có thể vẫn là 09/12.
    expect(localDateString(new Date(2026, 11, 10, 0, 30))).toBe("2026-12-10");
    expect(localDateString(new Date(2026, 0, 5, 23, 59))).toBe("2026-01-05");
  });
});
