import { ChessGame } from "@co-vua/shared";
import type { GameAnalysis, PrimaryLabel } from "@co-vua/shared";
import { SERVER_URL } from "./online";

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

/* ---------- Biên bản chung (lưu trên server) ---------- */

/** Biên bản chung trên server — khớp đúng hợp đồng API /api/records. */
export interface SharedRecord {
  id: string;
  whiteName: string;
  blackName: string;
  event: string;
  round: string;
  board: string;
  result: RecordResult;
  moves: string[];
  timeControlId: string;
  gameDate: string | null;
  notes: string;
  analysisSummary: unknown;
  createdAt: string;
}

export interface CreateSharedRecordInput {
  whiteName: string;
  blackName: string;
  event: string;
  round: string;
  board: string;
  result: RecordResult;
  moves: string[];
  timeControlId: string;
  gameDate: string | null;
  notes: string;
}

export type SharedResult<T> =
  | { ok: true; status: number; data: T; error: null }
  | { ok: false; status: number; data: null; error: string };

function parseErrorCode(data: unknown): string {
  if (data !== null && typeof data === "object" && "error" in data) {
    const code: unknown = data.error;
    if (typeof code === "string" && code.length > 0) return code;
  }
  return "unknown";
}

async function sharedFetch<T>(
  path: string,
  init?: RequestInit,
): Promise<SharedResult<T>> {
  let res: Response;
  try {
    res = await fetch(`${SERVER_URL}${path}`, {
      headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) },
      ...init,
    });
  } catch {
    return { ok: false, status: 0, data: null, error: "network" };
  }
  let data: unknown = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }
  if (!res.ok) {
    return { ok: false, status: res.status, data: null, error: parseErrorCode(data) };
  }
  return { ok: true, status: res.status, data: data as T, error: null };
}

function isSharedRecord(value: unknown): value is SharedRecord {
  if (typeof value !== "object" || value === null) return false;
  const r = value as Record<string, unknown>;
  return (
    typeof r.id === "string" &&
    typeof r.whiteName === "string" &&
    typeof r.blackName === "string" &&
    typeof r.event === "string" &&
    typeof r.round === "string" &&
    typeof r.board === "string" &&
    isRecordResult(r.result) &&
    Array.isArray(r.moves) &&
    (r.moves as unknown[]).every((m) => typeof m === "string") &&
    typeof r.timeControlId === "string" &&
    (typeof r.gameDate === "string" || r.gameDate === null) &&
    typeof r.notes === "string" &&
    typeof r.createdAt === "string"
  );
}

export function listSharedRecords(): Promise<
  SharedResult<{ records: SharedRecord[]; total: number }>
> {
  return sharedFetch<{ records: SharedRecord[]; total: number }>("/api/records").then(
    (res) => {
      if (!res.ok) return res;
      const raw = (res.data as { records?: unknown; total?: unknown }).records;
      const records = Array.isArray(raw) ? raw.filter(isSharedRecord) : [];
      const total =
        typeof (res.data as { total?: unknown }).total === "number"
          ? (res.data as { total: number }).total
          : records.length;
      return { ok: true, status: res.status, data: { records, total }, error: null };
    },
  );
}

export function getSharedRecord(id: string): Promise<SharedResult<{ record: SharedRecord }>> {
  return sharedFetch<{ record: SharedRecord }>(
    `/api/records/${encodeURIComponent(id)}`,
  ).then((res) => {
    if (!res.ok) return res;
    const record = (res.data as { record?: unknown }).record;
    if (!isSharedRecord(record)) {
      return { ok: false, status: res.status, data: null, error: "unknown" } as const;
    }
    return { ok: true, status: res.status, data: { record }, error: null };
  });
}

export function createSharedRecord(
  input: CreateSharedRecordInput,
): Promise<SharedResult<{ record: SharedRecord; deleteToken: string }>> {
  return sharedFetch<{ record: SharedRecord; deleteToken: string }>("/api/records", {
    method: "POST",
    body: JSON.stringify(input),
  }).then((res) => {
    if (res.ok && typeof res.data.deleteToken === "string") {
      storeRecordToken(res.data.record.id, res.data.deleteToken);
    }
    return res;
  });
}

