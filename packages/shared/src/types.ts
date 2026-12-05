export type Color = "w" | "b";
export type PieceType = "p" | "n" | "b" | "r" | "q" | "k";
export type Square = string;

export interface TimeControl {
  id: string;
  label: string;
  baseMinutes: number;
  incrementSeconds: number;
  category: "bullet" | "blitz" | "rapid";
}

export type GameResult = "1-0" | "0-1" | "1/2-1/2" | "*";
export type GameEndReason =
  | "checkmate"
  | "stalemate"
  | "threefold"
  | "fifty-move"
  | "insufficient-material"
  | "timeout"
  | "timeout-insufficient"
  | "disconnect"
  | "disconnect-insufficient"
  | "resign"
  | "draw-agreement"
  | "abort"
  | null;

export interface GameStatus {
  inCheck: boolean;
  checkmate: boolean;
  stalemate: boolean;
  draw: boolean;
  threefold: boolean;
  fiftyMove: boolean;
  insufficientMaterial: boolean;
  gameOver: boolean;
  result: GameResult | null;
  reason: GameEndReason;
}

export type Classification =
  | "best"
  | "excellent"
  | "good"
  | "inaccuracy"
  | "mistake"
  | "blunder";

export const CLASSIFICATION_LABEL_VI: Record<Classification, string> = {
  best: "Tốt nhất",
  excellent: "Xuất sắc",
  good: "Tốt",
  inaccuracy: "Thiếu chính xác",
  mistake: "Sai lầm",
  blunder: "Sai lầm nghiêm trọng",
};

export type PrimaryLabel =
  | "forced"
  | "theory"
  | "brilliant"
  | "great"
  | "best"
  | "missed"
  | "excellent"
  | "good"
  | "inaccuracy"
  | "mistake"
  | "blunder";

export const PRIMARY_LABEL_VI: Record<PrimaryLabel, string> = {
  forced: "Bắt buộc",
  theory: "Lý thuyết",
  brilliant: "Thiên tài",
  great: "Tuyệt vời",
  best: "Tốt nhất",
  missed: "Bỏ lỡ",
  excellent: "Xuất sắc",
  good: "Tốt",
  inaccuracy: "Thiếu chính xác",
  mistake: "Sai lầm",
  blunder: "Sai lầm nghiêm trọng",
};

export interface EvalScore {
  cp?: number;
  mateIn?: number;
}

/** Trạng thái ván online server gửi cho client. Không bao giờ chứa token. */
export type OnlineGameStatus = "waiting" | "playing" | "finished" | "aborted";

export interface ChatEntry {
  senderColor: Color;
  text: string;
  createdAt: string;
}

export interface OnlineGameState {
  gameId: string;
  status: OnlineGameStatus;
  result: GameResult | null;
  reason: GameEndReason;
  fen: string;
  moves: string[];
  ply: number;
  turn: Color;
  whiteClockMs: number;
  blackClockMs: number;
  clockStarted: boolean;
  timeControlId: string;
  incrementSeconds: number;
  myColor: Color | null;
  whiteGuestId: string | null;
  blackGuestId: string | null;
  firstMoveDeadlineAt: string | null;
  serverTime: number;
  drawOfferBy: Color | null;
  rematchOfferBy: Color | null;
  chat: ChatEntry[];
  /** Người chơi đang mất kết nối và số giây còn lại trước khi xử thua. */
  disconnected: { color: Color; secondsLeft: number }[];
}
