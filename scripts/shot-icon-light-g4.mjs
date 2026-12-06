// Chụp màn Phân tích ở nước g4, theme sáng (nút "Tiếp theo" còn bật).
// Dùng để đo pixel icon trên nút xanh ở theme sáng (ảnh light-moves của
// shot-analysis-v3 chụp lúc ply cuối nên nút này đang disabled).
// Chạy: node scripts/shot-icon-light-g4.mjs <tên-file-đích>
// (từ thư mục gốc; tự spawn server + preview)
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { chromium } from "playwright-core";

const WEB = "http://127.0.0.1:4173";
const OUT = new URL("../apps/web/review/redesign-chesscom/", import.meta.url).pathname;
const dest = process.argv[2];
if (!dest) throw new Error("Thiếu tên file đích, vd: icon-fix-after-1440-light-g4.png");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function databaseUrl() {
  try {
    const env = readFileSync("apps/server/.env", "utf8");
    const line = env.split("\n").find((l) => l.startsWith("DATABASE_URL="));
    if (line) return line.slice("DATABASE_URL=".length).trim();
  } catch { /* dùng mặc định */ }
  return "postgresql://covua:covua-dev-pass@127.0.0.1:5432/co_vua_online";
}
function start(command, args, cwd, env = {}) {
  return spawn(command, args, { cwd, env: { ...process.env, ...env }, stdio: "ignore", detached: true });
}
function kill(child) {
  try { process.kill(-child.pid, "SIGTERM"); } catch { try { child.kill(); } catch { /* đã chết */ } }
}
async function waitFor(url, timeoutMs = 30000) {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    try { const r = await fetch(url); if (r.ok) return; } catch { /* chưa lên */ }
    if (Date.now() > deadline) throw new Error(`Timeout chờ ${url}`);
    await sleep(500);
  }
}

const server = start("node", ["dist/index.js"], "apps/server", { DATABASE_URL: databaseUrl(), PORT: "3001" });
const web = start("../../node_modules/.bin/vite", ["preview", "--port", "4173", "--host", "127.0.0.1"], "apps/web");
try {
  await waitFor("http://127.0.0.1:3001/health");
  await waitFor(`${WEB}/`);
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  await page.goto(`${WEB}/analysis`);
  await page.locator("#pgn-input").fill("1. f3 e5 2. g4 Qh4#");
  await page.getByRole("button", { name: "Phân tích PGN", exact: true }).click();
  await page.locator(".analysis-accuracy").waitFor({ state: "visible", timeout: 120000 });
  await sleep(400);
  await page.getByRole("tab", { name: "Nước đi", exact: true }).click();
  await sleep(300);
  await page.locator(".analysis-move-cell", { hasText: "g4" }).click();
  await sleep(400);
  await page.getByRole("button", { name: "Chuyển sang chế độ sáng", exact: true }).click();
  await sleep(400);
  await page.screenshot({ path: `${OUT}${dest}` });
  console.log(`da ghi ${OUT}${dest}`);
  await browser.close();
} finally {
  kill(web);
  kill(server);
}
