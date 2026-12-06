import { Chess } from "chess.js";
import { ANALYSIS_CONFIG_VERSION } from "./analysisConfig.js";
import {
  classifyLoss,
  determinePrimaryLabel,
  gameAccuracy,
  isBrilliantMove,
  isGreatMove,
  isMissedMove,
  moveAccuracy,
  moveLoss,
  winPctFromScore,
} from "./analysis.js";
import { ChessGame } from "./chess.js";
import type { MoveInput } from "./chess.js";
import { PIECE_VALUES } from "./constants.js";
import type { Color, EvalScore, PrimaryLabel } from "./types.js";

/**
 * Lớp pipeline mỏng: nhận điểm engine thô (đã chạy ở trình duyệt) và trả
 * về nhãn + độ chính xác từng nước, dùng đúng các hàm thuần túy trong
 * analysis.ts. Không chạy engine, không fetch, không đọc localStorage.
 *
 * Quy ước điểm: mọi điểm trong AnalyzedMove đều ở góc nhìn người vừa đi.
 * Điểm engine UCI vốn tính theo bên đến lượt, nên điểm của vị trí SAU
 * nước đi được đổi dấu về người vừa đi trước khi so sánh.
 */

/** Điểm engine tại một vị trí, theo bên đến lượt tại vị trí đó. */
export interface PositionEval {
  fen: string;
  /** Nước tốt nhất dạng UCI (ví dụ "e2e4"), null khi thế đã kết thúc. */
  bestmove: string | null;
  /** Điểm nước tốt nhất (multipv 1), theo bên đến lượt. */
  best: EvalScore;
  /** Điểm nước tốt thứ hai (multipv 2), theo bên đến lượt. */
  second?: EvalScore | undefined;
  /** Biến chính dạng UCI, nước đầu là bestmove. */
  pv: string[];
}

export interface AnalyzedMove {
  /** Số thứ tự nước đi, bắt đầu từ 1. */
  ply: number;
  color: Color;
  san: string;
  uci: string;
  fenBefore: string;
  fenAfter: string;
  bestMoveSan: string | null;
  bestMoveUci: string | null;
  /** Điểm nước tốt nhất, góc nhìn người vừa đi. */
  bestScore: EvalScore;
  /** Điểm nước đã đi, góc nhìn người vừa đi. */
  playedScore: EvalScore;
  bestWinPct: number;
  playedWinPct: number;
  /** Win% của người vừa đi trước khi đi nước này (0.5 ở nước đầu). */
  winPctBefore: number;
  secondWinPct: number | null;
  loss: number;
  accuracy: number;
  label: PrimaryLabel;
  /** Chậm hơn nước tốt nhất mấy nước chiếu hết; chỉ khi cả hai đều mate. */
  mateSlowerBy?: number | undefined;
  isTheory: boolean;
  /** Tên khai cuộc nếu vị trí sau nước này có trong sách khai cuộc. */
  openingName: string | null;
  /** Giải thích ngắn, chỉ có cho Sai lầm / Sai lầm nghiêm trọng. */
  explanation: string | null;
}

export interface GameAnalysis {
  moves: AnalyzedMove[];
  whiteAccuracy: number;
  blackAccuracy: number;
  counts: Record<PrimaryLabel, number>;
  /** Tên khai cuộc sâu nhất đạt được (ply <= 20), null nếu không có. */
  openingName: string | null;
  /** Các bước ngoặt: nước có loss lớn nhất, tối đa 5. */
  turningPoints: AnalyzedMove[];
  engineVersion: string;
  depth: number;
  analysisConfigVersion: number;
}

export interface ClassifyGameInput {
  sans: readonly string[];
  fensBefore: readonly string[];
  fensAfter: readonly string[];
  legalMoveCounts: readonly number[];
  /** Điểm engine tại vị trí TRƯỚC mỗi nước (P0..PN-1). */
  evalsBefore: readonly PositionEval[];
  /**
   * Điểm engine tại vị trí SAU mỗi nước (P1..PN). Phần tử null khi vị
   * trí sau đã chiếu hết hoặc hòa — khi đó dùng terminalAfter thay vì
   * điểm engine.
   */
  evalsAfter: readonly (PositionEval | null)[];
  terminalAfter: readonly ("checkmate" | "draw" | null)[];
  /** Tên khai cuộc tại vị trí sau mỗi nước, null nếu không có. */
  theory: readonly (string | null)[];
  engineVersion: string;
  depth: number;
}

