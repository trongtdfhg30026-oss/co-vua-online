import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { io } from "socket.io-client";
import type { Socket } from "socket.io-client";
import pg from "pg";
import { createPool, migrate } from "../src/db.js";
import { createServer } from "../src/server.js";
import type { RunningServer } from "../src/server.js";
import type { OnlineGameState } from "@co-vua/shared";

/**
 * Test tích hợp Giai đoạn 2 với PostgreSQL THẬT (database
 * co_vua_online_test) và socket.io-client thật. Không dùng pg-mem hay
 * bản giả trong bộ nhớ.
 *
 * Hạn nước đầu được rút ngắn bằng FIRST_MOVE_TIMEOUT_MS qua tham số
 * firstMoveTimeoutMs của createServer (mặc định production là 30000ms).
 * Đồng hồ 1+0 được kiểm bằng chờ thật vài giây, vì luật đồng hồ gắn
 * với thời gian thật; logic trừ/cộng đã có test đơn vị bằng thời gian
 * giả ở src/clock.test.ts.
 */
const TEST_DATABASE_URL =
  process.env["TEST_DATABASE_URL"] ??
  "postgresql://covua:covua-dev-pass@127.0.0.1:5432/co_vua_online_test";

let portCounter = 3120;

interface Ack {
  ok: boolean;
  error?: string;
  gameId?: string;
  color?: "w" | "b" | null;
  token?: string | null;
  state?: OnlineGameState;
  newGameId?: string;
}

function connectClient(port: number): Socket {
  const socket = io(`http://127.0.0.1:${port}`, { autoConnect: false });
  socket.connect();
  return socket;
}

function emitAck(socket: Socket, event: string, payload: unknown): Promise<Ack> {
  return new Promise((resolve) => {
    socket.emit(event, payload, (res: Ack) => resolve(res));
  });
}

async function waitForConnect(socket: Socket): Promise<void> {
  if (socket.connected) return;
  await new Promise<void>((resolve) => {
    socket.once("connect", () => resolve());
  });
}

interface TrackedClient {
  socket: Socket;
  states: OnlineGameState[];
  rematchTokens: { newGameId: string; color: string; token: string }[];
}

function track(socket: Socket): TrackedClient {
  const tracked: TrackedClient = { socket, states: [], rematchTokens: [] };
  socket.on("gameState", (state: OnlineGameState) => {
    tracked.states.push(state);
  });
  socket.on("rematchToken", (payload: { newGameId: string; color: string; token: string }) => {
    tracked.rematchTokens.push(payload);
  });
  return tracked;
}

async function waitForState(
  tracked: TrackedClient,
  predicate: (s: OnlineGameState) => boolean,
  timeoutMs = 8000,
): Promise<OnlineGameState> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const found = [...tracked.states].reverse().find(predicate);
    if (found) return found;
    if (Date.now() > deadline) {
      throw new Error(
        `Hết thời gian chờ gameState. Các trạng thái đã thấy: ${tracked.states
          .map((s) => `${s.status}/ply${s.ply}/${s.result ?? "-"}`)
          .join(", ")}`,
      );
    }
    await new Promise((r) => setTimeout(r, 50));
  }
}

async function startServer(
  firstMoveTimeoutMs?: number,
  disconnectTimeoutMs?: number,
): Promise<RunningServer> {
  const port = portCounter;
  portCounter += 1;
  return createServer({
    port,
    databaseUrl: TEST_DATABASE_URL,
    firstMoveTimeoutMs,
    disconnectTimeoutMs,
  });
}

async function createAndJoin(
  server: RunningServer,
  timeControlId = "10+0",
): Promise<{
  gameId: string;
  white: TrackedClient;
  black: TrackedClient;
  whiteGuest: string;
  blackGuest: string;
  whiteToken: string;
  blackToken: string;
}> {
  const whiteGuest = `guest-white-${Math.random().toString(36).slice(2, 8)}`;
  const blackGuest = `guest-black-${Math.random().toString(36).slice(2, 8)}`;
  const white = track(connectClient(server.port));
  const black = track(connectClient(server.port));
  await Promise.all([waitForConnect(white.socket), waitForConnect(black.socket)]);
  const created = await emitAck(white.socket, "createGame", {
    guestId: whiteGuest,
    timeControlId,
    colorChoice: "w",
  });
  expect(created.ok).toBe(true);
  const gameId = created.gameId as string;
  const whiteToken = created.token as string;
  const joined = await emitAck(black.socket, "joinGame", {
    gameId,
    guestId: blackGuest,
  });
  expect(joined.ok).toBe(true);
  const blackToken = joined.token as string;
  // Hồi quy: broadcast khi ván bắt đầu không được mang myColor của
  // người vừa vào — nếu không, người tạo (Trắng) sẽ bị đổi thành Đen.
  const playingWhite = await waitForState(white, (s) => s.status === "playing");
  expect(playingWhite.myColor).toBe(null);
  await waitForState(black, (s) => s.status === "playing");
  return { gameId, white, black, whiteGuest, blackGuest, whiteToken, blackToken };
}

