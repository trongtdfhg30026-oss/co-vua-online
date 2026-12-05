import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { io } from "socket.io-client";
import type { Socket } from "socket.io-client";
import pg from "pg";
import { createPool, migrate } from "../src/db.js";
import { createServer } from "../src/server.js";
import type { RunningServer } from "../src/server.js";
import type { OnlineGameState } from "@co-vua/shared";

/**
 * Test tích hợp Giai đoạn 3 trên PostgreSQL thật + socket.io-client thật
 * + REST bằng fetch. Cổng riêng (bắt đầu 3220) để không đụng
 * integration.test.ts. Dữ liệu dùng tiền tố username p3int_ riêng và
 * tự dọn ở afterAll để chạy lại được; không TRUNCATE toàn bộ bảng
 * (integration.test.ts chạy song song cùng DB test).
 */
const TEST_DATABASE_URL =
  process.env["TEST_DATABASE_URL"] ??
  "postgresql://covua:covua-dev-pass@127.0.0.1:5432/co_vua_online_test";

let portCounter = 3220;
let adminPool: pg.Pool;
const sockets: Socket[] = [];
let ratedGameId = "";
let ratedWinner = "";
let ratedWinnerRating = 0;

function uniq(prefix: string): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 8)}`;
}

interface RestResult {
  status: number;
  body: Record<string, unknown>;
  cookie: string | null;
}

async function rest(
  port: number,
  path: string,
  options: { method?: string; body?: unknown; cookie?: string | null } = {},
): Promise<RestResult> {
  const res = await fetch(`http://127.0.0.1:${port}${path}`, {
    method: options.method ?? "GET",
    headers: {
      "Content-Type": "application/json",
      ...(options.cookie ? { Cookie: options.cookie } : {}),
    },
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  });
  const body = (await res.json()) as Record<string, unknown>;
  const setCookie = res.headers.get("set-cookie");
  const token = setCookie?.match(/co-vua-session=([^;]+)/)?.[1] ?? null;
  return {
    status: res.status,
    body,
    cookie: token ? `co-vua-session=${token}` : null,
  };
}

async function register(
  port: number,
  username: string,
): Promise<{ cookie: string; userId: string }> {
  const res = await rest(port, "/api/auth/register", {
    method: "POST",
    body: { username, password: "mat-khau-123", displayName: `Tên ${username}` },
  });
  expect(res.status).toBe(201);
  expect(res.cookie).not.toBe(null);
  return {
    cookie: res.cookie as string,
    userId: (res.body.user as { id: string }).id,
  };
}

function connectClient(port: number, cookie?: string): Socket {
  const socket = io(`http://127.0.0.1:${port}`, {
    autoConnect: false,
    ...(cookie ? { extraHeaders: { Cookie: cookie } } : {}),
  });
  sockets.push(socket);
  socket.connect();
  return socket;
}

function waitForConnect(socket: Socket): Promise<void> {
  if (socket.connected) return Promise.resolve();
  return new Promise<void>((resolve) => {
    socket.once("connect", () => resolve());
  });
}

interface Ack {
  ok: boolean;
  error?: string;
  gameId?: string;
  color?: "w" | "b" | null;
  token?: string | null;
  state?: OnlineGameState;
  cancelled?: boolean;
}

function emitAck(socket: Socket, event: string, payload: unknown): Promise<Ack> {
  return new Promise((resolve) => {
    socket.emit(event, payload, (res: Ack) => resolve(res));
  });
}

interface MatchFound {
  gameId: string;
  color: "w" | "b";
  token: string;
  timeControlId: string;
  opponent: { username: string | null; displayName: string | null; rating: number };
}

function waitForMatch(socket: Socket, timeoutMs = 10000): Promise<MatchFound> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error("Hết thời gian chờ matchFound")),
      timeoutMs,
    );
    socket.once("matchFound", (payload: MatchFound) => {
      clearTimeout(timer);
      resolve(payload);
    });
  });
}

