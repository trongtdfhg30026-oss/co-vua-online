import { randomUUID } from "node:crypto";
import type pg from "pg";
import {
  categoryForTimeControl,
  ChessGame,
  decideTimeoutResult,
  DEFAULT_RATING,
  getTimeControl,
  scoreForColor,
  updateGlicko2,
} from "@co-vua/shared";
import type {
  ChatEntry,
  Color,
  GameEndReason,
  GameResult,
  OnlineGameState,
} from "@co-vua/shared";
import { generatePlayerToken, hashToken, tokenMatches } from "./auth.js";
import { getRatings } from "./accounts.js";
import { checkChatMessage } from "./chatFilter.js";
import { effectiveMoveTimeMs, ServerClock } from "./clock.js";

export type ColorChoice = "w" | "b" | "random";
export type ActiveStatus = "waiting" | "playing" | "finished" | "aborted";

export interface GameManagerOptions {
  firstMoveTimeoutMs?: number;
  sweepMs?: number;
  persistMs?: number;
  /**
   * Hạn xử thua khi mất mạng (ms). Nếu không đặt, tính theo thể thức:
   * 30 giây ở 1+0, 60 giây ở các thể thức khác. Test truyền số nhỏ để
   * không phải chờ thật 30-60 giây.
   */
  disconnectTimeoutMs?: number;
}

/** Hạn xử thua khi mất mạng theo thể thức: 30s ở 1+0, 60s các thể thức khác. */
export function disconnectTimeoutFor(timeControlId: string): number {
  return timeControlId === "1+0" ? 30000 : 60000;
}

export interface CreateResult {
  gameId: string;
  color: Color;
  token: string;
  timeControlId: string;
}

export interface JoinResult {
  color: Color | null;
  token: string | null;
  state: OnlineGameState;
}

/** Một người chơi trong ván ghép trận (màu đã bốc thăm ở phía gọi). */
export interface MatchedPlayer {
  guestId: string;
  userId: string;
  username: string;
  displayName: string;
  rating: number;
}

export interface MatchedGameCreated {
  gameId: string;
  whiteToken: string;
  blackToken: string;
  timeControlId: string;
}

export interface MoveResult {
  ok: boolean;
  error?: string;
  state: OnlineGameState;
}

export interface RematchCreated {
  oldGameId: string;
  newGameId: string;
  whiteGuestId: string;
  whiteToken: string;
  blackGuestId: string;
  blackToken: string;
  timeControlId: string;
}

export interface GameEvents {
  broadcast(gameId: string, state: OnlineGameState): void;
  rematchCreated(info: RematchCreated): void;
}

interface ActiveGame {
  id: string;
  chess: ChessGame;
  clock: ServerClock;
  timeControlId: string;
  incrementSeconds: number;
  status: ActiveStatus;
  result: GameResult | null;
  reason: GameEndReason;
  whiteGuestId: string | null;
  blackGuestId: string | null;
  creatorGuestId: string;
  creatorTokenHash: string;
  whiteTokenHash: string | null;
  blackTokenHash: string | null;
  firstMoveDeadlineAt: number | null;
  clockStartedAt: number | null;
  startedAt: number | null;
  endedAt: number | null;
  drawOfferBy: Color | null;
  rematchOfferBy: Color | null;
  chat: ChatEntry[];
  lastPersistMs: number;
  lastBroadcastMs: number;
  /** Thời điểm từng bên mất kết nối (null nếu đang kết nối). */
  disconnectedAt: Record<Color, number | null>;
  /** Hạn xử thua của từng bên khi mất mạng. */
  disconnectDeadlineAt: Record<Color, number | null>;
  /** One-way latency tự đo (RTT/2) của từng bên, dùng để bù trễ mạng. */
  latencyOneWayMs: Record<Color, number>;
  /** Tài khoản gắn với mỗi màu (null với ván khách). */
  whiteUserId: string | null;
  blackUserId: string | null;
  /** Ván tính điểm (chỉ ván ghép trận mới rated; đấu lại luôn unrated). */
  rated: boolean;
  /** Rating lúc tạo ván (đọc từ bảng Rating, 1500 nếu chưa có dòng). */
  ratingBefore: { w: number | null; b: number | null };
  /** Rating sau khi settle (null cho tới khi ván kết thúc và đã settle). */
  ratingAfter: { w: number | null; b: number | null };
  /** Đã cập nhật Rating cho ván này chưa (chống settle 2 lần). */
  ratingSettled: boolean;
}

const CHAT_RATE_LIMIT_MS = 2000;

function opposite(color: Color): Color {
  return color === "w" ? "b" : "w";
}

function resultForWinner(winner: Color | null): GameResult {
  if (winner === "w") return "1-0";
  if (winner === "b") return "0-1";
  return "1/2-1/2";
}

export class GameManager {
  private readonly pool: pg.Pool;
  private readonly events: GameEvents;
  private readonly firstMoveTimeoutMs: number;
  private readonly sweepMs: number;
  private readonly persistMs: number;
  private readonly disconnectTimeoutMsOverride: number | undefined;
  private readonly games = new Map<string, ActiveGame>();
  private readonly chatLastSent = new Map<string, number>();
  private sweepTimer: ReturnType<typeof setInterval> | null = null;

  constructor(pool: pg.Pool, events: GameEvents, options: GameManagerOptions = {}) {
    this.pool = pool;
    this.events = events;
    this.firstMoveTimeoutMs = options.firstMoveTimeoutMs ?? 30000;
    this.sweepMs = options.sweepMs ?? 500;
    this.persistMs = options.persistMs ?? 2000;
    this.disconnectTimeoutMsOverride = options.disconnectTimeoutMs;
  }

  disconnectTimeoutMsFor(timeControlId: string): number {
    return (
      this.disconnectTimeoutMsOverride ?? disconnectTimeoutFor(timeControlId)
    );
  }

  /** Nạp các ván đang chờ/đang chơi từ DB khi server khởi động. */
  async load(): Promise<void> {
    const now = Date.now();
    const { rows } = await this.pool.query(
      `SELECT * FROM "Game" WHERE status IN ('waiting', 'playing') ORDER BY "createdAt"`,
    );
    for (const row of rows as Record<string, unknown>[]) {
      const game = await this.rowToActiveGame(row, now);
      this.games.set(game.id, game);
    }
    await this.persistAll(now);
  }

