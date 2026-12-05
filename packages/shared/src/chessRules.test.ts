import { describe, expect, it } from "vitest";
import { ChessGame } from "./chess.js";
import { decideTimeoutResult, isInsufficientMaterialDraw } from "./chessRules.js";

describe("decideTimeoutResult tách riêng khỏi hòa trên bàn", () => {
  it("đối thủ còn hậu thì bên hết giờ thua", () => {
    const result = decideTimeoutResult("4k3/8/4K2q/8/8/8/8/8 w - - 0 1", "w");
    expect(result).toEqual({ outcome: "win", winner: "b", reason: "timeout" });
  });

  it("đối thủ còn xe thì bên hết giờ thua", () => {
    const result = decideTimeoutResult("4k2r/8/4K3/8/8/8/8/8 w - - 0 1", "w");
    expect(result.outcome).toBe("win");
    expect(result.winner).toBe("b");
  });

  it("đối thủ chỉ còn vua thì hòa", () => {
    const result = decideTimeoutResult("4k3/8/4K3/8/8/8/8/8 w - - 0 1", "w");
    expect(result).toEqual({ outcome: "draw", winner: null, reason: "timeout-insufficient" });
  });

  it("đối thủ chỉ còn một tượng đấu vua trần thì hòa", () => {
    const result = decideTimeoutResult("4k1b1/8/4K3/8/8/8/8/8 w - - 0 1", "w");
    expect(result.outcome).toBe("draw");
  });

  it("đối thủ chỉ còn một mã đấu vua trần thì hòa", () => {
    const result = decideTimeoutResult("4k1n1/8/4K3/8/8/8/8/8 w - - 0 1", "w");
    expect(result.outcome).toBe("draw");
  });

  it("hai tượng cùng màu ô thì hòa dù còn nhiều quân", () => {
    const result = decideTimeoutResult("5b2/8/4k3/8/8/8/8/2B1K3 w - - 0 1", "w");
    expect(result.outcome).toBe("draw");
  });

  it("nhận cả ChessGame, không chỉ FEN", () => {
    const game = new ChessGame("4k3/8/4K2q/8/8/8/8/8 w - - 0 1");
    expect(decideTimeoutResult(game, "w").winner).toBe("b");
  });
});

describe("isInsufficientMaterialDraw là hàm hòa trên bàn", () => {
  it("vua tượng đấu vua là hòa trên bàn", () => {
    expect(isInsufficientMaterialDraw("8/8/4k3/8/8/8/8/2B1K3 w - - 0 1")).toBe(true);
  });

  it("vua hậu đấu vua không phải hòa trên bàn", () => {
    expect(isInsufficientMaterialDraw("4k3/8/4K2Q/8/8/8/8/8 w - - 0 1")).toBe(false);
  });
});
