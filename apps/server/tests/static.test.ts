import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { mkdtemp, mkdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createServer } from "../src/server.js";
import type { RunningServer } from "../src/server.js";

/**
 * Server tự phục vụ web tĩnh (deploy Render: một service phục vụ cả web
 * lẫn API/socket trên cùng origin). Test dùng thư mục dist giả trong
 * /tmp, không phụ thuộc vào build thật của apps/web.
 */
const TEST_DATABASE_URL =
  process.env["TEST_DATABASE_URL"] ??
  "postgresql://covua:covua-dev-pass@127.0.0.1:5432/co_vua_online_test";

describe("Phục vụ web tĩnh từ server game", () => {
  let server: RunningServer;
  let base: string;
  let distDir: string;

  beforeAll(async () => {
    distDir = await mkdtemp(join(tmpdir(), "co-vua-dist-"));
    await mkdir(join(distDir, "assets"), { recursive: true });
    await writeFile(
      join(distDir, "index.html"),
      "<!doctype html><title>Co vua test</title>",
    );
    await writeFile(join(distDir, "assets", "app.js"), "console.log(1);");
    server = await createServer({
      port: 0,
      databaseUrl: TEST_DATABASE_URL,
      webDistDir: distDir,
    });
    const address = server.httpServer.address();
    if (!address || typeof address === "string") {
      throw new Error("Không lấy được cổng server test.");
    }
    base = `http://127.0.0.1:${address.port}`;
  });

  afterAll(async () => {
    await server.close();
  });

  it("GET / trả index.html", async () => {
    const res = await fetch(`${base}/`);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("text/html");
    expect(await res.text()).toContain("Co vua test");
  });

  it("GET /assets/app.js trả file JS đúng content-type", async () => {
    const res = await fetch(`${base}/assets/app.js`);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("text/javascript");
    expect(await res.text()).toContain("console.log(1)");
  });

  it("GET /engine/*.wasm trả application/wasm (Stockfish chết 100% nếu sai MIME)", async () => {
    await mkdir(join(distDir, "engine"), { recursive: true });
    await writeFile(join(distDir, "engine", "stockfish-19-lite-single.wasm"), "wasm-gia");
    const res = await fetch(`${base}/engine/stockfish-19-lite-single.wasm`);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("application/wasm");
  });

  it("Đường SPA không có đuôi file fallback về index.html", async () => {
    const res = await fetch(`${base}/play/online/abc123`);
    expect(res.status).toBe(200);
    expect(await res.text()).toContain("Co vua test");
  });

  it("File tĩnh có đuôi mà không tồn tại thì 404 JSON", async () => {
    const res = await fetch(`${base}/assets/khong-co.js`);
    expect(res.status).toBe(404);
    expect(res.headers.get("content-type")).toContain("application/json");
  });

  it("Đường /../ thoát khỏi thư mục dist thì không phục vụ", async () => {
    const res = await fetch(`${base}/..%2f..%2fetc%2fpasswd`);
    expect(res.status).toBe(404);
  });

  it("/health và /api vẫn do server xử lý, không bị file tĩnh nuốt", async () => {
    const health = await fetch(`${base}/health`);
    expect(health.status).toBe(200);
    expect(await health.json()).toEqual({ ok: true });
    const me = await fetch(`${base}/api/auth/me`);
    expect(me.headers.get("content-type")).toContain("application/json");
    expect(me.status).toBe(401);
  });

  it("Socket.IO polling vẫn hoạt động qua cùng server", async () => {
    const res = await fetch(`${base}/socket.io/?EIO=4&transport=polling`);
    expect(res.status).toBe(200);
    expect(await res.text()).toMatch(/^0\{/);
  });
});