  private async rowToActiveGame(
    row: Record<string, unknown>,
    now: number,
  ): Promise<ActiveGame> {
    const id = String(row["id"]);
    const moves = await this.pool.query(
      `SELECT san FROM "GameMove" WHERE "gameId" = $1 ORDER BY ply`,
      [id],
    );
    const sans = (moves.rows as { san: string }[]).map((r) => r.san);
    const chess = ChessGame.fromMoves(sans);
    const ply = chess.ply();
    const started = ply >= 2;
    const lastTickAt = new Date(String(row["lastTickAt"])).getTime();
    // Thời gian server ngừng hoạt động không trừ vào đồng hồ: lastTick đặt
    // bằng lúc khởi động lại, và hạn nước đầu dời đi đúng thời gian ngừng.
    const downtime = Math.max(0, now - lastTickAt);
    const clock = ServerClock.fromSnapshot(
      { w: Number(row["whiteClockMs"]), b: Number(row["blackClockMs"]) },
      chess.turn(),
      started,
      now,
    );
    const deadlineRaw = row["firstMoveDeadlineAt"];
    // Khôi phục trạng thái mất kết nối: thời gian server ngừng hoạt động
    // không tính vào đếm ngược, nên hạn xử thua đặt lại từ lúc server lên.
    // Latency phải đo lại sau khi khởi động lại nên về 0.
    const timeoutMs = this.disconnectTimeoutMsFor(String(row["timeControl"]));
    const disconnectedAt: Record<Color, number | null> = { w: null, b: null };
    const disconnectDeadlineAt: Record<Color, number | null> = { w: null, b: null };
    for (const color of ["w", "b"] as Color[]) {
      const raw = row[color === "w" ? "disconnectedWAt" : "disconnectedBAt"];
      if (raw !== null && raw !== undefined) {
        disconnectedAt[color] = new Date(String(raw)).getTime();
        disconnectDeadlineAt[color] = now + timeoutMs;
      }
    }
    const game: ActiveGame = {
      id,
      chess,
      clock,
      timeControlId: String(row["timeControl"]),
      incrementSeconds: Number(row["incrementSeconds"]),
      status: String(row["status"]) as ActiveStatus,
      result: (row["result"] as GameResult | null) ?? null,
      reason: (row["reason"] as GameEndReason) ?? null,
      whiteGuestId: (row["whiteGuestId"] as string | null) ?? null,
      blackGuestId: (row["blackGuestId"] as string | null) ?? null,
      creatorGuestId: String(row["creatorGuestId"]),
      creatorTokenHash: String(row["creatorTokenHash"]),
      whiteTokenHash: (row["whiteTokenHash"] as string | null) ?? null,
      blackTokenHash: (row["blackTokenHash"] as string | null) ?? null,
      whiteUserId: (row["white_user_id"] as string | null) ?? null,
      blackUserId: (row["black_user_id"] as string | null) ?? null,
      rated: row["rated"] === true,
      ratingBefore: {
        w: (row["white_rating_before"] as number | null) ?? null,
        b: (row["black_rating_before"] as number | null) ?? null,
      },
      ratingAfter: {
        w: (row["white_rating_after"] as number | null) ?? null,
        b: (row["black_rating_after"] as number | null) ?? null,
      },
      // Ván waiting/playing chưa kết thúc nên chưa settle; ván đã settle
      // thì status finished/aborted và load() không nạp lại.
      ratingSettled: false,
      firstMoveDeadlineAt:
        deadlineRaw === null || deadlineRaw === undefined
          ? null
          : new Date(String(deadlineRaw)).getTime() + downtime,
      clockStartedAt:
        row["clockStartedAt"] === null || row["clockStartedAt"] === undefined
          ? null
          : new Date(String(row["clockStartedAt"])).getTime(),
      startedAt:
        row["startedAt"] === null || row["startedAt"] === undefined
          ? null
          : new Date(String(row["startedAt"])).getTime(),
      endedAt: null,
      drawOfferBy: null,
      rematchOfferBy: null,
      chat: await this.loadChat(id),
      lastPersistMs: now,
      lastBroadcastMs: now,
      disconnectedAt,
      disconnectDeadlineAt,
      latencyOneWayMs: { w: 0, b: 0 },
    };
    return game;
  }

  private async loadChat(gameId: string): Promise<ChatEntry[]> {
    const { rows } = await this.pool.query(
      `SELECT "senderColor", text, "createdAt" FROM "ChatMessage" WHERE "gameId" = $1 ORDER BY id`,
      [gameId],
    );
    return (rows as { senderColor: string; text: string; createdAt: Date }[]).map((r) => ({
      senderColor: r.senderColor as Color,
      text: r.text,
      createdAt: new Date(r.createdAt).toISOString(),
    }));
  }

  start(): void {
    if (this.sweepTimer) return;
    this.sweepTimer = setInterval(() => {
      void this.sweep(Date.now()).catch((error: unknown) => {
        console.error("Lỗi sweep đồng hồ:", error);
      });
    }, this.sweepMs);
  }

  stop(): void {
    if (this.sweepTimer) {
      clearInterval(this.sweepTimer);
      this.sweepTimer = null;
    }
  }

  hasGame(gameId: string): boolean {
    return this.games.has(gameId);
  }

  getGameIds(): string[] {
    return [...this.games.keys()];
  }

