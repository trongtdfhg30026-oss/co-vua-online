import { existsSync } from "node:fs";
import { createServer as createHttpServer } from "node:http";
import type { Server as HttpServer } from "node:http";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type pg from "pg";
import { Server as SocketServer } from "socket.io";
import type { Socket } from "socket.io";
import { createPool, migrate } from "./db.js";
import { GameManager } from "./gameManager.js";
import { getRatings, getSessionUser } from "./accounts.js";
import type { PublicUser } from "./accounts.js";
import { Matchmaker } from "./matchmaking.js";
import { handleRest, parseSessionTokenFromCookie } from "./rest.js";
import { serveStaticFile } from "./static.js";
import { categoryForTimeControl } from "@co-vua/shared";
import type { Color } from "@co-vua/shared";
import type { OnlineGameState } from "@co-vua/shared";

/** Thư mục web đã build, mặc định apps/web/dist (tính từ src/server.ts). */
const DEFAULT_WEB_DIST_DIR = fileURLToPath(
  new URL("../../web/dist", import.meta.url),
);

export interface ServerOptions {
  port: number;
  databaseUrl: string;
  /**
   * Địa chỉ bind. Mặc định 127.0.0.1 (chạy dev trên máy cá nhân).
   * Khi chạy trong Docker sau reverse proxy (Caddy), đặt 0.0.0.0
   * qua biến môi trường HOST để container khác tới được.
   */
  host?: string;
  /**
   * Thư mục web đã build để server phục vụ trực tiếp (một service
   * phục vụ cả web lẫn API/socket trên cùng origin — deploy Render).
   * Mặc định apps/web/dist; chỉ bật khi thư mục có index.html.
   */
  webDistDir?: string;
  firstMoveTimeoutMs?: number;
  disconnectTimeoutMs?: number;
}

export interface RunningServer {
  httpServer: HttpServer;
  io: SocketServer;
  manager: GameManager;
  matchmaker: Matchmaker;
  pool: pg.Pool;
  port: number;
  close: () => Promise<void>;
}

/**
 * Giới hạn tần suất theo từng sự kiện socket, tính theo socket (mỗi
 * kết nối một bộ đếm riêng). Chat còn có thêm giới hạn 1 tin/2 giây
 * ở GameManager. Vượt quá thì từ chối với lỗi "rate-limited".
 */
const RATE_LIMITS: Record<string, { max: number; windowMs: number }> = {
  move: { max: 20, windowMs: 60000 },
  createGame: { max: 10, windowMs: 60000 },
  joinGame: { max: 10, windowMs: 60000 },
  chat: { max: 30, windowMs: 60000 },
  offerDraw: { max: 5, windowMs: 60000 },
  respondDraw: { max: 5, windowMs: 60000 },
  resign: { max: 5, windowMs: 60000 },
  abort: { max: 5, windowMs: 60000 },
  offerRematch: { max: 5, windowMs: 60000 },
  acceptRematch: { max: 5, windowMs: 60000 },
  findMatch: { max: 10, windowMs: 60000 },
  cancelMatch: { max: 10, windowMs: 60000 },
};

interface RateBucket {
  count: number;
  windowStart: number;
}

interface ClientData {
  guestId: string | null;
  gameId: string | null;
  color: Color | null;
  token: string | null;
  buckets: Map<string, RateBucket>;
  /** Tài khoản đăng nhập qua cookie session (null nếu khách). */
  userId: string | null;
  username: string | null;
  displayName: string | null;
  /** Tra session ngay khi kết nối; handler findMatch chờ promise này. */
  authPromise: Promise<PublicUser | null> | null;
}

function isGuestId(value: unknown): value is string {
  return typeof value === "string" && value.length > 0 && value.length <= 128;
}

