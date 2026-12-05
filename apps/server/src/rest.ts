import type { IncomingMessage, ServerResponse } from "node:http";
import type pg from "pg";
import { categoryForTimeControl } from "@co-vua/shared";
import {
  AccountError,
  createSession,
  createUser,
  deleteSession,
  findUserByUsername,
  getRatings,
  getSessionUser,
  getUserCreatedAt,
  getUserStats,
  verifyCredentials,
} from "./accounts.js";
import type { PublicUser } from "./accounts.js";

/**
 * REST /api/* dùng node:http thuần (không Express/Fastify).
 * server.ts chỉ gọi handleRest cho đường /api/* và giữ nguyên /health.
 * Cookie session HttpOnly; CORS chỉ cho origin dev của web.
 */

export const SESSION_COOKIE_NAME = "co-vua-session";
const SESSION_MAX_AGE = 30 * 24 * 60 * 60; // 30 ngày (giây)

const ALLOWED_ORIGINS: ReadonlySet<string> = new Set([
  "http://127.0.0.1:4173",
  "http://127.0.0.1:5173",
  "http://localhost:4173",
  "http://localhost:5173",
]);

const MAX_BODY_BYTES = 64 * 1024;

interface AuthRateBucket {
  count: number;
  windowStart: number;
}

/** Giới hạn register/login: 10 lần/phút/IP (map trong bộ nhớ). */
const authRateBuckets = new Map<string, AuthRateBucket>();

function checkAuthRateLimit(ip: string): boolean {
  const now = Date.now();
  let bucket = authRateBuckets.get(ip);
  if (!bucket || now - bucket.windowStart > 60000) {
    bucket = { count: 0, windowStart: now };
    authRateBuckets.set(ip, bucket);
  }
  bucket.count += 1;
  return bucket.count <= 10;
}

function sendJson(
  res: ServerResponse,
  status: number,
  body: unknown,
  extraHeaders: Record<string, string> = {},
): void {
  res.writeHead(status, {
    "Content-Type": "application/json",
    ...extraHeaders,
  });
  res.end(JSON.stringify(body));
}

function applyCors(req: IncomingMessage, res: ServerResponse): void {
  const origin = req.headers.origin;
  if (typeof origin === "string" && ALLOWED_ORIGINS.has(origin)) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Access-Control-Allow-Credentials", "true");
  }
}

function setSessionCookie(res: ServerResponse, token: string): void {
  res.setHeader(
    "Set-Cookie",
    `${SESSION_COOKIE_NAME}=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${SESSION_MAX_AGE}`,
  );
}

function clearSessionCookie(res: ServerResponse): void {
  res.setHeader(
    "Set-Cookie",
    `${SESSION_COOKIE_NAME}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0`,
  );
}

export function parseSessionTokenFromCookie(
  cookieHeader: string | undefined,
): string | null {
  if (!cookieHeader) return null;
  for (const part of cookieHeader.split(";")) {
    const trimmed = part.trim();
    if (trimmed.startsWith(`${SESSION_COOKIE_NAME}=`)) {
      const value = trimmed.slice(SESSION_COOKIE_NAME.length + 1);
      return value === "" ? null : value;
    }
  }
  return null;
}

async function readJsonBody(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    const buf = chunk as Buffer;
    size += buf.length;
    if (size > MAX_BODY_BYTES) {
      throw new AccountError("payload-too-large");
    }
    chunks.push(buf);
  }
  const text = Buffer.concat(chunks).toString("utf8");
  if (text.trim() === "") return {};
  return JSON.parse(text) as unknown;
}

async function requireAuth(
  req: IncomingMessage,
  pool: pg.Pool,
): Promise<PublicUser | null> {
  const token = parseSessionTokenFromCookie(req.headers.cookie);
  if (!token) return null;
  return getSessionUser(pool, token);
}

function parseLimitOffset(
  url: URL,
): { limit: number; offset: number } {
  const rawLimit = Number(url.searchParams.get("limit") ?? "20");
  const rawOffset = Number(url.searchParams.get("offset") ?? "0");
  const limit = Number.isFinite(rawLimit)
    ? Math.min(100, Math.max(1, Math.floor(rawLimit)))
    : 20;
  const offset = Number.isFinite(rawOffset) ? Math.max(0, Math.floor(rawOffset)) : 0;
  return { limit, offset };
}

