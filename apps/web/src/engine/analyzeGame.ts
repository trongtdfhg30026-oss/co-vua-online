import {
  ChessGame,
  classifyGameMoves,
  type GameAnalysis,
  type PositionEval,
} from "@co-vua/shared";
import { ANALYSIS_CONFIG_VERSION } from "@co-vua/shared";
import { loadOpenings, lookupOpening } from "./openings";
import {
  ENGINE_DEPTH,
  ENGINE_VERSION,
  StockfishEngine,
  type EngineEval,
} from "./stockfish";

/**
 * Runner phân tích một ván: chạy engine trên từng vị trí, phân loại
 * bằng pipeline dùng chung, cache từng ply vào localStorage.
 *
 * Số lần chạy engine: N hoặc N+1 với N nước đi — mỗi vị trí chỉ chạy
 * một lần: điểm nước đã đi lấy từ đánh giá của vị trí SAU nước đi
 * (đổi dấu về người vừa đi, theo analysis.ts), điểm nước tốt nhất lấy
 * từ đánh giá của vị trí TRƯỚC nước đi. Vị trí cuối nếu đã chiếu hết
 * hoặc hòa thì không chạy engine (dùng win% 1 / 0.5 trực tiếp).
 */

export const ANALYSIS_CACHE_PREFIX = "covua-analysis-v1";
export const ANALYSIS_CACHE_VERSION = 1;

export interface AnalysisProgress {
  done: number;
  total: number;
}

export interface AnalyzeGameOptions {
  depth?: number;
  onProgress?: (progress: AnalysisProgress) => void;
  /** Trả true khi người dùng bấm Hủy — dừng sau vị trí đang chạy. */
  isCancelled?: () => boolean;
}

export class AnalysisCancelledError extends Error {
  constructor() {
    super("Đã hủy phân tích.");
    this.name = "AnalysisCancelledError";
  }
}

/** Hash djb2 của chuỗi nước đi — chỉ dùng làm khóa cache, không bảo mật. */
export function hashMoves(sans: readonly string[]): string {
  let hash = 5381;
  const text = sans.join(" ");
  for (let i = 0; i < text.length; i += 1) {
    hash = ((hash << 5) + hash + text.charCodeAt(i)) >>> 0;
  }
  return hash.toString(16).padStart(8, "0");
}

export function analysisCacheKey(sans: readonly string[], depth: number): string {
  return `${ANALYSIS_CACHE_PREFIX}:${hashMoves(sans)}:sf19:d${depth}`;
}

interface CachedAnalysis {
  v: number;
  engineVersion: string;
  depth: number;
  sans: string[];
  fens: string[];
  /** Điểm engine tại P0..PN; null ở vị trí cuối khi đã chiếu hết/hòa. */
  evals: (PositionEval | null)[];
}

function readCache(key: string): CachedAnalysis | null {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const data = JSON.parse(raw) as CachedAnalysis;
    if (data.v !== ANALYSIS_CACHE_VERSION) return null;
    if (data.engineVersion !== ENGINE_VERSION) return null;
    return data;
  } catch {
    return null;
  }
}

function writeCache(key: string, data: CachedAnalysis): void {
  try {
    localStorage.setItem(key, JSON.stringify(data));
  } catch {
    // localStorage đầy hoặc bị chặn: phân tích vẫn chạy, chỉ không
    // lưu được cache cho lần sau.
  }
}

function toPositionEval(fen: string, result: EngineEval): PositionEval {
  const out: PositionEval = {
    fen,
    bestmove: result.bestmove,
    best: result.best,
    pv: result.pv,
  };
  if (result.second !== undefined) out.second = result.second;
  return out;
}

/**
 * Phân tích toàn bộ ván (SAN). Chạy lại sau khi Hủy thì dùng cache nên
 * không chạy lại engine cho các ply đã có. Ném AnalysisCancelledError
 * khi người dùng hủy (cache của các ply đã xong vẫn giữ).
 */
