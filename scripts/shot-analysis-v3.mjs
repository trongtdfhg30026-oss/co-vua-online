// Chụp lại màn phân tích vòng 3 (2026-12-06): huy hiệu chuẩn chess.com,
// mũi tên xanh lá chỉ khi nước sai, bảng 3 cột, bàn cờ to ~728px,
// biểu đồ trong từng tab, nav 5 nút có Tự chạy.
// Chạy: node scripts/shot-analysis-v3.mjs (từ thư mục gốc; tự spawn server + preview)
import { spawn } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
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
const measurements = {};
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

  // Đo bố cục: header gọn, bàn cờ, panel.
  measurements.layout = await page.evaluate(() => {
    const header = document.querySelector(".app-header")?.getBoundingClientRect();
    const board = document.querySelector(".board")?.getBoundingClientRect();
    const panel = document.querySelector(".analysis-side")?.getBoundingClientRect();
    const row = document.querySelector(".analysis-layout")?.getBoundingClientRect();
    return {
      headerH: Math.round(header?.height ?? -1),
      boardW: Math.round(board?.width ?? -1),
      boardH: Math.round(board?.height ?? -1),
      boardX: Math.round(board?.x ?? -1),
      boardY: Math.round(board?.y ?? -1),
      panelW: Math.round(panel?.width ?? -1),
      rowH: Math.round(row?.height ?? -1),
      scrollH: document.documentElement.scrollHeight,
      innerH: window.innerHeight,
    };
  });
  console.log("layout:", JSON.stringify(measurements.layout));

  // Tab Tổng quan 1440 tối + sáng.
  await page.getByRole("tab", { name: "Tổng quan", exact: true }).click();
  await sleep(300);
  await page.screenshot({ path: `${OUT}analysis-v3-1440-dark-overview.png` });
  await page.getByRole("button", { name: "Chuyển sang chế độ sáng", exact: true }).click();
  await sleep(400);
  await page.screenshot({ path: `${OUT}analysis-v3-1440-light-overview.png` });
  await page.getByRole("button", { name: "Chuyển sang chế độ tối", exact: true }).click();
  await sleep(400);

  // Tab Nước đi 1440 tối + sáng.
  await page.getByRole("tab", { name: "Nước đi", exact: true }).click();
  await sleep(300);
  await page.screenshot({ path: `${OUT}analysis-v3-1440-dark-moves.png` });
  await page.getByRole("button", { name: "Chuyển sang chế độ sáng", exact: true }).click();
  await sleep(400);
  await page.screenshot({ path: `${OUT}analysis-v3-1440-light-moves.png` });
  await page.getByRole("button", { name: "Chuyển sang chế độ tối", exact: true }).click();
  await sleep(400);

  // Mũi tên xanh ở g4 (blunder): đo DOM + chụp.
  await page.locator(".analysis-move-cell", { hasText: "g4" }).click();
  await sleep(400);
  measurements.arrowG4 = await page.evaluate(() => {
    const line = document.querySelector('svg.board-arrow-layer line[marker-end*="best"]');
    const marker = document.querySelector("#arrow-head-best path");
    return line
      ? {
          stroke: line.getAttribute("stroke"),
          strokeWidth: Number(line.getAttribute("stroke-width")),
          markerFill: marker?.getAttribute("fill") ?? null,
        }
      : null;
  });
  console.log("arrow-g4:", JSON.stringify(measurements.arrowG4));
  await page.screenshot({ path: `${OUT}analysis-v3-1440-dark-g4.png` });

  // Qh4# (best): không có mũi tên.
  await page.locator(".analysis-move-cell", { hasText: "Qh4#" }).click();
  await sleep(400);
  measurements.arrowQh4 = await page.evaluate(() => {
    const line = document.querySelector('svg.board-arrow-layer line[marker-end*="best"]');
    return line ? line.getAttribute("stroke") : null;
  });
  console.log("arrow-qh4:", JSON.stringify(measurements.arrowQh4));
  await page.screenshot({ path: `${OUT}analysis-v3-1440-dark-qh4.png` });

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
        boardW: Math.round(document.querySelector(".board")?.getBoundingClientRect().width ?? -1),
      }));
      console.log(`noscroll ${w}x${h} ${tabName}: scrollH=${m.scrollH} innerH=${m.innerH} scrollW=${m.scrollW} innerW=${m.innerW} boardW=${m.boardW}`);
    }
  }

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
  const overflowM = await pageM.evaluate(() => ({
    scrollW: document.documentElement.scrollWidth,
    innerW: window.innerWidth,
    boardW: Math.round(document.querySelector(".board")?.getBoundingClientRect().width ?? -1),
  }));
  console.log("mobile390:", JSON.stringify(overflowM));
  await pageM.screenshot({ path: `${OUT}analysis-v3-390-dark-overview.png` });
  await pageM.getByRole("tab", { name: "Nước đi", exact: true }).click();
  await sleep(300);
  await pageM.evaluate(() => window.scrollTo(0, 0));
  await sleep(300);
  await pageM.screenshot({ path: `${OUT}analysis-v3-390-dark-moves.png` });

  await browser.close();
  writeFileSync(`${OUT}analysis-v3-measurements.json`, JSON.stringify(measurements, null, 2));
  console.log("DONE shot-analysis-v3");
} finally {
  kill(server);
  kill(web);
}
