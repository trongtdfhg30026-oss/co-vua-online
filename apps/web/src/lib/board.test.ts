import { describe, expect, it } from "vitest";
import { ChessGame } from "@co-vua/shared";
import { squareIsLight } from "./board";

describe("squareIsLight", () => {
  it("a1 tối, h1 sáng, d1 sáng, d8 tối", () => {
    expect(squareIsLight("a1")).toBe(false);
    expect(squareIsLight("h1")).toBe(true);
    expect(squareIsLight("d1")).toBe(true);
    expect(squareIsLight("d8")).toBe(false);
  });

  it("hàng 1 xen kẽ tối sáng từ a1", () => {
    expect(["a1", "b1", "c1", "d1", "e1", "f1", "g1", "h1"].map(squareIsLight)).toEqual([
      false, true, false, true, false, true, false, true,
    ]);
  });

  it("tên ô không hợp lệ thì ném lỗi", () => {
    expect(() => squareIsLight("i1")).toThrow();
    expect(() => squareIsLight("a9")).toThrow();
  });

  it("vị trí ban đầu: d1 là Hậu trắng trên ô sáng, d8 là Hậu đen trên ô tối", () => {
    const game = new ChessGame();
    const pieceAt = (square: string) =>
      game
        .board()
        .flat()
        .find((p) => p !== null && p.square === square);
    const d1 = pieceAt("d1");
    const d8 = pieceAt("d8");
    expect(d1?.type).toBe("q");
    expect(d1?.color).toBe("w");
    expect(d8?.type).toBe("q");
    expect(d8?.color).toBe("b");
    expect(squareIsLight("d1")).toBe(true);
    expect(squareIsLight("d8")).toBe(false);
  });
});
