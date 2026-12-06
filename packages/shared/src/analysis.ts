import { ANALYSIS_CONFIG } from "./analysisConfig.js";
import type { Classification, EvalScore, PrimaryLabel } from "./types.js";

/**
 * Mọi hàm ở đây đều thuần túy và chỉ đọc ngưỡng từ analysisConfig.ts.
 * winPct luôn ở dạng phân số 0-1, theo góc nhìn của bên đang xét.
 * Điểm engine UCI vốn tính theo bên đến lượt, nên trước khi gọi các hàm
 * này, phía gọi phải quy điểm về góc nhìn người vừa đi bằng cách đổi dấu
 * khi bên đến lượt sau nước đi là đối thủ.
 */

export function cpToWinPct(cp: number, _elo?: number): number {
  const k = ANALYSIS_CONFIG.winPct.k;
  return 1 / (1 + Math.exp(-k * cp));
}

/**
 * Nghịch đảo của cpToWinPct: đổi win% (phân số 0-1) về centipawn tương
 * đương, chỉ dùng để hiển thị/giải thích (ví dụ "lợi thế đổi từ +1.2
 * thành -0.8"). Không dùng để chấm điểm.
 */
export function winPctToCp(winPct: number): number {
  const k = ANALYSIS_CONFIG.winPct.k;
  const clamped = Math.min(0.999999, Math.max(0.000001, winPct));
  return Math.log(clamped / (1 - clamped)) / k;
}

export function winPctFromScore(score: EvalScore): number {
  if (score.mateIn !== undefined) {
    if (score.mateIn > 0) return 1;
    if (score.mateIn < 0) return 0;
    return 0.5;
  }
  if (score.cp === undefined) {
    throw new Error("EvalScore phải có cp hoặc mateIn");
  }
  return cpToWinPct(score.cp);
}

export function moveLoss(bestWinPct: number, playedWinPct: number): number {
  return Math.max(0, bestWinPct - playedWinPct);
}

export function classifyLoss(loss: number): Classification {
  const t = ANALYSIS_CONFIG.loss;
  if (loss <= t.best) return "best";
  if (loss <= t.excellentMax) return "excellent";
  if (loss <= t.goodMax) return "good";
  if (loss <= t.inaccuracyMax) return "inaccuracy";
  if (loss <= t.mistakeMax) return "mistake";
  return "blunder";
}

/**
 * Số nước chiếu hết chậm hơn của nước đã đi so với nước tốt nhất.
 * Chỉ có nghĩa khi cả hai nước đều là mate cho cùng bên.
 */
export function mateSlowerBy(bestMateIn: number, playedMateIn: number): number {
  return playedMateIn - bestMateIn;
}

/**
 * Mate chậm hơn nhưng vẫn là mate: loss theo win% bằng 0, nhãn chính là
 * Xuất sắc, chỉ ghi chú chậm mấy nước (mateSlowerBy). Không còn quy tắc
 * Sai lầm hay Blunder theo số nước chậm hơn.
 */
export function classifyMateSlower(bestMateIn: number, playedMateIn: number): Classification {
  return mateSlowerBy(bestMateIn, playedMateIn) <= 0 ? "best" : "excellent";
}

/**
 * Độ chính xác của một nước, loss là phân số 0-1.
 * accuracy = 103.1668 * exp(-0.04354 * (loss * 100)) - 3.1669, giới hạn 0-100.
 */
export function moveAccuracy(loss: number): number {
  const cfg = ANALYSIS_CONFIG.accuracy;
  const raw = cfg.coefficient * Math.exp(-cfg.decay * (loss * 100)) - cfg.offset;
  return Math.min(cfg.max, Math.max(cfg.min, raw));
}

export function accuracyFromLoss(bestWinPct: number, playedWinPct: number): number {
  return moveAccuracy(moveLoss(bestWinPct, playedWinPct));
}

export function gameAccuracy(accuracies: readonly number[]): number {
  if (accuracies.length === 0) return 0;
  const floor = ANALYSIS_CONFIG.accuracy.floor;
  const floored = accuracies.map((a) => Math.min(100, Math.max(floor, a)));
  const arithmetic = floored.reduce((sum, a) => sum + a, 0) / floored.length;
  const harmonic = floored.length / floored.reduce((sum, a) => sum + 1 / a, 0);
  return (arithmetic + harmonic) / 2;
}

