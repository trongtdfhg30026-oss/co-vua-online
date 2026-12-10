import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  ChessGame,
  PRIMARY_LABEL_VI,
  flipScore,
  formatEvalScore,
  winPctFromScore,
  type AnalyzedMove,
  type Color,
  type EvalScore,
  type GameAnalysis,
  type PrimaryLabel,
} from "@co-vua/shared";
import { Chessboard } from "../board/Chessboard";
import { PieceIcon } from "../board/PieceIcon";
import { MoveList } from "../game/MoveList";
import { Icon } from "../ui/Icon";
import {
  AnalysisCancelledError,
  analyzeGameMoves,
  evaluateSinglePosition,
  type AnalysisProgress,
} from "../../engine/analyzeGame";
import type { EngineEval } from "../../engine/stockfish";
import { CoachAvatar } from "./CoachAvatar";
import { EvalBar } from "./EvalBar";
import { LabelBadge } from "./LabelBadge";
import { WinChanceChart } from "./WinChanceChart";

/**
 * Câu nhận xét ngắn trên bong bóng coach, kiểu frame-360 ("xf4 là nước
 * tốt nhất"): huy hiệu + icon quân + nước đi + tên nhãn, không lặp lại
 * "Nước N." (số nước đã hiện ở thanh điều hướng và danh sách nước).
 */
function coachTitlePhrase(move: AnalyzedMove): string {
  switch (move.label) {
    case "best":
      return `${move.san} là nước Tốt nhất`;
    case "brilliant":
      return `${move.san} là nước Thiên tài`;
    case "great":
      return `${move.san} là nước Tuyệt vời`;
    case "theory":
      return `${move.san} nằm trong khai cuộc`;
    case "excellent":
      return `${move.san} là nước Xuất sắc`;
    case "good":
      return `${move.san} là nước Tốt`;
    case "inaccuracy":
      return `${move.san} là nước Thiếu chính xác`;
    case "mistake":
      return `${move.san} là Sai lầm`;
    case "blunder":
      return `${move.san} là Sai lầm nghiêm trọng`;
    case "missed":
      return move.bestMoveSan
        ? `Đã bỏ lỡ ${move.bestMoveSan}`
        : "Đã bỏ lỡ nước tốt nhất";
    case "forced":
      return `${move.san} là nước Bắt buộc`;
  }
}

/**
 * Trang phân tích sau ván: chạy Stockfish 19 Lite ngay trên trình duyệt
 * (chỉ khi người dùng bấm phân tích, không chạy trong ván đang diễn
 * ra), hiện eval bar, mũi tên nước tốt nhất, nhãn từng nước, biểu đồ
 * lợi thế, bảng tổng kết và chế độ "Thử lại".
 *
 * Bố cục desktop (1440x900 và 1366x768, không cuộn trang): cột trái là
 * thanh kỳ thủ + bàn cờ + thanh kỳ thủ; cột phải là panel cố định cao
 * bằng cột trái, gồm hộp nhận xét, biểu đồ, 2 tab Tổng quan / Nước đi
 * (nội dung tab cuộn nội bộ) và thanh điều hướng + nút hành động ở đáy.
 */

/** Thứ tự 10 hàng của bảng thống kê (không có hàng Bắt buộc). */
const STAT_ORDER: PrimaryLabel[] = [
  "brilliant",
  "great",
  "theory",
  "best",
  "excellent",
  "good",
  "inaccuracy",
  "mistake",
  "missed",
  "blunder",
];

/** Nước chưa tối ưu: chỉ những nhãn này mới vẽ mũi tên nước tốt nhất. */
const SUBOPTIMAL_LABELS: ReadonlySet<PrimaryLabel> = new Set([
  "inaccuracy",
  "mistake",
  "missed",
  "blunder",
]);

/** Nước đáng giải thích: nước sai hoặc nước hay nổi bật. */
const NOTABLE_LABELS: ReadonlySet<PrimaryLabel> = new Set([
  "blunder",
  "mistake",
  "missed",
  "brilliant",
  "great",
]);

/** Loại quân từ SAN (dùng cho icon trong danh sách nước phân tích). */
function pieceTypeFromSan(san: string): "p" | "n" | "b" | "r" | "q" | "k" {
  if (san.startsWith("O")) return "k";
  const first = san[0] ?? "";
  if (first === "N") return "n";
  if (first === "B") return "b";
  if (first === "R") return "r";
  if (first === "Q") return "q";
  if (first === "K") return "k";
  return "p";
}

/** Ô xuất phát của Mã/Tượng mỗi bên (để đếm quân đã phát triển). */
const START_SQUARES: Record<Color, ReadonlySet<string>> = {
  w: new Set(["b1", "g1", "c1", "f1"]),
  b: new Set(["b8", "g8", "c8", "f8"]),
};

const CENTER_SQUARES = ["d4", "d5", "e4", "e5"];

/**
 * Ba kỹ năng đếm TRỰC TIẾP từ thế cờ thật của ván (không bịa số):
 * quân nhẹ đã phát triển (Mã/Tượng rời ô xuất phát), đã nhập thành,
 * ô trung tâm (d4/d5/e4/e5) có quân mình. Đo ở nước 10, hoặc cuối ván
 * nếu ván ngắn hơn 10 nước.
 */
