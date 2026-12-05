import { Chess } from "chess.js";
import type { EvalScore } from "@co-vua/shared";

/**
 * Stockfish 19 Lite WASM (gói npm stockfish@19.0.1, nmrugg/stockfish.js,
 * GPL-3.0) chạy trong Web Worker, giao thức UCI qua postMessage.
 *
 * Chỉ dùng biến thể lite-single: file worker
 * `stockfish-19-lite-single.js` tự fetch file `.wasm` cùng tên nằm cạnh
 * nó (loader không cho đổi tên). Vite copy 2 file vào `dist/engine/`
 * lúc build và serve lúc dev (xem vite.config.ts); server tự phục vụ
 * cũng cần MIME `application/wasm` (xem apps/server/src/static.ts).
 *
 * ĐƠN LUỒNG, không COOP/COEP, không SharedArrayBuffer.
 * TUYỆT ĐỐI không khởi động engine khi ván đang diễn ra — chỉ khi
 * người dùng bấm phân tích trên ván đã kết thúc / lịch sử / PGN nhập.
 */

export const ENGINE_VERSION = "Stockfish 19 Lite";
export const ENGINE_DEPTH = 16;
export const ENGINE_MULTIPV = 2;
export const ENGINE_FILE = "stockfish-19-lite-single.js";
export const ENGINE_TIMEOUT_MS = 30000;
export const ENGINE_INIT_TIMEOUT_MS = 20000;

export interface EngineEval {
  /** Nước tốt nhất dạng UCI, null khi thế đã kết thúc. */
  bestmove: string | null;
  /** Điểm nước tốt nhất (multipv 1), theo bên đến lượt. */
  best: EvalScore;
  /** Điểm nước tốt thứ hai (multipv 2), theo bên đến lượt. */
  second?: EvalScore;
  /** Biến chính dạng UCI, nước đầu là bestmove. */
  pv: string[];
  depth: number;
}

export interface ParsedInfo {
  depth: number;
  multipv: number;
  score: EvalScore;
  pv: string[];
}

/** Đọc "score cp 35" / "score mate 3" trong một dòng info UCI. */
export function parseScoreTokens(tokens: readonly string[]): EvalScore | null {
  const idx = tokens.indexOf("score");
  if (idx < 0) return null;
  const kind = tokens[idx + 1];
  const value = Number(tokens[idx + 2]);
  if (!Number.isFinite(value)) return null;
  if (kind === "cp") return { cp: value };
  if (kind === "mate") return { mateIn: value };
  return null;
}

/**
 * Đọc một dòng `info depth ... multipv ... score ... pv ...`.
 * Chỉ nhận dòng có đủ depth, multipv, score và pv.
 */
export function parseInfoLine(line: string): ParsedInfo | null {
  const tokens = line.trim().split(/\s+/);
  if (tokens[0] !== "info" || !tokens.includes("depth")) return null;
  const depth = Number(tokens[tokens.indexOf("depth") + 1]);
  const multipvIdx = tokens.indexOf("multipv");
  const multipv = multipvIdx >= 0 ? Number(tokens[multipvIdx + 1]) : 1;
  const score = parseScoreTokens(tokens);
  const pvIdx = tokens.indexOf("pv");
  const pv = pvIdx >= 0 ? tokens.slice(pvIdx + 1) : [];
  if (!Number.isFinite(depth) || !Number.isFinite(multipv) || !score) return null;
  return { depth, multipv, score, pv };
}

/** Đọc dòng `bestmove e2e4` (có thể kèm `ponder ...`). */
export function parseBestmoveLine(line: string): string | null {
  const tokens = line.trim().split(/\s+/);
  if (tokens[0] !== "bestmove") return null;
  const move = tokens[1];
  if (!move || move === "(none)") return null;
  return move;
}

export function validateFen(fen: string): void {
  try {
    // Chess constructor ném lỗi khi FEN sai. FEN sai làm engine báo
    // CRITICAL ERROR + bestmove (none) nên chặn từ trước.
    new Chess(fen);
  } catch {
    throw new Error("FEN không hợp lệ, không gửi cho engine.");
  }
}

type EngineState = "new" | "init-uci" | "init-ready" | "idle" | "searching" | "dead";

interface PendingSearch {
  resolve: (result: EngineEval) => void;
  reject: (error: Error) => void;
  depth: number;
  infos: Map<number, ParsedInfo>;
  timer: number;
}

/**
 * Worker + hàng đợi UCI. Mọi lệnh evaluate() chạy nối tiếp nhau (engine
 * đơn luồng). worker.onerror KHÔNG fatal: chỉ ghi lại lỗi cuối, không
 * kill worker vì nó (worker vẫn sống sau lỗi FEN sai).
 */
export class StockfishEngine {
  private worker: Worker | null = null;
  private state: EngineState = "new";
  private initPromise: Promise<void> | null = null;
  private queue: Promise<unknown> = Promise.resolve();
  private pending: PendingSearch | null = null;
  private initTimer: number | undefined;
  private initReject: ((error: Error) => void) | null = null;
  private lastError: string | null = null;

  get ready(): boolean {
    return this.state === "idle";
  }

  get lastWorkerError(): string | null {
    return this.lastError;
  }

  private workerUrl(): string {
    return `${import.meta.env.BASE_URL}engine/${ENGINE_FILE}`;
  }

