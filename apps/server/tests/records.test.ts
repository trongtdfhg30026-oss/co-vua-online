import { afterAll, beforeAll, describe, expect, it } from "vitest";
import pg from "pg";
import { createPool, migrate } from "../src/db.js";
import { createServer } from "../src/server.js";
import type { RunningServer } from "../src/server.js";

/**
 * Test REST biên bản chung (/api/records) trên PostgreSQL thật
 * (database co_vua_online_test) + server thật qua fetch.
 * Cổng riêng (bắt đầu 3320) để không đụng integration/phase3.
 * Chỉ TRUNCATE bảng records (không đụng bảng ván/tài khoản mà các
 * file test chạy song song cùng dùng).
 */
const TEST_DATABASE_URL =
  process.env["TEST_DATABASE_URL"] ??
  "postgresql://covua:covua-dev-pass@127.0.0.1:5432/co_vua_online_test";

let portCounter = 3320;
let adminPool: pg.Pool;

interface RestResult {
  status: number;
  body: Record<string, unknown>;
}

async function rest(
  port: number,
  path: string,
  options: {
    method?: string;
    body?: unknown;
    token?: string;
  } = {},
): Promise<RestResult> {
  const res = await fetch(`http://127.0.0.1:${port}${path}`, {
    method: options.method ?? "GET",
    headers: {
      "Content-Type": "application/json",
      ...(options.token ? { "X-Record-Token": options.token } : {}),
    },
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  });
  const body = (await res.json()) as Record<string, unknown>;
  return { status: res.status, body };
}

async function startServer(): Promise<RunningServer> {
  const port = portCounter;
  portCounter += 1;
  return createServer({ port, databaseUrl: TEST_DATABASE_URL });
}

function validBody(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    whiteName: "An",
    blackName: "Bình",
    event: "Giải CLB",
    round: "Vòng 1",
    board: "Bàn 2",
    result: "1-0",
    moves: ["e4", "e5", "Qh5", "Nc6", "Bc4", "Nf6", "Qxf7#"],
    timeControlId: "10+0",
    gameDate: "2026-12-10",
    notes: "Ván chiếu hết nhanh.",
    ...overrides,
  };
}

async function createRecord(
  port: number,
  overrides: Record<string, unknown> = {},
): Promise<{ id: string; token: string; record: Record<string, unknown> }> {
  const res = await rest(port, "/api/records", {
    method: "POST",
    body: validBody(overrides),
  });
  expect(res.status).toBe(201);
  return {
    id: (res.body.record as { id: string }).id,
    token: res.body.deleteToken as string,
    record: res.body.record as Record<string, unknown>,
  };
}

beforeAll(async () => {
  adminPool = createPool(TEST_DATABASE_URL);
  await migrate(adminPool);
  await adminPool.query(`TRUNCATE records`);
}, 30000);

afterAll(async () => {
  await adminPool.query(`TRUNCATE records`).catch(() => undefined);
  await adminPool.end();
});