/**
 * Khóa tra cứu khai cuộc: 3 trường đầu của FEN (bàn cờ + lượt đi +
 * quyền nhập thành) và trường en passant chuẩn hóa thành "-".
 * chess.js ghi ô en passant sau mọi nước tốt tiến 2 ô kể cả khi không
 * có nước bắt hợp lệ, khác quy ước của bộ dữ liệu lichess nên phải bỏ
 * trường này thì khóa mới khớp.
 */
export function epdKey(fen: string): string {
  const parts = fen.split(" ");
  return `${parts[0] ?? ""} ${parts[1] ?? ""} ${parts[2] ?? ""} -`;
}

/** Đổi điểm EvalScore (mover) thành chuỗi hiển thị: "+1.2", "-0.8", "M3", "#". */
export function formatEvalScore(score: EvalScore): string {
  if (score.mateIn !== undefined) {
    if (score.mateIn === 0) return "#";
    return score.mateIn > 0 ? `M${score.mateIn}` : `-M${-score.mateIn}`;
  }
  const cp = score.cp ?? 0;
  const value = cp / 100;
  const sign = value > 0 ? "+" : value < 0 ? "-" : "";
  return `${sign}${Math.abs(value).toFixed(1)}`;
}

/** Đổi dấu điểm UCI (theo bên đến lượt) về bên còn lại. */
export function flipScore(score: EvalScore): EvalScore {
  if (score.mateIn !== undefined) return { mateIn: -score.mateIn };
  if (score.cp !== undefined) return { cp: -score.cp };
  throw new Error("EvalScore phải có cp hoặc mateIn");
}

function parseUci(uci: string): {
  from: string;
  to: string;
  promotion?: "q" | "r" | "b" | "n" | undefined;
} | null {
  if (uci.length < 4) return null;
  const from = uci.slice(0, 2);
  const to = uci.slice(2, 4);
  const promo = uci[4];
  if (promo === "q" || promo === "r" || promo === "b" || promo === "n") {
    return { from, to, promotion: promo };
  }
  return { from, to };
}

/**
 * Đổi nước UCI đã parse thành MoveInput: chỉ gán promotion khi có, vì
 * exactOptionalPropertyTypes cấm gán undefined tường minh.
 */
function toMoveInput(parsed: {
  from: string;
  to: string;
  promotion?: "q" | "r" | "b" | "n" | undefined;
}): MoveInput {
  const input: MoveInput = { from: parsed.from, to: parsed.to };
  if (parsed.promotion !== undefined) input.promotion = parsed.promotion;
  return input;
}

/**
 * Các quân của `byColor` đang tấn công ô `square` tại vị trí `fen`.
 * Tính bằng cách lật lượt đi rồi liệt kê nước hợp pháp tới ô đó; quân
 * bị ghim không tính (bảo thủ: có thể bỏ sót thí quân, không bịa thêm).
 */
export function attackersOf(
  fen: string,
  square: string,
  byColor: Color,
): { type: string; from: string }[] {
  const parts = fen.split(" ");
  parts[1] = byColor;
  try {
    const chess = new Chess(parts.join(" "));
    return chess
      .moves({ verbose: true })
      .filter((m) => m.to === square)
      .map((m) => ({ type: m.piece, from: m.from }));
  } catch {
    return [];
  }
}

function pieceValue(type: string | undefined): number {
  if (!type) return 0;
  return PIECE_VALUES[type] ?? 0;
}

/** Các ô tốt đối thủ đang tấn công (chỉ tính tốt, dùng cho isDoomedPiece). */
function isSquareAttackedByPawn(fen: string, square: string, byColor: Color): boolean {
  const fileIndex = "abcdefgh".indexOf(square[0] ?? "");
  const rank = Number(square[1] ?? "0");
  if (fileIndex < 0 || rank < 1 || rank > 8) return false;
  // Tốt trắng tấn công từ hàng dưới lên, tốt đen từ hàng trên xuống.
  const pawnRank = byColor === "w" ? rank - 1 : rank + 1;
  if (pawnRank < 1 || pawnRank > 8) return false;
  try {
    const game = new ChessGame(fen);
    for (const fileOffset of [-1, 1]) {
      const f = fileIndex + fileOffset;
      if (f < 0 || f > 7) continue;
      const row = game.board()[8 - pawnRank];
      const piece = row?.[f];
      if (piece && piece.type === "p" && piece.color === byColor) return true;
    }
    return false;
  } catch {
    return false;
  }
}

export interface SacrificeInfo {
  sacrificePoints: number;
  isRecapture: boolean;
  isEqualExchange: boolean;
  isDoomedPiece: boolean;
}