async function playMove(
  client: TrackedClient,
  gameId: string,
  guestId: string,
  token: string,
  ply: number,
  from: string,
  to: string,
): Promise<Ack> {
  return emitAck(client.socket, "move", {
    gameId,
    guestId,
    token,
    ply,
    from,
    to,
  });
}

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

let adminPool: pg.Pool;

beforeAll(async () => {
  adminPool = createPool(TEST_DATABASE_URL);
  await migrate(adminPool);
  await adminPool.query(`TRUNCATE "GameMove", "ChatMessage", "Game" CASCADE`);
}, 30000);

afterAll(async () => {
  await adminPool.end();
});

describe("Giai đoạn 2: phòng online", () => {
  it("ván hoàn chỉnh tới chiếu hết (Fool's mate)", async () => {
    const server = await startServer();
    try {
      const g = await createAndJoin(server);
      const moves: [TrackedClient, string, string, number, string, string][] = [
        [g.white, g.whiteGuest, g.whiteToken, 0, "f2", "f3"],
        [g.black, g.blackGuest, g.blackToken, 1, "e7", "e5"],
        [g.white, g.whiteGuest, g.whiteToken, 2, "g2", "g4"],
        [g.black, g.blackGuest, g.blackToken, 3, "d8", "h4"],
      ];
      for (const [client, guest, token, ply, from, to] of moves) {
        const res = await playMove(client, g.gameId, guest, token, ply, from, to);
        expect(res.ok).toBe(true);
      }
      const endWhite = await waitForState(g.white, (s) => s.status === "finished");
      const endBlack = await waitForState(g.black, (s) => s.status === "finished");
      expect(endWhite.result).toBe("0-1");
      expect(endWhite.reason).toBe("checkmate");
      expect(endBlack.result).toBe("0-1");
      expect(endBlack.moves).toEqual(["f3", "e5", "g4", "Qh4#"]);
      const { rows } = await adminPool.query(
        `SELECT result, reason FROM "Game" WHERE id = $1`,
        [g.gameId],
      );
      expect(rows[0].result).toBe("0-1");
      expect(rows[0].reason).toBe("checkmate");
      const movesRows = await adminPool.query(
        `SELECT count(*)::int AS n FROM "GameMove" WHERE "gameId" = $1`,
        [g.gameId],
      );
      expect(movesRows.rows[0].n).toBe(4);
    } finally {
      await server.close();
    }
  });

  it("tạo phòng màu Ngẫu nhiên: người tạo vào phòng vẫn chờ, không tự đấu với chính mình", async () => {
    const server = await startServer();
    try {
      const creatorGuest = `guest-creator-${Math.random().toString(36).slice(2, 8)}`;
      const creator = track(connectClient(server.port));
      await waitForConnect(creator.socket);
      const created = await emitAck(creator.socket, "createGame", {
        guestId: creatorGuest,
        timeControlId: "10+0",
        colorChoice: "random",
      });
      expect(created.ok).toBe(true);
      // Màu đã bốc thăm ngay khi tạo (w hoặc b), không còn null.
      expect(created.color === "w" || created.color === "b").toBe(true);
      const gameId = created.gameId as string;
      const creatorColor = created.color as "w" | "b";
      // Người tạo vào phòng của mình: vẫn chờ đối thủ, chưa bắt đầu.
      // State tới qua sự kiện gameState, không nằm trong ack của joinGame.
      const joined = await emitAck(creator.socket, "joinGame", {
        gameId,
        guestId: creatorGuest,
        token: created.token,
      });
      expect(joined.ok).toBe(true);
      expect(joined.color).toBe(creatorColor);
      const waiting = await waitForState(creator, (s) => s.status === "waiting");
      expect(waiting.status).toBe("waiting");
      // Hồi quy: trước bản sửa, lần join này ngồi người tạo vào cả hai ghế
      // và ván tự chuyển sang playing với ply 0.
      const { rows } = await adminPool.query(
        `SELECT status, "whiteGuestId", "blackGuestId" FROM "Game" WHERE id = $1`,
        [gameId],
      );
      expect(rows[0].status).toBe("waiting");
      expect([rows[0].whiteGuestId, rows[0].blackGuestId].filter(Boolean)).toHaveLength(1);
      // Đối thủ vào bằng link mời: ván bắt đầu, hai màu khác nhau.
      const oppGuest = `guest-opp-${Math.random().toString(36).slice(2, 8)}`;
      const opp = track(connectClient(server.port));
      await waitForConnect(opp.socket);
      const joinedOpp = await emitAck(opp.socket, "joinGame", { gameId, guestId: oppGuest });
      expect(joinedOpp.ok).toBe(true);
      expect(joinedOpp.color).not.toBe(creatorColor);
      const playingOpp = await waitForState(opp, (s) => s.status === "playing");
      expect(playingOpp.status).toBe("playing");
      await waitForState(creator, (s) => s.status === "playing");
    } finally {
      await server.close();
    }
  });

  it("nước đi sai, sai lượt và gửi trùng ply đều bị từ chối", async () => {
    const server = await startServer();
    try {
      const g = await createAndJoin(server);
      // Nước đi sai luật: tốt e2 không đi được tới e5.
      const illegal = await playMove(g.white, g.gameId, g.whiteGuest, g.whiteToken, 0, "e2", "e5");
      expect(illegal.ok).toBe(false);
      expect(illegal.error).toBe("illegal-move");
      // Đen đi khi chưa tới lượt Trắng.
      const wrongTurn = await playMove(g.black, g.gameId, g.blackGuest, g.blackToken, 0, "e7", "e5");
      expect(wrongTurn.ok).toBe(false);
      expect(wrongTurn.error).toBe("wrong-turn");
      // Nước đúng.
      const ok = await playMove(g.white, g.gameId, g.whiteGuest, g.whiteToken, 0, "e2", "e4");
      expect(ok.ok).toBe(true);
      // Gửi trùng ply 0 lần nữa.
      const dup = await playMove(g.white, g.gameId, g.whiteGuest, g.whiteToken, 0, "d2", "d4");
      expect(dup.ok).toBe(false);
      expect(dup.error).toBe("ply-mismatch");
      // Ply đúng thì đi được.
      const ok2 = await playMove(g.black, g.gameId, g.blackGuest, g.blackToken, 1, "e7", "e5");
      expect(ok2.ok).toBe(true);
    } finally {
      await server.close();
    }
  });

  it("người ngoài ván không đi được quân và không chat được", async () => {
    const server = await startServer();
    try {
      const g = await createAndJoin(server);
      const outsiderGuest = `guest-outsider-${Math.random().toString(36).slice(2, 8)}`;
      const outsider = track(connectClient(server.port));
      await waitForConnect(outsider.socket);
      const joined = await emitAck(outsider.socket, "joinGame", {
        gameId: g.gameId,
        guestId: outsiderGuest,
      });
      expect(joined.ok).toBe(true);
      expect(joined.color).toBe(null);
      // Mạo danh guestId của người tạo nhưng không có token thì vẫn chỉ
      // được xem, không chiếm được ghế Trắng.
      const forged = await emitAck(outsider.socket, "joinGame", {
        gameId: g.gameId,
        guestId: g.whiteGuest,
      });
      expect(forged.ok).toBe(true);
      expect(forged.color).toBe(null);
      const move = await playMove(outsider, g.gameId, outsiderGuest, "token-gia", 0, "e2", "e4");
      expect(move.ok).toBe(false);
      expect(move.error).toBe("not-a-player");
      const chat = await emitAck(outsider.socket, "chat", {
        gameId: g.gameId,
        guestId: outsiderGuest,
        token: "token-gia",
        text: "Tôi chen vào đây",
      });
      expect(chat.ok).toBe(false);
      outsider.socket.disconnect();
    } finally {
      await server.close();
    }
  });

  it("mất mạng rồi kết nối lại khôi phục đúng ván và đồng hồ", async () => {
    const server = await startServer();
    try {
      const g = await createAndJoin(server, "10+0");
      await playMove(g.white, g.gameId, g.whiteGuest, g.whiteToken, 0, "e2", "e4");
      await playMove(g.black, g.gameId, g.blackGuest, g.blackToken, 1, "e7", "e5");
      const before = await waitForState(g.white, (s) => s.ply === 2);
      g.white.socket.disconnect();
      await sleep(500);
      const white2 = track(connectClient(server.port));
      await waitForConnect(white2.socket);
      const rejoined = await emitAck(white2.socket, "joinGame", {
        gameId: g.gameId,
        guestId: g.whiteGuest,
        token: g.whiteToken,
      });
      expect(rejoined.ok).toBe(true);
      expect(rejoined.color).toBe("w");
      const after = await waitForState(white2, (s) => s.ply === 2);
      expect(after.fen).toBe(before.fen);
      expect(after.moves).toEqual(["e4", "e5"]);
      // Đồng hồ đã chạy từ sau nước thứ hai: Trắng đã mất một ít thời gian
      // nhưng không mất quá 5 giây (thời gian test thực tế).
      expect(after.whiteClockMs).toBeLessThanOrEqual(before.whiteClockMs);
      expect(after.whiteClockMs).toBeGreaterThan(before.whiteClockMs - 5000);
      expect(after.blackClockMs).toBe(600000);
      white2.socket.disconnect();
    } finally {
      await server.close();
    }
  });

  it("restart server giữa ván khôi phục đúng ván và đồng hồ", async () => {
    const serverA = await startServer();
    let gameId = "";
    let whiteToken = "";
    let blackToken = "";
    let whiteGuest = "";
    let blackGuest = "";
    let clocksBefore = { w: 0, b: 0 };
    try {
      const g = await createAndJoin(serverA, "10+0");
      gameId = g.gameId;
      whiteToken = g.whiteToken;
      blackToken = g.blackToken;
      whiteGuest = g.whiteGuest;
      blackGuest = g.blackGuest;
      await playMove(g.white, gameId, whiteGuest, whiteToken, 0, "e2", "e4");
      await playMove(g.black, gameId, blackGuest, blackToken, 1, "e7", "e5");
      const state = await waitForState(g.white, (s) => s.ply === 2);
      clocksBefore = { w: state.whiteClockMs, b: state.blackClockMs };
      g.white.socket.disconnect();
      g.black.socket.disconnect();
    } finally {
      await serverA.close();
    }
    // Server B khởi động lại trên cổng khác, cùng database test.
    const serverB = await startServer();
    try {
      const white2 = track(connectClient(serverB.port));
      const black2 = track(connectClient(serverB.port));
      await Promise.all([waitForConnect(white2.socket), waitForConnect(black2.socket)]);
      await emitAck(white2.socket, "joinGame", {
        gameId,
        guestId: whiteGuest,
        token: whiteToken,
      });
      await emitAck(black2.socket, "joinGame", {
        gameId,
        guestId: blackGuest,
        token: blackToken,
      });
      const restored = await waitForState(white2, (s) => s.ply === 2);
      expect(restored.status).toBe("playing");
      expect(restored.moves).toEqual(["e4", "e5"]);
      // Thời gian server ngừng hoạt động không trừ vào đồng hồ: sai lệch
      // chỉ trong khoảng lưu snapshot định kỳ (2 giây) cộng thời gian test.
      expect(Math.abs(restored.whiteClockMs - clocksBefore.w)).toBeLessThanOrEqual(3000);
      expect(Math.abs(restored.blackClockMs - clocksBefore.b)).toBeLessThanOrEqual(3000);
      // Ván vẫn chơi tiếp được sau restart.
      const next = await playMove(white2, gameId, whiteGuest, whiteToken, 2, "g1", "f3");
      expect(next.ok).toBe(true);
      white2.socket.disconnect();
      black2.socket.disconnect();
    } finally {
      await serverB.close();
    }
  });

  it("đồng hồ đứng yên trước nước đầu của cả hai, chạy sau đó, cộng increment", async () => {
    const server = await startServer();
    try {
      const g = await createAndJoin(server, "1+0");
      await sleep(2000);
      let state = await waitForState(g.white, (s) => s.status === "playing");
      expect(state.whiteClockMs).toBe(60000);
      expect(state.blackClockMs).toBe(60000);
      await playMove(g.white, g.gameId, g.whiteGuest, g.whiteToken, 0, "e2", "e4");
      await sleep(1500);
      state = await waitForState(g.white, (s) => s.ply === 1);
      expect(state.whiteClockMs).toBe(60000);
      expect(state.blackClockMs).toBe(60000);
      await playMove(g.black, g.gameId, g.blackGuest, g.blackToken, 1, "e7", "e5");
      await sleep(2500);
      state = await waitForState(g.white, (s) => s.ply === 2);
      expect(state.whiteClockMs).toBeLessThan(60000);
      expect(state.whiteClockMs).toBeGreaterThan(55000);
      expect(state.blackClockMs).toBe(60000);
    } finally {
      await server.close();
    }
    // Increment: ván 3+2, bên vừa đi được cộng đúng 2 giây.
    const server2 = await startServer();
    try {
      const g = await createAndJoin(server2, "3+2");
      await playMove(g.white, g.gameId, g.whiteGuest, g.whiteToken, 0, "e2", "e4");
      await playMove(g.black, g.gameId, g.blackGuest, g.blackToken, 1, "e7", "e5");
      const before = await waitForState(g.white, (s) => s.ply === 2);
      await sleep(300);
      await playMove(g.white, g.gameId, g.whiteGuest, g.whiteToken, 2, "g1", "f3");
      const after = await waitForState(g.white, (s) => s.ply === 3);
      expect(after.whiteClockMs).toBeGreaterThan(before.whiteClockMs + 1500);
      expect(after.whiteClockMs).toBeLessThanOrEqual(before.whiteClockMs + 2000);
    } finally {
      await server2.close();
    }
  });

  it("không đi nước đầu trong hạn thì hủy ván", async () => {
    const server = await startServer(2500);
    try {
      const g = await createAndJoin(server, "10+0");
      const aborted = await waitForState(g.white, (s) => s.status === "aborted", 10000);
      expect(aborted.reason).toBe("abort");
      const { rows } = await adminPool.query(
        `SELECT status, reason FROM "Game" WHERE id = $1`,
        [g.gameId],
      );
      expect(rows[0].status).toBe("aborted");
      expect(rows[0].reason).toBe("abort");
    } finally {
      await server.close();
    }
  });

  it("xin hòa, đầu hàng, đấu lại và chat", async () => {
    const server = await startServer();
    try {
      const g = await createAndJoin(server);
      const offer = await emitAck(g.white.socket, "offerDraw", {
        gameId: g.gameId,
        guestId: g.whiteGuest,
        token: g.whiteToken,
      });
      expect(offer.ok).toBe(true);
      const offered = await waitForState(g.black, (s) => s.drawOfferBy === "w");
      expect(offered.drawOfferBy).toBe("w");
      const accept = await emitAck(g.black.socket, "respondDraw", {
        gameId: g.gameId,
        guestId: g.blackGuest,
        token: g.blackToken,
        accept: true,
      });
      expect(accept.ok).toBe(true);
      const drawn = await waitForState(g.white, (s) => s.status === "finished");
      expect(drawn.result).toBe("1/2-1/2");
      expect(drawn.reason).toBe("draw-agreement");
      // Chat trong ván đã hòa vẫn gửi được cho người chơi (server không cấm).
      const chat = await emitAck(g.white.socket, "chat", {
        gameId: g.gameId,
        guestId: g.whiteGuest,
        token: g.whiteToken,
        text: "Hòa vui vẻ nhé",
      });
      expect(chat.ok).toBe(true);
      const withChat = await waitForState(g.black, (s) => s.chat.length >= 1);
      expect(withChat.chat[0]?.text).toBe("Hòa vui vẻ nhé");
      const linkChat = await emitAck(g.white.socket, "chat", {
        gameId: g.gameId,
        guestId: g.whiteGuest,
        token: g.whiteToken,
        text: "xem https://example.com",
      });
      expect(linkChat.ok).toBe(false);
      // Đấu lại: Trắng đề nghị, Đen đồng ý, đổi màu.
      const rematchOffer = await emitAck(g.white.socket, "offerRematch", {
        gameId: g.gameId,
        guestId: g.whiteGuest,
        token: g.whiteToken,
      });
      expect(rematchOffer.ok).toBe(true);
      const acceptRematch = await emitAck(g.black.socket, "acceptRematch", {
        gameId: g.gameId,
        guestId: g.blackGuest,
        token: g.blackToken,
      });
      expect(acceptRematch.ok).toBe(true);
      const newGameId = acceptRematch.newGameId as string;
      expect(newGameId).not.toBe(g.gameId);
      const deadline = Date.now() + 8000;
      for (;;) {
        if (g.white.rematchTokens.length > 0 && g.black.rematchTokens.length > 0) break;
        if (Date.now() > deadline) throw new Error("Không nhận được rematchToken");
        await sleep(50);
      }
      const whiteToken = g.white.rematchTokens[0];
      const blackToken = g.black.rematchTokens[0];
      expect(whiteToken?.newGameId).toBe(newGameId);
      expect(blackToken?.newGameId).toBe(newGameId);
      // Đổi màu: Trắng cũ thành Đen, Đen cũ thành Trắng.
      expect(whiteToken?.color).toBe("b");
      expect(blackToken?.color).toBe("w");
    } finally {
      await server.close();
    }
  });

  it("đầu hàng kết thúc ván ngay", async () => {
    const server = await startServer();
    try {
      const g = await createAndJoin(server);
      await playMove(g.white, g.gameId, g.whiteGuest, g.whiteToken, 0, "e2", "e4");
      const resign = await emitAck(g.white.socket, "resign", {
        gameId: g.gameId,
        guestId: g.whiteGuest,
        token: g.whiteToken,
      });
      expect(resign.ok).toBe(true);
      const ended = await waitForState(g.black, (s) => s.status === "finished");
      expect(ended.result).toBe("0-1");
      expect(ended.reason).toBe("resign");
    } finally {
      await server.close();
    }
  });

  it("nước đi và snapshot ghi cùng transaction: DB khớp với trạng thái ván", async () => {
    const server = await startServer();
    try {
      const g = await createAndJoin(server, "10+0");
      await playMove(g.white, g.gameId, g.whiteGuest, g.whiteToken, 0, "e2", "e4");
      await playMove(g.black, g.gameId, g.blackGuest, g.blackToken, 1, "e7", "e5");
      await playMove(g.white, g.gameId, g.whiteGuest, g.whiteToken, 2, "g1", "f3");
      const state = await waitForState(g.white, (s) => s.ply === 3);
      const moves = await adminPool.query(
        `SELECT ply, san, "fenAfter" FROM "GameMove" WHERE "gameId" = $1 ORDER BY ply`,
        [g.gameId],
      );
      expect(moves.rows.map((r: { san: string }) => r.san)).toEqual([
        "e4",
        "e5",
        "Nf3",
      ]);
      const game = await adminPool.query(
        `SELECT fen, "currentPly" FROM "Game" WHERE id = $1`,
        [g.gameId],
      );
      expect(Number(game.rows[0].currentPly)).toBe(3);
      expect(game.rows[0].fen).toBe(state.fen);
      expect(moves.rows[2].fenAfter).toBe(state.fen);
    } finally {
      await server.close();
    }
  });

  it("ghi DB lỗi thì rollback: nước đi bị undo, snapshot không lệch", async () => {
    const server = await startServer();
    try {
      const g = await createAndJoin(server, "10+0");
      await playMove(g.white, g.gameId, g.whiteGuest, g.whiteToken, 0, "e2", "e4");
      await playMove(g.black, g.gameId, g.blackGuest, g.blackToken, 1, "e7", "e5");
      const before = await waitForState(g.white, (s) => s.ply === 2);
      // Chèn trước một nước giả cùng ply 2 để INSERT nước thật vi phạm
      // UNIQUE (gameId, ply) và transaction phải rollback.
      await adminPool.query(
        `INSERT INTO "GameMove" ("gameId", ply, san, uci, "fenAfter", "clockWhiteMs", "clockBlackMs")
         VALUES ($1, 2, 'Nf3', 'g1f3', $2, 600000, 600000)`,
        [g.gameId, before.fen],
      );
      const failed = await playMove(
        g.white,
        g.gameId,
        g.whiteGuest,
        g.whiteToken,
        2,
        "g1",
        "f3",
      );
      expect(failed.ok).toBe(false);
      expect(failed.error).toBe("db-error");
      // Ván trong bộ nhớ và DB đều quay lại như trước nước đi lỗi.
      const after = await waitForState(g.white, (s) => s.ply === 2);
      expect(after.moves).toEqual(["e4", "e5"]);
      expect(Math.abs(after.whiteClockMs - before.whiteClockMs)).toBeLessThan(500);
      const game = await adminPool.query(
        `SELECT fen, "currentPly" FROM "Game" WHERE id = $1`,
        [g.gameId],
      );
      expect(Number(game.rows[0].currentPly)).toBe(2);
      expect(game.rows[0].fen).toBe(before.fen);
    } finally {
      await server.close();
    }
  });

  it("bù trễ mạng: latency đo được lưu theo người chơi, hiệu lực trừ tối đa 300ms", async () => {
    const server = await startServer();
    try {
      const g = await createAndJoin(server, "10+0");
      // Chờ một chu kỳ ping/pong của server (5 giây) để có số đo thật.
      await sleep(6000);
      const measured = server.manager.getLatencyMs(g.gameId, "w");
      expect(Number.isFinite(measured)).toBe(true);
      expect(measured).toBeGreaterThanOrEqual(0);
      // Ghi đè số đo để kiểm tra công thức bù (không tin số client gửi).
      server.manager.recordLatency(g.gameId, "w", 200);
      expect(server.manager.effectiveMoveTime(g.gameId, "w", 10000)).toBe(9800);
      server.manager.recordLatency(g.gameId, "w", 1000);
      expect(server.manager.effectiveMoveTime(g.gameId, "w", 10000)).toBe(9700);
      server.manager.recordLatency(g.gameId, "w", -5);
      // Số đo không hợp lệ bị bỏ qua, giữ số đo cũ (1000 -> bù 300ms).
      expect(server.manager.effectiveMoveTime(g.gameId, "w", 10000)).toBe(9700);
    } finally {
      await server.close();
    }
  });

  it("latency lẻ (RTT/2 = .5ms) không làm nước đi bị từ chối db-error (hồi quy audit)", async () => {
    const server = await startServer();
    try {
      const g = await createAndJoin(server, "10+0");
      // RTT lẻ -> one-way 66.5ms: trước bản sửa, đồng hồ ra 599866.5 và
      // INSERT cột integer của PostgreSQL từ chối nước g4 (ply 3, nước
      // đầu tiên trừ đồng hồ sau khi đồng hồ bắt đầu chạy ở ply 2).
      server.manager.recordLatency(g.gameId, "w", 66.5);
      expect(server.manager.getLatencyMs(g.gameId, "w")).toBe(67);
      const m1 = await playMove(g.white, g.gameId, g.whiteGuest, g.whiteToken, 0, "f2", "f3");
      expect(m1.ok).toBe(true);
      const m2 = await playMove(g.black, g.gameId, g.blackGuest, g.blackToken, 1, "e7", "e5");
      expect(m2.ok).toBe(true);
      const m3 = await playMove(g.white, g.gameId, g.whiteGuest, g.whiteToken, 2, "g2", "g4");
      expect(m3.ok).toBe(true);
      const rows = await adminPool.query(
        `SELECT "clockWhiteMs", "clockBlackMs" FROM "GameMove" WHERE "gameId" = $1 ORDER BY ply`,
        [g.gameId],
      );
      expect(rows.rows.length).toBe(3);
      for (const r of rows.rows) {
        expect(Number.isInteger(Number(r.clockWhiteMs))).toBe(true);
        expect(Number.isInteger(Number(r.clockBlackMs))).toBe(true);
      }
    } finally {
      await server.close();
    }
  });

  it("mất mạng quá hạn ở 1+0 thì xử thua, đối thủ thấy đếm ngược", async () => {
    const server = await startServer(undefined, 2500);
    try {
      const g = await createAndJoin(server, "1+0");
      await playMove(g.white, g.gameId, g.whiteGuest, g.whiteToken, 0, "e2", "e4");
      await playMove(g.black, g.gameId, g.blackGuest, g.blackToken, 1, "e7", "e5");
      g.black.socket.disconnect();
      const warned = await waitForState(
        g.white,
        (s) => s.disconnected.some((d) => d.color === "b"),
        8000,
      );
      const entry = warned.disconnected.find((d) => d.color === "b");
      expect(entry).toBeDefined();
      expect(entry?.secondsLeft).toBeGreaterThan(0);
      expect(entry?.secondsLeft).toBeLessThanOrEqual(3);
      const ended = await waitForState(
        g.white,
        (s) => s.status === "finished",
        8000,
      );
      expect(ended.result).toBe("1-0");
      expect(ended.reason).toBe("disconnect");
      const game = await adminPool.query(
        `SELECT status, reason FROM "Game" WHERE id = $1`,
        [g.gameId],
      );
      expect(game.rows[0].status).toBe("finished");
      expect(game.rows[0].reason).toBe("disconnect");
    } finally {
      await server.close();
    }
  });

  it("cả hai cùng mất mạng thì không ai bị xử thua", async () => {
    const server = await startServer(undefined, 2500);
    try {
      const g = await createAndJoin(server, "10+0");
      await playMove(g.white, g.gameId, g.whiteGuest, g.whiteToken, 0, "e2", "e4");
      await playMove(g.black, g.gameId, g.blackGuest, g.blackToken, 1, "e7", "e5");
      g.white.socket.disconnect();
      g.black.socket.disconnect();
      await sleep(4000);
      // Cả hai đều quá hạn nhưng ván vẫn chờ, không xử oan ai.
      const states = await adminPool.query(
        `SELECT status FROM "Game" WHERE id = $1`,
        [g.gameId],
      );
      expect(states.rows[0].status).toBe("playing");
      // Một bên kết nối lại: bên kia được đặt lại đếm ngược từ lúc này
      // (thời gian cả hai cùng mất mạng không tính cho ai), vẫn chưa thua.
      g.white.socket.connect();
      await waitForConnect(g.white.socket);
      const rejoined = await emitAck(g.white.socket, "joinGame", {
        gameId: g.gameId,
        guestId: g.whiteGuest,
        token: g.whiteToken,
      });
      expect(rejoined.ok).toBe(true);
      await sleep(1000);
      const still = await adminPool.query(
        `SELECT status FROM "Game" WHERE id = $1`,
        [g.gameId],
      );
      expect(still.rows[0].status).toBe("playing");
      // Bên còn lại kết nối lại trong hạn mới: ván tiếp tục được.
      g.black.socket.connect();
      await waitForConnect(g.black.socket);
      const rejoinedBlack = await emitAck(g.black.socket, "joinGame", {
        gameId: g.gameId,
        guestId: g.blackGuest,
        token: g.blackToken,
      });
      expect(rejoinedBlack.ok).toBe(true);
      const moved = await playMove(
        g.white,
        g.gameId,
        g.whiteGuest,
        g.whiteToken,
        2,
        "g1",
        "f3",
      );
      expect(moved.ok).toBe(true);
    } finally {
      await server.close();
    }
  });

  it("kết nối lại trước hạn thì hủy đếm ngược, ván tiếp tục", async () => {
    const server = await startServer(undefined, 2500);
    try {
      const g = await createAndJoin(server, "10+0");
      await playMove(g.white, g.gameId, g.whiteGuest, g.whiteToken, 0, "e2", "e4");
      await playMove(g.black, g.gameId, g.blackGuest, g.blackToken, 1, "e7", "e5");
      g.black.socket.disconnect();
      await waitForState(
        g.white,
        (s) => s.disconnected.some((d) => d.color === "b"),
        8000,
      );
      await sleep(1000);
      g.black.socket.connect();
      await waitForConnect(g.black.socket);
      const rejoined = await emitAck(g.black.socket, "joinGame", {
        gameId: g.gameId,
        guestId: g.blackGuest,
        token: g.blackToken,
      });
      expect(rejoined.ok).toBe(true);
      // Quá hạn gốc (2.5 giây) mà ván vẫn chơi tiếp được.
      await sleep(3000);
      const moved = await playMove(
        g.white,
        g.gameId,
        g.whiteGuest,
        g.whiteToken,
        2,
        "g1",
        "f3",
      );
      expect(moved.ok).toBe(true);
      const state = await waitForState(g.white, (s) => s.ply === 3);
      expect(state.disconnected).toEqual([]);
    } finally {
      await server.close();
    }
  });

  it("giới hạn tần suất: gửi ồ ạt join/move/chat thì bị từ chối rate-limited", async () => {
    const server = await startServer();
    try {
      const g = await createAndJoin(server, "10+0");
      // Flood joinGame (giới hạn 10/phút): gửi 15 lần vào phòng không có.
      const flooder = track(connectClient(server.port));
      await waitForConnect(flooder.socket);
      const joinResults: Ack[] = [];
      for (let i = 0; i < 15; i += 1) {
        joinResults.push(
          await emitAck(flooder.socket, "joinGame", {
            gameId: "khong-co-phong-nay",
            guestId: `guest-flood-${i}`,
          }),
        );
      }
      expect(joinResults.some((r) => r.error === "rate-limited")).toBe(true);
      flooder.socket.disconnect();
      // Flood move (giới hạn 20/phút): gửi 25 nước sai liên tiếp.
      const moveResults: Ack[] = [];
      for (let i = 0; i < 25; i += 1) {
        moveResults.push(
          await playMove(g.white, g.gameId, g.whiteGuest, g.whiteToken, 0, "e2", "e5"),
        );
      }
      expect(moveResults.some((r) => r.error === "rate-limited")).toBe(true);
      // Flood chat: tin đầu qua, tin tiếp theo trong 2 giây bị chặn.
      const chat1 = await emitAck(g.white.socket, "chat", {
        gameId: g.gameId,
        guestId: g.whiteGuest,
        token: g.whiteToken,
        text: "Chào bạn",
      });
      expect(chat1.ok).toBe(true);
      const chat2 = await emitAck(g.white.socket, "chat", {
        gameId: g.gameId,
        guestId: g.whiteGuest,
        token: g.whiteToken,
        text: "Tin thứ hai quá nhanh",
      });
      expect(chat2.ok).toBe(false);
    } finally {
      await server.close();
    }
  });
});
