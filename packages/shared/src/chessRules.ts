import { Chess } from "chess.js";
import type { Square } from "chess.js";
import type { ChessGame } from "./chess.js";
import type { Color } from "./types.js";

export interface TimeoutResult {
  outcome: "win" | "draw";
  winner: Color | null;
  reason: "timeout" | "timeout-insufficient";
}

type BoardPiece = { square: Square; type: string; color: Color } | null;

function squareColor(square: string): "light" | "dark" {
  const file = square.charCodeAt(0) - "a".charCodeAt(0);
  const rank = Number(square[1]) - 1;
  return (file + rank) % 2 === 0 ? "dark" : "light";
}

function flattenBoard(board: BoardPiece[][]): NonNullable<BoardPiece>[] {
  return board.flat().filter((p): p is NonNullable<BoardPiece> => p !== null);
}

/**
 * Bên `color` có thể chiếu hết bằng một chuỗi nước đi hợp pháp nào đó hay
 * không. Đây là câu hỏi riêng của luật hết giờ theo FIDE, khác với câu
 * hỏi hòa trên bàn (xét cả hai bên). Một tượng đơn hay một mã đơn đấu
 * vua trần thì không thể chiếu hết; hậu, xe, tốt, hai tượng khác màu ô,
 * tượng cộng mã, hay hai mã thì có thể.
 */
export function canDeliverCheckmate(color: Color, board: BoardPiece[][]): boolean {
  const pieces = flattenBoard(board);
  const own = pieces.filter((p) => p.color === color && p.type !== "k");
  const others = pieces.filter((p) => !(p.color === color && p.type === "k"));

  if (own.some((p) => p.type === "p" || p.type === "r" || p.type === "q")) {
    return true;
  }
  const bishops = own.filter((p) => p.type === "b");
  const knights = own.filter((p) => p.type === "n");
  const bishopColors = new Set(bishops.map((p) => squareColor(p.square)));

  if (bishops.length >= 2 && bishopColors.size >= 2) {
    return true;
  }
  if (bishops.length >= 1 && knights.length >= 1) {
    return true;
  }
  if (knights.length >= 2) {
    return true;
  }
  if (bishops.length >= 2 && bishopColors.size === 1) {
    return false;
  }
  if (bishops.length === 1 || knights.length === 1) {
    const allBishops = pieces.filter((p) => p.type !== "k" && p.type === "b");
    const allBishopColors = new Set(allBishops.map((p) => squareColor(p.square)));
    const onlyBishopsLeft =
      pieces.every((p) => p.type === "k" || p.type === "b") && allBishopColors.size === 1;
    if (onlyBishopsLeft) {
      return false;
    }
    // Một tượng hay mã đơn vẫn có thể chiếu hết nếu trên bàn còn quân khác
    // làm vật cản cho vua đối thủ, ví dụ một tốt của bên bị chiếu hết.
    return others.some((p) => p.type !== "k" && !(p.color === color && (p.type === "b" || p.type === "n")));
  }
  return false;
}

export function isInsufficientMaterialDraw(position: string | ChessGame): boolean {
  if (typeof position === "string") {
    return new Chess(position).isInsufficientMaterial();
  }
  return position.getChess().isInsufficientMaterial();
}

/**
 * Hết giờ: bên hết giờ thua, trừ khi đối thủ không còn cách nào chiếu hết
 * thì hòa. Hàm này tách riêng khỏi isInsufficientMaterialDraw vì nó chỉ
 * xét khả năng chiếu hết của bên còn lại, không xét hòa trên bàn.
 */
export function decideTimeoutResult(
  position: string | ChessGame,
  flaggedColor: Color,
): TimeoutResult {
  const opponent: Color = flaggedColor === "w" ? "b" : "w";
  const board =
    typeof position === "string" ? new Chess(position).board() : position.board();
  if (canDeliverCheckmate(opponent, board)) {
    return { outcome: "win", winner: opponent, reason: "timeout" };
  }
  return { outcome: "draw", winner: null, reason: "timeout-insufficient" };
}