interface PlayedMoveInfo {
  from: string;
  to: string;
  piece: string;
  captured?: string | undefined;
  promotion?: string | undefined;
}

/**
 * Ước lượng thí quân cho nhãn Thiên tài, theo đúng ARCHITECTURE mục A.5:
 * chỉ tính quân vừa đi (không tính tốt), giá trị = giá trị quân vừa đi
 * trừ giá trị quân vừa ăn, và chỉ khi quân đó bị bắt lại bởi quân rẻ
 * hơn — thấy trong biến chính của vị trí sau nước đi, hoặc bằng đánh
 * giá tấn công tĩnh. Bảo thủ: không đủ bằng chứng thì 0 điểm, Thiên
 * tài hiếm xuất hiện cũng được, tuyệt đối không fake nhãn.
 */
export function computeSacrifice(
  fenBefore: string,
  fenAfter: string,
  move: PlayedMoveInfo,
  pvAfter: readonly string[],
  prevMove: PlayedMoveInfo | null,
): SacrificeInfo {
  const opponent: Color = fenBefore.split(" ")[1] === "b" ? "w" : "b";
  const movedValue = pieceValue(move.piece);
  const capturedValue = pieceValue(move.captured);
  const isRecapture =
    prevMove !== null &&
    prevMove.captured !== undefined &&
    prevMove.to === move.to;

  let recapturedByCheaper = false;
  let recapturedAtAll = false;
  // (a) Biến chính của vị trí sau nước đi: nước đầu của đối thủ có bắt
  // lại quân vừa đi không.
  const firstReply = pvAfter[0];
  if (firstReply) {
    const parsed = parseUci(firstReply);
    if (parsed) {
      try {
        const probe = new ChessGame(fenAfter);
        const reply = probe.move(toMoveInput(parsed));
        if (reply && reply.to === move.to && reply.captured === move.piece) {
          recapturedAtAll = true;
          if (pieceValue(reply.piece) < movedValue) recapturedByCheaper = true;
        }
      } catch {
        // PV không chơi lại được thì bỏ qua bằng chứng này.
      }
    }
  }
  // (b) Đánh giá tấn công tĩnh: ô đích có bị quân rẻ hơn tấn công không.
  if (move.piece !== "p") {
    const attackers = attackersOf(fenAfter, move.to, opponent);
    if (attackers.length > 0) {
      recapturedAtAll = true;
      const cheapest = Math.min(...attackers.map((a) => pieceValue(a.type)));
      if (cheapest < movedValue) recapturedByCheaper = true;
    }
  }
  const sacrificePoints =
    move.piece === "p" || !recapturedByCheaper ? 0 : movedValue - capturedValue;
  const isEqualExchange =
    capturedValue > 0 && capturedValue === movedValue && recapturedAtAll;
  // Quân vốn đã không cứu được: trước nước đi đã bị tốt đối thủ tấn
  // công (tốt là quân rẻ nhất nên gần như chắc mất nếu đứng yên).
  // Chỉ dùng tốt làm bằng chứng để tránh loại nhầm nước hay.
  const isDoomedPiece =
    move.piece !== "p" && isSquareAttackedByPawn(fenBefore, move.from, opponent);

  return { sacrificePoints, isRecapture, isEqualExchange, isDoomedPiece };
}

function uciOf(move: { from: string; to: string; promotion?: string | undefined }): string {
  return `${move.from}${move.to}${move.promotion ?? ""}`;
}

