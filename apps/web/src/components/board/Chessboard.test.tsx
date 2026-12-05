import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ChessGame } from "@co-vua/shared";
import { Chessboard } from "./Chessboard";

function renderBoard(
  game: ChessGame,
  onMove = vi.fn(() => true),
  orientation: "w" | "b" = "w",
) {
  return {
    onMove,
    ...render(
      <Chessboard game={game} orientation={orientation} interactive lastMove={null} onMove={onMove} />,
    ),
  };
}

function squareClass(square: string): string {
  const el = screen.getByRole("button", { name: new RegExp(`^Ô ${square},`) });
  return el.className;
}

describe("Chessboard", () => {
  it("hiển thị 64 ô và đủ 32 quân lúc đầu", () => {
    renderBoard(new ChessGame());
    expect(screen.getAllByRole("button", { name: /^Ô / })).toHaveLength(64);
    expect(screen.getByRole("button", { name: "Ô e2, Tốt trắng" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Ô e7, Tốt đen" })).toBeTruthy();
  });

  it("màu ô đúng: a1 tối, h1 sáng, d1 sáng, d8 tối", () => {
    renderBoard(new ChessGame());
    expect(squareClass("a1")).toContain("square-dark");
    expect(squareClass("h1")).toContain("square-light");
    expect(squareClass("d1")).toContain("square-light");
    expect(squareClass("d8")).toContain("square-dark");
    expect(squareClass("a1")).not.toContain("square-light");
    expect(squareClass("h1")).not.toContain("square-dark");
  });

  it("khi lật bàn, màu ô theo tên ô không đổi, chỉ thứ tự hiển thị đổi", () => {
    const { unmount } = renderBoard(new ChessGame(), vi.fn(() => true), "b");
    expect(squareClass("a1")).toContain("square-dark");
    expect(squareClass("h1")).toContain("square-light");
    expect(squareClass("d1")).toContain("square-light");
    expect(squareClass("d8")).toContain("square-dark");
    // Khi lật bàn, hàng trên cùng là hàng 1, cột trái nhất là h:
    // ô đầu tiên trong lưới là h1, a1 nằm ở góc phải trên.
    const first = document.querySelector<HTMLElement>("[data-square]");
    expect(first?.dataset["square"]).toBe("h1");
    unmount();
  });

  it("bấm để chọn rồi bấm ô đích để đi e2-e4", () => {
    const game = new ChessGame();
    const { onMove } = renderBoard(game);
    fireEvent.mouseDown(screen.getByRole("button", { name: "Ô e2, Tốt trắng" }), {
      button: 0,
      clientX: 10,
      clientY: 10,
    });
    fireEvent.mouseUp(screen.getByRole("button", { name: "Ô e2, Tốt trắng" }), {
      button: 0,
      clientX: 10,
      clientY: 10,
    });
    fireEvent.mouseDown(screen.getByRole("button", { name: "Ô e4, trống" }), {
      button: 0,
      clientX: 10,
      clientY: 10,
    });
    fireEvent.mouseUp(screen.getByRole("button", { name: "Ô e4, trống" }), {
      button: 0,
      clientX: 10,
      clientY: 10,
    });
    expect(onMove).toHaveBeenCalledWith("e2", "e4", undefined);
  });

  it("dùng phím Enter để chọn và đi", () => {
    const game = new ChessGame();
    const { onMove } = renderBoard(game);
    const e2 = screen.getByRole("button", { name: "Ô e2, Tốt trắng" });
    fireEvent.keyDown(e2, { key: "Enter" });
    const e4 = screen.getByRole("button", { name: "Ô e4, trống" });
    fireEvent.keyDown(e4, { key: "Enter" });
    expect(onMove).toHaveBeenCalledWith("e2", "e4", undefined);
  });

  it("phím mũi tên di chuyển ô focus", () => {
    renderBoard(new ChessGame());
    const e4 = screen.getByRole("button", { name: "Ô e4, trống" });
    e4.focus();
    fireEvent.keyDown(e4, { key: "ArrowUp" });
    expect(document.activeElement?.getAttribute("data-square")).toBe("e5");
  });

  it("premove: chọn quân đen khi chưa tới lượt thì gọi onPremove, không gọi onMove", () => {
    const game = new ChessGame();
    const onMove = vi.fn(() => true);
    const onPremove = vi.fn();
    render(
      <Chessboard
        game={game}
        orientation="w"
        interactive
        lastMove={null}
        onMove={onMove}
        premoveEnabled
        myColor="b"
        premove={null}
        onPremove={onPremove}
      />,
    );
    const e7 = screen.getByRole("button", { name: "Ô e7, Tốt đen" });
    fireEvent.mouseDown(e7, { button: 0, clientX: 10, clientY: 10 });
    fireEvent.mouseUp(e7, { button: 0, clientX: 10, clientY: 10 });
    const e5 = screen.getByRole("button", { name: "Ô e5, trống" });
    fireEvent.mouseDown(e5, { button: 0, clientX: 10, clientY: 10 });
    fireEvent.mouseUp(e5, { button: 0, clientX: 10, clientY: 10 });
    expect(onPremove).toHaveBeenCalledWith("e7", "e5", undefined);
    expect(onMove).not.toHaveBeenCalled();
  });

  it("quân Đen không chọn được quân Trắng khi đang tới lượt Trắng", () => {
    const game = new ChessGame();
    const onMove = vi.fn(() => true);
    const onPremove = vi.fn();
    render(
      <Chessboard
        game={game}
        orientation="w"
        interactive
        lastMove={null}
        onMove={onMove}
        premoveEnabled
        myColor="b"
        premove={null}
        onPremove={onPremove}
      />,
    );
    const e2 = screen.getByRole("button", { name: "Ô e2, Tốt trắng" });
    fireEvent.mouseDown(e2, { button: 0, clientX: 10, clientY: 10 });
    fireEvent.mouseUp(e2, { button: 0, clientX: 10, clientY: 10 });
    // Không được chọn: ô e2 không có class square-selected.
    expect(e2.className).not.toContain("square-selected");
    const e4 = screen.getByRole("button", { name: "Ô e4, trống" });
    fireEvent.mouseDown(e4, { button: 0, clientX: 10, clientY: 10 });
    fireEvent.mouseUp(e4, { button: 0, clientX: 10, clientY: 10 });
    expect(onMove).not.toHaveBeenCalled();
    expect(onPremove).not.toHaveBeenCalled();
  });

  it("hủy hộp phong cấp rồi bấm lại: hộp mở lại, không kẹt", () => {
    const game = new ChessGame("8/P7/8/8/8/8/8/4K2k w - - 0 1");
    const { onMove } = renderBoard(game);
    const press = (el: HTMLElement) => {
      fireEvent.mouseDown(el, { button: 0, clientX: 10, clientY: 10 });
      fireEvent.mouseUp(el, { button: 0, clientX: 10, clientY: 10 });
    };
    press(screen.getByRole("button", { name: "Ô a7, Tốt trắng" }));
    press(screen.getByRole("button", { name: "Ô a8, trống" }));
    expect(screen.getByRole("dialog", { name: "Chọn quân phong cấp" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Hủy" }));
    expect(screen.queryByRole("dialog", { name: "Chọn quân phong cấp" })).toBeNull();
    // Bấm lại a7-b8 phải mở lại hộp, không bị kẹt vì tốt vẫn được chọn.
    press(screen.getByRole("button", { name: "Ô a7, Tốt trắng" }));
    press(screen.getByRole("button", { name: "Ô a8, trống" }));
    expect(screen.getByRole("dialog", { name: "Chọn quân phong cấp" })).toBeTruthy();
    expect(onMove).not.toHaveBeenCalled();
  });

  it("phong cấp mở hộp chọn 4 quân, không tự chọn Hậu", () => {
    const game = new ChessGame("8/P7/8/8/8/8/8/4K2k w - - 0 1");
    const { onMove } = renderBoard(game);
    const a7 = screen.getByRole("button", { name: "Ô a7, Tốt trắng" });
    fireEvent.mouseDown(a7, { button: 0, clientX: 10, clientY: 10 });
    fireEvent.mouseUp(a7, { button: 0, clientX: 10, clientY: 10 });
    const a8 = screen.getByRole("button", { name: "Ô a8, trống" });
    fireEvent.mouseDown(a8, { button: 0, clientX: 10, clientY: 10 });
    fireEvent.mouseUp(a8, { button: 0, clientX: 10, clientY: 10 });
    expect(onMove).not.toHaveBeenCalled();
    expect(screen.getByRole("dialog", { name: "Chọn quân phong cấp" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Mã/ }));
    expect(onMove).toHaveBeenCalledWith("a7", "a8", "n");
  });
});