export async function createServer(options: ServerOptions): Promise<RunningServer> {
  const pool = createPool(options.databaseUrl);
  await migrate(pool);

  const webDistDir = options.webDistDir ?? DEFAULT_WEB_DIST_DIR;
  const serveWeb = existsSync(join(webDistDir, "index.html"));
  if (serveWeb) {
    console.log(`Phục vụ web tĩnh từ ${webDistDir}`);
  }

  const httpServer = createHttpServer((req, res) => {
    if (req.url === "/health") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ ok: true }));
      return;
    }
    void handleRest(req, res, pool)
      .then(async (handled) => {
        if (handled) return;
        // /socket.io/* do engine của Socket.IO xử lý, không đụng tới.
        if (
          serveWeb &&
          req.url &&
          !req.url.startsWith("/socket.io/") &&
          !res.headersSent
        ) {
          if (await serveStaticFile(req, res, webDistDir)) return;
        }
        if (!res.headersSent) {
          res.writeHead(404, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ error: "not-found" }));
        }
      })
      .catch((error: unknown) => {
        console.error("Lỗi REST:", error);
        if (!res.headersSent) {
          res.writeHead(500, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ error: "internal-error" }));
        }
      });
  });

  const io = new SocketServer(httpServer, {
    cors: { origin: true, credentials: true },
  });

  const manager = new GameManager(
    pool,
    {
      broadcast(gameId: string, state: OnlineGameState): void {
        io.to(`game:${gameId}`).emit("gameState", state);
      },
      rematchCreated(info): void {
        io.to(`game:${info.oldGameId}`).emit("rematchCreated", {
          oldGameId: info.oldGameId,
          newGameId: info.newGameId,
          timeControlId: info.timeControlId,
        });
        // Token ván mới gửi riêng cho từng người chơi, không phát chung.
        for (const socket of io.sockets.sockets.values()) {
          const data = socket.data as ClientData;
          if (data.gameId !== info.oldGameId || !data.guestId) continue;
          if (data.guestId === info.whiteGuestId) {
            socket.emit("rematchToken", {
              newGameId: info.newGameId,
              color: "w" as Color,
              token: info.whiteToken,
            });
          } else if (data.guestId === info.blackGuestId) {
            socket.emit("rematchToken", {
              newGameId: info.newGameId,
              color: "b" as Color,
              token: info.blackToken,
            });
          }
        }
      },
    },
    {
      firstMoveTimeoutMs: options.firstMoveTimeoutMs,
      disconnectTimeoutMs: options.disconnectTimeoutMs,
    },
  );

  await manager.load();
  manager.start();

  const matchmaker = new Matchmaker();

  /**
   * Tick ghép trận mỗi 1 giây: lấy cặp tương thích, bốc thăm màu, tạo
   * ván rated rồi gửi matchFound riêng cho từng socket (kèm token của
   * họ và thông tin đối thủ). Nếu một socket đã ngắt trước khi tạo ván
   * thì không tạo ván nữa mà cho người còn lại vào lại hàng đợi.
   */
  const matchTimer = setInterval(() => {
    void (async () => {
      const pairs = matchmaker.findMatches(Date.now());
      for (const pair of pairs) {
        try {
          // Bốc thăm màu trước khi tạo ván.
          const whiteFirst = Math.random() < 0.5;
          const whiteEntry = whiteFirst ? pair.a : pair.b;
          const blackEntry = whiteFirst ? pair.b : pair.a;
          const whiteSocket = io.sockets.sockets.get(whiteEntry.socketId);
          const blackSocket = io.sockets.sockets.get(blackEntry.socketId);
          if (!whiteSocket || !blackSocket) {
            // Một bên đã ngắt trong khoảnh khắc ghép: không tạo ván,
            // cho bên còn lại vào lại hàng đợi với thời gian chờ cũ.
            const stillHere = whiteSocket
              ? whiteEntry
              : blackSocket
                ? blackEntry
                : null;
            if (stillHere) matchmaker.enqueue(stillHere);
            continue;
          }
          const created = await manager.createMatchedGame(
            {
              guestId: whiteEntry.guestId,
              userId: whiteEntry.userId,
              username: whiteEntry.username ?? "",
              displayName: whiteEntry.displayName ?? "",
              rating: whiteEntry.rating,
            },
            {
              guestId: blackEntry.guestId,
              userId: blackEntry.userId,
              username: blackEntry.username ?? "",
              displayName: blackEntry.displayName ?? "",
              rating: blackEntry.rating,
            },
            pair.timeControlId,
          );
          whiteSocket.emit("matchFound", {
            gameId: created.gameId,
            color: "w" as Color,
            token: created.whiteToken,
            timeControlId: created.timeControlId,
            opponent: {
              username: blackEntry.username ?? null,
              displayName: blackEntry.displayName ?? null,
              rating: blackEntry.rating,
            },
          });
          blackSocket.emit("matchFound", {
            gameId: created.gameId,
            color: "b" as Color,
            token: created.blackToken,
            timeControlId: created.timeControlId,
            opponent: {
              username: whiteEntry.username ?? null,
              displayName: whiteEntry.displayName ?? null,
              rating: whiteEntry.rating,
            },
          });
        } catch (error) {
          console.error("Lỗi ghép trận:", error);
        }
      }
    })();
  }, 1000);

  function checkRateLimit(socket: Socket, event: string): boolean {
    const data = socket.data as ClientData;
    const limit = RATE_LIMITS[event];
    if (!limit) return true;
    const now = Date.now();
    let bucket = data.buckets.get(event);
    if (!bucket || now - bucket.windowStart > limit.windowMs) {
      bucket = { count: 0, windowStart: now };
      data.buckets.set(event, bucket);
    }
    bucket.count += 1;
    return bucket.count <= limit.max;
  }

  /** Từ chối vì vượt giới hạn tần suất, trả ack lỗi rõ ràng. */
  function rateLimited(ack?: (res: unknown) => void): boolean {
    ack?.({ ok: false, error: "rate-limited" });
    return false;
  }

  function emitStateToSocket(socket: Socket, state: OnlineGameState): void {
    socket.emit("gameState", state);
  }

  io.on("connection", (socket: Socket) => {
    const data = socket.data as ClientData;
    data.guestId = null;
    data.gameId = null;
    data.color = null;
    data.token = null;
    data.buckets = new Map<string, RateBucket>();
    data.userId = null;
    data.username = null;
    data.displayName = null;
    // Xác thực bằng cookie session HttpOnly: trình duyệt tự gửi cookie
    // theo handshake (cùng host 127.0.0.1, khác cổng vẫn gửi vì cookie
    // không phân biệt cổng); JavaScript không đọc được HttpOnly cookie
    // nên KHÔNG yêu cầu client gửi sessionToken trong handshake auth.
    // Tra session ngay, không chặn việc đăng ký handler bên dưới.
    data.authPromise = (async (): Promise<PublicUser | null> => {
      const token = parseSessionTokenFromCookie(socket.handshake.headers.cookie);
      if (!token) return null;
      try {
        return await getSessionUser(pool, token);
      } catch {
        return null;
      }
    })().then((user) => {
      if (user) {
        data.userId = user.id;
        data.username = user.username;
        data.displayName = user.displayName;
      }
      return user;
    });

    // Đo độ trễ mạng: server gửi ping kèm timestamp của server, client
    // trả pong ngay. RTT = lúc nhận pong trừ lúc gửi ping, one-way = RTT/2.
    // Không tin số client tự báo.
    const pingTimer = setInterval(() => {
      socket.emit("ping", { t: Date.now() });
    }, 5000);
    socket.on("pong", (payload: unknown) => {
      const p = (payload ?? {}) as { t?: unknown };
      if (typeof p.t !== "number") return;
      const rtt = Date.now() - p.t;
      if (rtt < 0 || rtt > 60000) return;
      if (data.gameId && data.color) {
        manager.recordLatency(data.gameId, data.color, rtt / 2);
      }
    });

    socket.on("createGame", async (payload: unknown, ack?: (res: unknown) => void) => {
      if (!checkRateLimit(socket, "createGame")) return rateLimited(ack);
      const p = (payload ?? {}) as {
        guestId?: unknown;
        timeControlId?: unknown;
        colorChoice?: unknown;
      };
      if (!isGuestId(p.guestId) || typeof p.timeControlId !== "string") {
        ack?.({ ok: false, error: "bad-request" });
        return;
      }
      const colorChoice =
        p.colorChoice === "w" || p.colorChoice === "b" || p.colorChoice === "random"
          ? p.colorChoice
          : "random";
      try {
        const created = await manager.createGame(p.guestId, p.timeControlId, colorChoice);
        data.guestId = p.guestId;
        data.gameId = created.gameId;
        data.color = created.color;
        data.token = created.token;
        await socket.join(`game:${created.gameId}`);
        ack?.({
          ok: true,
          gameId: created.gameId,
          color: created.color,
          token: created.token,
          timeControlId: created.timeControlId,
        });
      } catch {
        ack?.({ ok: false, error: "bad-time-control" });
      }
    });

    socket.on("joinGame", async (payload: unknown, ack?: (res: unknown) => void) => {
      if (!checkRateLimit(socket, "joinGame")) return rateLimited(ack);
      const p = (payload ?? {}) as {
        gameId?: unknown;
        guestId?: unknown;
        token?: unknown;
      };
      if (typeof p.gameId !== "string" || !isGuestId(p.guestId)) {
        ack?.({ ok: false, error: "bad-request" });
        return;
      }
      try {
        const joined = await manager.joinGame(
          p.gameId,
          p.guestId,
          typeof p.token === "string" ? p.token : undefined,
        );
        data.guestId = p.guestId;
        data.gameId = p.gameId;
        data.color = joined.color;
        if (joined.token) data.token = joined.token;
        await socket.join(`game:${p.gameId}`);
        ack?.({ ok: true, color: joined.color, token: joined.token });
        emitStateToSocket(socket, joined.state);
        // Báo cho phòng biết có người vào lại (đối thủ hết mất kết nối).
        socket.to(`game:${p.gameId}`).emit("opponentConnected", { color: joined.color });
      } catch {
        ack?.({ ok: false, error: "game-not-found" });
      }
    });

    socket.on("move", async (payload: unknown, ack?: (res: unknown) => void) => {
      if (!checkRateLimit(socket, "move")) return rateLimited(ack);
      const p = (payload ?? {}) as {
        gameId?: unknown;
        guestId?: unknown;
        token?: unknown;
        ply?: unknown;
        from?: unknown;
        to?: unknown;
        promotion?: unknown;
      };
      if (
        typeof p.gameId !== "string" ||
        !isGuestId(p.guestId) ||
        typeof p.token !== "string" ||
        typeof p.ply !== "number" ||
        typeof p.from !== "string" ||
        typeof p.to !== "string"
      ) {
        ack?.({ ok: false, error: "bad-request" });
        return;
      }
      const promotion =
        p.promotion === "q" || p.promotion === "r" || p.promotion === "b" || p.promotion === "n"
          ? p.promotion
          : undefined;
      try {
        const result = await manager.applyMove(
          p.gameId,
          p.guestId,
          p.token,
          p.ply,
          p.from,
          p.to,
          promotion,
        );
        ack?.({ ok: result.ok, error: result.error, state: result.state });
      } catch {
        ack?.({ ok: false, error: "game-not-found" });
      }
    });

    socket.on("offerDraw", async (payload: unknown, ack?: (res: unknown) => void) => {
      if (!checkRateLimit(socket, "offerDraw")) return rateLimited(ack);
      const p = (payload ?? {}) as { gameId?: unknown; guestId?: unknown; token?: unknown };
      if (typeof p.gameId !== "string" || !isGuestId(p.guestId) || typeof p.token !== "string") {
        ack?.({ ok: false, error: "bad-request" });
        return;
      }
      const ok = await manager.offerDraw(p.gameId, p.guestId, p.token);
      ack?.({ ok });
    });

    socket.on("respondDraw", async (payload: unknown, ack?: (res: unknown) => void) => {
      if (!checkRateLimit(socket, "respondDraw")) return rateLimited(ack);
      const p = (payload ?? {}) as {
        gameId?: unknown;
        guestId?: unknown;
        token?: unknown;
        accept?: unknown;
      };
      if (
        typeof p.gameId !== "string" ||
        !isGuestId(p.guestId) ||
        typeof p.token !== "string" ||
        typeof p.accept !== "boolean"
      ) {
        ack?.({ ok: false, error: "bad-request" });
        return;
      }
      const ok = await manager.respondDraw(p.gameId, p.guestId, p.token, p.accept);
      ack?.({ ok });
    });

    socket.on("resign", async (payload: unknown, ack?: (res: unknown) => void) => {
      if (!checkRateLimit(socket, "resign")) return rateLimited(ack);
      const p = (payload ?? {}) as { gameId?: unknown; guestId?: unknown; token?: unknown };
      if (typeof p.gameId !== "string" || !isGuestId(p.guestId) || typeof p.token !== "string") {
        ack?.({ ok: false, error: "bad-request" });
        return;
      }
      const ok = await manager.resign(p.gameId, p.guestId, p.token);
      ack?.({ ok });
    });

    socket.on("abort", async (payload: unknown, ack?: (res: unknown) => void) => {
      if (!checkRateLimit(socket, "abort")) return rateLimited(ack);
      const p = (payload ?? {}) as { gameId?: unknown; guestId?: unknown; token?: unknown };
      if (typeof p.gameId !== "string" || !isGuestId(p.guestId) || typeof p.token !== "string") {
        ack?.({ ok: false, error: "bad-request" });
        return;
      }
      const ok = await manager.abort(p.gameId, p.guestId, p.token);
      ack?.({ ok });
    });

    socket.on("offerRematch", async (payload: unknown, ack?: (res: unknown) => void) => {
      if (!checkRateLimit(socket, "offerRematch")) return rateLimited(ack);
      const p = (payload ?? {}) as { gameId?: unknown; guestId?: unknown; token?: unknown };
      if (typeof p.gameId !== "string" || !isGuestId(p.guestId) || typeof p.token !== "string") {
        ack?.({ ok: false, error: "bad-request" });
        return;
      }
      const ok = await manager.offerRematch(p.gameId, p.guestId, p.token);
      ack?.({ ok });
    });

    socket.on("acceptRematch", async (payload: unknown, ack?: (res: unknown) => void) => {
      if (!checkRateLimit(socket, "acceptRematch")) return rateLimited(ack);
      const p = (payload ?? {}) as { gameId?: unknown; guestId?: unknown; token?: unknown };
      if (typeof p.gameId !== "string" || !isGuestId(p.guestId) || typeof p.token !== "string") {
        ack?.({ ok: false, error: "bad-request" });
        return;
      }
      const created = await manager.acceptRematch(p.gameId, p.guestId, p.token);
      if (!created) {
        ack?.({ ok: false, error: "no-rematch-offer" });
        return;
      }
      ack?.({ ok: true, newGameId: created.newGameId });
    });

    socket.on("findMatch", async (payload: unknown, ack?: (res: unknown) => void) => {
      if (!checkRateLimit(socket, "findMatch")) return rateLimited(ack);
      const p = (payload ?? {}) as {
        guestId?: unknown;
        timeControlId?: unknown;
      };
      if (!isGuestId(p.guestId) || typeof p.timeControlId !== "string") {
        ack?.({ ok: false, error: "bad-request" });
        return;
      }
      const user = await data.authPromise;
      if (!user) {
        ack?.({ ok: false, error: "login-required" });
        return;
      }
      let category: "bullet" | "blitz" | "rapid";
      try {
        category = categoryForTimeControl(p.timeControlId);
      } catch {
        ack?.({ ok: false, error: "bad-time-control" });
        return;
      }
      if (matchmaker.isQueued(user.id)) {
        ack?.({ ok: false, error: "already-queued" });
        return;
      }
      if (manager.isUserInRatedGame(user.id)) {
        ack?.({ ok: false, error: "already-playing-rated" });
        return;
      }
      const ratings = await getRatings(pool, user.id);
      matchmaker.enqueue({
        userId: user.id,
        guestId: p.guestId,
        socketId: socket.id,
        timeControlId: p.timeControlId,
        rating: ratings[category].rating,
        joinedAt: Date.now(),
        username: user.username,
        displayName: user.displayName,
      });
      ack?.({ ok: true });
    });

    socket.on("cancelMatch", async (payload: unknown, ack?: (res: unknown) => void) => {
      if (!checkRateLimit(socket, "cancelMatch")) return rateLimited(ack);
      const cancelled = matchmaker.cancelBySocket(socket.id);
      ack?.({ ok: true, cancelled });
    });

    socket.on("chat", async (payload: unknown, ack?: (res: unknown) => void) => {
      if (!checkRateLimit(socket, "chat")) return rateLimited(ack);
      const p = (payload ?? {}) as {
        gameId?: unknown;
        guestId?: unknown;
        token?: unknown;
        text?: unknown;
      };
      if (
        typeof p.gameId !== "string" ||
        !isGuestId(p.guestId) ||
        typeof p.token !== "string" ||
        typeof p.text !== "string"
      ) {
        ack?.({ ok: false, error: "bad-request" });
        return;
      }
      const result = await manager.sendChat(p.gameId, p.guestId, p.token, p.text);
      ack?.(result);
    });

    socket.on("disconnect", () => {
      clearInterval(pingTimer);
      // Rời hàng đợi ghép trận (nếu đang chờ).
      matchmaker.cancelBySocket(socket.id);
      // Đồng hồ vẫn chạy khi mất mạng; bắt đầu đếm ngược xử thua.
      // Nếu cả hai cùng mất mạng, GameManager không xử oan ai.
      if (data.gameId && data.color) {
        const gameId = data.gameId;
        const color = data.color;
        void manager
          .handleDisconnect(gameId, color)
          .then((secondsLeft) => {
            socket
              .to(`game:${gameId}`)
              .emit("opponentDisconnected", { color, secondsLeft });
          })
          .catch((error: unknown) => {
            console.error("Lỗi ghi trạng thái mất kết nối:", error);
          });
      }
    });
  });

  await new Promise<void>((resolve) => {
    httpServer.listen(options.port, options.host ?? "127.0.0.1", () => resolve());
  });

  return {
    httpServer,
    io,
    manager,
    matchmaker,
    pool,
    port: options.port,
    close: async () => {
      clearInterval(matchTimer);
      manager.stop();
      io.close();
      await new Promise<void>((resolve) => {
        httpServer.close(() => resolve());
      });
      await pool.end();
    },
  };
}
