import { randomBytes, randomUUID } from "node:crypto";
import type pg from "pg";
import argon2 from "argon2";
import { DEFAULT_RATING, getTimeControl } from "@co-vua/shared";
import type { Color } from "@co-vua/shared";
import { hashToken } from "./auth.js";

export type RatingCategory = "bullet" | "blitz" | "rapid";

export const RATING_CATEGORIES: readonly RatingCategory[] = [
  "bullet",
  "blitz",
  "rapid",
] as const;

export interface PublicUser {
  id: string;
  username: string;
  displayName: string;
}

export interface RatingRow {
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

export type UserStats = Record<RatingCategory, CategoryStats>;

/** Username giữ chỗ: "me" giữ cho route /api/users/me. */
export const RESERVED_USERNAMES: ReadonlySet<string> = new Set([
  "me",
  "admin",
  "system",
  "null",
  "undefined",
]);

const USERNAME_RE = /^[a-zA-Z0-9_]{3,20}$/;

/** Mã lỗi validation, dùng chung cho REST và test. */
export type ValidationErrorCode =
  | "invalid-username"
  | "invalid-password"
  | "invalid-display-name";

export function validateUsername(username: unknown): username is string {
  return (
    typeof username === "string" &&
    USERNAME_RE.test(username) &&
    !RESERVED_USERNAMES.has(username.toLowerCase())
  );
}

export function validatePassword(password: unknown): password is string {
  return typeof password === "string" && password.length >= 8;
}

export function validateDisplayName(displayName: unknown): displayName is string {
  return (
    typeof displayName === "string" &&
    displayName.trim().length >= 1 &&
    displayName.trim().length <= 30
  );
}

/** Lỗi có `code` để REST map thẳng thành HTTP status + body lỗi. */
export class AccountError extends Error {
  readonly code: string;