function trackStates(socket: Socket): OnlineGameState[] {
  const states: OnlineGameState[] = [];
  socket.on("gameState", (state: OnlineGameState) => {
    states.push(state);
  });
  return states;
}

async function waitForState(
  states: OnlineGameState[],
  predicate: (s: OnlineGameState) => boolean,
  timeoutMs = 8000,
): Promise<OnlineGameState> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const found = [...states].reverse().find(predicate);
    if (found) return found;
    if (Date.now() > deadline) {
      throw new Error(
        `Hết thời gian chờ gameState. Đã thấy: ${states
          .map((s) => `${s.status}/ply${s.ply}/${s.result ?? "-"}`)
          .join(", ")}`,
      );
    }
    await new Promise((r) => setTimeout(r, 50));
  }
}

async function startServer(): Promise<RunningServer> {
  const port = portCounter;
  portCounter += 1;
  return createServer({ port, databaseUrl: TEST_DATABASE_URL });
}

async function playMove(
  socket: Socket,
  gameId: string,
  guestId: string,
  token: string,
  ply: number,
  from: string,
  to: string,
): Promise<Ack> {
  return emitAck(socket, "move", { gameId, guestId, token, ply, from, to });
}

beforeAll(async () => {
  adminPool = createPool(TEST_DATABASE_URL);
  await migrate(adminPool);
}, 30000);

afterAll(async () => {
  for (const socket of sockets) {
    try {
      socket.disconnect();
    } catch {
      // Bỏ qua socket đã ngắt.
    }
  }
  // Dọn dữ liệu do file này tạo: ván (kèm nước đi/chat qua CASCADE)
  // rồi tới user (kèm Rating/Session qua CASCADE).
  await adminPool.query(
    `DELETE FROM "Game" WHERE white_user_id IN
       (SELECT id FROM "User" WHERE username LIKE 'p3int\\_%')
       OR black_user_id IN
       (SELECT id FROM "User" WHERE username LIKE 'p3int\\_%')`,
  );
  await adminPool.query(`DELETE FROM "User" WHERE username LIKE 'p3int\\_%'`);
  await adminPool.end();
});