export function deleteSharedRecord(id: string, token: string): Promise<SharedResult<unknown>> {
  return sharedFetch<unknown>(`/api/records/${encodeURIComponent(id)}`, {
    method: "DELETE",
    headers: { "X-Record-Token": token },
  });
}

export function updateSharedNotes(
  id: string,
  notes: string,
  token: string,
): Promise<SharedResult<{ record: SharedRecord }>> {
  return sharedFetch<{ record: SharedRecord }>(
    `/api/records/${encodeURIComponent(id)}/notes`,
    {
      method: "PUT",
      headers: { "X-Record-Token": token },
      body: JSON.stringify({ notes }),
    },
  );
}

export function updateSharedSummary(
  id: string,
  summary: AnalysisSummary,
): Promise<SharedResult<{ record: SharedRecord }>> {
  return sharedFetch<{ record: SharedRecord }>(
    `/api/records/${encodeURIComponent(id)}/summary`,
    {
      method: "PUT",
      body: JSON.stringify({ summary }),
    },
  );
}

/* ---------- Token xóa biên bản chung (chỉ trình duyệt đã lưu mới có) ---------- */

export const RECORD_TOKENS_STORAGE_KEY = "covua-record-tokens-v1";

function readTokens(): Record<string, string> {
  try {
    const raw = localStorage.getItem(RECORD_TOKENS_STORAGE_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null) return {};
    const out: Record<string, string> = {};
    for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof value === "string") out[key] = value;
    }
    return out;
  } catch {
    return {};
  }
}

export function storeRecordToken(id: string, token: string): void {
  try {
    const tokens = readTokens();
    tokens[id] = token;
    localStorage.setItem(RECORD_TOKENS_STORAGE_KEY, JSON.stringify(tokens));
  } catch {
    // Bỏ qua khi trình duyệt chặn localStorage.
  }
}

export function getRecordToken(id: string): string | null {
  return readTokens()[id] ?? null;
}

export function removeRecordToken(id: string): void {
  try {
    const tokens = readTokens();
    delete tokens[id];
    localStorage.setItem(RECORD_TOKENS_STORAGE_KEY, JSON.stringify(tokens));
  } catch {
    // Bỏ qua khi trình duyệt chặn localStorage.
  }
}

/**
 * Tóm tắt phân tích của server chỉ được nhận khi đúng dạng tối thiểu:
 * object có whiteAccuracy/blackAccuracy là số và counts là object.
 * Thiếu các trường còn lại thì bù mặc định để trang chi tiết vẫn hiện được.
 */
function toAnalysisSummary(value: unknown, fallbackAt: string): AnalysisSummary | undefined {
  if (typeof value !== "object" || value === null) return undefined;
  const s = value as Record<string, unknown>;
  if (typeof s.whiteAccuracy !== "number" || typeof s.blackAccuracy !== "number") {
    return undefined;
  }
  if (typeof s.counts !== "object" || s.counts === null) return undefined;
  return {
    whiteAccuracy: s.whiteAccuracy,
    blackAccuracy: s.blackAccuracy,
    counts: s.counts as Record<PrimaryLabel, number>,
    engineVersion:
      typeof s.engineVersion === "string" && s.engineVersion.length > 0
        ? s.engineVersion
        : "Stockfish",
    depth: typeof s.depth === "number" ? s.depth : 16,
    analysisConfigVersion:
      typeof s.analysisConfigVersion === "number" ? s.analysisConfigVersion : 0,
    analyzedAt:
      typeof s.analyzedAt === "string" && s.analyzedAt.length > 0
        ? s.analyzedAt
        : fallbackAt,
  };
}

/**
 * Đổi biên bản chung thành GameRecord local để dùng chung xem lại,
 * phân tích và xuất PGN (downloadRecordPgn). moves → sans, event →
 * tournament.
 */
export function sharedToGameRecord(shared: SharedRecord): GameRecord {
  const record = createRecord({
    whiteName: shared.whiteName,
    blackName: shared.blackName,
    result: shared.result,
    timeControlId: shared.timeControlId,
    sans: [...shared.moves],
    tournament: shared.event,
    round: shared.round,
    board: shared.board,
    notes: shared.notes,
    createdAt: shared.createdAt,
    id: shared.id,
  });
  const summary = toAnalysisSummary(shared.analysisSummary, shared.createdAt);
  if (summary) record.analysisSummary = summary;
  return record;
}