export async function analyzeGameMoves(
  sans: readonly string[],
  options: AnalyzeGameOptions = {},
): Promise<GameAnalysis> {
  const depth = options.depth ?? ENGINE_DEPTH;
  if (sans.length === 0) {
    throw new Error("Ván chưa có nước đi nào để phân tích.");
  }
  const game = new ChessGame();
  const fensBefore: string[] = [];
  const fensAfter: string[] = [];
  const legalMoveCounts: number[] = [];
  for (const san of sans) {
    fensBefore.push(game.fen());
    legalMoveCounts.push(game.allLegalMoves().length);
    const played = game.moveSan(san);
    if (!played) throw new Error(`Nước đi không hợp lệ khi chơi lại ván: ${san}`);
    fensAfter.push(game.fen());
  }
  const fens = [new ChessGame().fen(), ...fensAfter];
  const n = sans.length;

  // Chỉ vị trí cuối mới xét chiếu hết / hòa để bỏ qua engine.
  const finalStatus = game.status();
  const finalTerminal: "checkmate" | "draw" | null = finalStatus.checkmate
    ? "checkmate"
    : finalStatus.gameOver
      ? "draw"
      : null;
  const terminalAfter: ("checkmate" | "draw" | null)[] = sans.map((_, i) =>
    i === n - 1 ? finalTerminal : null,
  );

  const cacheKey = analysisCacheKey(sans, depth);
  const cached = readCache(cacheKey);
  const evals: (PositionEval | null)[] =
    cached !== null &&
    cached.depth === depth &&
    cached.sans.join(" ") === sans.join(" ") &&
    cached.fens.length === n + 1 &&
    cached.fens.every((fen, i) => fen === fens[i])
      ? [...cached.evals]
      : new Array<PositionEval | null>(n + 1).fill(null);

  const needed: number[] = [];
  for (let k = 0; k <= n; k += 1) {
    if (k === n && finalTerminal !== null) continue;
    if (evals[k] === null) needed.push(k);
  }
  const total = n + 1 - (finalTerminal !== null ? 1 : 0);
  const done0 = total - needed.length;
  options.onProgress?.({ done: done0, total });

  const engine = new StockfishEngine();
  try {
    for (let idx = 0; idx < needed.length; idx += 1) {
      if (options.isCancelled?.()) {
        throw new AnalysisCancelledError();
      }
      const k = needed[idx] as number;
      const fen = fens[k] as string;
      let result: EngineEval | null = null;
      let lastError: Error | null = null;
      // Thử lại tối đa 1 lần khi engine timeout (worker đã bị hủy và
      // khởi động lại ở lần evaluate sau).
      for (let attempt = 0; attempt < 2; attempt += 1) {
        try {
          result = await engine.evaluate(fen, depth);
          break;
        } catch (error) {
          lastError = error instanceof Error ? error : new Error("Lỗi engine.");
          if (options.isCancelled?.()) throw new AnalysisCancelledError();
        }
      }
      if (result === null) {
        throw lastError ?? new Error("Stockfish không trả kết quả.");
      }
      evals[k] = toPositionEval(fen, result);
      writeCache(cacheKey, {
        v: ANALYSIS_CACHE_VERSION,
        engineVersion: ENGINE_VERSION,
        depth,
        sans: [...sans],
        fens: [...fens],
        evals: [...evals],
      });
      options.onProgress?.({ done: done0 + idx + 1, total });
    }
  } finally {
    engine.terminate();
  }

  const table = await loadOpenings();
  const theory = sans.map((_, i) =>
    i + 1 <= 20 ? lookupOpening(fensAfter[i] as string, table) : null,
  );

  return classifyGameMoves({
    sans: [...sans],
    fensBefore,
    fensAfter,
    legalMoveCounts,
    evalsBefore: evals.slice(0, n) as PositionEval[],
    evalsAfter: evals.slice(1),
    terminalAfter,
    theory,
    engineVersion: ENGINE_VERSION,
    depth,
  });
}

/**
 * Đánh giá một vị trí duy nhất (chế độ "Thử lại"): trả điểm theo bên
 * đến lượt + nước tốt nhất. Engine tự khởi động và dừng sau mỗi lần
 * gọi; chỉ dùng khi người dùng đang thử nước, không dùng trong ván.
 */
export async function evaluateSinglePosition(
  fen: string,
  depth: number = ENGINE_DEPTH,
): Promise<EngineEval> {
  const engine = new StockfishEngine();
  try {
    return await engine.evaluate(fen, depth);
  } finally {
    engine.terminate();
  }
}

/** Phiên bản cấu hình chấm điểm đi kèm mỗi kết quả phân tích. */
export const ANALYSIS_CONFIG_VERSION_USED = ANALYSIS_CONFIG_VERSION;