export function classifyGameMoves(input: ClassifyGameInput): GameAnalysis {
  const n = input.sans.length;
  if (
    input.fensBefore.length !== n ||
    input.fensAfter.length !== n ||
    input.legalMoveCounts.length !== n ||
    input.evalsBefore.length !== n ||
    input.evalsAfter.length !== n ||
    input.terminalAfter.length !== n ||
    input.theory.length !== n
  ) {
    throw new Error("classifyGameMoves: các mảng đầu vào phải cùng độ dài");
  }

  const moves: AnalyzedMove[] = [];
  let prev: AnalyzedMove | null = null;
  let prevVerbose: PlayedMoveInfo | null = null;

  for (let i = 0; i < n; i += 1) {
    const san = input.sans[i] ?? "";
    const fenBefore = input.fensBefore[i] ?? "";
    const fenAfter = input.fensAfter[i] ?? "";
    const evalBefore = input.evalsBefore[i];
    const evalAfter = input.evalsAfter[i];
    const terminal = input.terminalAfter[i];
    if (!evalBefore) throw new Error(`Thiếu điểm engine tại vị trí trước nước ${i + 1}`);
    const color: Color = fenBefore.split(" ")[1] === "b" ? "b" : "w";

    // Nước đã đi (verbose) để tính thí quân / ăn lại.
    let verbose: PlayedMoveInfo | null = null;
    try {
      const probe = new ChessGame(fenBefore);
      const played = probe.moveSan(san);
      if (played) {
        verbose = {
          from: played.from,
          to: played.to,
          piece: played.piece,
          captured: played.captured,
          promotion: played.promotion,
        };
      }
    } catch {
      verbose = null;
    }
    const uci = verbose ? uciOf(verbose) : "";

    // Nước tốt nhất (SAN + có phải nước bắt lại hiển nhiên không).
    let bestMoveSan: string | null = null;
    let bestIsCapture = false;
    if (evalBefore.bestmove) {
      const parsed = parseUci(evalBefore.bestmove);
      if (parsed) {
        try {
          const probe = new ChessGame(fenBefore);
          const best = probe.move(toMoveInput(parsed));
          if (best) {
            bestMoveSan = best.san;
            bestIsCapture = best.captured !== undefined;
          }
        } catch {
          bestMoveSan = null;
        }
      }
    }
    const isBest =
      evalBefore.bestmove !== null && uci !== "" && uci === evalBefore.bestmove;

    // Điểm nước tốt nhất: engine tại P(i-1) đã tính theo bên đến lượt
    // là người vừa đi nên không đổi dấu.
    const bestScore = evalBefore.best;
    const bestWinPct = winPctFromScore(bestScore);
    const secondWinPct =
      evalBefore.second !== undefined ? winPctFromScore(evalBefore.second) : null;

    // Điểm nước đã đi: đánh giá vị trí SAU nước đi, đổi dấu về người
    // vừa đi. Thế chiếu hết / hòa thì không cần engine.
    let playedScore: EvalScore;
    let playedWinPct: number;
    if (terminal === "checkmate") {
      playedScore = { mateIn: 0 };
      playedWinPct = 1;
    } else if (terminal === "draw") {
      playedScore = { cp: 0 };
      playedWinPct = 0.5;
    } else {
      if (!evalAfter) {
        throw new Error(`Thiếu điểm engine tại vị trí sau nước ${i + 1}`);
      }
      playedScore = flipScore(evalAfter.best);
      playedWinPct = winPctFromScore(playedScore);
    }

    const bestIsMate = bestScore.mateIn !== undefined && bestScore.mateIn > 0;
    const playedIsMate =
      playedScore.mateIn !== undefined && playedScore.mateIn >= 0;
    let mateSlowerBy: number | undefined;
    let loss: number;
    if (bestIsMate && playedIsMate) {
      // Cả hai đều mate cho cùng bên: loss = 0, nhãn Xuất sắc + ghi chú.
      loss = 0;
      mateSlowerBy =
        (playedScore.mateIn ?? 0) - (bestScore.mateIn ?? 0);
    } else {
      loss = moveLoss(bestWinPct, playedWinPct);
    }

    const winPctBefore = prev === null ? 0.5 : 1 - prev.playedWinPct;
    const accuracy = moveAccuracy(loss);

    // Thiên tài: thí quân tính từ vị trí + nước đi + biến chính sau nước.
    let isBrilliant = false;
    if (verbose) {
      const sac = computeSacrifice(
        fenBefore,
        fenAfter,
        verbose,
        evalAfter ? evalAfter.pv : [],
        prevVerbose,
      );
      const cpAfterMover =
        playedScore.mateIn !== undefined
          ? playedScore.mateIn >= 0
            ? 1000
            : -1000
          : (playedScore.cp ?? 0);
      isBrilliant = isBrilliantMove({
        sacrificePoints: sac.sacrificePoints,
        isRecapture: sac.isRecapture,
        isEqualExchange: sac.isEqualExchange,
        isDoomedPiece: sac.isDoomedPiece,
        loss,
        cpAfterMover,
        winPctBefore,
      });
    }

    // Tuyệt vời: chỉ nước tốt nhất, nước thứ hai kém xa / đổi thế cờ,
    // loại nước bắt lại hiển nhiên.
    const isObviousRecapture =
      prevVerbose !== null &&
      prevVerbose.captured !== undefined &&
      bestMoveSan !== null &&
      bestIsCapture &&
      evalBefore.bestmove !== null &&
      parseUci(evalBefore.bestmove)?.to === prevVerbose.to;
    const isGreat = isGreatMove({
      isBest,
      secondWinPctLoss:
        secondWinPct === null ? 0 : Math.max(0, bestWinPct - secondWinPct),
      isObviousRecapture,
      winPctBefore,
      winPctAfter: playedWinPct,
    });

    // Bỏ lỡ: đối thủ vừa sai và nước này không gỡ lại được phần lớn
    // thiệt hại, hoặc bỏ lỡ nước chiếu hết.
    let isMissed = false;
    if (prev !== null) {
      const prevLoss = prev.loss;
      const prevClassification = classifyLoss(prevLoss);
      const recoveredFraction =
        prevLoss > 0
          ? Math.min(
              1,
              Math.max(0, (playedWinPct - (1 - prev.bestWinPct)) / prevLoss),
            )
          : 0;
      isMissed = isMissedMove({
        prevOpponentClassification: prevClassification,
        prevOpponentLoss: prevLoss,
        recoveredFraction,
        bestIsMate,
        playedIsMate,
      });
    } else {
      isMissed = isMissedMove({
        prevOpponentClassification: null,
        prevOpponentLoss: 0,
        recoveredFraction: 0,
        bestIsMate,
        playedIsMate,
      });
    }

    const openingName = input.theory[i] ?? null;
    const labelInput: {
      legalMoveCount: number;
      isTheory: boolean;
      isBrilliant: boolean;
      isGreat: boolean;
      isBest: boolean;
      isMissed: boolean;
      loss: number;
      mateSlowerBy?: number;
      isCheckmate: boolean;
    } = {
      legalMoveCount: input.legalMoveCounts[i] ?? 0,
      isTheory: openingName !== null,
      isBrilliant,
      isGreat,
      isBest,
      isMissed,
      loss,
      // Dùng tín hiệu terminal của pipeline, không dùng SAN kết thúc
      // bằng "#": fixture mate chậm hơn cố ý đặt terminal=null để kiểm
      // nhánh mateSlowerBy nên dùng SAN sẽ phá test đó.
      isCheckmate: terminal === "checkmate",
    };
    if (mateSlowerBy !== undefined) labelInput.mateSlowerBy = mateSlowerBy;
    const label = determinePrimaryLabel(labelInput);

    // Giải thích ngắn chỉ cho Sai lầm / Sai lầm nghiêm trọng, chỉ dựa
    // trên dữ liệu engine: nước tốt nhất + lợi thế trước/sau.
    let explanation: string | null = null;
    if (label === "mistake" || label === "blunder") {
      if (bestMoveSan) {
        explanation =
          `Bỏ lỡ nước tốt nhất ${bestMoveSan}; ` +
          `lợi thế đổi từ ${formatEvalScore(bestScore)} thành ${formatEvalScore(playedScore)}.`;
      } else {
        explanation =
          `Nước đi làm mất lợi thế từ ${formatEvalScore(bestScore)} thành ${formatEvalScore(playedScore)}.`;
      }
    }

    const analyzed: AnalyzedMove = {
      ply: i + 1,
      color,
      san,
      uci,
      fenBefore,
      fenAfter,
      bestMoveSan,
      bestMoveUci: evalBefore.bestmove,
      bestScore,
      playedScore,
      bestWinPct,
      playedWinPct,
      winPctBefore,
      secondWinPct,
      loss,
      accuracy,
      label,
      isTheory: openingName !== null,
      openingName,
      explanation,
    };
    if (mateSlowerBy !== undefined) analyzed.mateSlowerBy = mateSlowerBy;
    moves.push(analyzed);
    prev = analyzed;
    prevVerbose = verbose;
  }

  const whiteAcc = moves.filter((m) => m.color === "w").map((m) => m.accuracy);
  const blackAcc = moves.filter((m) => m.color === "b").map((m) => m.accuracy);
  const counts = {} as Record<PrimaryLabel, number>;
  for (const m of moves) counts[m.label] = (counts[m.label] ?? 0) + 1;
  const turningPoints = [...moves]
    .filter((m) => m.loss >= 0.1)
    .sort((a, b) => b.loss - a.loss)
    .slice(0, 5);
  let openingName: string | null = null;
  for (const m of moves) {
    if (m.openingName) openingName = m.openingName;
    else break;
  }

  return {
    moves,
    whiteAccuracy: whiteAcc.length > 0 ? gameAccuracy(whiteAcc) : 0,
    blackAccuracy: blackAcc.length > 0 ? gameAccuracy(blackAcc) : 0,
    counts,
    openingName,
    turningPoints,
    engineVersion: input.engineVersion,
    depth: input.depth,
    analysisConfigVersion: ANALYSIS_CONFIG_VERSION,
  };
}