function roundVol(vol: number): number {
  return Math.round(vol * 10000) / 10000;
}

interface GameListRow {
  id: string;
  timeControl: string;
  rated: boolean;
  result: string | null;
  reason: string | null;
  startedAt: Date | null;
  endedAt: Date | null;
  createdAt: Date;
  currentPly: number;
  white_user_id: string | null;
  black_user_id: string | null;
  white_rating_before: number | null;
  white_rating_after: number | null;
  black_rating_before: number | null;
  black_rating_after: number | null;
  opp_username: string | null;
  opp_display_name: string | null;
}

async function listGamesForUser(
  pool: pg.Pool,
  userId: string,
  limit: number,
  offset: number,
): Promise<{ games: Record<string, unknown>[]; total: number }> {
  const { rows } = await pool.query(
    `SELECT g.id, g."timeControl", g.rated, g.result, g.reason,
            g."startedAt", g."endedAt", g."createdAt", g."currentPly",
            g.white_user_id, g.black_user_id,
            g.white_rating_before, g.white_rating_after,
            g.black_rating_before, g.black_rating_after,
            ou.username AS opp_username, ou.display_name AS opp_display_name
       FROM "Game" g
       LEFT JOIN "User" ou ON ou.id = CASE
         WHEN g.white_user_id = $1 THEN g.black_user_id
         ELSE g.white_user_id END
      WHERE g.white_user_id = $1 OR g.black_user_id = $1
      ORDER BY g."createdAt" DESC
      LIMIT $2 OFFSET $3`,
    [userId, limit, offset],
  );
  const totalRows = await pool.query(
    `SELECT count(*)::int AS n FROM "Game"
      WHERE white_user_id = $1 OR black_user_id = $1`,
    [userId],
  );
  const games = (rows as GameListRow[]).map((r) => {
    const myColor = r.white_user_id === userId ? "w" : "b";
    const myBefore =
      myColor === "w" ? r.white_rating_before : r.black_rating_before;
    const myAfter =
      myColor === "w" ? r.white_rating_after : r.black_rating_after;
    let category: string | null = null;
    try {
      category = categoryForTimeControl(r.timeControl);
    } catch {
      category = null;
    }
    return {
      id: r.id,
      timeControlId: r.timeControl,
      category,
      rated: r.rated,
      result: r.result,
      reason: r.reason,
      opponentUsername: r.opp_username,
      opponentDisplayName: r.opp_display_name,
      myColor,
      myRatingBefore: myBefore,
      myRatingAfter: myAfter,
      ratingDelta:
        myBefore !== null && myAfter !== null
          ? Math.round(myAfter - myBefore)
          : null,
      startedAt: r.startedAt ? new Date(r.startedAt).toISOString() : null,
      endedAt: r.endedAt ? new Date(r.endedAt).toISOString() : null,
      movesCount: r.currentPly,
    };
  });
  return { games, total: (totalRows.rows[0] as { n: number }).n };
}

/**
 * Xử lý một request /api/*. Trả true nếu đường dẫn thuộc /api/*
 * (kể cả 404 trong /api), false để server.ts xử lý đường khác.
 */
