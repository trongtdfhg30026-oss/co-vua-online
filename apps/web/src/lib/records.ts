import { ChessGame } from "@co-vua/shared";
import type { GameAnalysis, PrimaryLabel } from "@co-vua/shared";

/**
 * Biên bản ván đấu tại chỗ (CLB cờ vua FCL): lưu trong localStorage,
 * key `covua-records-v1`, payload `{ v: 1, records: [...] }`. Chỉ dùng
 * cho ván đánh tại chỗ, không đụng ván online / Elo / server / DB.
 */

export const RECORDS_STORAGE_KEY = "covua-records-v1";
export const RECORDS_STORAGE_VERSION = 1;

export type RecordResult = "1-0" | "0-1" | "1/2-1/2";

/** Tóm tắt phân tích đã lưu vào biên bản (không lưu toàn bộ GameAnalysis). */
export interface AnalysisSummary {
  whiteAccuracy: number;
  blackAccuracy: number;
  counts: Record<PrimaryLabel, number>;
  engineVersion: string;
  depth: number;
  analysisConfigVersion: number;
  analyzedAt: string;
}

export interface GameRecord {
  id: string;
  createdAt: string;
  whiteName: string;
  blackName: string;
  result: RecordResult;
  timeControlId: string;
  sans: string[];
  pgn: string;
  tournament: string;
  round: string;
  board: string;
  notes: string;
  pointsWhite: number;
  pointsBlack: number;
  analysisSummary?: AnalysisSummary;
}

export interface NewRecordInput {
  whiteName: string;
  blackName: string;
  result: RecordResult;
  timeControlId: string;
  sans: string[];
  tournament: string;
  round: string;
  board: string;
  notes: string;
  createdAt?: string;
  id?: string;
}

/** Điểm từng người theo kết quả: thắng 1 / hòa 0.5 / thua 0. */
export function resultPoints(result: RecordResult): { white: number; black: number } {
  if (result === "1-0") return { white: 1, black: 0 };
  if (result === "0-1") return { white: 0, black: 1 };
  return { white: 0.5, black: 0.5 };
}

/** Tên hiển thị: tên trống thì mặc định Trắng / Đen. */
export function displayPlayerName(name: string, color: "w" | "b"): string {
  const trimmed = name.trim();
  if (trimmed.length > 0) return trimmed;
  return color === "w" ? "Trắng" : "Đen";
}

export function generateRecordId(): string {
  try {
    const cryptoObj = globalThis.crypto;
    if (cryptoObj && typeof cryptoObj.randomUUID === "function") {
      return cryptoObj.randomUUID();
    }
  } catch {
    // Rơi xuống fallback tự sinh bên dưới.
  }
  return `rec-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function escapePgnTag(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/"/g, "'");
}

function pgnDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "????.??.??";
  const y = String(date.getFullYear()).padStart(4, "0");
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}.${m}.${d}`;
}

/**
 * Xây PGN có header chuẩn để Nhập PGN ở /analysis đọc lại được
 * (ChessGame.fromPgn). Movetext đánh số từ history(), kết quả ở cuối.
 */
export function buildRecordPgn(input: {
  whiteName: string;
  blackName: string;
  result: RecordResult;
  sans: string[];
  tournament: string;
  round: string;
  board: string;
  createdAt: string;
}): string {
  const event = input.tournament.trim().length > 0 ? input.tournament.trim() : "Ván tại chỗ";
  const lines = [
    `[Event "${escapePgnTag(event)}"]`,
    `[Site "Cờ vua online"]`,
    `[Date "${pgnDate(input.createdAt)}"]`,
    `[Round "${escapePgnTag(input.round.trim())}"]`,
    `[Board "${escapePgnTag(input.board.trim())}"]`,
    `[White "${escapePgnTag(displayPlayerName(input.whiteName, "w"))}"]`,
    `[Black "${escapePgnTag(displayPlayerName(input.blackName, "b"))}"]`,
    `[Result "${input.result}"]`,
    "",
  ];
  const parts: string[] = [];
  for (let i = 0; i < input.sans.length; i += 2) {
    const moveNo = i / 2 + 1;
    const white = input.sans[i] ?? "";
    const black = input.sans[i + 1];
    parts.push(black !== undefined ? `${moveNo}. ${white} ${black}` : `${moveNo}. ${white}`);
  }
  parts.push(input.result);
  lines.push(parts.join(" "));
  return lines.join("\n");
}

export function createRecord(input: NewRecordInput): GameRecord {
  const createdAt = input.createdAt ?? new Date().toISOString();
  const points = resultPoints(input.result);
  return {
    id: input.id ?? generateRecordId(),
    createdAt,
    whiteName: displayPlayerName(input.whiteName, "w"),
    blackName: displayPlayerName(input.blackName, "b"),
    result: input.result,
    timeControlId: input.timeControlId,
    sans: [...input.sans],
    pgn: buildRecordPgn({
      whiteName: input.whiteName,
      blackName: input.blackName,
      result: input.result,
      sans: input.sans,
      tournament: input.tournament,
      round: input.round,
      board: input.board,
      createdAt,
    }),
    tournament: input.tournament.trim(),
    round: input.round.trim(),
    board: input.board.trim(),
    notes: input.notes,
    pointsWhite: points.white,
    pointsBlack: points.black,
  };
}

