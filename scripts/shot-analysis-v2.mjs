// Chụp lại màn phân tích sau khi viết lại 1:1 chess.com (2026-12-06).
// Chạy: node scripts/shot-analysis-v2.mjs (từ thư mục gốc; tự spawn server + preview)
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

const server = start("node", ["dist/index.js"], "apps/server", { DATABASE_URL: databaseUrl() });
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

  // Tab Tổng quan 1440 tối + sáng.
  await page.getByRole("tab", { name: "Tổng quan", exact: true }).click();
  await sleep(300);
  await page.screenshot({ path: `${OUT}analysis-v2-1440-dark-overview.png` });
  await page.getByRole("button", { name: "Chuyển sang chế độ sáng", exact: true }).click();
  await sleep(400);
  await page.screenshot({ path: `${OUT}analysis-v2-1440-light-overview.png` });
  await page.getByRole("button", { name: "Chuyển sang chế độ tối", exact: true }).click();
  await sleep(400);

  // Tab Nước đi 1440 tối + sáng.
  await page.getByRole("tab", { name: "Nước đi", exact: true }).click();
  await sleep(300);
  await page.screenshot({ path: `${OUT}analysis-v2-1440-dark-moves.png` });
  await page.getByRole("button", { name: "Chuyển sang chế độ sáng", exact: true }).click();
  await sleep(400);
  await page.screenshot({ path: `${OUT}analysis-v2-1440-light-moves.png` });
  await page.getByRole("button", { name: "Chuyển sang chế độ tối", exact: true }).click();
  await sleep(400);

  // Bằng chứng huy hiệu trên mũi tên: xem nước g4 (ply 3) — mũi tên
  // nước tốt nhất Qh4# (d8->h4) đi xuyên góc trên-phải ô g4, nơi gắn
  // huy hiệu ??. Huy hiệu phải vẽ trên lớp mũi tên (z-index 4 > 3).
  await page.locator(".analysis-move-cell", { hasText: "g4" }).click();
  await sleep(400);
  const proof = await page.evaluate(() => {
    const sq = document.querySelector('[data-square="g4"]');
    const b = sq?.querySelector(".square-badge");
    if (!sq || !b) return null;
    const s = sq.getBoundingClientRect();
    const bb = b.getBoundingClientRect();
    const cx = bb.x + bb.width / 2;
    const cy = bb.y + bb.height / 2;
    const el = document.elementFromPoint(cx, cy);
    const line = document.querySelector('svg.board-arrow-layer line[marker-end*="best"]');
    return {
      square: { x: Math.round(s.x), y: Math.round(s.y), w: Math.round(s.width) },
      badge: { x: Math.round(bb.x), y: Math.round(bb.y), w: Math.round(bb.width), h: Math.round(bb.height) },
      zIndex: getComputedStyle(b).zIndex,
      topAtPoint: el?.tagName?.toLowerCase() + "." + (el?.getAttribute("class") ?? ""),
      arrowStroke: line?.getAttribute("stroke-width"),
      arrowOpacity: line?.getAttribute("stroke"),
    };
  });
  console.log("badge-proof:", JSON.stringify(proof));
  const g4 = proof?.square;
  if (g4) {
    await page.screenshot({
      path: `${OUT}analysis-v2-badge-arrow-g4.png`,
      clip: { x: g4.x - 10, y: g4.y - 10, width: g4.w + 20, height: g4.w + 20 },
    });
  }
  await page.screenshot({ path: `${OUT}analysis-v2-1440-dark-g4.png` });

  // Mobile 390px tối: tab Tổng quan + tab Nước đi.
  const ctxM = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const pageM = await ctxM.newPage();
  await pageM.goto(`${WEB}/analysis`);
  await pageM.locator("#pgn-input").fill("1. f3 e5 2. g4 Qh4#");
  await pageM.getByRole("button", { name: "Phân tích PGN", exact: true }).click();
  await pageM.locator(".analysis-accuracy").waitFor({ state: "visible", timeout: 120000 });
  await sleep(400);
  await pageM.evaluate(() => window.scrollTo(0, 0));
  await sleep(300);
  await pageM.screenshot({ path: `${OUT}analysis-v2-390-dark-overview.png` });
  await pageM.getByRole("tab", { name: "Nước đi", exact: true }).click();
  await sleep(300);
  await pageM.evaluate(() => window.scrollTo(0, 0));
  await sleep(300);
  await pageM.screenshot({ path: `${OUT}analysis-v2-390-dark-moves.png` });

  // Đo không cuộn trang ở 1440x900 / 1366x768, cả 2 tab (bản tối).
  for (const [w, h] of [[1440, 900], [1366, 768]]) {
    await page.setViewportSize({ width: w, height: h });
    await sleep(400);
    for (const tabName of ["Tổng quan", "Nước đi"]) {
      await page.getByRole("tab", { name: tabName, exact: true }).click();
      await sleep(300);
      const m = await page.evaluate(() => ({
        scrollH: document.documentElement.scrollHeight,
        innerH: window.innerHeight,
        scrollW: document.documentElement.scrollWidth,
        innerW: window.innerWidth,
      }));
      console.log(`noscroll ${w}x${h} ${tabName}: scrollH=${m.scrollH} innerH=${m.innerH} scrollW=${m.scrollW} innerW=${m.innerW}`);
    }
  }
  await browser.close();
  console.log("DONE shot-analysis-v2");
} finally {
  kill(server);
  kill(web);
}