export async function handleRest(
  req: IncomingMessage,
  res: ServerResponse,
  pool: pg.Pool,
): Promise<boolean> {
  const url = new URL(req.url ?? "/", "http://127.0.0.1");
  const path = url.pathname;
  if (!path.startsWith("/api/")) return false;
  applyCors(req, res);

  if (req.method === "OPTIONS") {
    res.writeHead(204, {
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
    });
    res.end();
    return true;
  }

  const ip = req.socket.remoteAddress ?? "unknown";

  // POST /api/auth/register
  if (req.method === "POST" && path === "/api/auth/register") {
    if (!checkAuthRateLimit(ip)) {
      sendJson(res, 429, { error: "rate-limited" });
      return true;
    }
    let body: unknown;
    try {
      body = await readJsonBody(req);
    } catch (error) {
      if (error instanceof AccountError && error.code === "payload-too-large") {
        sendJson(res, 413, { error: "payload-too-large" });
      } else {
        sendJson(res, 400, { error: "invalid-json" });
      }
      return true;
    }
    const b = (body ?? {}) as {
      username?: unknown;
      password?: unknown;
      displayName?: unknown;
    };
    try {
      const user = await createUser(pool, {
        username: typeof b.username === "string" ? b.username : "",
        password: typeof b.password === "string" ? b.password : "",
        displayName: typeof b.displayName === "string" ? b.displayName : "",
      });
      const { token } = await createSession(pool, user.id);
      setSessionCookie(res, token);
      sendJson(res, 201, { user });
    } catch (error) {
      if (error instanceof AccountError) {
        if (error.code === "username-taken") {
          sendJson(res, 409, { error: "username-taken" });
        } else {
          sendJson(res, 400, { error: error.code });
        }
      } else {
        console.error("Lỗi register:", error);
        sendJson(res, 500, { error: "internal-error" });
      }
    }
    return true;
  }

  // POST /api/auth/login
  if (req.method === "POST" && path === "/api/auth/login") {
    if (!checkAuthRateLimit(ip)) {
      sendJson(res, 429, { error: "rate-limited" });
      return true;
    }
    let body: unknown;
    try {
      body = await readJsonBody(req);
    } catch {
      sendJson(res, 400, { error: "invalid-json" });
      return true;
    }
    const b = (body ?? {}) as { username?: unknown; password?: unknown };
    const username = typeof b.username === "string" ? b.username : "";
    const password = typeof b.password === "string" ? b.password : "";
    const user = await verifyCredentials(pool, username, password);
    if (!user) {
      sendJson(res, 401, { error: "invalid-credentials" });
      return true;
    }
    const { token } = await createSession(pool, user.id);
    setSessionCookie(res, token);
    sendJson(res, 200, { user });
    return true;
  }

  // POST /api/auth/logout (không cần đăng nhập vẫn trả ok)
  if (req.method === "POST" && path === "/api/auth/logout") {
    const token = parseSessionTokenFromCookie(req.headers.cookie);
    if (token) {
      await deleteSession(pool, token).catch(() => undefined);
    }
    clearSessionCookie(res);
    sendJson(res, 200, { ok: true });
    return true;
  }

  // GET /api/auth/me
  if (req.method === "GET" && path === "/api/auth/me") {
    const user = await requireAuth(req, pool);
    if (!user) {
      sendJson(res, 401, { error: "not-logged-in" });
      return true;
    }
    sendJson(res, 200, { user });
    return true;
  }

  // GET /api/users/me/games
  if (req.method === "GET" && path === "/api/users/me/games") {
    const user = await requireAuth(req, pool);
    if (!user) {
      sendJson(res, 401, { error: "not-logged-in" });
      return true;
    }
    const { limit, offset } = parseLimitOffset(url);
    const { games, total } = await listGamesForUser(pool, user.id, limit, offset);
    sendJson(res, 200, { games, total });
    return true;
  }

  // GET /api/users/:username/games (công khai)
  const gamesMatch = path.match(/^\/api\/users\/([^/]+)\/games$/);
  if (req.method === "GET" && gamesMatch) {
    let username = "";
    try {
      username = decodeURIComponent(gamesMatch[1] as string);
    } catch {
      sendJson(res, 404, { error: "user-not-found" });
      return true;
    }
    const user = await findUserByUsername(pool, username);
    if (!user) {
      sendJson(res, 404, { error: "user-not-found" });
      return true;
    }
    const { limit, offset } = parseLimitOffset(url);
    const { games, total } = await listGamesForUser(pool, user.id, limit, offset);
    sendJson(res, 200, { games, total });
    return true;
  }

  // GET /api/users/:username (hồ sơ công khai)
  const userMatch = path.match(/^\/api\/users\/([^/]+)$/);
  if (req.method === "GET" && userMatch) {
    let username = "";
    try {
      username = decodeURIComponent(userMatch[1] as string);
    } catch {
      sendJson(res, 404, { error: "user-not-found" });
      return true;
    }
    const user = await findUserByUsername(pool, username);
    if (!user) {
      sendJson(res, 404, { error: "user-not-found" });
      return true;
    }
    const [ratings, stats, createdAt] = await Promise.all([
      getRatings(pool, user.id),
      getUserStats(pool, user.id),
      getUserCreatedAt(pool, user.id),
    ]);
    const rounded = (
      r: { rating: number; rd: number; vol: number; gamesPlayed: number },
    ): { rating: number; rd: number; vol: number; gamesPlayed: number } => ({
      rating: Math.round(r.rating),
      rd: Math.round(r.rd),
      vol: roundVol(r.vol),
      gamesPlayed: r.gamesPlayed,
    });
    sendJson(res, 200, {
      user: {
        username: user.username,
        displayName: user.displayName,
        createdAt,
      },
      ratings: {
        bullet: rounded(ratings.bullet),
        blitz: rounded(ratings.blitz),
        rapid: rounded(ratings.rapid),
      },
      stats,
    });
    return true;
  }

  // GET /api/games/:id
  const gameMatch = path.match(/^\/api\/games\/([^/]+)$/);
  if (req.method === "GET" && gameMatch) {
    let gameId = "";
    try {
      gameId = decodeURIComponent(gameMatch[1] as string);
    } catch {
      sendJson(res, 404, { error: "game-not-found" });
      return true;
    }
    const { rows } = await pool.query(
      `SELECT g.id, g."timeControl", g.rated, g.result, g.reason, g.pgn,
              g."startedAt", g."endedAt", g."createdAt",
              g.white_user_id, g.black_user_id,
              g.white_rating_before, g.white_rating_after,
              g.black_rating_before, g.black_rating_after,
              wu.username AS w_username, wu.display_name AS w_display,
              bu.username AS b_username, bu.display_name AS b_display
         FROM "Game" g
         LEFT JOIN "User" wu ON wu.id = g.white_user_id
         LEFT JOIN "User" bu ON bu.id = g.black_user_id
        WHERE g.id = $1`,
      [gameId],
    );
    if (rows.length === 0) {
      sendJson(res, 404, { error: "game-not-found" });
      return true;
    }
    const row = rows[0] as {
      id: string;
      timeControl: string;
      rated: boolean;
      result: string | null;
      reason: string | null;
      pgn: string;
      startedAt: Date | null;
      endedAt: Date | null;
      createdAt: Date;
      white_user_id: string | null;
      black_user_id: string | null;
      white_rating_before: number | null;
      white_rating_after: number | null;
      black_rating_before: number | null;
      black_rating_after: number | null;
      w_username: string | null;
      w_display: string | null;
      b_username: string | null;
      b_display: string | null;
    };
    const movesRows = await pool.query(
      `SELECT san FROM "GameMove" WHERE "gameId" = $1 ORDER BY ply`,
      [gameId],
    );
    let category: string | null = null;
    try {
      category = categoryForTimeControl(row.timeControl);
    } catch {
      category = null;
    }
    sendJson(res, 200, {
      game: {
        id: row.id,
        timeControlId: row.timeControl,
        category,
        rated: row.rated,
        result: row.result,
        reason: row.reason,
        pgn: row.pgn,
        moves: (movesRows.rows as { san: string }[]).map((r) => r.san),
        white:
          row.white_user_id === null
            ? null
            : {
                username: row.w_username,
                displayName: row.w_display,
                ratingBefore: row.white_rating_before,
                ratingAfter: row.white_rating_after,
              },
        black:
          row.black_user_id === null
            ? null
            : {
                username: row.b_username,
                displayName: row.b_display,
                ratingBefore: row.black_rating_before,
                ratingAfter: row.black_rating_after,
              },
        startedAt: row.startedAt ? new Date(row.startedAt).toISOString() : null,
        endedAt: row.endedAt ? new Date(row.endedAt).toISOString() : null,
        createdAt: new Date(row.createdAt).toISOString(),
      },
    });
    return true;
  }

  sendJson(res, 404, { error: "not-found" });
  return true;
}