  /** Khởi động worker và bắt tay UCI. Gọi nhiều lần cũng chỉ init một lần. */
  init(): Promise<void> {
    if (this.initPromise) return this.initPromise;
    this.initPromise = new Promise<void>((resolve, reject) => {
      let worker: Worker;
      try {
        worker = new Worker(this.workerUrl());
      } catch (error) {
        reject(error instanceof Error ? error : new Error("Không tạo được Stockfish worker."));
        return;
      }
      this.worker = worker;
      this.state = "init-uci";
      this.initReject = reject;
      this.initTimer = window.setTimeout(() => {
        this.terminate();
        reject(new Error("Stockfish không trả lời bắt tay UCI, thử lại sau."));
      }, ENGINE_INIT_TIMEOUT_MS);
      worker.onerror = (event) => {
        // Không fatal: ghi lại để chẩn đoán, worker vẫn sống.
        this.lastError = event.message || "Lỗi worker Stockfish.";
      };
      worker.onmessage = (event: MessageEvent<string>) => {
        const line = typeof event.data === "string" ? event.data : "";
        if (this.state === "init-uci") {
          if (line.startsWith("uciok")) {
            this.state = "init-ready";
            worker.postMessage("isready");
          }
          return;
        }
        if (this.state === "init-ready") {
          if (line.startsWith("readyok")) {
            window.clearTimeout(this.initTimer);
            this.initTimer = undefined;
            this.initReject = null;
            this.state = "idle";
            worker.postMessage("ucinewgame");
            worker.postMessage(`setoption name MultiPV value ${ENGINE_MULTIPV}`);
            resolve();
          }
          return;
        }
        this.handleSearchLine(line);
      };
      worker.postMessage("uci");
    });
    // Init lỗi thì cho phép init lại lần sau.
    void this.initPromise.catch(() => {
      this.initPromise = null;
    });
    return this.initPromise;
  }

  private handleSearchLine(line: string): void {
    const pending = this.pending;
    if (!pending || this.state !== "searching") return;
    const bestmove = parseBestmoveLine(line);
    if (bestmove !== null || line.startsWith("bestmove")) {
      window.clearTimeout(pending.timer);
      this.pending = null;
      this.state = "idle";
      const best = pending.infos.get(1);
      const second = pending.infos.get(2);
      if (!best) {
        pending.reject(new Error("Engine không trả điểm cho vị trí này."));
        return;
      }
      const result: EngineEval = {
        bestmove,
        best: best.score,
        pv: best.pv,
        depth: best.depth,
      };
      if (second) result.second = second.score;
      pending.resolve(result);
      return;
    }
    const info = parseInfoLine(line);
    if (info) {
      // Giữ dòng sâu nhất cho mỗi multipv. Mate sớm có thể chỉ có dòng
      // depth thấp hơn 16 nên không lọc cứng depth >= target.
      const prev = pending.infos.get(info.multipv);
      if (!prev || info.depth >= prev.depth) pending.infos.set(info.multipv, info);
    }
  }

  /**
   * Đánh giá một vị trí ở depth cho trước. Trả bestmove + điểm multipv 1
   * và 2 + biến chính. Hết thời gian thì hủy worker và báo lỗi để phía
   * gọi thử lại (tối đa 1 lần ở tầng analyzeGame).
   */
  evaluate(fen: string, depth: number = ENGINE_DEPTH): Promise<EngineEval> {
    validateFen(fen);
    const task = this.queue.then(() => this.evaluateOnce(fen, depth));
    // Không để một lần reject làm hỏng chuỗi hàng đợi cho lần sau.
    this.queue = task.catch(() => undefined);
    return task;
  }

  private async evaluateOnce(fen: string, depth: number): Promise<EngineEval> {
    await this.init();
    const worker = this.worker;
    if (!worker || this.state !== "idle") {
      throw new Error("Stockfish chưa sẵn sàng, thử lại sau.");
    }
    this.state = "searching";
    return new Promise<EngineEval>((resolve, reject) => {
      const timer = window.setTimeout(() => {
        this.pending = null;
        this.terminate();
        reject(new Error("Stockfish không trả kết quả trong 30 giây, thử lại sau."));
      }, ENGINE_TIMEOUT_MS);
      this.pending = { resolve, reject, depth, infos: new Map(), timer };
      worker.postMessage(`position fen ${fen}`);
      worker.postMessage(`go depth ${depth}`);
    });
  }

  /** Dừng worker đang chạy (nút Hủy): hủy nước đang chờ, giữ cache đã có. */
  cancel(): void {
    if (this.pending) {
      window.clearTimeout(this.pending.timer);
      const pending = this.pending;
      this.pending = null;
      pending.reject(new Error("Đã hủy phân tích."));
    }
    this.terminate();
  }

  /** Dừng hẳn worker (gửi quit rồi terminate). */
  terminate(): void {
    window.clearTimeout(this.initTimer);
    this.initTimer = undefined;
    if (this.initReject) {
      const reject = this.initReject;
      this.initReject = null;
      reject(new Error("Stockfish đã dừng."));
    }
    if (this.pending) {
      window.clearTimeout(this.pending.timer);
      const pending = this.pending;
      this.pending = null;
      pending.reject(new Error("Stockfish đã dừng."));
    }
    const worker = this.worker;
    this.worker = null;
    this.state = "dead";
    this.initPromise = null;
    if (worker) {
      try {
        worker.postMessage("quit");
      } catch {
        // Worker đã chết thì bỏ qua.
      }
      worker.terminate();
    }
  }
}