describe("Biên bản chung: /api/records", () => {
  it("tạo biên bản hợp lệ: 201, đủ trường, deleteToken chỉ trả một lần, GET lại được", async () => {
    const server = await startServer();
    try {
      const res = await rest(server.port, "/api/records", {
        method: "POST",
        body: validBody(),
      });
      expect(res.status).toBe(201);
      const record = res.body.record as Record<string, unknown>;
      expect(record.id).toMatch(
        /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/,
      );
      expect(record.whiteName).toBe("An");
      expect(record.blackName).toBe("Bình");
      expect(record.event).toBe("Giải CLB");
      expect(record.round).toBe("Vòng 1");
      expect(record.board).toBe("Bàn 2");
      expect(record.result).toBe("1-0");
      expect(record.moves).toEqual(["e4", "e5", "Qh5", "Nc6", "Bc4", "Nf6", "Qxf7#"]);
      expect(record.timeControlId).toBe("10+0");
      expect(record.gameDate).toBe("2026-12-10");
      expect(record.notes).toBe("Ván chiếu hết nhanh.");
      expect(record.analysisSummary).toBe(null);
      expect(typeof record.createdAt).toBe("string");
      expect(typeof res.body.deleteToken).toBe("string");
      expect((res.body.deleteToken as string).length).toBe(64);
      // DB chỉ lưu băm, không lưu token gốc.
      const { rows } = await adminPool.query(
        `SELECT delete_token_hash FROM records WHERE id = $1`,
        [record.id],
      );
      expect(rows[0].delete_token_hash).not.toBe(res.body.deleteToken);
      expect((rows[0].delete_token_hash as string).length).toBe(64);
      // GET theo id trả lại đúng biên bản, không kèm deleteToken.
      const got = await rest(server.port, `/api/records/${record.id}`);
      expect(got.status).toBe(200);
      expect((got.body.record as Record<string, unknown>).id).toBe(record.id);
      expect(got.body.deleteToken).toBeUndefined();
      // GET id không có → 404.
      const missing = await rest(server.port, "/api/records/khong-co-bien-ban-nay");
      expect(missing.status).toBe(404);
      expect(missing.body.error).toBe("record-not-found");
    } finally {
      await server.close();
    }
  });

  it("tạo với nước đi sai luật → 400 invalid-moves", async () => {
    const server = await startServer();
    try {
      const res = await rest(server.port, "/api/records", {
        method: "POST",
        body: validBody({ moves: ["e4", "e5", "Qh5", "Qxe5"] }),
      });
      expect(res.status).toBe(400);
      expect(res.body.error).toBe("invalid-moves");
    } finally {
      await server.close();
    }
  });

  it("tạo với moves rỗng → 400 invalid-moves", async () => {
    const server = await startServer();
    try {
      const res = await rest(server.port, "/api/records", {
        method: "POST",
        body: validBody({ moves: [] }),
      });
      expect(res.status).toBe(400);
      expect(res.body.error).toBe("invalid-moves");
    } finally {
      await server.close();
    }
  });

  it("xóa sai token → 403 và biên bản còn; xóa đúng token → 200 và GET sau đó 404", async () => {
    const server = await startServer();
    try {
      const created = await createRecord(server.port);
      const wrong = await rest(server.port, `/api/records/${created.id}`, {
        method: "DELETE",
        token: "token-sai",
      });
      expect(wrong.status).toBe(403);
      expect(wrong.body.error).toBe("forbidden");
      const stillThere = await rest(server.port, `/api/records/${created.id}`);
      expect(stillThere.status).toBe(200);
      const deleted = await rest(server.port, `/api/records/${created.id}`, {
        method: "DELETE",
        token: created.token,
      });
      expect(deleted.status).toBe(200);
      expect(deleted.body.ok).toBe(true);
      const gone = await rest(server.port, `/api/records/${created.id}`);
      expect(gone.status).toBe(404);
      expect(gone.body.error).toBe("record-not-found");
      // Xóa lại biên bản đã mất → 404.
      const goneAgain = await rest(server.port, `/api/records/${created.id}`, {
        method: "DELETE",
        token: created.token,
      });
      expect(goneAgain.status).toBe(404);
    } finally {
      await server.close();
    }
  });

  it("danh sách mới nhất lên đầu", async () => {
    const server = await startServer();
    try {
      const first = await createRecord(server.port, {
        whiteName: "Trước",
        blackName: "Sau",
      });
      const second = await createRecord(server.port, {
        whiteName: "Sau",
        blackName: "Trước",
      });
      const list = await rest(server.port, "/api/records?limit=100");
      expect(list.status).toBe(200);
      const records = list.body.records as { id: string }[];
      expect(records.length).toBeGreaterThanOrEqual(2);
      expect((list.body.total as number)).toBeGreaterThanOrEqual(2);
      // Hai biên bản vừa tạo đứng đầu, mới nhất trước.
      expect(records[0]?.id).toBe(second.id);
      expect(records[1]?.id).toBe(first.id);
      const limited = await rest(server.port, "/api/records?limit=1");
      expect((limited.body.records as unknown[]).length).toBe(1);
    } finally {
      await server.close();
    }
  });

  it("sửa ghi chú: không token → 403; đúng token trong body → đổi được", async () => {
    const server = await startServer();
    try {
      const created = await createRecord(server.port);
      const noToken = await rest(
        server.port,
        `/api/records/${created.id}/notes`,
        { method: "PUT", body: { notes: "Ghi chú mới" } },
      );
      expect(noToken.status).toBe(403);
      expect(noToken.body.error).toBe("forbidden");
      const updated = await rest(
        server.port,
        `/api/records/${created.id}/notes`,
        {
          method: "PUT",
          body: { notes: "Ghi chú mới", token: created.token },
        },
      );
      expect(updated.status).toBe(200);
      expect((updated.body.record as Record<string, unknown>).notes).toBe(
        "Ghi chú mới",
      );
      const got = await rest(server.port, `/api/records/${created.id}`);
      expect((got.body.record as Record<string, unknown>).notes).toBe(
        "Ghi chú mới",
      );
    } finally {
      await server.close();
    }
  });

  it("cập nhật summary không cần token; summary sai định dạng → 400", async () => {
    const server = await startServer();
    try {
      const created = await createRecord(server.port);
      const bad = await rest(server.port, `/api/records/${created.id}/summary`, {
        method: "PUT",
        body: { summary: [1, 2, 3] },
      });
      expect(bad.status).toBe(400);
      expect(bad.body.error).toBe("invalid-summary");
      const summary = { accuracyWhite: 92, accuracyBlack: 85, blunders: 1 };
      const updated = await rest(
        server.port,
        `/api/records/${created.id}/summary`,
        { method: "PUT", body: { summary } },
      );
      expect(updated.status).toBe(200);
      expect((updated.body.record as Record<string, unknown>).analysisSummary).toEqual(
        summary,
      );
      const got = await rest(server.port, `/api/records/${created.id}`);
      expect((got.body.record as Record<string, unknown>).analysisSummary).toEqual(
        summary,
      );
    } finally {
      await server.close();
    }
  });
});
