import { SERVER_URL } from "./online";

export interface AuthUser {
  id: string;
  username: string;
  displayName: string;
}

export type RatingCategory = "bullet" | "blitz" | "rapid";

export interface RatingInfo {
  rating: number;
  rd: number;
  vol: number;
  gamesPlayed: number;
}

export interface CategoryStats {
  w: number;
  d: number;
  l: number;
}

export interface UserProfile {
  user: { username: string; displayName: string; createdAt: string };
  ratings: Record<RatingCategory, RatingInfo>;
  stats: Record<RatingCategory, CategoryStats>;
}

export interface HistoryGame {
  id: string;
  timeControlId: string;
  category: RatingCategory;
  rated: boolean;
  result: string | null;
  reason: string | null;
  opponentUsername: string | null;
  opponentDisplayName: string | null;
  myColor: "w" | "b";
  myRatingBefore: number | null;
  myRatingAfter: number | null;
  ratingDelta: number | null;
  startedAt: string;
  endedAt: string | null;
  movesCount: number;
}

export interface ReviewPlayer {
  username: string;
  displayName: string;
  ratingBefore: number | null;
  ratingAfter: number | null;
}

export interface ReviewGame {
  id: string;
  timeControlId: string;
  category: RatingCategory;
  rated: boolean;
  result: string | null;
  reason: string | null;
  pgn: string;
  moves: string[];
  white: ReviewPlayer | null;
  black: ReviewPlayer | null;
  startedAt: string;
  endedAt: string | null;
  createdAt: string;
}

export interface ApiResult<T> {
  ok: boolean;
  status: number;
  data: T | null;
  /** Mã lỗi server, hoặc "network" khi không kết nối được. */
  error: string | null;
}

/** Map mã lỗi server sang câu tiếng Việt thân thiện để hiện trên UI. */
export const ERROR_VI: Record<string, string> = {
  network: "Không kết nối được tới server.",
  "invalid-username":
    "Tên đăng nhập phải có 3–20 ký tự, chỉ gồm chữ, số và dấu gạch dưới.",
  "invalid-password": "Mật khẩu phải có ít nhất 8 ký tự.",
  "invalid-display-name": "Tên hiển thị phải có 1–30 ký tự.",
  "username-taken": "Tên đăng nhập này đã có người dùng.",
  "invalid-credentials": "Tên đăng nhập hoặc mật khẩu không đúng.",
  "login-required": "Bạn cần đăng nhập để thực hiện thao tác này.",
  "user-not-found": "Không tìm thấy người dùng này.",
  "game-not-found": "Không tìm thấy ván đấu này.",
  "bad-time-control": "Thể thức không hợp lệ.",
  "already-queued": "Bạn đang chờ tìm trận rồi.",
  "already-playing-rated": "Bạn đang chơi một ván tính Elo rồi.",
  "invalid-moves": "Nước đi không hợp lệ.",
  "invalid-name": "Tên kỳ thủ không hợp lệ.",
  "invalid-notes": "Ghi chú không hợp lệ.",
  "rate-limited": "Bạn thao tác quá nhanh, thử lại sau ít lâu.",
};

export function errorToVi(code: string | null): string {
  if (!code) return "Đã có lỗi xảy ra.";
  return ERROR_VI[code] ?? "Đã có lỗi xảy ra.";
}

/** Validate phía client, khớp đúng luật server để báo lỗi sớm. */
export function validateUsername(value: string): string | null {
  if (!/^[a-zA-Z0-9_]{3,20}$/.test(value)) return "invalid-username";
  return null;
}

export function validatePassword(value: string): string | null {
  if (value.length < 8) return "invalid-password";
  return null;
}

export function validateDisplayName(value: string): string | null {
  const trimmed = value.trim();
  if (trimmed.length < 1 || trimmed.length > 30) return "invalid-display-name";
  return null;
}

async function apiFetch<T>(
  path: string,
  init?: RequestInit,
): Promise<ApiResult<T>> {
  let res: Response;
  try {
    res = await fetch(`${SERVER_URL}${path}`, {
      credentials: "include",
      headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) },
      ...init,
    });
  } catch {
    return { ok: false, status: 0, data: null, error: "network" };
  }
  let data: T | null = null;
  try {
    data = (await res.json()) as T;
  } catch {
    data = null;
  }
  if (!res.ok) {
    const code =
      data !== null &&
      typeof data === "object" &&
      "error" in data &&
      typeof (data as { error: unknown }).error === "string"
        ? (data as { error: string }).error
        : "unknown";
    return { ok: false, status: res.status, data: null, error: code };
  }
  return { ok: true, status: res.status, data, error: null };
}

function post<T>(path: string, body: unknown): Promise<ApiResult<T>> {
  return apiFetch<T>(path, { method: "POST", body: JSON.stringify(body) });
}

function get<T>(path: string): Promise<ApiResult<T>> {
  return apiFetch<T>(path, { method: "GET" });
}

export function registerUser(
  username: string,
  password: string,
  displayName: string,
): Promise<ApiResult<{ user: AuthUser }>> {
  return post<{ user: AuthUser }>("/api/auth/register", {
    username,
    password,
    displayName,
  });
}

export function loginUser(
  username: string,
  password: string,
): Promise<ApiResult<{ user: AuthUser }>> {
  return post<{ user: AuthUser }>("/api/auth/login", { username, password });
}

export function logoutUser(): Promise<ApiResult<{ ok: boolean }>> {
  return post<{ ok: boolean }>("/api/auth/logout", {});
}

export function fetchMe(): Promise<ApiResult<{ user: AuthUser }>> {
  return get<{ user: AuthUser }>("/api/auth/me");
}

export function fetchUserProfile(
  username: string,
): Promise<ApiResult<UserProfile>> {
  return get<UserProfile>(`/api/users/${encodeURIComponent(username)}`);
}

export function fetchMyGames(
  limit: number,
  offset: number,
): Promise<ApiResult<{ games: HistoryGame[]; total: number }>> {
  return get<{ games: HistoryGame[]; total: number }>(
    `/api/users/me/games?limit=${limit}&offset=${offset}`,
  );
}

export function fetchUserGames(
  username: string,
  limit: number,
  offset: number,
): Promise<ApiResult<{ games: HistoryGame[]; total: number }>> {
  return get<{ games: HistoryGame[]; total: number }>(
    `/api/users/${encodeURIComponent(username)}/games?limit=${limit}&offset=${offset}`,
  );
}

export function fetchGame(id: string): Promise<ApiResult<{ game: ReviewGame }>> {
  return get<{ game: ReviewGame }>(`/api/games/${encodeURIComponent(id)}`);
}
