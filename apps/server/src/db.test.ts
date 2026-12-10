import { afterAll, beforeAll, describe, expect, it } from "vitest";
import pg from "pg";
import { createPool, listMigrationFiles, migrate } from "./db.js";

/**
 * Test migration runner trên database TRỐNG thật (PostgreSQL).
 * Cần user covua có quyền CREATEDB (đã cấp khi cài đặt môi trường dev).
 * Không dùng pg-mem hay bản giả trong bộ nhớ.
 */
const ADMIN_URL =
  process.env["TEST_ADMIN_DATABASE_URL"] ??
  "postgresql://covua:covua-dev-pass@127.0.0.1:5432/postgres";
const MIGTEST_URL =
  "postgresql://covua:covua-dev-pass@127.0.0.1:5432/co_vua_online_migtest";

let adminPool: pg.Pool;

beforeAll(async () => {
  adminPool = createPool(ADMIN_URL);
  await adminPool.query(`DROP DATABASE IF EXISTS co_vua_online_migtest`);
  await adminPool.query(`CREATE DATABASE co_vua_online_migtest`);
}, 30000);

afterAll(async () => {
  await adminPool.end();
});

describe("migration runner", () => {
  it("liệt kê file migration đánh số theo thứ tự", () => {
    const files = listMigrationFiles();
    expect(files[0]).toBe("001_init.sql");
    expect(files).toContain("002_disconnect.sql");
    expect(files).toContain("003_accounts.sql");
    expect(files).toContain("004_records.sql");
    expect(files).toEqual([...files].sort());
  });

  it("chạy được từ database trống, chạy lại lần hai không lỗi và không đổi gì", async () => {
    const pool = createPool(MIGTEST_URL);
    try {
      const firstRun = await migrate(pool);
      expect(firstRun).toContain("001_init");
      expect(firstRun).toContain("002_disconnect");
      expect(firstRun).toContain("003_accounts");
      expect(firstRun).toContain("004_records");
      const tables = await pool.query(
        `SELECT table_name FROM information_schema.tables
         WHERE table_schema = 'public' ORDER BY table_name`,
      );
      const names = (tables.rows as { table_name: string }[]).map(
        (r) => r.table_name,
      );
      expect(names).toContain("Game");
      expect(names).toContain("GameMove");
      expect(names).toContain("ChatMessage");
      expect(names).toContain("User");
      expect(names).toContain("Rating");
      expect(names).toContain("Session");
      expect(names).toContain("records");
      expect(names).toContain("schema_migrations");
      const columns = await pool.query(
        `SELECT column_name FROM information_schema.columns
         WHERE table_name = 'Game' AND column_name LIKE 'disconnected%'`,
      );
      expect(columns.rows.length).toBeGreaterThanOrEqual(2);
      const applied = await pool.query(
        `SELECT version FROM schema_migrations ORDER BY version`,
      );
      expect(
        (applied.rows as { version: string }[]).map((r) => r.version),
      ).toEqual(["001_init", "002_disconnect", "003_accounts", "004_records"]);
      // Chạy lại lần hai: không chạy file nào thêm, không lỗi.
      const secondRun = await migrate(pool);
      expect(secondRun).toEqual([]);
      const appliedAgain = await pool.query(
        `SELECT COUNT(*) AS n FROM schema_migrations`,
      );
      expect(Number(appliedAgain.rows[0].n)).toBe(4);
    } finally {
      await pool.end();
    }
  });
});