describe("Giai đoạn 3: tài khoản, ghép trận, ván rated", () => {
  it("(a) đăng ký 2 tài khoản → ghép trận → Fool's mate → rating đổi đúng hướng", async () => {
    const server = await startServer();
    try {
      const userA = uniq("p3int_a");
      const userB = uniq("p3int_b");
      const regA = await register(server.port, userA);
      const regB = await register(server.port, userB);
      const sockA = connectClient(server.port, regA.cookie);
      const sockB = connectClient(server.port, regB.cookie);
      await Promise.all([waitForConnect(sockA), waitForConnect(sockB)]);
      const matchA = waitForMatch(sockA);
      const matchB = waitForMatch(sockB);
      const guestA = `guest-${userA}`;
      const guestB = `guest-${userB}`;
      const foundA = await emitAck(sockA, "findMatch", {
        guestId: guestA,
        timeControlId: "10+0",
      });
      expect(foundA.ok).toBe(true);
      const foundB = await emitAck(sockB, "findMatch", {
        guestId: guestB,
        timeControlId: "10+0",
      });
      expect(foundB.ok).toBe(true);
      const mA = await matchA;
      const mB = await matchB;
      expect(mA.gameId).toBe(mB.gameId);
      expect(mA.timeControlId).toBe("10+0");
      expect(mA.opponent.username).toBe(userB);
      expect(mB.opponent.username).toBe(userA);
      expect(mA.opponent.rating).toBe(1500);
      ratedGameId = mA.gameId;
      const white = mA.color === "w" ? { sock: sockA, guest: guestA, token: mA.token } : { sock: sockB, guest: guestB, token: mB.token };
      const black = mA.color === "b" ? { sock: sockA, guest: guestA, token: mA.token } : { sock: sockB, guest: guestB, token: mB.token };
      const statesA = trackStates(sockA);
      const statesB = trackStates(sockB);
      const joinW = await emitAck(white.sock, "joinGame", {
        gameId: ratedGameId,
        guestId: white.guest,
        token: white.token,
      });
      expect(joinW.ok).toBe(true);
      expect(joinW.color).toBe("w");
      const joinB = await emitAck(black.sock, "joinGame", {
        gameId: ratedGameId,
        guestId: black.guest,
        token: black.token,
      });
      expect(joinB.ok).toBe(true);
      expect(joinB.color).toBe("b");
      const moves: [
        { sock: Socket; guest: string; token: string },
        number,
        string,
        string,
      ][] = [
        [white, 0, "f2", "f3"],
        [black, 1, "e7", "e5"],
        [white, 2, "g2", "g4"],
        [black, 3, "d8", "h4"],
      ];
      for (const [player, ply, from, to] of moves) {
        const res = await playMove(player.sock, ratedGameId, player.guest, player.token, ply, from, to);
        expect(res.ok).toBe(true);
      }
      const endA = await waitForState(statesA, (s) => s.status === "finished");
      const endB = await waitForState(statesB, (s) => s.status === "finished");
      expect(endA.result).toBe("0-1");
      expect(endA.reason).toBe("checkmate");
      expect(endB.moves).toEqual(["f3", "e5", "g4", "Qh4#"]);
      // Rating: Đen (thắng) tăng, Trắng (thua) giảm so với 1500.
      const whiteUser = mA.color === "w" ? userA : userB;
      const blackUser = mA.color === "w" ? userB : userA;
      const whiteCookie = mA.color === "w" ? regA.cookie : regB.cookie;
      const blackCookie = mA.color === "w" ? regB.cookie : regA.cookie;
      const profW = await rest(server.port, `/api/users/${whiteUser}`);
      const profB = await rest(server.port, `/api/users/${blackUser}`);
      expect(profW.status).toBe(200);
      const ratingsW = profW.body.ratings as Record<string, { rating: number; gamesPlayed: number }>;
      const ratingsB = profB.body.ratings as Record<string, { rating: number; gamesPlayed: number }>;
      expect(ratingsW.rapid.rating).toBeLessThan(1500);
      expect(ratingsW.rapid.gamesPlayed).toBe(1);
      expect(ratingsB.rapid.rating).toBeGreaterThan(1500);
      expect(ratingsB.rapid.gamesPlayed).toBe(1);
      const statsW = profW.body.stats as Record<string, { w: number; d: number; l: number }>;
      const statsB = profB.body.stats as Record<string, { w: number; d: number; l: number }>;
      expect(statsW.rapid).toEqual({ w: 0, d: 0, l: 1 });
      expect(statsB.rapid).toEqual({ w: 1, d: 0, l: 0 });
      // Lưu lại cho test (b)/(e) dùng lại, tránh gọi register/login quá
      // giới hạn 10 lần/phút/IP của REST (map dùng chung theo process).
      ratedWinner = blackUser;
      ratedWinnerRating = ratingsB.rapid.rating;
      // rating_after đã lưu trong DB.
      const { rows } = await adminPool.query(
        `SELECT rated, white_rating_before, white_rating_after,
                black_rating_before, black_rating_after, result
           FROM "Game" WHERE id = $1`,
        [ratedGameId],
      );
      expect(rows[0].rated).toBe(true);
      expect(rows[0].result).toBe("0-1");
      expect(Number(rows[0].white_rating_before)).toBe(1500);
      expect(Number(rows[0].black_rating_before)).toBe(1500);
      expect(Number(rows[0].white_rating_after)).toBeLessThan(1500);
      expect(Number(rows[0].black_rating_after)).toBeGreaterThan(1500);
      // Ván xuất hiện trong lịch sử của người thắng.
      const history = await rest(server.port, "/api/users/me/games", {
        cookie: blackCookie,
      });
      expect(history.status).toBe(200);
      const games = history.body.games as Record<string, unknown>[];
      expect(history.body.total).toBe(1);
      expect(games[0]?.id).toBe(ratedGameId);
      expect(games[0]?.myColor).toBe("b");
      expect(games[0]?.rated).toBe(true);
      expect(games[0]?.result).toBe("0-1");
      expect(games[0]?.ratingDelta).toBeGreaterThan(0);
      // Lịch sử của người thua: delta âm.
      const historyW = await rest(server.port, "/api/users/me/games", {
        cookie: whiteCookie,
      });
      const gamesW = historyW.body.games as Record<string, unknown>[];
      expect(gamesW[0]?.ratingDelta).toBeLessThan(0);
    } finally {
      await server.close();
    }
  });

  it("(b) ván khách kết thúc → Rating không đổi", async () => {
    const server = await startServer();
    try {
      expect(ratedWinner).not.toBe("");
      const whiteGuest = `guest-w-${Math.random().toString(36).slice(2, 8)}`;
      const blackGuest = `guest-b-${Math.random().toString(36).slice(2, 8)}`;
      const sockW = connectClient(server.port);
      const sockB = connectClient(server.port);
      await Promise.all([waitForConnect(sockW), waitForConnect(sockB)]);
      const created = await emitAck(sockW, "createGame", {
        guestId: whiteGuest,
        timeControlId: "10+0",
        colorChoice: "w",
      });
      expect(created.ok).toBe(true);
      const gameId = created.gameId as string;
      const whiteToken = created.token as string;
      const joined = await emitAck(sockB, "joinGame", { gameId, guestId: blackGuest });
      expect(joined.ok).toBe(true);
      const blackToken = joined.token as string;
      const statesW = trackStates(sockW);
      const moves: [Socket, string, string, number, string, string][] = [
        [sockW, whiteGuest, whiteToken, 0, "f2", "f3"],
        [sockB, blackGuest, blackToken, 1, "e7", "e5"],
        [sockW, whiteGuest, whiteToken, 2, "g2", "g4"],
        [sockB, blackGuest, blackToken, 3, "d8", "h4"],
      ];
      for (const [sock, guest, token, ply, from, to] of moves) {
        const res = await playMove(sock, gameId, guest, token, ply, from, to);
        expect(res.ok).toBe(true);
      }
      const end = await waitForState(statesW, (s) => s.status === "finished");
      expect(end.result).toBe("0-1");
      const { rows } = await adminPool.query(
        `SELECT rated, white_rating_after, black_rating_after FROM "Game" WHERE id = $1`,
        [gameId],
      );
      expect(rows[0].rated).toBe(false);
      expect(rows[0].white_rating_after).toBe(null);
      expect(rows[0].black_rating_after).toBe(null);
      // Ván khách không chạm Rating của bất kỳ ai: người thắng ván rated
      // ở test (a) vẫn giữ nguyên rating và số ván.
      const prof = await rest(server.port, `/api/users/${ratedWinner}`);
      const ratings = prof.body.ratings as Record<string, { rating: number; gamesPlayed: number }>;
      expect(ratings.rapid.rating).toBe(ratedWinnerRating);
      expect(ratings.rapid.gamesPlayed).toBe(1);
    } finally {
      await server.close();
    }
  });

  it("(c) ván rated bị abort ở ply<2 → Rating không đổi", async () => {
    const server = await startServer();
    try {
      const userA = uniq("p3int_c1");
      const userB = uniq("p3int_c2");
      const regA = await register(server.port, userA);
      const regB = await register(server.port, userB);
      const sockA = connectClient(server.port, regA.cookie);
      const sockB = connectClient(server.port, regB.cookie);
      await Promise.all([waitForConnect(sockA), waitForConnect(sockB)]);
      const matchA = waitForMatch(sockA);
      const matchB = waitForMatch(sockB);
      const guestA = `guest-${userA}`;
      const guestB = `guest-${userB}`;
      await emitAck(sockA, "findMatch", { guestId: guestA, timeControlId: "3+2" });
      await emitAck(sockB, "findMatch", { guestId: guestB, timeControlId: "3+2" });
      const mA = await matchA;
      const mB = await matchB;
      const gameId = mA.gameId;
      const statesA = trackStates(sockA);
      const statesB = trackStates(sockB);
      // Cả hai bên đều join ván sau matchFound (như client thật).
      const whiteJoin = mA.color === "w"
        ? { sock: sockA, guest: guestA, token: mA.token }
        : { sock: sockB, guest: guestB, token: mB.token };
      const blackJoin = mA.color === "w"
        ? { sock: sockB, guest: guestB, token: mB.token }
        : { sock: sockA, guest: guestA, token: mA.token };
      const joinW = await emitAck(whiteJoin.sock, "joinGame", {
        gameId,
        guestId: whiteJoin.guest,
        token: whiteJoin.token,
      });
      expect(joinW.ok).toBe(true);
      expect(joinW.color).toBe("w");
      const joinB = await emitAck(blackJoin.sock, "joinGame", {
        gameId,
        guestId: blackJoin.guest,
        token: blackJoin.token,
      });
      expect(joinB.ok).toBe(true);
      expect(joinB.color).toBe("b");
      // Một bên abort khi chưa ai đi nước đầu (ply 0 < 2).
      const aborted = await emitAck(whiteJoin.sock, "abort", {
        gameId,
        guestId: whiteJoin.guest,
        token: whiteJoin.token,
      });
      expect(aborted.ok).toBe(true);
      const end = await waitForState(statesA, (s) => s.status === "aborted");
      expect(end.reason).toBe("abort");
      await waitForState(statesB, (s) => s.status === "aborted");
      const { rows } = await adminPool.query(
        `SELECT rated, white_rating_after, black_rating_after FROM "Game" WHERE id = $1`,
        [gameId],
      );
      expect(rows[0].rated).toBe(true);
      expect(rows[0].white_rating_after).toBe(null);
      expect(rows[0].black_rating_after).toBe(null);
      const profA = await rest(server.port, `/api/users/${userA}`);
      const profB = await rest(server.port, `/api/users/${userB}`);
      const ratingsA = profA.body.ratings as Record<string, { rating: number; gamesPlayed: number }>;
      const ratingsB = profB.body.ratings as Record<string, { rating: number; gamesPlayed: number }>;
      expect(ratingsA.blitz).toEqual({ rating: 1500, rd: 350, vol: 0.06, gamesPlayed: 0 });
      expect(ratingsB.blitz).toEqual({ rating: 1500, rd: 350, vol: 0.06, gamesPlayed: 0 });
    } finally {
      await server.close();
    }
  });

  it("(d) 2 tab cùng 1 tài khoản cùng findMatch → tab thứ hai bị chặn, không tự ghép", async () => {
    const server = await startServer();
    try {
      const user = uniq("p3int_d");
      const reg = await register(server.port, user);
      const tab1 = connectClient(server.port, reg.cookie);
      const tab2 = connectClient(server.port, reg.cookie);
      await Promise.all([waitForConnect(tab1), waitForConnect(tab2)]);
      const first = await emitAck(tab1, "findMatch", {
        guestId: `guest-${user}-tab1`,
        timeControlId: "10+0",
      });
      expect(first.ok).toBe(true);
      expect(server.matchmaker.size).toBe(1);
      const second = await emitAck(tab2, "findMatch", {
        guestId: `guest-${user}-tab2`,
        timeControlId: "10+0",
      });
      expect(second.ok).toBe(false);
      expect(["already-queued", "already-playing-rated"]).toContain(second.error);
      expect(server.matchmaker.size).toBe(1);
      // Không có matchFound nào tới trong 3 giây (không tự ghép).
      let matched = false;
      const onMatch = () => {
        matched = true;
      };
      tab1.once("matchFound", onMatch);
      tab2.once("matchFound", onMatch);
      await new Promise((r) => setTimeout(r, 3000));
      expect(matched).toBe(false);
      const cancelled = await emitAck(tab1, "cancelMatch", {});
      expect(cancelled.ok).toBe(true);
      expect(cancelled.cancelled).toBe(true);
      expect(server.matchmaker.size).toBe(0);
      const cancelledAgain = await emitAck(tab1, "cancelMatch", {});
      expect(cancelledAgain.ok).toBe(true);
      expect(cancelledAgain.cancelled).toBe(false);
    } finally {
      await server.close();
    }
  });

  it("(e) REST: lỗi đăng ký/đăng nhập/me và GET /api/games/:id", async () => {
    const server = await startServer();
    try {
      // Dùng lại user thắng ván rated ở test (a) để khỏi tốn lượt
      // register/login (giới hạn 10 lần/phút/IP).
      expect(ratedWinner).not.toBe("");
      const user = ratedWinner;
      // Trùng username → 409.
      const dup = await rest(server.port, "/api/auth/register", {
        method: "POST",
        body: { username: user, password: "mat-khau-123", displayName: "Trùng" },
      });
      expect(dup.status).toBe(409);
      expect(dup.body.error).toBe("username-taken");
      // Username không hợp lệ → 400.
      const badName = await rest(server.port, "/api/auth/register", {
        method: "POST",
        body: { username: "ab", password: "mat-khau-123", displayName: "Ngắn" },
      });
      expect(badName.status).toBe(400);
      expect(badName.body.error).toBe("invalid-username");
      // Sai mật khẩu → 401, không tiết lộ user có tồn tại hay không.
      const badLogin = await rest(server.port, "/api/auth/login", {
        method: "POST",
        body: { username: user, password: "sai-mat-khau" },
      });
      expect(badLogin.status).toBe(401);
      expect(badLogin.body.error).toBe("invalid-credentials");
      // Đăng nhập đúng → 200 + cookie.
      const login = await rest(server.port, "/api/auth/login", {
        method: "POST",
        body: { username: user, password: "mat-khau-123" },
      });
      expect(login.status).toBe(200);
      expect(login.cookie).not.toBe(null);
      // /api/auth/me khi chưa đăng nhập → 401; khi đăng nhập → 200.
      const meAnon = await rest(server.port, "/api/auth/me");
      expect(meAnon.status).toBe(401);
      expect(meAnon.body.error).toBe("not-logged-in");
      const me = await rest(server.port, "/api/auth/me", { cookie: login.cookie });
      expect(me.status).toBe(200);
      expect((me.body.user as { username: string }).username).toBe(user);
      // GET /api/games/:id của ván rated ở test (a).
      expect(ratedGameId).not.toBe("");
      const game = await rest(server.port, `/api/games/${ratedGameId}`);
      expect(game.status).toBe(200);
      const g = game.body.game as Record<string, unknown>;
      expect(g.rated).toBe(true);
      expect(g.result).toBe("0-1");
      expect(g.reason).toBe("checkmate");
      expect(g.moves).toEqual(["f3", "e5", "g4", "Qh4#"]);
      expect(typeof g.pgn).toBe("string");
      expect((g.pgn as string)).toContain("Qh4#");
      const white = g.white as { ratingBefore: number; ratingAfter: number } | null;
      const black = g.black as { ratingBefore: number; ratingAfter: number } | null;
      expect(white?.ratingBefore).toBe(1500);
      expect(black?.ratingBefore).toBe(1500);
      expect(white?.ratingAfter).toBeLessThan(1500);
      expect(black?.ratingAfter).toBeGreaterThan(1500);
      // Game không tồn tại → 404; user không tồn tại → 404.
      const missing = await rest(server.port, "/api/games/khong-co-game-nay");
      expect(missing.status).toBe(404);
      expect(missing.body.error).toBe("game-not-found");
      const missingUser = await rest(server.port, "/api/users/khong-co-user-nay");
      expect(missingUser.status).toBe(404);
      expect(missingUser.body.error).toBe("user-not-found");
      // Logout xóa cookie, sau đó /me → 401.
      const logout = await rest(server.port, "/api/auth/logout", {
        method: "POST",
        cookie: login.cookie,
      });
      expect(logout.status).toBe(200);
      const meAfter = await rest(server.port, "/api/auth/me", { cookie: login.cookie });
      expect(meAfter.status).toBe(401);
    } finally {
      await server.close();
    }
  });
});