function computeSkills(
  sans: readonly string[],
  total: number,
): {
  refPly: number;
  developed: Record<Color, number>;
  center: Record<Color, number>;
  castled: Record<Color, boolean>;
} | null {
  const refPly = Math.min(10, total);
  let game: ChessGame;
  try {
    game = ChessGame.fromMoves(sans.slice(0, refPly));
  } catch {
    return null;
  }
  const bySquare = new Map<string, { type: string; color: Color }>();
  for (const row of game.board()) {
    for (const piece of row) {
      if (piece) bySquare.set(piece.square, { type: piece.type, color: piece.color });
    }
  }
  const developed: Record<Color, number> = { w: 0, b: 0 };
  const center: Record<Color, number> = { w: 0, b: 0 };
  for (const [square, piece] of bySquare) {
    if ((piece.type === "n" || piece.type === "b") && !START_SQUARES[piece.color].has(square)) {
      developed[piece.color] += 1;
    }
    if (CENTER_SQUARES.includes(square)) {
      center[piece.color] += 1;
    }
  }
  const castled: Record<Color, boolean> = { w: false, b: false };
  for (let i = 0; i < refPly; i++) {
    const san = sans[i] ?? "";
    if (san === "O-O" || san === "O-O-O") {
      castled[i % 2 === 0 ? "w" : "b"] = true;
    }
  }
  return { refPly, developed, center, castled };
}

function parseUciMove(uci: string | null): { from: string; to: string } | null {
  if (!uci || uci.length < 4) return null;
  return { from: uci.slice(0, 2), to: uci.slice(2, 4) };
}

/** Lợi thế Trắng + điểm (góc nhìn Trắng) tại ply p (0 = đầu ván). */
function whiteScoreAtPly(
  moves: readonly AnalyzedMove[],
  ply: number,
): { winPct: number; score: EvalScore } {
  if (ply <= 0) return { winPct: 0.5, score: { cp: 0 } };
  const m = moves[ply - 1];
  if (!m) return { winPct: 0.5, score: { cp: 0 } };
  return {
    winPct: m.color === "w" ? m.playedWinPct : 1 - m.playedWinPct,
    score: m.color === "w" ? m.playedScore : flipScore(m.playedScore),
  };
}

function countBadMoves(moves: readonly AnalyzedMove[], color: Color): number {
  return moves.filter(
    (m) => m.color === color && (m.label === "mistake" || m.label === "blunder"),
  ).length;
}

/**
 * Lời nhận xét của huấn luyện viên, chỉ từ dữ liệu phân tích có sẵn.
 * ply = 0: nhận xét chung cả ván. ply > 0: giải thích nước đang xem.
 */
function coachText(result: GameAnalysis, move: AnalyzedMove | null): string {
  if (!move) {
    const parts = [
      `Trắng đạt ${result.whiteAccuracy.toFixed(1)}%, Đen đạt ${result.blackAccuracy.toFixed(1)}%.`,
    ];
    const whiteBad = countBadMoves(result.moves, "w");
    const blackBad = countBadMoves(result.moves, "b");
    if (whiteBad + blackBad > 0) {
      parts.push(`Trắng mắc ${whiteBad} nước sai, Đen mắc ${blackBad} nước sai.`);
    }
    const turning = result.turningPoints[0];
    if (turning) {
      parts.push(
        `Bước ngoặt lớn nhất là ${turning.ply}. ${turning.san} (${PRIMARY_LABEL_VI[turning.label]}).`,
      );
    }
    return parts.join(" ");
  }
  const lossPct = Math.round(move.loss * 100);
  const secondGap =
    move.secondWinPct === null
      ? null
      : Math.round((move.bestWinPct - move.secondWinPct) * 100);
  switch (move.label) {
    case "mistake":
    case "blunder":
      return (
        move.explanation ??
        `Nước này làm mất ${lossPct}% lợi thế. Nước tốt nhất là ${move.bestMoveSan ?? ""}.`
      );
    case "missed":
      return move.bestMoveSan
        ? `Đã bỏ lỡ nước ${move.bestMoveSan}.`
        : "Đã bỏ lỡ nước tốt nhất.";
    case "best":
      if (move.playedScore.mateIn === 0) return "Chiếu hết, nước tốt nhất của thế cờ.";
      if (secondGap !== null && secondGap >= 5) {
        return `Nước tốt nhất theo engine. Nước thứ hai kém ${secondGap}% lợi thế.`;
      }
      return "Nước tốt nhất theo engine.";
    case "brilliant":
      return "Nước Thiên tài, thí quân nhưng vẫn giữ được lợi thế.";
    case "great":
      if (secondGap !== null) {
        return `Nước Tuyệt vời, nước thứ hai kém ${secondGap}% lợi thế.`;
      }
      return "Nước Tuyệt vời, nước tốt nhất của thế cờ.";
    case "theory":
      return move.openingName
        ? `Nước nằm trong khai cuộc ${move.openingName}.`
        : "Nước nằm trong sách khai cuộc.";
    case "excellent":
      if (move.mateSlowerBy !== undefined && move.mateSlowerBy > 0) {
        return `Chiếu hết, chậm hơn nước tốt nhất ${move.mateSlowerBy} nước.`;
      }
      return move.bestMoveSan && move.bestMoveSan !== move.san
        ? `Nước Xuất sắc, gần như không mất lợi thế. Nước tốt nhất là ${move.bestMoveSan}.`
        : "Nước Xuất sắc, gần như không mất lợi thế.";
    case "good":
      return move.bestMoveSan && move.bestMoveSan !== move.san
        ? `Nước Tốt, mất ${lossPct}% lợi thế. Nước tốt nhất là ${move.bestMoveSan}.`
        : `Nước Tốt, mất ${lossPct}% lợi thế.`;
    case "inaccuracy":
      return `Nước Thiếu chính xác, mất ${lossPct}% lợi thế. Nước tốt nhất là ${move.bestMoveSan ?? ""}.`;
    case "forced":
      return move.playedScore.mateIn === 0
        ? "Nước Bắt buộc, nước hợp lệ duy nhất, chiếu hết đối thủ."
        : "Nước Bắt buộc, nước hợp lệ duy nhất.";
  }
}