  constructor(code: string) {
    super(code);
    this.code = code;
  }
}

export async function hashPassword(password: string): Promise<string> {
  // argon2.hash mặc định dùng argon2id.
  return argon2.hash(password);
}

export async function verifyPassword(
  hash: string,
  password: string,
): Promise<boolean> {
  try {
    return await argon2.verify(hash, password);
  } catch {
    return false;
  }
}

function toPublicUser(row: {
  id: string;
  username: string;
  display_name: string;
}): PublicUser {
  return { id: row.id, username: row.username, displayName: row.display_name };
}

export async function createUser(
  pool: pg.Pool,
  input: { username: string; password: string; displayName: string },
): Promise<PublicUser> {
  if (!validateUsername(input.username)) {
    throw new AccountError("invalid-username");
  }
  if (!validatePassword(input.password)) {
    throw new AccountError("invalid-password");
  }
  if (!validateDisplayName(input.displayName)) {
    throw new AccountError("invalid-display-name");
  }
  const passwordHash = await hashPassword(input.password);
  const id = randomUUID();
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    let userRow: { id: string; username: string; display_name: string };
    try {
      const { rows } = await client.query(
        `INSERT INTO "User" (id, username, password_hash, display_name)
         VALUES ($1, $2, $3, $4) RETURNING id, username, display_name`,
        [id, input.username, passwordHash, input.displayName.trim()],
      );
      userRow = rows[0] as {
        id: string;
        username: string;
        display_name: string;
      };
    } catch (error) {
      const pgError = error as { code?: string };
      if (pgError.code === "23505") {
        throw new AccountError("username-taken");
      }
      throw error;
    }
    for (const category of RATING_CATEGORIES) {
      await client.query(
        `INSERT INTO "Rating" (user_id, category, rating, rd, vol, games_played)
         VALUES ($1, $2, $3, $4, $5, 0)`,
        [
          id,
          category,
          DEFAULT_RATING.rating,
          DEFAULT_RATING.rd,
          DEFAULT_RATING.volatility,
        ],
      );
    }
    await client.query("COMMIT");
    return toPublicUser(userRow);
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

export async function findUserByUsername(
  pool: pg.Pool,
  username: string,
): Promise<PublicUser | null> {
  const { rows } = await pool.query(
    `SELECT id, username, display_name FROM "User" WHERE username = $1`,
    [username],
  );
  if (rows.length === 0) return null;
  return toPublicUser(
    rows[0] as { id: string; username: string; display_name: string },
  );
}

export async function findUserById(
  pool: pg.Pool,
  userId: string,
): Promise<PublicUser | null> {
  const { rows } = await pool.query(
    `SELECT id, username, display_name FROM "User" WHERE id = $1`,
    [userId],
  );
  if (rows.length === 0) return null;
  return toPublicUser(
    rows[0] as { id: string; username: string; display_name: string },
  );
}

/** Lấy created_at của user (cho trang hồ sơ công khai). */
export async function getUserCreatedAt(
  pool: pg.Pool,
  userId: string,
): Promise<string | null> {
  const { rows } = await pool.query(
    `SELECT created_at FROM "User" WHERE id = $1`,
    [userId],
  );
  if (rows.length === 0) return null;
  return new Date(
    (rows[0] as { created_at: Date }).created_at,
  ).toISOString();
}

/**
 * Kiểm tra username + mật khẩu. Không tiết lộ user có tồn tại hay không:
 * sai ở đâu cũng trả null.
 */
export async function verifyCredentials(
  pool: pg.Pool,
  username: string,
  password: string,
): Promise<PublicUser | null> {
  const { rows } = await pool.query(
    `SELECT id, username, display_name, password_hash FROM "User" WHERE username = $1`,
    [username],
  );
  if (rows.length === 0) return null;
  const row = rows[0] as {
    id: string;
    username: string;
    display_name: string;
    password_hash: string;
  };
  const ok = await verifyPassword(row.password_hash, password);
  if (!ok) return null;
  return toPublicUser(row);
}

const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;

export async function createSession(
  pool: pg.Pool,
  userId: string,
): Promise<{ token: string; expiresAt: Date }> {
  const token = randomBytes(32).toString("hex");
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS);
  await pool.query(
    `INSERT INTO "Session" (token_hash, user_id, expires_at) VALUES ($1, $2, $3)`,
    [hashToken(token), userId, expiresAt.toISOString()],
  );
  return { token, expiresAt };
}

/**
 * Tra session theo token gốc. Hết hạn thì xóa dòng và trả null.
 * Trả null cho cả token không tồn tại — không tiết lộ lý do.
 */
export async function getSessionUser(
  pool: pg.Pool,
  token: string,
): Promise<PublicUser | null> {
  const tokenHash = hashToken(token);
  const { rows } = await pool.query(
    `SELECT s.user_id, s.expires_at, u.username, u.display_name
       FROM "Session" s JOIN "User" u ON u.id = s.user_id
      WHERE s.token_hash = $1`,
    [tokenHash],
  );
  if (rows.length === 0) return null;
  const row = rows[0] as {
    user_id: string;
    expires_at: Date;
    username: string;
    display_name: string;
  };
  if (new Date(row.expires_at).getTime() <= Date.now()) {
    await pool
      .query(`DELETE FROM "Session" WHERE token_hash = $1`, [tokenHash])
      .catch(() => undefined);
    return null;
  }
  return {
    id: row.user_id,
    username: row.username,
    displayName: row.display_name,
  };
}

export async function deleteSession(pool: pg.Pool, token: string): Promise<void> {
  await pool.query(`DELETE FROM "Session" WHERE token_hash = $1`, [
    hashToken(token),
  ]);
}

/** Rating 3 thể thức của user; thiếu dòng nào thì trả mặc định. */
export async function getRatings(
  pool: pg.Pool,
  userId: string,
): Promise<Record<RatingCategory, RatingRow>> {
  const result: Record<RatingCategory, RatingRow> = {
    bullet: {
      rating: DEFAULT_RATING.rating,
      rd: DEFAULT_RATING.rd,
      vol: DEFAULT_RATING.volatility,
      gamesPlayed: 0,
    },
    blitz: {
      rating: DEFAULT_RATING.rating,
      rd: DEFAULT_RATING.rd,
      vol: DEFAULT_RATING.volatility,
      gamesPlayed: 0,
    },
    rapid: {
      rating: DEFAULT_RATING.rating,
      rd: DEFAULT_RATING.rd,
      vol: DEFAULT_RATING.volatility,
      gamesPlayed: 0,
    },
  };
  const { rows } = await pool.query(
    `SELECT category, rating, rd, vol, games_played FROM "Rating" WHERE user_id = $1`,
    [userId],
  );
  for (const row of rows as {
    category: string;
    rating: number;
    rd: number;
    vol: number;
    games_played: number;
  }[]) {
    if (
      row.category === "bullet" ||
      row.category === "blitz" ||
      row.category === "rapid"
    ) {
      result[row.category] = {
        rating: row.rating,
        rd: row.rd,
        vol: row.vol,
        gamesPlayed: row.games_played,
      };
    }
  }
  return result;
}

/**
 * Thống kê W/D/L theo từng thể thức, đếm từ bảng "Game": chỉ ván đã
 * kết thúc (status finished) có result, user là trắng hoặc đen.
 */
export async function getUserStats(
  pool: pg.Pool,
  userId: string,
): Promise<UserStats> {
  const stats: UserStats = {
    bullet: { w: 0, d: 0, l: 0 },
    blitz: { w: 0, d: 0, l: 0 },
    rapid: { w: 0, d: 0, l: 0 },
  };
  const { rows } = await pool.query(
    `SELECT "timeControl", result, white_user_id, black_user_id
       FROM "Game"
      WHERE status = 'finished' AND result IS NOT NULL
        AND (white_user_id = $1 OR black_user_id = $1)`,
    [userId],
  );
  for (const row of rows as {
    timeControl: string;
    result: string;
    white_user_id: string | null;
    black_user_id: string | null;
  }[]) {
    let category: RatingCategory;
    try {
      category = getTimeControl(row.timeControl).category;
    } catch {
      continue;
    }
    const myColor: Color = row.white_user_id === userId ? "w" : "b";
    const bucket = stats[category];
    if (row.result === "1/2-1/2") {
      bucket.d += 1;
    } else if (
      (row.result === "1-0" && myColor === "w") ||
      (row.result === "0-1" && myColor === "b")
    ) {
      bucket.w += 1;
    } else {
      bucket.l += 1;
    }
  }
  return stats;
}
