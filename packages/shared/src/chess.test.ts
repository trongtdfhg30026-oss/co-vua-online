import { describe, expect, it } from "vitest";
import { ChessGame } from "./chess.js";

function sans(game: ChessGame): string[] {
  return game.legalMoves().map((m) => m.san);
}

describe("nhập thành", () => {
  it("nhập thành gần hợp lệ sau khi dọn đường", () => {
    const game = ChessGame.fromMoves(["e4", "e5", "Nf3", "Nc6", "Bc4", "Bc5"]);
    expect(sans(game)).toContain("O-O");
    expect(game.move({ from: "e1", to: "g1" })?.san).toBe("O-O");
  });

  it("không nhập thành khi vua đang bị chiếu", () => {
    const game = new ChessGame("4k3/8/8/8/8/8/4r3/R3K2R w KQ - 0 1");
    expect(game.isCheck()).toBe(true);
    expect(sans(game)).not.toContain("O-O");
    expect(sans(game)).not.toContain("O-O-O");
  });

  it("không nhập thành khi vua đi qua ô bị tấn công", () => {
    const game = new ChessGame("4k3/8/8/8/8/8/5r2/R3K2R w KQ - 0 1");
    expect(sans(game)).not.toContain("O-O");
    expect(sans(game)).toContain("O-O-O");
  });

  it("không nhập thành khi ô đến bị tấn công", () => {
    const game = new ChessGame("4k3/8/8/8/8/8/6r1/R3K2R w KQ - 0 1");
    expect(sans(game)).not.toContain("O-O");
  });

  it("không nhập thành khi còn quân chắn giữa", () => {
    const game = new ChessGame("r3k2r/8/8/8/8/8/8/RN2K2R w KQkq - 0 1");
    expect(sans(game)).not.toContain("O-O-O");
    expect(sans(game)).toContain("O-O");
  });

  it("không nhập thành khi đã mất quyền", () => {
    const game = new ChessGame("r3k2r/8/8/8/8/8/8/R3K2R w - - 0 1");
    expect(sans(game)).not.toContain("O-O");
    expect(sans(game)).not.toContain("O-O-O");
  });
});

describe("bắt tốt qua đường", () => {
  it("bắt được ngay nước kế tiếp", () => {
    const game = ChessGame.fromMoves(["e4", "a6", "e5", "d5"]);
    expect(sans(game)).toContain("exd6");
    expect(game.move({ from: "e5", to: "d6" })?.san).toBe("exd6");
  });

  it("hết quyền sau một nước khác", () => {
    const game = ChessGame.fromMoves(["e4", "a6", "e5", "d5", "Nf3", "Nf6"]);
    expect(sans(game)).not.toContain("exd6");
    expect(game.move({ from: "e5", to: "d6" })).toBeNull();
  });
});

describe("phong cấp", () => {
  const game = () => new ChessGame("8/P7/8/8/8/8/8/4K2k w - - 0 1");

  it.each(["q", "r", "b", "n"] as const)("phong thành %s", (piece) => {
    const g = game();
    const moved = g.move({ from: "a7", to: "a8", promotion: piece });
    expect(moved).not.toBeNull();
    expect(moved?.promotion).toBe(piece);
  });

  it("không phong cấp khi chưa chọn quân", () => {
    expect(game().move({ from: "a7", to: "a8" })).toBeNull();
  });
});

describe("chiếu hết và hết nước đi", () => {
  it("chiếu hết kiểu Fool's mate", () => {
    const game = ChessGame.fromMoves(["f3", "e5", "g4", "Qh4"]);
    const status = game.status();
    expect(status.checkmate).toBe(true);
    expect(status.result).toBe("0-1");
    expect(status.reason).toBe("checkmate");
  });

  it("hết nước đi là hòa", () => {
    const game = new ChessGame("7k/5Q2/6K1/8/8/8/8/8 b - - 0 1");
    const status = game.status();
    expect(status.stalemate).toBe(true);
    expect(status.result).toBe("1/2-1/2");
    expect(status.reason).toBe("stalemate");
  });

  it("không được đi nước để vua mình bị chiếu", () => {
    const game = new ChessGame("4k3/8/8/8/8/8/8/r3K2R w K - 0 1");
    expect(game.move({ from: "e1", to: "d1" })).toBeNull();
    expect(game.move({ from: "e1", to: "e2" })).not.toBeNull();
  });
});

describe("hòa lặp 3 lần và 50 nước", () => {
  it("lặp 3 lần cùng thế cờ", () => {
    const game = ChessGame.fromMoves([
      "Nf3", "Nf6", "Ng1", "Ng8", "Nf3", "Nf6", "Ng1", "Ng8",
    ]);
    const status = game.status();
    expect(status.threefold).toBe(true);
    expect(status.result).toBe("1/2-1/2");
    expect(status.reason).toBe("threefold");
  });

  it("hòa 50 nước sau nước không ăn quân và không đi tốt", () => {
    const game = new ChessGame("4k3/8/8/8/8/8/8/4K2R w K - 99 60");
    expect(game.move({ from: "h1", to: "h2" })).not.toBeNull();
    const status = game.status();
    expect(status.fiftyMove).toBe(true);
    expect(status.result).toBe("1/2-1/2");
    expect(status.reason).toBe("fifty-move");
  });

  it("chiếu hết ở đúng nước thứ 50 vẫn tính thắng", () => {
    const game = new ChessGame("7k/8/6K1/8/8/8/8/5Q2 w - - 99 60");
    expect(game.move({ from: "f1", to: "f8" })?.san).toBe("Qf8#");
    const status = game.status();
    expect(status.checkmate).toBe(true);
    expect(status.result).toBe("1-0");
    expect(status.reason).toBe("checkmate");
  });
});

describe("không đủ quân chiếu hết", () => {
  it.each([
    ["vua đấu vua", "8/8/4k3/8/8/8/8/4K3 w - - 0 1", true],
    ["vua tượng đấu vua", "8/8/4k3/8/8/8/8/2B1K3 w - - 0 1", true],
    ["vua mã đấu vua", "8/8/4k3/8/8/8/8/2N1K3 w - - 0 1", true],
    ["hai tượng cùng màu ô", "5b2/8/4k3/8/8/8/8/2B1K3 w - - 0 1", true],
    ["hai tượng khác màu ô thì đủ quân", "6b1/8/4k3/8/8/8/8/2B1K3 w - - 0 1", false],
    ["vua xe đấu vua thì đủ quân", "8/8/4k3/8/8/8/8/4K2R w - - 0 1", false],
  ])("%s", (_label, fen, expected) => {
    expect(new ChessGame(fen).status().insufficientMaterial).toBe(expected);
  });
});

describe("chơi lại lịch sử giữ nguyên luật lặp", () => {
  it("fromMoves giữ lịch sử để phán lặp 3 lần", () => {
    const game = ChessGame.fromMoves([
      "Nf3", "Nf6", "Ng1", "Ng8", "Nf3", "Nf6", "Ng1", "Ng8",
    ]);
    expect(game.ply()).toBe(8);
    expect(game.status().threefold).toBe(true);
  });
});