  /** Kiểm tra sweep: hết giờ, quá hạn nước đầu, lưu snapshot định kỳ. */
  async sweep(now: number): Promise<void> {
    for (const game of [...this.games.values()]) {
      if (game.status !== "playing") continue;
      if (game.chess.ply() < 2) {
        if (game.firstMoveDeadlineAt !== null && now > game.firstMoveDeadlineAt) {
          await this.finishGame(game, null, "abort", now);
        }
        continue;
      }
      game.clock.tick(now);
      const turn = game.chess.turn();
      if (game.clock.isFlagged(turn)) {
        const timeout = decideTimeoutResult(game.chess, turn);
        if (timeout.outcome === "draw") {
          await this.finishGame(game, "1/2-1/2", "timeout-insufficient", now);
        } else {
          await this.finishGame(
            game,
            resultForWinner(timeout.winner),
            "timeout",
            now,
          );
        }
        continue;
      }
      // Xử thua khi mất mạng quá hạn. Cả hai cùng mất mạng thì không xử
      // oan ai: ván chờ cả hai kết nối lại, đếm ngược của bên còn mất
      // mạng được đặt lại khi bên kia kết nối lại (xem handleReconnect).
      const disconnectedColors = (["w", "b"] as Color[]).filter(
        (c) => game.disconnectedAt[c] !== null,
      );
      if (disconnectedColors.length === 1) {
        const color = disconnectedColors[0] as Color;
        const deadline = game.disconnectDeadlineAt[color];
        if (deadline !== null && now > deadline) {
          const timeout = decideTimeoutResult(game.chess, color);
          if (timeout.outcome === "draw") {
            await this.finishGame(game, "1/2-1/2", "disconnect-insufficient", now);
          } else {
            await this.finishGame(
              game,
              resultForWinner(timeout.winner),
              "disconnect",
              now,
            );
          }
          continue;
        }
      }
      if (now - game.lastPersistMs >= this.persistMs) {
        await this.persistSnapshot(game, now);
      }
      // Gửi trạng thái định kỳ để client thấy đồng hồ chạy ngay cả khi
      // không có nước đi mới, và để người xem cũng thấy đồng hồ đúng.
      if (now - game.lastBroadcastMs >= 1000) {
        game.lastBroadcastMs = now;
        this.events.broadcast(game.id, this.buildState(game, now, null));
      }
    }
  }

  /**
   * Lưu snapshot ván vào DB. Nếu truyền client (đang trong một
   * transaction), UPDATE chạy trên client đó; ngược lại dùng pool.
   */
  private async persistSnapshot(
    game: ActiveGame,
    now: number,
    client?: pg.PoolClient,
  ): Promise<void> {
    const clocks = game.clock.snapshot();
    const query = client ? client.query.bind(client) : this.pool.query.bind(this.pool);
    await query(
      `UPDATE "Game" SET fen = $2, pgn = $3, "currentPly" = $4,
         "whiteClockMs" = $5, "blackClockMs" = $6, "lastTickAt" = $7,
         status = $8, result = $9, reason = $10, "endedAt" = $11,
         "firstMoveDeadlineAt" = $12, "clockStartedAt" = $13, "startedAt" = $14,
         "whiteGuestId" = $15, "blackGuestId" = $16,
         "whiteTokenHash" = $17, "blackTokenHash" = $18,
         "disconnectedWAt" = $19, "disconnectedBAt" = $20,
         "disconnectDeadlineWAt" = $21, "disconnectDeadlineBAt" = $22,
         white_rating_before = $23, white_rating_after = $24,
         black_rating_before = $25, black_rating_after = $26
       WHERE id = $1`,
      [
        game.id,
        game.chess.fen(),
        game.chess.pgn(),
        game.chess.ply(),
        clocks.w,
        clocks.b,
        new Date(now).toISOString(),
        game.status,
        game.result,
        game.reason,
        game.endedAt === null ? null : new Date(game.endedAt).toISOString(),
        game.firstMoveDeadlineAt === null
          ? null
          : new Date(game.firstMoveDeadlineAt).toISOString(),
        game.clockStartedAt === null
          ? null
          : new Date(game.clockStartedAt).toISOString(),
        game.startedAt === null ? null : new Date(game.startedAt).toISOString(),
        game.whiteGuestId,
        game.blackGuestId,
        game.whiteTokenHash,
        game.blackTokenHash,
        game.disconnectedAt.w === null
          ? null
          : new Date(game.disconnectedAt.w).toISOString(),
        game.disconnectedAt.b === null
          ? null
          : new Date(game.disconnectedAt.b).toISOString(),
        game.disconnectDeadlineAt.w === null
          ? null
          : new Date(game.disconnectDeadlineAt.w).toISOString(),
        game.disconnectDeadlineAt.b === null
          ? null
          : new Date(game.disconnectDeadlineAt.b).toISOString(),
        game.ratingBefore.w,
        game.ratingAfter.w,
        game.ratingBefore.b,
        game.ratingAfter.b,
      ],
    );
    game.lastPersistMs = now;
  }

  private async persistAll(now: number): Promise<void> {
    for (const game of this.games.values()) {
      await this.persistSnapshot(game, now);
    }
  }

  private async finishGame(
    game: ActiveGame,
    result: GameResult | null,
    reason: GameEndReason,
    now: number,
  ): Promise<void> {
    game.status = reason === "abort" ? "aborted" : "finished";
    game.result = result;
    game.reason = reason;
    game.endedAt = now;
    game.drawOfferBy = null;
    game.disconnectedAt = { w: null, b: null };
    game.disconnectDeadlineAt = { w: null, b: null };
    await this.persistSnapshot(game, now);
    // Đường kết thúc 2 (timeout/disconnect/resign/draw-agreement/abort):
    // ván rated thì cập nhật rating sau khi snapshot đã ghi.
    await this.settleRatedGame(game, now);
    this.events.broadcast(game.id, this.buildState(game, now, null));
  }

