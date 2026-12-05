import { afterAll, beforeAll, describe, expect, it } from "vitest";
import pg from "pg";
import { createPool, migrate } from "./db.js";
import {
  AccountError,
  createSession,
  createUser,
  deleteSession,
  getRatings,
  getSessionUser,
  getUserStats,
  hashPassword,
  validateDisplayName,
  validatePassword,
  validateUsername,
  verifyCredentials,
  verifyPassword,
} from "./accounts.js";

/**
 * Test tài khoản + session trên PostgreSQL thật (database
 * co_vua_online_test). Username dùng tiền tố riêng + hậu tố ngẫu nhiên,
 * và dọn dữ liệu mình tạo để chạy lại được.
 */
const TEST_DATABASE_URL =
  process.env["TEST_DATABASE_URL"] ??
  "postgresql://covua:covua-dev-pass@127.0.0.1:5432/co_vua_online_test";

let pool: pg.Pool;
const createdUserIds: string[] = [];

function uniqueUsername(prefix: string): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 8)}`;
}

beforeAll(async () => {
  pool = createPool(TEST_DATABASE_URL);
  await migrate(pool);
}, 30000);

afterAll(async () => {
  if (createdUserIds.length > 0) {
    await pool.query(`DELETE FROM "User" WHERE id = ANY($1)`, [createdUserIds]);
  }
  await pool.end();
});

describe("validation", () => {
  it("username 3-20 ký tự [a-zA-Z0-9_], chặn tên giữ chỗ", () => {
    expect(validateUsername("an_123")).toBe(true);
    expect(validateUsername("ab")).toBe(false);
    expect(validateUsername("a".repeat(21))).toBe(false);
    expect(validateUsername("an-binh")).toBe(false);
    expect(validateUsername("an binh")).toBe(false);
    expect(validateUsername("")).toBe(false);
    for (const reserved of ["me", "admin", "system", "null", "undefined"]) {
      expect(validateUsername(reserved)).toBe(false);
    }
  });

  it("password tối thiểu 8 ký tự", () => {
    expect(validatePassword("12345678")).toBe(true);
    expect(validatePassword("1234567")).toBe(false);
    expect(validatePassword("")).toBe(false);
  });

  it("displayName sau trim dài 1-30 ký tự", () => {
    expect(validateDisplayName("An Bình")).toBe(true);
    expect(validateDisplayName("   ")).toBe(false);
    expect(validateDisplayName("")).toBe(false);
    expect(validateDisplayName("a".repeat(31))).toBe(false);
    expect(validateDisplayName("  An  ")).toBe(true);
  });
});

describe("hashPassword / verifyPassword (argon2id)", () => {
  it("hash rồi verify đúng mật khẩu, sai mật khẩu thì false", async () => {
    const hash = await hashPassword("mat-khau-dung-123");
    expect(hash).not.toBe("mat-khau-dung-123");
    expect(await verifyPassword(hash, "mat-khau-dung-123")).toBe(true);
    expect(await verifyPassword(hash, "mat-khau-sai")).toBe(false);
  });
});

describe("createUser", () => {
  it("tạo user + 3 dòng Rating mặc định trong cùng transaction", async () => {
    const username = uniqueUsername("p3test");
    const user = await createUser(pool, {
      username,
      password: "mat-khau-123",
      displayName: "Người Chơi Test",
    });
    createdUserIds.push(user.id);
    expect(user.username).toBe(username);
    expect(user.displayName).toBe("Người Chơi Test");
    const ratings = await getRatings(pool, user.id);
    expect(ratings.bullet).toEqual({
      rating: 1500,
      rd: 350,
      vol: 0.06,
      gamesPlayed: 0,
    });
    expect(ratings.blitz.gamesPlayed).toBe(0);
    expect(ratings.rapid.rating).toBe(1500);
    const stats = await getUserStats(pool, user.id);
    expect(stats).toEqual({
      bullet: { w: 0, d: 0, l: 0 },
      blitz: { w: 0, d: 0, l: 0 },
      rapid: { w: 0, d: 0, l: 0 },
    });
  });

  it("trùng username thì lỗi code username-taken", async () => {
    const username = uniqueUsername("p3dup");
    const user = await createUser(pool, {
      username,
      password: "mat-khau-123",
      displayName: "Người Thứ Nhất",
    });
    createdUserIds.push(user.id);
    await expect(
      createUser(pool, {
        username,
        password: "mat-khau-khac-1",
        displayName: "Người Thứ Hai",
      }),
    ).rejects.toMatchObject({ code: "username-taken" });
  });

  it("validation sai thì lỗi đúng code", async () => {
    await expect(
      createUser(pool, { username: "ab", password: "mat-khau-123", displayName: "A" }),
    ).rejects.toBeInstanceOf(AccountError);
    await expect(
      createUser(pool, {
        username: uniqueUsername("p3x"),
        password: "ngan",
        displayName: "A",
      }),
    ).rejects.toMatchObject({ code: "invalid-password" });
    await expect(
      createUser(pool, {
        username: uniqueUsername("p3y"),
        password: "mat-khau-123",
        displayName: "   ",
      }),
    ).rejects.toMatchObject({ code: "invalid-display-name" });
  });
});

describe("verifyCredentials", () => {
  it("đúng mật khẩu trả user, sai mật khẩu hoặc sai username đều trả null", async () => {
    const username = uniqueUsername("p3login");
    const user = await createUser(pool, {
      username,
      password: "mat-khau-123",
      displayName: "Đăng Nhập Test",
    });
    createdUserIds.push(user.id);
    const ok = await verifyCredentials(pool, username, "mat-khau-123");
    expect(ok?.id).toBe(user.id);
    expect(await verifyCredentials(pool, username, "sai-mat-khau")).toBe(null);
    expect(await verifyCredentials(pool, "khong-co-user-nay", "mat-khau-123")).toBe(null);
  });
});

describe("session", () => {
  it("tạo session, tra được user, xóa thì hết", async () => {
    const username = uniqueUsername("p3sess");
    const user = await createUser(pool, {
      username,
      password: "mat-khau-123",
      displayName: "Session Test",
    });
    createdUserIds.push(user.id);
    const { token } = await createSession(pool, user.id);
    expect(token.length).toBe(64);
    const found = await getSessionUser(pool, token);
    expect(found?.id).toBe(user.id);
    expect(found?.username).toBe(username);
    expect(await getSessionUser(pool, "token-khong-ton-tai")).toBe(null);
    await deleteSession(pool, token);
    expect(await getSessionUser(pool, token)).toBe(null);
  });

  it("session hết hạn thì bị xóa và trả null", async () => {
    const username = uniqueUsername("p3exp");
    const user = await createUser(pool, {
      username,
      password: "mat-khau-123",
      displayName: "Hết Hạn Test",
    });
    createdUserIds.push(user.id);
    const { token } = await createSession(pool, user.id);
    // Đặt expires_at về quá khứ trực tiếp trong DB.
    const { createHash } = await import("node:crypto");
    const tokenHash = createHash("sha256").update(token).digest("hex");
    await pool.query(
      `UPDATE "Session" SET expires_at = now() - interval '1 day' WHERE token_hash = $1`,
      [tokenHash],
    );
    expect(await getSessionUser(pool, token)).toBe(null);
    const { rows } = await pool.query(
      `SELECT count(*)::int AS n FROM "Session" WHERE token_hash = $1`,
      [tokenHash],
    );
    expect(rows[0].n).toBe(0);
  });
});
