// Chụp lại ảnh màn phân tích + chơi tại chỗ sau sửa mũi tên (2026-12-06).
// Chạy: node scripts/shot-arrows.mjs (từ thư mục gốc; tự spawn server + preview)
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { chromium } from "playwright-core";

const WEB = "http://127.0.0.1:4173";
const OUT = new URL("../apps/web/review/redesign-chesscom/", import.meta.url).pathname;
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
  // Màn phân tích: nhập PGN Fool's mate.
  await page.goto(`${WEB}/analysis`);
  await page.locator("#pgn-input").fill("1. f3 e5 2. g4 Qh4#");
  await page.getByRole("button", { name: "Phân tích PGN", exact: true }).click();
  await page.locator(".analysis-accuracy").waitFor({ state: "visible", timeout: 120000 });
  await page.getByRole("tab", { name: "Nước đi", exact: true }).click();
  await sleep(300);
  // Mũi tên ngắn b1->c3 (Nc3) ở nước g4.
  await page.locator(".analysis-move-cell", { hasText: "g4" }).click();
  await sleep(400);
  await page.screenshot({ path: `${OUT}analysis-1440-dark-g4.png` });
  // Mũi tên dài d8->h4 (Qh4#) ở nước cuối.
  await page.locator(".analysis-move-cell", { hasText: "Qh4#" }).click();
  await sleep(400);
  await page.screenshot({ path: `${OUT}analysis-1440-dark-qh4.png` });
  // Theme sáng, mũi tên ngắn.
  await page.evaluate(() => document.documentElement.setAttribute("data-theme", "light"));
  await page.locator(".analysis-move-cell", { hasText: "g4" }).click();
  await sleep(400);
  await page.screenshot({ path: `${OUT}analysis-1440-light-g4.png` });
  await page.evaluate(() => document.documentElement.setAttribute("data-theme", "dark"));
  // Mobile 390px, mũi tên ngắn.
  const ctxM = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const pageM = await ctxM.newPage();
  await pageM.goto(`${WEB}/analysis`);
  await pageM.locator("#pgn-input").fill("1. f3 e5 2. g4 Qh4#");
  await pageM.getByRole("button", { name: "Phân tích PGN", exact: true }).click();
  await pageM.locator(".analysis-accuracy").waitFor({ state: "visible", timeout: 120000 });
  await pageM.getByRole("tab", { name: "Nước đi", exact: true }).click();
  await sleep(300);
  await pageM.locator(".analysis-move-cell", { hasText: "g4" }).click();
  await sleep(400);
  // Bấm ô nước cuộn trang xuống panel; cuộn về đầu để thấy bàn cờ + mũi tên.
  await pageM.evaluate(() => window.scrollTo(0, 0));
  await sleep(300);
  await pageM.screenshot({ path: `${OUT}analysis-390-dark-g4.png` });
  // Ván tại chỗ 1440 tối + sáng + 390 tối (đo chấm nước đi + highlight mới).
  const clickSq = async (pg, sq) => { await pg.locator(`[data-square="${sq}"]`).click(); await sleep(250); };
  const startLocal = async (pg) => {
    await pg.goto(`${WEB}/`);
    await pg.waitForSelector(".format-grid");
    await pg.getByRole("link", { name: "Chơi tại chỗ" }).click();
    await pg.waitForSelector(".chip-row");
    await pg.getByRole("button", { name: "Bắt đầu ván", exact: true }).click();
    await pg.waitForSelector(".board");
  };
  const playOpening = async (pg) => {
    for (const [f, t] of [["e2", "e4"], ["e7", "e5"], ["g1", "f3"], ["b8", "c6"]]) {
      await clickSq(pg, f);
      await clickSq(pg, t);
    }
  };
  await startLocal(page);
  await playOpening(page);
  await page.screenshot({ path: `${OUT}local-1440-dark.png` });
  await page.evaluate(() => document.documentElement.setAttribute("data-theme", "light"));
  await sleep(300);
  await page.screenshot({ path: `${OUT}local-1440-light.png` });
  await startLocal(pageM);
  await playOpening(pageM);
  await pageM.screenshot({ path: `${OUT}local-390-dark.png` });
  await browser.close();
  console.log("OK screenshots saved to", OUT);
} finally {
  kill(web);
  kill(server);
}