interface RetryMove {
  from: string;
  to: string;
  promotion?: "q" | "r" | "b" | "n";
}

interface RetryState {
  ply: number;
  fenBefore: string;
  tried: RetryMove[];
  triedSan: string | null;
  triedEval: EngineEval | null;
  evaluating: boolean;
  message: string | null;
}

export interface AnalysisPlayer {
  name: string;
  rating?: number | null;
}

interface AnalysisViewProps {
  sans: string[];
  pgn?: string;
  heading: string;
  subheading?: string;
  autoStart?: boolean;
  onBack?: () => void;
  whitePlayer?: AnalysisPlayer | undefined;
  blackPlayer?: AnalysisPlayer | undefined;
  /** Gọi khi một lượt phân tích hoàn tất thành công (để trang gọi lưu tóm tắt). */
  onAnalysisDone?: (analysis: GameAnalysis) => void;
}

export function AnalysisView({
  sans,
  pgn,
  heading,
  subheading,
  autoStart = false,
  onBack,
  whitePlayer,
  blackPlayer,
  onAnalysisDone,
}: AnalysisViewProps): React.JSX.Element {
  const navigate = useNavigate();
  const total = sans.length;
  const [status, setStatus] = useState<"idle" | "running" | "done" | "error">("idle");
  const [progress, setProgress] = useState<AnalysisProgress>({ done: 0, total: 0 });
  const [result, setResult] = useState<GameAnalysis | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [ply, setPly] = useState(total);
  const [orientation, setOrientation] = useState<Color>("w");
  const [retry, setRetry] = useState<RetryState | null>(null);
  const [copied, setCopied] = useState(false);
  const [tab, setTab] = useState<"overview" | "moves">("overview");
  const [autoPlaying, setAutoPlaying] = useState(false);
  const cancelledRef = useRef(false);
  const autoStartedRef = useRef(false);

  // Header gọn CHỈ trong màn Phân tích: thu header 56px -> 40px và siết
  // padding để bàn cờ to lên ~700-760px ở 1440x900 (vòng 3). Gắn class
  // lên <body> khi AnalysisView mount (cả route /analysis lẫn
  // /games/:id khi mở phân tích), gỡ khi unmount — header toàn app
  // không đổi ở các màn khác.
  useEffect(() => {
    document.body.classList.add("analysis-compact");
    return () => {
      document.body.classList.remove("analysis-compact");
    };
  }, []);

  // Tự chạy: tiến 1 nước mỗi 1.2s, dừng ở cuối ván, dừng khi bấm tay
  // chuyển nước / vào chế độ Thử lại / đổi tab không liên quan (giữ
  // nguyên khi chuyển tab để người dùng vừa xem danh sách vừa chạy).
  useEffect(() => {
    if (!autoPlaying || retry !== null) return;
    if (ply >= total) {
      setAutoPlaying(false);
      return;
    }
    const timer = window.setTimeout(() => setPly((p) => Math.min(total, p + 1)), 1200);
    return () => window.clearTimeout(timer);
  }, [autoPlaying, ply, total, retry]);

  const shownMoves = useMemo(() => {
    try {
      return ChessGame.fromMoves(sans.slice(0, ply)).historyVerbose();
    } catch {
      return [];
    }
  }, [sans, ply]);
  const lastMove = useMemo(() => {
    const last = shownMoves[shownMoves.length - 1];
    return last !== undefined ? { from: last.from, to: last.to } : null;
  }, [shownMoves]);

  const retryGame = useMemo(() => {
    if (!retry) return null;
    try {
      const g = new ChessGame(retry.fenBefore);
      for (const m of retry.tried) {
        const moveArg: RetryMove = { from: m.from, to: m.to };
        if (m.promotion !== undefined) moveArg.promotion = m.promotion;
        g.move(moveArg);
      }
      return g;
    } catch {
      return null;
    }
  }, [retry]);

  // Bàn cờ hiển thị: khi thử lại thì hiện thế cờ thử, còn lại hiện ván
  // gốc tại ply đang xem.
  const boardGame = useMemo(() => {
    if (retry && retryGame) return retryGame;
    try {
      return ChessGame.fromMoves(sans.slice(0, ply));
    } catch {
      return new ChessGame();
    }
  }, [retry, retryGame, sans, ply]);
  const boardLastMove = useMemo(() => {
    if (retry && retryGame) {
      const verbose = retryGame.historyVerbose();
      const last = verbose[verbose.length - 1];
      return last ? { from: last.from, to: last.to } : null;
    }
    return lastMove;
  }, [retry, retryGame, lastMove]);

  const currentMove: AnalyzedMove | null =
    result && ply > 0 ? (result.moves[ply - 1] ?? null) : null;
  const retryMove: AnalyzedMove | null =
    result && retry ? (result.moves[retry.ply - 1] ?? null) : null;

  // Mũi tên nước tốt nhất (xanh lá) — CHỈ vẽ khi nước vừa đi chưa tối
  // ưu (Thiếu chính xác / Sai lầm / Bỏ lỡ / Sai lầm nghiêm trọng) hoặc
  // khi đang Thử lại (người chơi đang tìm nước khác). Nước đã là Tốt
  // nhất / Thiên tài / Tuyệt vời / Lý thuyết / Xuất sắc / Tốt / Bắt
  // buộc thì KHÔNG vẽ mũi tên đè lên nước vừa đi (vòng 3, đúng chuẩn
  // chess.com: mũi tên chỉ xuất hiện khi có nước tốt hơn để chỉ).
  // Nút "Giải thích" chỉ nhảy tới nước đáng giải thích; tới nơi, quy
  // tắc trên vẫn áp: nước sai thì có mũi tên, nước hay thì không.
  const bestArrow = useMemo(() => {
    const move = retry ? retryMove : currentMove;
    if (!move?.bestMoveUci) return [];
    if (!retry && !SUBOPTIMAL_LABELS.has(move.label)) return [];
    const parsed = parseUciMove(move.bestMoveUci);
    return parsed ? [parsed] : [];
  }, [retry, retryMove, currentMove]);
  const squareBadge = useMemo(() => {
    // Khi thử lại, bàn cờ hiện thế cờ thử (không còn nước gốc) nên
    // không gắn huy hiệu, gắn lên ô của nước thử sẽ gán nhầm nhãn.
    if (retry) return null;
    const move = currentMove;
    if (!move) return null;
    const verbose = boardGame.historyVerbose();
    const last = verbose[verbose.length - 1];
    if (!last) return null;
    return { square: last.to, label: move.label };
  }, [retry, currentMove, boardGame]);

  // Eval bar: khi thử lại và đã có điểm nước thử thì hiện điểm đó, còn
  // lại hiện điểm tại ply đang xem (hoặc tại vị trí trước nước thử).
  const evalBar = useMemo(() => {
    if (!result) return { winPct: 0.5, score: { cp: 0 } };
    if (retry) {
      if (retry.triedEval) {
        const mover = retryMove?.color ?? "w";
        const sideToMove: Color = mover === "w" ? "b" : "w";
        const scoreWhite =
          sideToMove === "w" ? retry.triedEval.best : flipScore(retry.triedEval.best);
        return { winPct: winPctFromScore(scoreWhite), score: scoreWhite };
      }
      return whiteScoreAtPly(result.moves, retry.ply - 1);
    }
    return whiteScoreAtPly(result.moves, ply);
  }, [result, retry, retryMove, ply]);

  const chartValues = useMemo(() => {
    if (!result) return [] as number[];
    const values: number[] = [0.5];
    for (const m of result.moves) {
      values.push(m.color === "w" ? m.playedWinPct : 1 - m.playedWinPct);
    }
    return values;
  }, [result]);

  const chartLabels = useMemo(() => {
    if (!result) return [] as (PrimaryLabel | null)[];
    return [null, ...result.moves.map((m) => m.label)];
  }, [result]);

  // Kỹ năng đếm từ thế cờ thật (chỉ khi đã phân tích xong).
  const skills = useMemo(
    () => (result ? computeSkills(sans, total) : null),
    [result, sans, total],
  );

  // Nước đáng giải thích tiếp theo sau nước đang xem (quay vòng về đầu
  // nếu hết ván, trừ nước đang xem; nếu chỉ có mỗi nước đang xem là
  // đáng giải thích thì ở lại đó). Không có nước nào đáng giải thích
  // thì null.
  function nextNotablePly(): number | null {
    if (!result) return null;
    for (let p = ply + 1; p <= total; p++) {
      const m = result.moves[p - 1];
      if (m && NOTABLE_LABELS.has(m.label)) return p;
    }
    for (let p = 1; p < ply; p++) {
      const m = result.moves[p - 1];
      if (m && NOTABLE_LABELS.has(m.label)) return p;
    }
    const current = result.moves[ply - 1];
    if (current && NOTABLE_LABELS.has(current.label)) return ply;
    return null;
  }
  const notablePly = result ? nextNotablePly() : null;

  const statCounts = useMemo(() => {
    if (!result) return null;
    const counts = new Map<PrimaryLabel, { w: number; b: number }>();
    for (const label of STAT_ORDER) counts.set(label, { w: 0, b: 0 });
    for (const m of result.moves) {
      const entry = counts.get(m.label);
      if (!entry) continue;
      if (m.color === "w") entry.w += 1;
      else entry.b += 1;
    }
    return counts;
  }, [result]);

  async function startAnalysis(): Promise<void> {
    if (status === "running") return;
    cancelledRef.current = false;
    setStatus("running");
    setErrorMsg(null);
    setProgress({ done: 0, total: total + 1 });
    try {
      const res = await analyzeGameMoves(sans, {
        onProgress: (p) => setProgress(p),
        isCancelled: () => cancelledRef.current,
      });
      setResult(res);
      setStatus("done");
      setPly(total);
      setTab("overview");
      onAnalysisDone?.(res);
    } catch (error) {
      if (error instanceof AnalysisCancelledError) {
        setStatus("idle");
      } else {
        setErrorMsg(error instanceof Error ? error.message : "Lỗi không rõ.");
        setStatus("error");
      }
    }
  }

  useEffect(() => {
    if (autoStart && !autoStartedRef.current) {
      autoStartedRef.current = true;
      void startAnalysis();
    }
    // Chỉ tự chạy một lần khi mở trang.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoStart]);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent): void {
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA")) return;
      if (retry) return;
      if (event.key === "ArrowLeft") {
        event.preventDefault();
        setPly((p) => Math.max(0, p - 1));
      } else if (event.key === "ArrowRight") {
        event.preventDefault();
        setPly((p) => Math.min(total, p + 1));
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [retry, total]);

  function startRetry(movePly: number): void {
    if (!result) return;
    const move = result.moves[movePly - 1];
    if (!move) return;
    setRetry({
      ply: movePly,
      fenBefore: move.fenBefore,
      tried: [],
      triedSan: null,
      triedEval: null,
      evaluating: false,
      message: null,
    });
  }

  function handleRetryMove(
    from: string,
    to: string,
    promotion?: "q" | "r" | "b" | "n",
  ): boolean {
    if (!retry || !retryGame) return false;
    const moveArg: RetryMove = { from, to };
    if (promotion !== undefined) moveArg.promotion = promotion;
    const probe = new ChessGame(retry.fenBefore);
    for (const m of retry.tried) {
      const arg: RetryMove = { from: m.from, to: m.to };
      if (m.promotion !== undefined) arg.promotion = m.promotion;
      probe.move(arg);
    }
    const moved = probe.move(moveArg);
    if (!moved) return false;
    const next: RetryState = {
      ...retry,
      tried: [...retry.tried, moveArg],
      triedSan: moved.san,
      triedEval: null,
      evaluating: true,
      message: null,
    };
    setRetry(next);
    void (async () => {
      try {
        const fenAfter = probe.fen();
        const evaluated = await evaluateSinglePosition(fenAfter);
        // Điểm nước thử theo góc nhìn người thử: đổi dấu điểm của bên
        // đến lượt sau nước thử.
        const triedWinPct = winPctFromScore(flipScore(evaluated.best));
        const original = result?.moves[retry.ply - 1];
        let message: string;
        if (original && moved.san && evaluated.bestmove) {
          const triedUci = `${from}${to}${promotion ?? ""}`;
          if (triedUci === original.bestMoveUci) {
            message = `Đây là nước tốt nhất theo engine (${moved.san}).`;
          } else if (triedWinPct > original.playedWinPct) {
            message =
              `${moved.san} tốt hơn nước đã đi ` +
              `(win% từ ${Math.round(original.playedWinPct * 100)} lên ${Math.round(triedWinPct * 100)}), ` +
              `nhưng vẫn kém nước tốt nhất ${original.bestMoveSan ?? ""}.`;
          } else {
            message =
              `${moved.san} không tốt hơn nước đã đi. ` +
              `Nước tốt nhất là ${original.bestMoveSan ?? ""}.`;
          }
        } else {
          message = `Nước thử ${moved.san}: ${formatEvalScore(flipScore(evaluated.best))}.`;
        }
        setRetry((prev) =>
          prev && prev.ply === retry.ply
            ? { ...prev, triedEval: evaluated, evaluating: false, message }
            : prev,
        );
      } catch {
        setRetry((prev) =>
          prev && prev.ply === retry.ply
            ? { ...prev, evaluating: false, message: "Không đánh giá được nước thử, thử lại sau." }
            : prev,
        );
      }
    })();
    return true;
  }

  async function copyPgn(): Promise<void> {
    let text = pgn ?? "";
    if (!text) {
      try {
        text = ChessGame.fromMoves(sans).pgn();
      } catch {
        text = "";
      }
    }
    if (!text) return;
    let done = false;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        done = true;
      }
    } catch {
      // Clipboard bị từ chối: dùng cách cũ.
    }
    if (!done) {
      try {
        const ta = document.createElement("textarea");
        ta.value = text;
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.select();
        done = document.execCommand("copy");
        document.body.removeChild(ta);
      } catch {
        done = false;
      }
    }
    setCopied(done);
    if (done) window.setTimeout(() => setCopied(false), 2000);
  }

  const canRetryCurrent =
    result !== null &&
    retry === null &&
    currentMove !== null &&
    (currentMove.label === "mistake" ||
      currentMove.label === "blunder" ||
      currentMove.label === "missed");

  // Thanh kỳ thủ phía xa theo orientation: lật bàn thì đổi chỗ.
  const topPlayer: { player?: AnalysisPlayer | undefined; fallback: string; color: Color } =
    orientation === "w"
      ? { player: blackPlayer, fallback: "Đen", color: "b" }
      : { player: whitePlayer, fallback: "Trắng", color: "w" };
  const bottomPlayer: { player?: AnalysisPlayer | undefined; fallback: string; color: Color } =
    orientation === "w"
      ? { player: whitePlayer, fallback: "Trắng", color: "w" }
      : { player: blackPlayer, fallback: "Đen", color: "b" };

  const displayedPly = retry ? retry.ply - 1 : ply;

  return (
    <div className="analysis-view">
      <div className="play-layout analysis-layout">
        <section className="play-board-col" aria-label="Bàn cờ phân tích">
          <PlayerBar
            player={topPlayer.player}
            fallbackName={topPlayer.fallback}
            color={topPlayer.color}
          />
          <div className="analysis-board-row">
            {result ? (
              <EvalBar
                winPctWhite={evalBar.winPct}
                scoreText={formatEvalScore(evalBar.score)}
              />
            ) : null}
            <Chessboard
              game={boardGame}
              orientation={orientation}
              interactive={retry !== null && retry.tried.length === 0}
              lastMove={boardLastMove}
              onMove={retry !== null ? handleRetryMove : () => false}
              externalArrows={result ? bestArrow : []}
              squareBadge={result ? squareBadge : null}
              lastMoveHighlight="green"
            />
          </div>
          <PlayerBar
            player={bottomPlayer.player}
            fallbackName={bottomPlayer.fallback}
            color={bottomPlayer.color}
          />
        </section>
        <aside
          className={`play-side analysis-side${retry !== null ? " is-retry" : ""}`}
          aria-label="Kết quả phân tích"
        >
          <div className="analysis-head">
            <div className="analysis-head-row">
              <h2>{heading}</h2>
              {onBack ? (
                <button type="button" className="btn btn-secondary btn-small" onClick={onBack}>
                  Quay lại xem ván
                </button>
              ) : null}
            </div>
            {subheading ? <p className="analysis-sub">{subheading}</p> : null}
          </div>
          {retry ? (
            <div className="retry-box" role="status">
              <p className="retry-title">
                Đang thử lại từ nước {retry.ply} ({retryMove?.san ?? ""}).
                Đi một nước khác trên bàn cờ.
              </p>
              {retry.triedSan ? (
                <p className="retry-tried">
                  Nước thử: {retry.triedSan}
                  {retry.evaluating ? " (đang chấm...)" : ""}
                </p>
              ) : null}
              {retry.message ? <p className="retry-message">{retry.message}</p> : null}
              <div className="retry-actions">
                {retry.tried.length > 0 ? (
                  <button
                    type="button"
                    className="btn btn-secondary btn-small"
                    onClick={() =>
                      setRetry((prev) =>
                        prev
                          ? { ...prev, tried: [], triedSan: null, triedEval: null, message: null }
                          : prev,
                      )
                    }
                  >
                    Đi nước khác
                  </button>
                ) : null}
                <button
                  type="button"
                  className="btn btn-secondary btn-small"
                  onClick={() => setRetry(null)}
                >
                  Quay lại ván gốc
                </button>
              </div>
            </div>
          ) : null}
          {status === "idle" ? (
            <div className="analysis-intro">
              <p>
                Phân tích chạy Stockfish 19 Lite ngay trên trình duyệt của bạn
                (depth 16, MultiPV 2). Ván càng dài càng mất nhiều thời gian;
                kết quả từng nước được lưu lại nên có thể hủy và tiếp tục sau.
              </p>
              <button type="button" className="btn btn-primary btn-block" onClick={() => void startAnalysis()}>
                Phân tích ván đấu
              </button>
              {progress.done > 0 ? (
                <p className="analysis-progress-note">
                  Đã có {progress.done}/{progress.total} vị trí từ lần trước. Bấm để tiếp tục.
                </p>
              ) : null}
            </div>
          ) : null}
          {status === "running" ? (
            <div className="analysis-progress" role="status">
              <p>
                Đang phân tích {progress.done}/{progress.total} vị trí...
              </p>
              <progress value={progress.done} max={Math.max(1, progress.total)} />
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => {
                  cancelledRef.current = true;
                }}
              >
                Hủy
              </button>
              <p className="analysis-progress-note">
                Có thể hủy rồi bấm tiếp tục sau. Các vị trí đã xong được giữ lại.
              </p>
            </div>
          ) : null}
          {status === "error" ? (
            <div className="analysis-error" role="alert">
              <p>Không phân tích được: {errorMsg}</p>
              <button type="button" className="btn btn-primary" onClick={() => void startAnalysis()}>
                Thử lại
              </button>
            </div>
          ) : null}
          {result ? (
            <>
              <div className="coach-box">
                <CoachAvatar size={48} />
                <div className="coach-bubble">
                  <p className="coach-title">
                    {currentMove ? (
                      <>
                        <LabelBadge label={currentMove.label} size={20} />
                        <PieceIcon
                          type={pieceTypeFromSan(currentMove.san)}
                          color={currentMove.color}
                          className="move-piece-icon"
                        />
                        <span>{coachTitlePhrase(currentMove)}</span>
                        <span
                          className="coach-eval-chip"
                          title="Điểm sau nước này (góc nhìn Trắng)"
                        >
                          {formatEvalScore(evalBar.score)}
                        </span>
                      </>
                    ) : (
                      "Tổng quan ván đấu"
                    )}
                  </p>
                  <p className="coach-text">{coachText(result, currentMove)}</p>
                  {canRetryCurrent && currentMove ? (
                    <button
                      type="button"
                      className="btn btn-primary btn-small"
                      onClick={() => startRetry(currentMove.ply)}
                    >
                      Thử lại nước này ({currentMove.san})
                    </button>
                  ) : null}
                </div>
              </div>
              <div className="coach-actions" role="group" aria-label="Giải thích nước đi">
                <button
                  type="button"
                  className="btn btn-secondary coach-explain-btn"
                  disabled={notablePly === null || retry !== null}
                  onClick={() => {
                    if (notablePly === null) return;
                    setRetry(null);
                    setPly(notablePly);
                  }}
                >
                  <Icon name="lightbulb" />
                  Giải thích
                </button>
                <button
                  type="button"
                  className="btn btn-primary coach-next-btn"
                  disabled={ply === total || retry !== null}
                  onClick={() => setPly((p) => Math.min(total, p + 1))}
                >
                  Tiếp theo
                  <Icon name="arrow-right" />
                </button>
              </div>
              <div className="analysis-tabs" role="tablist" aria-label="Chế độ xem phân tích">
                <button
                  type="button"
                  role="tab"
                  aria-selected={tab === "overview"}
                  className="tab-btn"
                  onClick={() => setTab("overview")}
                >
                  Tổng quan
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={tab === "moves"}
                  className="tab-btn"
                  onClick={() => setTab("moves")}
                >
                  Nước đi
                </button>
              </div>
              <div className="analysis-tab-panel" role="tabpanel">
                {tab === "overview" ? (
                  <>
                    <div className="analysis-chart-block">
                      <WinChanceChart
                        values={chartValues}
                        currentPly={displayedPly}
                        labels={chartLabels}
                        sans={result.moves.map((m) => m.san)}
                        onSelect={(p) => {
                          setRetry(null);
                          setPly(p);
                        }}
                      />
                    </div>
                    <div className="analysis-accuracy" aria-label="Độ chính xác">
                      <div className="accuracy-cell accuracy-white">
                        <span className="accuracy-label">
                          {whitePlayer?.name ?? "Trắng"}
                        </span>
                        <span className="accuracy-value">{result.whiteAccuracy.toFixed(1)}%</span>
                      </div>
                      <div className="accuracy-cell accuracy-black">
                        <span className="accuracy-label">
                          {blackPlayer?.name ?? "Đen"}
                        </span>
                        <span className="accuracy-value">{result.blackAccuracy.toFixed(1)}%</span>
                      </div>
                    </div>
                    {result.openingName ? (
                      <p className="analysis-opening">Khai cuộc: {result.openingName}</p>
                    ) : null}
                    {statCounts ? (
                      <div className="analysis-stats" aria-label="Đếm từng loại nước">
                        {STAT_ORDER.map((label) => {
                          const entry = statCounts.get(label) ?? { w: 0, b: 0 };
                          const zero = entry.w + entry.b === 0;
                          return (
                            <div
                              key={label}
                              className={`stat-row${zero ? " stat-zero" : ""}`}
                            >
                              <span className="stat-count">{entry.w}</span>
                              <span className="stat-label">
                                <LabelBadge label={label} size={20} />
                                {PRIMARY_LABEL_VI[label]}
                              </span>
                              <span className="stat-count">{entry.b}</span>
                            </div>
                          );
                        })}
                      </div>
                    ) : null}
                    <h3 className="analysis-section-title">Các bước ngoặt</h3>
                    {result.turningPoints.length === 0 ? (
                      <p className="analysis-sub">Không có nước nào làm mất quá 10% lợi thế.</p>
                    ) : (
                      <ol className="turning-list">
                        {result.turningPoints.map((m) => (
                          <li key={m.ply}>
                            <button
                              type="button"
                              className="turning-item"
                              onClick={() => {
                                setRetry(null);
                                setPly(m.ply);
                              }}
                            >
                              <span className="turning-move">
                                {m.ply}. {m.san} · {PRIMARY_LABEL_VI[m.label]}
                              </span>
                              {m.explanation ? (
                                <span className="turning-expl">{m.explanation}</span>
                              ) : null}
                            </button>
                          </li>
                        ))}
                      </ol>
                    )}
                    {skills ? (
                      <>
                        <h3 className="analysis-section-title">Kỹ năng</h3>
                        <p className="analysis-sub">
                          Đếm từ thế cờ thật ở nước {skills.refPly}
                          {skills.refPly < total ? ` (ván dài ${total} nước)` : ""}: quân
                          nhẹ đã phát triển, đã nhập thành, ô trung tâm có quân mình.
                        </p>
                        <div className="analysis-stats" aria-label="Kỹ năng từng bên">
                          <div className="skill-row">
                            <span className="skill-value">{skills.developed.w}/4</span>
                            <span className="skill-label">Phát triển quân</span>
                            <span className="skill-value">{skills.developed.b}/4</span>
                          </div>
                          <div className="skill-row">
                            <span className="skill-value">
                              {skills.castled.w ? "Đã nhập thành" : "Chưa nhập thành"}
                            </span>
                            <span className="skill-label">Nhập thành</span>
                            <span className="skill-value">
                              {skills.castled.b ? "Đã nhập thành" : "Chưa nhập thành"}
                            </span>
                          </div>
                          <div className="skill-row">
                            <span className="skill-value">{skills.center.w}/4</span>
                            <span className="skill-label">Kiểm soát trung tâm</span>
                            <span className="skill-value">{skills.center.b}/4</span>
                          </div>
                        </div>
                      </>
                    ) : null}
                    <p className="analysis-engine">
                      Engine: {result.engineVersion} · Depth {result.depth} · Cấu hình
                      chấm điểm v{result.analysisConfigVersion}
                    </p>
                  </>
                ) : (
                  <div className="analysis-moves">
                    <AnalysisMoveList
                      moves={result.moves}
                      currentPly={displayedPly}
                      onSelect={(p) => {
                        setRetry(null);
                        setPly(p);
                      }}
                    />
                    <div className="analysis-chart-block">
                      <WinChanceChart
                        values={chartValues}
                        currentPly={displayedPly}
                        labels={chartLabels}
                        sans={result.moves.map((m) => m.san)}
                        onSelect={(p) => {
                          setRetry(null);
                          setPly(p);
                        }}
                      />
                    </div>
                  </div>
                )}
              </div>
              <div className="analysis-panel-nav" role="group" aria-label="Duyệt nước đi">
                <button
                  type="button"
                  className="btn btn-secondary analysis-nav-btn analysis-nav-edge"
                  disabled={ply === 0 || retry !== null}
                  onClick={() => {
                    setAutoPlaying(false);
                    setPly(0);
                  }}
                  aria-label="Về đầu ván"
                  title="Về đầu ván"
                >
                  <Icon name="chevrons-left" className="icon-sm" />
                </button>
                <button
                  type="button"
                  className="btn btn-secondary analysis-nav-btn"
                  disabled={ply === 0 || retry !== null}
                  onClick={() => {
                    setAutoPlaying(false);
                    setPly((p) => Math.max(0, p - 1));
                  }}
                  aria-label="Về nước trước"
                  title="Về nước trước"
                >
                  <Icon name="chevron-left" className="icon-sm" />
                </button>
                <button
                  type="button"
                  className="btn btn-secondary analysis-nav-btn analysis-nav-play"
                  disabled={retry !== null}
                  onClick={() => {
                    if (autoPlaying) {
                      setAutoPlaying(false);
                    } else {
                      // Ở cuối ván thì quay về đầu rồi chạy tiếp (kiểu
                      // chess.com); không disable nút ở cuối ván.
                      if (ply === total) setPly(0);
                      setAutoPlaying(true);
                    }
                  }}
                  aria-label={autoPlaying ? "Tạm dừng tự chạy" : "Tự chạy"}
                  title={autoPlaying ? "Tạm dừng tự chạy" : "Tự chạy"}
                >
                  <Icon name={autoPlaying ? "pause" : "play"} className="icon-sm" />
                </button>
                <button
                  type="button"
                  className="btn btn-secondary analysis-nav-btn"
                  disabled={ply === total || retry !== null}
                  onClick={() => {
                    setAutoPlaying(false);
                    setPly((p) => Math.min(total, p + 1));
                  }}
                  aria-label="Tới nước sau"
                  title="Tới nước sau"
                >
                  <Icon name="chevron-right" className="icon-sm" />
                </button>
                <button
                  type="button"
                  className="btn btn-secondary analysis-nav-btn analysis-nav-edge"
                  disabled={ply === total || retry !== null}
                  onClick={() => {
                    setAutoPlaying(false);
                    setPly(total);
                  }}
                  aria-label="Tới cuối ván"
                  title="Tới cuối ván"
                >
                  <Icon name="chevrons-right" className="icon-sm" />
                </button>
              </div>
              <p className="review-ply" aria-live="polite">
                Nước {displayedPly}/{total}
              </p>
              <div className="analysis-panel-foot">
                <button
                  type="button"
                  className="btn btn-primary btn-block"
                  onClick={() => setTab(tab === "overview" ? "moves" : "overview")}
                >
                  {tab === "overview" ? "Xem từng nước" : "Xem lại"}
                </button>
                <div className="analysis-actions">
                  <button type="button" className="btn btn-secondary btn-small" onClick={() => void copyPgn()}>
                    <Icon name="copy" />
                    {copied ? "Đã sao chép PGN" : "Sao chép PGN"}
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-small"
                    onClick={() => void startAnalysis()}
                  >
                    Phân tích lại
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-small"
                    onClick={() => void navigate("/analysis")}
                  >
                    Nhập PGN
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-small"
                    onClick={() => setOrientation((o) => (o === "w" ? "b" : "w"))}
                  >
                    <Icon name="repeat" className="icon-sm" />
                    Lật bàn
                  </button>
                </div>
                <p className="analysis-disclaimer">
                  Điểm chính xác là ước tính, không phải điểm chính thức của chess.com.
                </p>
              </div>
            </>
          ) : (
            <div className="analysis-moves">
              <div className="moves-title review-moves-title">Nước đi</div>
              <MoveList moves={shownMoves} />
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}

function PlayerBar({
  player,
  fallbackName,
  color,
}: {
  player?: AnalysisPlayer | undefined;
  fallbackName: string;
  color: Color;
}): React.JSX.Element {
  return (
    <div className="analysis-player-bar">
      <span className={`color-dot ${color === "w" ? "white" : "black"}`} aria-hidden="true" />
      <span className="analysis-player-name">{player?.name ?? fallbackName}</span>
      {player?.rating != null ? (
        <span className="analysis-player-rating">{Math.round(player.rating)}</span>
      ) : null}
    </div>
  );
}

function AnalysisMoveList({
  moves,
  currentPly,
  onSelect,
}: {
  moves: readonly AnalyzedMove[];
  currentPly: number;
  onSelect: (ply: number) => void;
}): React.JSX.Element {
  const rows: { num: number; white: AnalyzedMove | undefined; black: AnalyzedMove | undefined }[] = [];
  for (let i = 0; i < moves.length; i += 2) {
    rows.push({
      num: i / 2 + 1,
      white: moves[i],
      black: moves[i + 1],
    });
  }
  function cell(move: AnalyzedMove | undefined): React.JSX.Element {
    if (!move) return <td />;
    return (
      <td>
        <button
          type="button"
          className={`analysis-move-cell${move.ply === currentPly ? " current" : ""}`}
          onClick={() => onSelect(move.ply)}
          title={
            move.bestMoveSan
              ? `Nước tốt nhất: ${move.bestMoveSan}`
              : undefined
          }
        >
          <LabelBadge label={move.label} size={16} />
          <span className="analysis-move-san">
            <PieceIcon type={pieceTypeFromSan(move.san)} color={move.color} className="move-piece-icon" />
            {move.san}
          </span>
        </button>
      </td>
    );
  }
  return (
    <div className="move-list analysis-move-list" aria-label="Danh sách nước đi đã phân tích">
      <table>
        <tbody>
          {rows.map((row) => (
            <tr key={row.num}>
              <td className="move-num">{row.num}.</td>
              {cell(row.white)}
              {cell(row.black)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
