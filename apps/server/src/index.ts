import { readFileSync } from "node:fs";
import { createServer } from "./server.js";

function loadEnv(): void {
  try {
    const text = readFileSync(new URL("../.env", import.meta.url), "utf8");
    for (const line of text.split("\n")) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) continue;
      const eq = trimmed.indexOf("=");
      if (eq === -1) continue;
      const key = trimmed.slice(0, eq).trim();
      const value = trimmed.slice(eq + 1).trim();
      if (process.env[key] === undefined) process.env[key] = value;
    }
  } catch {
    // Không có .env thì dùng biến môi trường hệ thống.
  }
}

loadEnv();

const databaseUrl = process.env["DATABASE_URL"];
if (!databaseUrl) {
  console.error("Thiếu DATABASE_URL trong .env hoặc biến môi trường.");
  process.exit(1);
}

const port = Number(process.env["PORT"] ?? "3001");
const host = process.env["HOST"] ?? "127.0.0.1";
const webDistDir = process.env["WEB_DIST_DIR"];
const firstMoveTimeoutMs = Number(process.env["FIRST_MOVE_TIMEOUT_MS"] ?? "30000");

const running = await createServer({
  port,
  host,
  webDistDir,
  databaseUrl,
  firstMoveTimeoutMs,
});
console.log(`Server cờ vua online đang chạy ở ${host}:${port}`);

let closing = false;
async function shutdown(): Promise<void> {
  if (closing) return;
  closing = true;
  await running.close();
  process.exit(0);
}

process.on("SIGINT", () => void shutdown());
process.on("SIGTERM", () => void shutdown());
