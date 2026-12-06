// Bằng chứng huy hiệu nằm TRÊN mũi tên (2026-12-06).
// Ván Ruy Lopez ngắn: 1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 4. Ba4 Nf6.
// Ở nước 8 (Nf6), nước đã đi LÀ nước tốt nhất nên mũi tên vàng đi
// từ g8 xuống f6 (tiếp cận ô đích từ góc trên-phải) và huy hiệu sao
// xanh lá gắn ở góc trên-phải ô f6 — hai lớp chồng lấn thật. Script
// chụp ô f6 phóng to + đo bằng DOM (z-index, vị trí huy hiệu).
// Chạy: node scripts/shot-badge-arrow.mjs (tự spawn server + preview)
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
  await page.locator("#pgn-input").fill("1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 4. Ba4 Nf6");
  await page.getByRole("button", { name: "Phân tích PGN", exact: true }).click();
  await page.locator(".analysis-accuracy").waitFor({ state: "visible", timeout: 120000 });
  await sleep(400);
  // Xem nước 8 (Nf6): nhãn + mũi tên nước tốt nhất ở nước này.
  await page.getByRole("tab", { name: "Nước đi", exact: true }).click();
  await sleep(300);
  await page.locator(".analysis-move-cell", { hasText: "Nf6" }).click();
  await sleep(400);
  const proof = await page.evaluate(() => {
    const sq = document.querySelector('[data-square="f6"]');
    const b = sq?.querySelector(".square-badge");
    const line = document.querySelector('svg.board-arrow-layer line[marker-end*="best"]');
    const coach = document.querySelector(".coach-title")?.textContent ?? "";
    if (!sq || !b) return { coach, hasBadge: false };
    const s = sq.getBoundingClientRect();
    const bb = b.getBoundingClientRect();
    return {
      coach,
      hasBadge: true,
      square: { x: Math.round(s.x), y: Math.round(s.y), w: Math.round(s.width) },
      badge: { x: Math.round(bb.x), y: Math.round(bb.y), w: Math.round(bb.width), h: Math.round(bb.height) },
      zIndex: getComputedStyle(b).zIndex,
      arrowStroke: line?.getAttribute("stroke-width"),
      arrowStrokeColor: line?.getAttribute("stroke"),
      arrowEnds: line
        ? {
            x1: line.getAttribute("x1"),
            y1: line.getAttribute("y1"),
            x2: line.getAttribute("x2"),
            y2: line.getAttribute("y2"),
          }
        : null,
    };
  });
  console.log("badge-arrow-proof:", JSON.stringify(proof));
  const sq = proof.square;
  if (sq) {
    await page.screenshot({
      path: `${OUT}analysis-v2-badge-arrow-f6.png`,
      clip: { x: sq.x - 90, y: sq.y - 90, width: sq.w + 180, height: sq.w + 180 },
    });
  }
  await page.screenshot({ path: `${OUT}analysis-v2-1440-dark-nf6.png` });
  await browser.close();
  console.log("DONE shot-badge-arrow");
} finally {
  kill(server);
  kill(web);
}