export interface BrilliantInput {
  sacrificePoints: number;
  isRecapture: boolean;
  isEqualExchange: boolean;
  isDoomedPiece: boolean;
  loss: number;
  cpAfterMover: number;
  winPctBefore: number;
}

export function isBrilliantMove(input: BrilliantInput): boolean {
  const cfg = ANALYSIS_CONFIG.brilliant;
  return (
    input.sacrificePoints >= cfg.minSacrificePoints &&
    !input.isRecapture &&
    !input.isEqualExchange &&
    !input.isDoomedPiece &&
    input.loss <= cfg.maxLoss &&
    input.cpAfterMover >= cfg.maxEvalAfterCp &&
    input.winPctBefore < cfg.maxWinPctBefore
  );
}

export interface GreatInput {
  isBest: boolean;
  secondWinPctLoss: number;
  isObviousRecapture: boolean;
  winPctBefore: number;
  winPctAfter: number;
}

export function isGreatMove(input: GreatInput): boolean {
  if (!input.isBest) return false;
  const cfg = ANALYSIS_CONFIG.great;
  const onlyMoveKeepsAdvantage =
    input.secondWinPctLoss >= cfg.minSecondLoss && !input.isObviousRecapture;
  const losingToDraw =
    input.winPctBefore < cfg.losingBelow &&
    input.winPctAfter >= cfg.losingBelow &&
    input.winPctAfter <= cfg.drawUpper;
  const drawToWinning =
    input.winPctBefore >= cfg.losingBelow &&
    input.winPctBefore <= cfg.drawUpper &&
    input.winPctAfter > cfg.drawUpper;
  return onlyMoveKeepsAdvantage || losingToDraw || drawToWinning;
}

export interface MissedInput {
  prevOpponentClassification: Classification | null;
  prevOpponentLoss: number;
  recoveredFraction: number;
  bestIsMate: boolean;
  playedIsMate: boolean;
}

export function isMissedMove(input: MissedInput): boolean {
  if (input.bestIsMate && !input.playedIsMate) return true;
  const prevWasBad =
    input.prevOpponentClassification === "mistake" ||
    input.prevOpponentClassification === "blunder";
  return (
    prevWasBad && input.recoveredFraction < ANALYSIS_CONFIG.missed.minRecoveredFraction
  );
}

export interface PrimaryLabelInput {
  legalMoveCount: number;
  isTheory: boolean;
  isBrilliant: boolean;
  isGreat: boolean;
  isBest: boolean;
  isMissed: boolean;
  loss: number;
  /** Số nước chiếu hết chậm hơn nước tốt nhất; chỉ đặt khi cả hai đều là mate. */
  mateSlowerBy?: number;
  /** Nước đã đi chiếu hết đối thủ (terminal === "checkmate" của pipeline). */
  isCheckmate?: boolean;
}

export function determinePrimaryLabel(input: PrimaryLabelInput): PrimaryLabel {
  // Bắt buộc chỉ khi có đúng 1 nước hợp lệ. Không gắn Bắt buộc chỉ vì
  // mọi nước đều dẫn tới bị chiếu hết: thế chiếu hết có 0 nước hợp lệ
  // nên cũng không phải Bắt buộc.
  if (input.legalMoveCount === 1) return "forced";
  // Chiếu hết mà là nước tốt nhất thì luôn là Tốt nhất, kể cả khi nước
  // đó nằm trong sách khai cuộc hay đủ điều kiện Tuyệt vời.
  if (input.isCheckmate && input.isBest) return "best";
  if (input.isTheory) return "theory";
  if (input.isBrilliant) return "brilliant";
  if (input.isGreat) return "great";
  if (input.mateSlowerBy !== undefined && input.mateSlowerBy > 0) return "excellent";
  if (input.isBest) return "best";
  if (input.isMissed) return "missed";
  return classifyLoss(input.loss);
}
