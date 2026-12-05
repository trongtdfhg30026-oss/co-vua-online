import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";

const { Pool } = pg;

export function createPool(databaseUrl: string): pg.Pool {
  return new Pool({ connectionString: databaseUrl, max: 10 });
}

function migrationsDir(): string {
  return join(dirname(fileURLToPath(import.meta.url)), "..", "migrations");
}

/** Danh sách file migration đánh số NN_ten.sql, theo đúng thứ tự số. */
export function listMigrationFiles(dir: string = migrationsDir()): string[] {
  return readdirSync(dir)
    .filter((f) => /^\d+_.*\.sql$/.test(f))
    .sort();
}

/**
 * Chạy migration đánh số lên database. Mỗi file chạy trong một
 * transaction riêng và được ghi vào bảng schema_migrations (version,
 * applied_at); file đã chạy thì bỏ qua. Chạy được từ database trống
 * và chạy lại lần hai không lỗi, không đổi gì thêm.
 */
export async function migrate(
  pool: pg.Pool,
  dir: string = migrationsDir(),
): Promise<string[]> {
  const files = listMigrationFiles(dir);
  const client = await pool.connect();
  try {
    await client.query(
      `CREATE TABLE IF NOT EXISTS schema_migrations (
         version TEXT PRIMARY KEY,
         applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
       )`,
    );
    const appliedRows = await client.query(
      `SELECT version FROM schema_migrations`,
    );
    const applied = new Set(
      (appliedRows.rows as { version: string }[]).map((r) => r.version),
    );
    const ran: string[] = [];
    for (const file of files) {
      const version = file.replace(/\.sql$/, "");
      if (applied.has(version)) continue;
      const sql = readFileSync(join(dir, file), "utf8");
      await client.query("BEGIN");
      try {
        await client.query(sql);
        await client.query(
          `INSERT INTO schema_migrations (version) VALUES ($1)`,
          [version],
        );
        await client.query("COMMIT");
      } catch (error) {
        await client.query("ROLLBACK");
        throw error;
      }
      ran.push(version);
    }
    return ran;
  } finally {
    client.release();
  }
}