/** Tóm tắt lưu vào biên bản từ một lượt phân tích hoàn tất thành công. */
export function summaryFromAnalysis(
  analysis: GameAnalysis,
  analyzedAt: string = new Date().toISOString(),
): AnalysisSummary {
  return {
    whiteAccuracy: analysis.whiteAccuracy,
    blackAccuracy: analysis.blackAccuracy,
    counts: { ...analysis.counts },
    engineVersion: analysis.engineVersion,
    depth: analysis.depth,
    analysisConfigVersion: analysis.analysisConfigVersion,
    analyzedAt,
  };
}

function isRecordResult(value: unknown): value is RecordResult {
  return value === "1-0" || value === "0-1" || value === "1/2-1/2";
}

function isGameRecord(value: unknown): value is GameRecord {
  if (typeof value !== "object" || value === null) return false;
  const r = value as Record<string, unknown>;
  return (
    typeof r.id === "string" &&
    typeof r.createdAt === "string" &&
    typeof r.whiteName === "string" &&
    typeof r.blackName === "string" &&
    isRecordResult(r.result) &&
    typeof r.timeControlId === "string" &&
    Array.isArray(r.sans) &&
    (r.sans as unknown[]).every((s) => typeof s === "string") &&
    typeof r.pgn === "string" &&
    typeof r.tournament === "string" &&
    typeof r.round === "string" &&
    typeof r.board === "string" &&
    typeof r.notes === "string" &&
    typeof r.pointsWhite === "number" &&
    typeof r.pointsBlack === "number"
  );
}

export type RecordsStoreResult<T> =
  | { ok: true; value: T }
  | { ok: false; error: string };

function readRaw(): string | null {
  try {
    return localStorage.getItem(RECORDS_STORAGE_KEY);
  } catch {
    return null;
  }
}

/** Tải toàn bộ biên bản, mới nhất lên đầu. Lỗi / dữ liệu hỏng → []. */
export function loadRecords(): GameRecord[] {
  const raw = readRaw();
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null) return [];
    const payload = parsed as { v?: unknown; records?: unknown };
    if (payload.v !== RECORDS_STORAGE_VERSION) return [];
    if (!Array.isArray(payload.records)) return [];
    const records = payload.records.filter(isGameRecord);
    records.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return records;
  } catch {
    return [];
  }
}

function writeRecords(records: GameRecord[]): RecordsStoreResult<void> {
  try {
    localStorage.setItem(
      RECORDS_STORAGE_KEY,
      JSON.stringify({ v: RECORDS_STORAGE_VERSION, records }),
    );
    return { ok: true, value: undefined };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : "Không lưu được biên bản.",
    };
  }
}

/** Lưu biên bản mới (chèn lên đầu). Trùng id thì không lưu thêm. */
export function saveRecord(record: GameRecord): RecordsStoreResult<GameRecord> {
  const records = loadRecords();
  if (records.some((r) => r.id === record.id)) {
    return { ok: false, error: "Biên bản này đã được lưu rồi." };
  }
  const next = [record, ...records];
  const res = writeRecords(next);
  if (!res.ok) return { ok: false, error: res.error };
  return { ok: true, value: record };
}

/** Cập nhật một biên bản (ghi chú, tóm tắt phân tích...). */
export function updateRecord(
  id: string,
  patch: Partial<Omit<GameRecord, "id" | "createdAt">>,
): RecordsStoreResult<GameRecord> {
  const records = loadRecords();
  const index = records.findIndex((r) => r.id === id);
  if (index === -1) return { ok: false, error: "Không tìm thấy biên bản." };
  const current = records[index];
  if (!current) return { ok: false, error: "Không tìm thấy biên bản." };
  const updated: GameRecord = { ...current, ...patch, id: current.id, createdAt: current.createdAt };
  const next = [...records];
  next[index] = updated;
  const res = writeRecords(next);
  if (!res.ok) return { ok: false, error: res.error };
  return { ok: true, value: updated };
}

/** Xóa biên bản. Trả true khi đã xóa, false khi không tìm thấy. */
export function deleteRecord(id: string): boolean {
  const records = loadRecords();
  const next = records.filter((r) => r.id !== id);
  if (next.length === records.length) return false;
  const res = writeRecords(next);
  return res.ok;
}

export function findRecord(id: string): GameRecord | null {
  return loadRecords().find((r) => r.id === id) ?? null;
}

/** Thứ tự hiển thị bảng đếm nhãn trong thẻ tóm tắt phân tích. */
export const SUMMARY_LABEL_ORDER: PrimaryLabel[] = [
  "brilliant",
  "great",
  "theory",
  "best",
  "excellent",
  "good",
  "forced",
  "inaccuracy",
  "mistake",
  "missed",
  "blunder",
];

/** Kiểm tra PGN xuất ra có nhập lại được bằng ChessGame.fromPgn không. */
export function pgnRoundTrips(pgn: string): boolean {
  try {
    ChessGame.fromPgn(pgn);
    return true;
  } catch {
    return false;
  }
}

/** Tải biên bản xuống thành file .pgn (đọc lại được ở /analysis). */
export function downloadRecordPgn(record: GameRecord): void {
  const date = record.createdAt.slice(0, 10).replaceAll("-", "");
  const blob = new Blob([record.pgn], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `bien-ban-${date}-${record.id.slice(0, 8)}.pgn`;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}