  /**
   * Cập nhật rating Glicko-2 cho ván rated đã kết thúc. Chỉ chạy khi đủ
   * điều kiện: rated, đủ 2 userId, có result, chưa settle, ply >= 2
   * (ván abort trước nước đầu không tính điểm). Tính trong 1 transaction
   * với SELECT ... FOR UPDATE trên 2 dòng Rating để không tính trùng.
   * Ván không thỏa điều kiện thì không chạm bảng Rating. Lỗi DB chỉ ghi
   * log, không làm hỏng nước đi/kết thúc ván đã commit.
   */
  async settleRatedGame(game: ActiveGame, now: number): Promise<void> {
    if (
      !game.rated ||
      !game.whiteUserId ||
      !game.blackUserId ||
      game.result === null ||
      game.ratingSettled ||
      game.chess.ply() < 2
    ) {
      return;
    }
    const whiteUserId = game.whiteUserId;
    const blackUserId = game.blackUserId;
    let category: "bullet" | "blitz" | "rapid";
    try {
      category = categoryForTimeControl(game.timeControlId);
    } catch {
      return;
    }
    const whiteScore = scoreForColor(game.result, "w");
    const blackScore = scoreForColor(game.result, "b");
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      // Đảm bảo có dòng Rating cho cả hai (user tạo trước migration 003
      // vẫn chơi rated được); dòng đã có thì không đổi gì.
      for (const userId of [whiteUserId, blackUserId]) {
        await client.query(
          `INSERT INTO "Rating" (user_id, category, rating, rd, vol, games_played)
           VALUES ($1, $2, $3, $4, $5, 0)
           ON CONFLICT (user_id, category) DO NOTHING`,
          [
            userId,
            category,
            DEFAULT_RATING.rating,
            DEFAULT_RATING.rd,
            DEFAULT_RATING.volatility,
          ],
        );
      }
      const { rows } = await client.query(
        `SELECT user_id, rating, rd, vol FROM "Rating"
          WHERE category = $3 AND user_id IN ($1, $2) FOR UPDATE`,
        [whiteUserId, blackUserId, category],
      );
      const byId = new Map(
        (rows as { user_id: string; rating: number; rd: number; vol: number }[]).map(
          (r) => [r.user_id, r],
        ),
      );
      const wOld = byId.get(whiteUserId);
      const bOld = byId.get(blackUserId);
      if (!wOld || !bOld) {
        throw new Error("Thiếu dòng Rating khi settle ván rated");
      }
      const wNew = updateGlicko2(
        { rating: wOld.rating, rd: wOld.rd, volatility: wOld.vol },
        [{ opponentRating: bOld.rating, opponentRd: bOld.rd, score: whiteScore }],
      );
      const bNew = updateGlicko2(
        { rating: bOld.rating, rd: bOld.rd, volatility: bOld.vol },
        [{ opponentRating: wOld.rating, opponentRd: wOld.rd, score: blackScore }],
      );
      const updatedAt = new Date(now).toISOString();
      await client.query(
        `UPDATE "Rating" SET rating = $1, rd = $2, vol = $3,
           games_played = games_played + 1, updated_at = $4
         WHERE user_id = $5 AND category = $6`,
        [wNew.rating, wNew.rd, wNew.volatility, updatedAt, whiteUserId, category],
      );
      await client.query(
        `UPDATE "Rating" SET rating = $1, rd = $2, vol = $3,
           games_played = games_played + 1, updated_at = $4
         WHERE user_id = $5 AND category = $6`,
        [bNew.rating, bNew.rd, bNew.volatility, updatedAt, blackUserId, category],
      );
      await client.query(
        `UPDATE "Game" SET white_rating_after = $1, black_rating_after = $2
         WHERE id = $3`,
        [wNew.rating, bNew.rating, game.id],
      );
      await client.query("COMMIT");
      game.ratingAfter = { w: wNew.rating, b: bNew.rating };
      game.ratingSettled = true;
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      console.error("Lỗi cập nhật rating ván rated:", error);
    } finally {
      client.release();
    }
  }

  /** User có đang trong ván rated nào không (dùng để chặn ghép trận). */
  isUserInRatedGame(userId: string): boolean {
    for (const game of this.games.values()) {
      if (!game.rated) continue;
      if (game.status !== "playing" && game.status !== "waiting") continue;
      if (game.whiteUserId === userId || game.blackUserId === userId) {
        return true;
      }
    }
    return false;
  }

  /**
   * Tạo phòng mới. Người tạo chọn màu hoặc ngẫu nhiên.
   * options: gắn tài khoản + rated cho ván ghép trận (mặc định ván
   * khách: rated=false, userIds null, hành vi cũ không đổi).
   */
  async createGame(
    guestId: string,
    timeControlId: string,
    colorChoice: ColorChoice,
    options?: { whiteUserId?: string; blackUserId?: string; rated?: boolean },
  ): Promise<CreateResult> {
    const tc = getTimeControl(timeControlId);
    const now = Date.now();
    const id = randomUUID();
    const token = generatePlayerToken();
    const tokenHash = hashToken(token);
    const initialMs = tc.baseMinutes * 60000;
    // "Ngẫu nhiên" bốc thăm NGAY khi tạo phòng và ngồi ghế luôn cho người
    // tạo. Trước đây màu random để null tới lúc có người vào: người tạo vào
    // phòng của chính mình lại rơi vào nhánh bốc thăm ở joinGame, bị ngồi
    // cả hai ghế và ván tự bắt đầu với chính mình (không link mời, không
    // ai vào được nữa). Bốc thăm sớm không đổi gì với người dùng: màu vẫn
    // ngẫu nhiên, chỉ biết sớm hơn.
    const color: Color =
      colorChoice === "random" ? (Math.random() < 0.5 ? "w" : "b") : colorChoice;
    const rated = options?.rated === true;
    const whiteUserId = options?.whiteUserId ?? null;
    const blackUserId = options?.blackUserId ?? null;
    // rating_before = rating hiện tại của từng bên ở thể thức này
    // (thiếu dòng Rating thì 1500 theo getRatings).
    const ratingBefore: { w: number | null; b: number | null } = {
      w: null,
      b: null,
    };
    if (rated) {
      if (whiteUserId) {
        ratingBefore.w = (
          await getRatings(this.pool, whiteUserId)
        )[tc.category].rating;
      }
      if (blackUserId) {
        ratingBefore.b = (
          await getRatings(this.pool, blackUserId)
        )[tc.category].rating;
      }
    }
    await this.pool.query(
      `INSERT INTO "Game" (id, "whiteGuestId", "blackGuestId", "creatorGuestId",
         "whiteTokenHash", "blackTokenHash", "creatorTokenHash",
         "timeControl", "incrementSeconds", status, fen, pgn, "currentPly",
         "whiteClockMs", "blackClockMs", "lastTickAt",
         white_user_id, black_user_id, rated,
         white_rating_before, black_rating_before)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'waiting', $10, '', 0, $11, $11, $12,
         $13, $14, $15, $16, $17)`,
      [
        id,
        color === "w" ? guestId : null,
        color === "b" ? guestId : null,
        guestId,
        color === "w" ? tokenHash : null,
        color === "b" ? tokenHash : null,
        tokenHash,
        tc.id,
        tc.incrementSeconds,
        new ChessGame().fen(),
        initialMs,
        new Date(now).toISOString(),
        whiteUserId,
        blackUserId,
        rated,
        ratingBefore.w,
        ratingBefore.b,
      ],
    );
    const game: ActiveGame = {
      id,
      chess: new ChessGame(),
      clock: new ServerClock(initialMs, tc.incrementSeconds * 1000),
      timeControlId: tc.id,
      incrementSeconds: tc.incrementSeconds,
      status: "waiting",
      result: null,
      reason: null,
      whiteGuestId: color === "w" ? guestId : null,
      blackGuestId: color === "b" ? guestId : null,
      creatorGuestId: guestId,
      creatorTokenHash: tokenHash,
      whiteTokenHash: color === "w" ? tokenHash : null,
      blackTokenHash: color === "b" ? tokenHash : null,
      firstMoveDeadlineAt: null,
      clockStartedAt: null,
      startedAt: null,
      endedAt: null,
      drawOfferBy: null,
      rematchOfferBy: null,
      chat: [],
      lastPersistMs: now,
      lastBroadcastMs: now,
      disconnectedAt: { w: null, b: null },
      disconnectDeadlineAt: { w: null, b: null },
      latencyOneWayMs: { w: 0, b: 0 },
      whiteUserId,
      blackUserId,
      rated,
      ratingBefore,
      ratingAfter: { w: null, b: null },
      ratingSettled: false,
    };
    this.games.set(id, game);
    return { gameId: id, color, token, timeControlId: tc.id };
  }

  /** Một người chơi trong ván ghép trận (màu đã bốc thăm ở phía gọi). */
  async createMatchedGame(
    white: MatchedPlayer,
    black: MatchedPlayer,
    timeControlId: string,
  ): Promise<MatchedGameCreated> {
    const tc = getTimeControl(timeControlId);
    const now = Date.now();
    const id = randomUUID();
    const whiteToken = generatePlayerToken();
    const blackToken = generatePlayerToken();
    const initialMs = tc.baseMinutes * 60000;
    await this.pool.query(
      `INSERT INTO "Game" (id, "whiteGuestId", "blackGuestId", "creatorGuestId",
         "whiteTokenHash", "blackTokenHash", "creatorTokenHash",
         "timeControl", "incrementSeconds", status, fen, pgn, "currentPly",
         "whiteClockMs", "blackClockMs", "lastTickAt",
         "startedAt", "firstMoveDeadlineAt",
         white_user_id, black_user_id, rated,
         white_rating_before, black_rating_before)
       VALUES ($1, $2, $3, $2, $4, $5, $4, $6, $7, 'playing', $8, '', 0, $9, $9, $10,
         $10, $11, $12, $13, true, $14, $15)`,
      [
        id,
        white.guestId,
        black.guestId,
        hashToken(whiteToken),
        hashToken(blackToken),
        tc.id,
        tc.incrementSeconds,
        new ChessGame().fen(),
        initialMs,
        new Date(now).toISOString(),
        new Date(now + this.firstMoveTimeoutMs).toISOString(),
        white.userId,
        black.userId,
        white.rating,
        black.rating,
      ],
    );
    const game: ActiveGame = {
      id,
      chess: new ChessGame(),
      clock: new ServerClock(initialMs, tc.incrementSeconds * 1000),
      timeControlId: tc.id,
      incrementSeconds: tc.incrementSeconds,
      status: "playing",
      result: null,
      reason: null,
      whiteGuestId: white.guestId,
      blackGuestId: black.guestId,
      creatorGuestId: white.guestId,
      creatorTokenHash: hashToken(whiteToken),
      whiteTokenHash: hashToken(whiteToken),
      blackTokenHash: hashToken(blackToken),
      firstMoveDeadlineAt: now + this.firstMoveTimeoutMs,
      clockStartedAt: null,
      startedAt: now,
      endedAt: null,
      drawOfferBy: null,
      rematchOfferBy: null,
      chat: [],
      lastPersistMs: now,
      lastBroadcastMs: now,
      disconnectedAt: { w: null, b: null },
      disconnectDeadlineAt: { w: null, b: null },
      latencyOneWayMs: { w: 0, b: 0 },
      whiteUserId: white.userId,
      blackUserId: black.userId,
      rated: true,
      ratingBefore: { w: white.rating, b: black.rating },
      ratingAfter: { w: null, b: null },
      ratingSettled: false,
    };
    this.games.set(id, game);
    return {
      gameId: id,
      whiteToken,
      blackToken,
      timeControlId: tc.id,
    };
  }

  /** Xác thực token của một màu trong ván. Trả về màu hoặc null. */
  authColor(game: ActiveGame, guestId: string, token: string): Color | null {
    if (
      game.whiteGuestId === guestId &&
      tokenMatches(token, game.whiteTokenHash)
    ) {
      return "w";
    }
    if (
      game.blackGuestId === guestId &&
      tokenMatches(token, game.blackTokenHash)
    ) {
      return "b";
    }
    return null;
  }

  /** Vào phòng: nhận màu còn lại, hoặc vào lại bằng token, hoặc xem. */
  async joinGame(
    gameId: string,
    guestId: string,
    token?: string,
  ): Promise<JoinResult> {
    const game = this.games.get(gameId);
    if (!game) {
      throw new Error("game-not-found");
    }
    const now = Date.now();
    if (token) {
      const color = this.authColor(game, guestId, token);
      if (color) {
        // Vào lại bằng token sau khi mất mạng: hủy đếm ngược xử thua.
        await this.handleReconnect(gameId, color, now);
        return { color, token: null, state: this.buildState(game, now, color) };
      }
    }
    // Không có đường vào ghế chỉ bằng guestId: guestId không phải bí mật
    // chứng thực, ai biết guestId cũng chiếm được ghế nếu chỉ kiểm guestId.
    // Người chơi phải có token (đã lưu ở client khi tạo/vào phòng).
    if (game.status === "waiting") {
      const newToken = generatePlayerToken();
      const newTokenHash = hashToken(newToken);
      let color: Color;
      if (game.whiteGuestId === null && game.blackGuestId === null) {
        // Phòng cũ (tạo trước bản sửa bốc thăm ở createGame) chưa ngồi ghế
        // nào: người tạo vào lại chỉ chờ, KHÔNG được tự đấu với chính mình.
        if (guestId === game.creatorGuestId) {
          return { color: null, token: null, state: this.buildState(game, now, null) };
        }
        // Người tạo chọn ngẫu nhiên: bốc thăm màu khi đủ 2 người.
        const creatorColor: Color = Math.random() < 0.5 ? "w" : "b";
        color = opposite(creatorColor);
        if (creatorColor === "w") {
          game.whiteGuestId = game.creatorGuestId;
          game.whiteTokenHash = game.creatorTokenHash;
          game.blackGuestId = guestId;
          game.blackTokenHash = newTokenHash;
        } else {
          game.blackGuestId = game.creatorGuestId;
          game.blackTokenHash = game.creatorTokenHash;
          game.whiteGuestId = guestId;
          game.whiteTokenHash = newTokenHash;
        }
      } else if (game.whiteGuestId === null) {
        color = "w";
        game.whiteGuestId = guestId;
        game.whiteTokenHash = newTokenHash;
      } else {
        color = "b";
        game.blackGuestId = guestId;
        game.blackTokenHash = newTokenHash;
      }
      game.status = "playing";
      game.startedAt = now;
      game.firstMoveDeadlineAt = now + this.firstMoveTimeoutMs;
      await this.persistSnapshot(game, now);
      // Broadcast cho cả phòng KHÔNG mang myColor (null): mỗi client giữ
      // màu của riêng mình từ token. Gửi state có myColor của người vừa
      // vào cho cả phòng sẽ khiến người tạo bị đổi màu theo (lỗi đã gặp:
      // người tạo Trắng bị thành Đen ngay khi đối thủ vào phòng).
      this.events.broadcast(game.id, this.buildState(game, now, null));
      return { color, token: newToken, state: this.buildState(game, now, color) };
    }
    return { color: null, token: null, state: this.buildState(game, now, null) };
  }

  /** Đi một nước. Server kiểm tra quyền, ply, lượt và luật cờ. */
  async applyMove(
    gameId: string,
    guestId: string,
    token: string,
    ply: number,
    from: string,
    to: string,
    promotion?: "q" | "r" | "b" | "n",
  ): Promise<MoveResult> {
    const game = this.games.get(gameId);
    const now = Date.now();
    if (!game) {
      throw new Error("game-not-found");
    }
    const state = this.buildState(game, now, null);
    if (game.status !== "playing") {
      return { ok: false, error: "game-not-playing", state };
    }
    const color = this.authColor(game, guestId, token);
    if (!color) {
      return { ok: false, error: "not-a-player", state };
    }
    if (ply !== game.chess.ply()) {
      return { ok: false, error: "ply-mismatch", state: this.buildState(game, now, color) };
    }
    if (game.chess.turn() !== color) {
      return { ok: false, error: "wrong-turn", state: this.buildState(game, now, color) };
    }
    const moveArg: { from: string; to: string; promotion?: "q" | "r" | "b" | "n" } = {
      from,
      to,
    };
    if (promotion !== undefined) moveArg.promotion = promotion;
    const moved = game.chess.move(moveArg);
    if (!moved) {
      return { ok: false, error: "illegal-move", state: this.buildState(game, now, color) };
    }
    // Bù trễ mạng: nước đi có hiệu lực lúc người chơi gửi đi, không phải
    // lúc server nhận được. Server tự đo one-way latency (RTT/2), tối đa
    // 300ms mỗi nước, không cộng dồn.
    const effectiveNow = effectiveMoveTimeMs(now, game.latencyOneWayMs[color]);
    const plyAfter = game.chess.ply();
    // Lưu trạng thái trước nước đi để khôi phục trọn vẹn nếu ghi DB lỗi
    // (cờ, đồng hồ, trạng thái ván đều phải quay lại như cũ).
    const beforeMove = {
      status: game.status,
      result: game.result,
      reason: game.reason,
      endedAt: game.endedAt,
      clockStartedAt: game.clockStartedAt,
      drawOfferBy: game.drawOfferBy,
      clockState: game.clock.saveState(),
    };
    const clocks = game.clock.applyMove(color, effectiveNow, plyAfter);
    if (plyAfter === 2) {
      game.clockStartedAt = effectiveNow;
    }
    // Nước đi và snapshot ván phải ghi trong CÙNG MỘT transaction: nếu
    // ghi DB lỗi thì rollback và undo nước đi trong Chess instance, ván
    // và DB không bao giờ lệch nhau.
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      await client.query(
        `INSERT INTO "GameMove" ("gameId", ply, san, uci, "fenAfter", "clockWhiteMs", "clockBlackMs")
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [
          game.id,
          plyAfter - 1,
          moved.san,
          `${moved.from}${moved.to}${moved.promotion ?? ""}`,
          game.chess.fen(),
          clocks.w,
          clocks.b,
        ],
      );
      game.drawOfferBy = null;
      const status = game.chess.status();
      if (status.gameOver && status.result !== null) {
        game.status = "finished";
        game.result = status.result;
        game.reason = status.reason;
        game.endedAt = now;
      }
      await this.persistSnapshot(game, now, client);
      await client.query("COMMIT");
    } catch {
      await client.query("ROLLBACK").catch(() => undefined);
      game.chess.undo();
      game.status = beforeMove.status;
      game.result = beforeMove.result;
      game.reason = beforeMove.reason;
      game.endedAt = beforeMove.endedAt;
      game.clockStartedAt = beforeMove.clockStartedAt;
      game.drawOfferBy = beforeMove.drawOfferBy;
      game.clock.restoreState(beforeMove.clockState);
      return {
        ok: false,
        error: "db-error",
        state: this.buildState(game, now, color),
      };
    } finally {
      client.release();
    }
    // Đường kết thúc 1 (chiếu hết/hòa trên bàn): sau COMMIT của nước đi
    // + snapshot, ván rated thì cập nhật rating.
    if (game.status === "finished" && game.result !== null) {
      await this.settleRatedGame(game, now);
    }
    const finalState = this.buildState(game, now, color);
    this.events.broadcast(game.id, finalState);
    return { ok: true, state: finalState };
  }

  /**
   * Ghi lại one-way latency tự đo (RTT/2) của một người chơi. Chỉ lưu
   * số đo hợp lệ, không tin số client tự báo.
   */
  recordLatency(gameId: string, color: Color, oneWayMs: number): void {
    const game = this.games.get(gameId);
    if (!game) return;
    if (!Number.isFinite(oneWayMs) || oneWayMs < 0 || oneWayMs > 60000) return;
    // Làm tròn về số nguyên ms: RTT đo bằng ms nguyên nên RTT/2 có thể
    // ra .5; để số lẻ lọt vào đồng hồ thì INSERT cột integer của
    // PostgreSQL sẽ từ chối ("invalid input syntax for type integer")
    // và nước đi bị trả db-error dù nước đó hợp lệ.
    game.latencyOneWayMs[color] = Math.round(oneWayMs);
  }

  /** One-way latency đã đo của một người chơi (ms), 0 nếu chưa đo. */
  getLatencyMs(gameId: string, color: Color): number {
    return this.games.get(gameId)?.latencyOneWayMs[color] ?? 0;
  }

  /** Thời gian hiệu lực của một nước đi nhận lúc nowMs (đã trừ bù trễ). */
  effectiveMoveTime(gameId: string, color: Color, nowMs: number): number {
    const game = this.games.get(gameId);
    const oneWay = game?.latencyOneWayMs[color] ?? 0;
    return effectiveMoveTimeMs(nowMs, oneWay);
  }

  /**
   * Một người chơi mất kết nối trong ván đang chơi: bắt đầu đếm ngược
   * xử thua. Trả về số giây còn lại. Đồng hồ vẫn chạy trong lúc mất mạng.
   */
  async handleDisconnect(
    gameId: string,
    color: Color,
    now: number = Date.now(),
  ): Promise<number> {
    const game = this.games.get(gameId);
    if (!game || game.status !== "playing") return 0;
    if (game.disconnectedAt[color] !== null) {
      const deadline = game.disconnectDeadlineAt[color] ?? now;
      return Math.max(0, Math.ceil((deadline - now) / 1000));
    }
    const timeoutMs = this.disconnectTimeoutMsFor(game.timeControlId);
    game.disconnectedAt[color] = now;
    game.disconnectDeadlineAt[color] = now + timeoutMs;
    await this.persistSnapshot(game, now);
    this.events.broadcast(game.id, this.buildState(game, now, null));
    return Math.ceil(timeoutMs / 1000);
  }

  /**
   * Một người chơi kết nối lại trước hạn: hủy đếm ngược của bên đó.
   * Nếu bên kia vẫn đang mất mạng, đặt lại đếm ngược của bên kia từ
   * lúc này (thời gian cả hai cùng mất mạng không tính cho ai).
   */
  async handleReconnect(
    gameId: string,
    color: Color,
    now: number = Date.now(),
  ): Promise<void> {
    const game = this.games.get(gameId);
    if (!game || game.status !== "playing") return;
    if (game.disconnectedAt[color] === null) return;
    game.disconnectedAt[color] = null;
    game.disconnectDeadlineAt[color] = null;
    const other = color === "w" ? "b" : "w";
    if (game.disconnectedAt[other] !== null) {
      const timeoutMs = this.disconnectTimeoutMsFor(game.timeControlId);
      game.disconnectDeadlineAt[other] = now + timeoutMs;
    }
    await this.persistSnapshot(game, now);
    this.events.broadcast(game.id, this.buildState(game, now, null));
  }

  async offerDraw(gameId: string, guestId: string, token: string): Promise<boolean> {
    const game = this.games.get(gameId);
    if (!game || game.status !== "playing") return false;
    const color = this.authColor(game, guestId, token);
    if (!color || game.drawOfferBy !== null) return false;
    game.drawOfferBy = color;
    this.events.broadcast(game.id, this.buildState(game, Date.now(), null));
    return true;
  }

  async respondDraw(
    gameId: string,
    guestId: string,
    token: string,
    accept: boolean,
  ): Promise<boolean> {
    const game = this.games.get(gameId);
    if (!game || game.status !== "playing" || game.drawOfferBy === null) {
      return false;
    }
    const color = this.authColor(game, guestId, token);
    if (!color || color === game.drawOfferBy) return false;
    const now = Date.now();
    if (accept) {
      await this.finishGame(game, "1/2-1/2", "draw-agreement", now);
    } else {
      game.drawOfferBy = null;
      this.events.broadcast(game.id, this.buildState(game, now, null));
    }
    return true;
  }

  async resign(gameId: string, guestId: string, token: string): Promise<boolean> {
    const game = this.games.get(gameId);
    if (!game || game.status !== "playing") return false;
    const color = this.authColor(game, guestId, token);
    if (!color) return false;
    await this.finishGame(game, resultForWinner(opposite(color)), "resign", Date.now());
    return true;
  }

  /** Hủy ván: chỉ khi chưa bên nào đi xong nước đầu (ply < 2). */
  async abort(gameId: string, guestId: string, token: string): Promise<boolean> {
    const game = this.games.get(gameId);
    if (!game || game.status !== "playing" || game.chess.ply() >= 2) {
      return false;
    }
    const color = this.authColor(game, guestId, token);
    if (!color) return false;
    await this.finishGame(game, null, "abort", Date.now());
    return true;
  }

  async offerRematch(gameId: string, guestId: string, token: string): Promise<boolean> {
    const game = this.games.get(gameId);
    if (!game || game.status !== "playing" && game.status !== "finished") {
      return false;
    }
    if (game.status !== "finished") return false;
    const color = this.authColor(game, guestId, token);
    if (!color || game.rematchOfferBy !== null) return false;
    game.rematchOfferBy = color;
    this.events.broadcast(game.id, this.buildState(game, Date.now(), null));
    return true;
  }

  async acceptRematch(
    gameId: string,
    guestId: string,
    token: string,
  ): Promise<RematchCreated | null> {
    const game = this.games.get(gameId);
    if (!game || game.status !== "finished" || game.rematchOfferBy === null) {
      return null;
    }
    const color = this.authColor(game, guestId, token);
    if (!color || color === game.rematchOfferBy) return null;
    const now = Date.now();
    const tc = getTimeControl(game.timeControlId);
    const newId = randomUUID();
    const whiteToken = generatePlayerToken();
    const blackToken = generatePlayerToken();
    // Đổi màu so với ván cũ.
    const newWhiteGuestId = game.blackGuestId ?? game.creatorGuestId;
    const newBlackGuestId = game.whiteGuestId ?? game.creatorGuestId;
    const initialMs = tc.baseMinutes * 60000;
    await this.pool.query(
      `INSERT INTO "Game" (id, "whiteGuestId", "blackGuestId", "creatorGuestId",
         "whiteTokenHash", "blackTokenHash", "creatorTokenHash",
         "timeControl", "incrementSeconds", status, fen, pgn, "currentPly",
         "whiteClockMs", "blackClockMs", "lastTickAt", "startedAt", "firstMoveDeadlineAt")
       VALUES ($1, $2, $3, $4, $5, $6, $5, $7, $8, 'playing', $9, '', 0, $10, $10, $11, $11, $12)`,
      [
        newId,
        newWhiteGuestId,
        newBlackGuestId,
        newWhiteGuestId,
        hashToken(whiteToken),
        hashToken(blackToken),
        tc.id,
        tc.incrementSeconds,
        new ChessGame().fen(),
        initialMs,
        new Date(now).toISOString(),
        new Date(now + this.firstMoveTimeoutMs).toISOString(),
      ],
    );
    const newGame: ActiveGame = {
      id: newId,
      chess: new ChessGame(),
      clock: new ServerClock(initialMs, tc.incrementSeconds * 1000),
      timeControlId: tc.id,
      incrementSeconds: tc.incrementSeconds,
      status: "playing",
      result: null,
      reason: null,
      whiteGuestId: newWhiteGuestId,
      blackGuestId: newBlackGuestId,
      creatorGuestId: newWhiteGuestId,
      creatorTokenHash: hashToken(whiteToken),
      whiteTokenHash: hashToken(whiteToken),
      blackTokenHash: hashToken(blackToken),
      firstMoveDeadlineAt: now + this.firstMoveTimeoutMs,
      clockStartedAt: null,
      startedAt: now,
      endedAt: null,
      drawOfferBy: null,
      rematchOfferBy: null,
      chat: [],
      lastPersistMs: now,
      lastBroadcastMs: now,
      disconnectedAt: { w: null, b: null },
      disconnectDeadlineAt: { w: null, b: null },
      latencyOneWayMs: { w: 0, b: 0 },
      // Ván đấu lại LUÔN UNRATED (ván tính điểm = ván ghép trận theo
      // định nghĩa): INSERT trên không set rated/userIds nên DB mặc định
      // rated=false, userIds null — giữ đồng bộ ở bộ nhớ.
      whiteUserId: null,
      blackUserId: null,
      rated: false,
      ratingBefore: { w: null, b: null },
      ratingAfter: { w: null, b: null },
      ratingSettled: false,
    };
    this.games.set(newId, newGame);
    game.rematchOfferBy = null;
    const created: RematchCreated = {
      oldGameId: gameId,
      newGameId: newId,
      whiteGuestId: newWhiteGuestId,
      whiteToken,
      blackGuestId: newBlackGuestId,
      blackToken,
      timeControlId: tc.id,
    };
    this.events.rematchCreated(created);
    return created;
  }

  async sendChat(
    gameId: string,
    guestId: string,
    token: string,
    text: string,
  ): Promise<{ ok: boolean; error?: string }> {
    const game = this.games.get(gameId);
    if (!game) return { ok: false, error: "game-not-found" };
    const color = this.authColor(game, guestId, token);
    if (!color) return { ok: false, error: "not-a-player" };
    const check = checkChatMessage(text);
    if (!check.ok) return { ok: false, error: check.error };
    const now = Date.now();
    const key = `${gameId}:${guestId}`;
    const last = this.chatLastSent.get(key) ?? 0;
    if (now - last < CHAT_RATE_LIMIT_MS) {
      return { ok: false, error: "Gửi chậm lại, mỗi 2 giây một tin nhắn." };
    }
    this.chatLastSent.set(key, now);
    const trimmed = text.trim();
    await this.pool.query(
      `INSERT INTO "ChatMessage" ("gameId", "senderGuestId", "senderColor", text)
       VALUES ($1, $2, $3, $4)`,
      [gameId, guestId, color, trimmed],
    );
    game.chat.push({
      senderColor: color,
      text: trimmed,
      createdAt: new Date(now).toISOString(),
    });
    this.events.broadcast(game.id, this.buildState(game, now, null));
    return { ok: true };
  }

  /** Trạng thái ván để gửi cho một client cụ thể (myColor riêng). */
  buildState(game: ActiveGame, now: number, myColor: Color | null): OnlineGameState {
    const clocks =
      game.status === "playing" ? game.clock.tick(now) : game.clock.snapshot();
    const disconnected = (["w", "b"] as Color[])
      .filter((c) => game.disconnectedAt[c] !== null)
      .map((c) => ({
        color: c,
        secondsLeft: Math.max(
          0,
          Math.ceil(((game.disconnectDeadlineAt[c] ?? now) - now) / 1000),
        ),
      }));
    return {
      gameId: game.id,
      status: game.status,
      result: game.result,
      reason: game.reason,
      fen: game.chess.fen(),
      moves: game.chess.history(),
      ply: game.chess.ply(),
      turn: game.chess.turn(),
      whiteClockMs: clocks.w,
      blackClockMs: clocks.b,
      clockStarted: game.clock.started,
      timeControlId: game.timeControlId,
      incrementSeconds: game.incrementSeconds,
      myColor,
      whiteGuestId: game.whiteGuestId,
      blackGuestId: game.blackGuestId,
      firstMoveDeadlineAt:
        game.firstMoveDeadlineAt === null
          ? null
          : new Date(game.firstMoveDeadlineAt).toISOString(),
      serverTime: now,
      drawOfferBy: game.drawOfferBy,
      rematchOfferBy: game.rematchOfferBy,
      chat: [...game.chat],
      disconnected,
    };
  }
}
