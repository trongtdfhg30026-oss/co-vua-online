import { PIECE_VALUES } from "@co-vua/shared";
import type { ChessGame } from "@co-vua/shared";

export function formatClock(totalMs: number): string {
  const totalSeconds = Math.max(0, Math.ceil(totalMs / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

export interface CapturedInfo {
  capturedByWhite: string[];
  capturedByBlack: string[];
  materialDiffWhite: number;
}

/**
 * Quân đã ăn lấy từ lịch sử nước đi (không suy ra từ số quân còn trên
 * bàn): mỗi nước có trường `captured` thì ghi quân đó vào danh sách của
 * bên vừa đi, theo đúng thứ tự nước đi. Nhờ đó phong cấp không bị tính
 * nhầm thành quân đã ăn, bắt tốt qua đường ghi đúng tốt bị bắt, và ăn
 * quân đã phong cấp thì ghi đúng quân đó (ví dụ Hậu phong cấp bị ăn thì
 * ghi Hậu, không ghi Tốt). Tính lại từ lịch sử hiện tại nên hoàn tác
 * (chế độ tại chỗ) tự quay lại đúng.
 *
 * Chênh lệch điểm tính từ quân ĐANG trên bàn (gồm quân phong cấp):
 * tổng giá trị quân trắng trừ quân đen (P=1, N=3, B=3, R=5, Q=9, K=0).
 */
export function capturedPieces(game: ChessGame): CapturedInfo {
  const capturedByWhite: string[] = [];
  const capturedByBlack: string[] = [];
  for (const move of game.historyVerbose()) {
    if (!move.captured) continue;
    // Quân bị ăn mang màu ngược với bên vừa đi.
    const code = `${move.color === "w" ? "b" : "w"}${move.captured}`;
    if (move.color === "w") capturedByWhite.push(code);
    else capturedByBlack.push(code);
  }
  let whiteValue = 0;
  let blackValue = 0;
  for (const row of game.board()) {
    for (const piece of row) {
      if (!piece) continue;
      const value = PIECE_VALUES[piece.type] ?? 0;
      if (piece.color === "w") whiteValue += value;
      else blackValue += value;
    }
  }
  return {
    capturedByWhite,
    capturedByBlack,
    materialDiffWhite: whiteValue - blackValue,
  };
}

export const PIECE_NAME_VI: Record<string, string> = {
  p: "Tốt",
  n: "Mã",
  b: "Tượng",
  r: "Xe",
  q: "Hậu",
  k: "Vua",
};

export function pieceNameVi(type: string, color: "w" | "b"): string {
  const colorName = color === "w" ? "trắng" : "đen";
  return `${PIECE_NAME_VI[type] ?? "Quân"} ${colorName}`;
}

/** Biến động Elo: +12 / −8 / — (ván không tính Elo). */
export function formatRatingDelta(delta: number | null): string {
  if (delta === null || delta === undefined) return "—";
  if (delta > 0) return `+${delta}`;
  if (delta < 0) return `−${Math.abs(delta)}`;
  return "0";
}

/** Ngày giờ Việt Nam, vd "05/12/2026, 14:25". */
export function formatDateTimeVi(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("vi-VN", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

/** Ngày địa phương dạng YYYY-MM-DD (không dùng toISOString vì đó là ngày UTC). */
export function localDateString(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

/** Chỉ ngày, vd "05/12/2026". */
export function formatDateVi(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("vi-VN", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(date);
}

export const CATEGORY_VI: Record<string, string> = {
  bullet: "Bullet",
  blitz: "Blitz",
  rapid: "Rapid",
};

export function categoryVi(category: string): string {
  return CATEGORY_VI[category] ?? category;
}

const REASON_VI: Record<string, string> = {
  checkmate: "Chiếu hết",
  stalemate: "Hết nước đi",
  threefold: "Lặp lại thế cờ 3 lần",
  "fifty-move": "Luật 50 nước",
  "insufficient-material": "Không đủ quân chiếu hết",
  timeout: "Hết giờ",
  "timeout-insufficient": "Hết giờ nhưng không đủ quân chiếu hết",
  disconnect: "Đối thủ mất kết nối",
  "disconnect-insufficient": "Mất kết nối nhưng không đủ quân chiếu hết",
  resign: "Đầu hàng",
  "draw-agreement": "Hòa theo thỏa thuận",
  abort: "Ván bị hủy",
};

/** Dịch lý do kết thúc ván sang tiếng Việt; reason null → chuỗi rỗng. */
export function reasonVi(reason: string | null): string {
  if (!reason) return "";
  return REASON_VI[reason] ?? reason;
}

export type GameOutcome = "win" | "draw" | "loss" | "none";

/**
 * Kết quả ván từ góc nhìn của một bên (màu của người xem).
 * result "1-0" = Trắng thắng, "0-1" = Đen thắng, "1/2-1/2" = hòa.
 */
export function outcomeFor(
  result: string | null,
  myColor: "w" | "b",
): GameOutcome {
  if (result === "1/2-1/2") return "draw";
  if (result === "1-0") return myColor === "w" ? "win" : "loss";
  if (result === "0-1") return myColor === "b" ? "win" : "loss";
  return "none";
}

export const OUTCOME_VI: Record<GameOutcome, string> = {
  win: "Thắng",
  draw: "Hòa",
  loss: "Thua",
  none: "Chưa có kết quả",
};
