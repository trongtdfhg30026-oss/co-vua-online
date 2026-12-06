// Đo vị trí + màu computed của các icon để đo pixel trước/sau sửa lỗi
// icon vô hình (2026-12-06). Chạy sau shot-analysis-v3: mở /analysis,
// phân tích PGN Fool's mate, đứng ở nước g4, ghi bounding box của 4 vị
// trí icon (nav, toggle theme header, nút xanh "Tiếp theo", nút tab) ở
// cả 2 theme vào icon-fix-boxes.json. Pixel đo bằng scripts/measure-icons.py.
// Chạy: node scripts/measure-icons.mjs (từ thư mục gốc; tự spawn server + preview)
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

const server = start("node", ["dist/index.js"], "apps/server", { DATABASE_URL: databaseUrl(), PORT: "3001" });
const web = start("../../node_modules/.bin/vite", ["preview", "--port", "4173", "--host", "127.0.0.1"], "apps/web");
const boxes = {};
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

  // 4 vị trí icon cần đo pixel: nav (nút đầu tiên), toggle theme header,
  // nút xanh "Tiếp theo", nút tab "Nước đi" (nền sáng trong tab? tab có nền).
  boxes.measure = await page.evaluate(() => {
    const round = (b) =>
      b ? { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height) } : null;
    const q = (sel) => document.querySelector(sel);
    const iconOf = (btn) => btn?.querySelector(".icon, .icon-sm")?.querySelector("svg") ?? btn?.querySelector("svg");
    const navBtn = q(".analysis-nav-btn");
    const themeBtn = q(".app-header .icon-btn");
    const nextBtn = q(".coach-next-btn");
    const tabBtn = q('[role="tab"]');
    const entry = (btn) => {
      if (!btn) return null;
      const svg = iconOf(btn);
      return {
        button: round(btn.getBoundingClientRect()),
        icon: round(svg?.getBoundingClientRect() ?? null),
        iconColor: svg ? getComputedStyle(svg).color : null,
        buttonBg: getComputedStyle(btn).backgroundColor,
        buttonColor: getComputedStyle(btn).color,
        label: (btn.getAttribute("aria-label") ?? btn.textContent ?? "").trim().slice(0, 30),
      };
    };
    return {
      theme: document.documentElement.dataset.theme ?? getComputedStyle(document.body).backgroundColor,
      nav: entry(navBtn),
      themeToggle: entry(themeBtn),
      nextGreen: entry(nextBtn),
      tab: entry(tabBtn),
    };
  });
  console.log(JSON.stringify(boxes, null, 2));
  // Theme sáng: cùng vị trí, đo lại màu computed.
  await page.getByRole("button", { name: "Chuyển sang chế độ sáng", exact: true }).click();
  await sleep(400);
  boxes.measureLight = await page.evaluate(() => {
    const round = (b) =>
      b ? { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height) } : null;
    const q = (sel) => document.querySelector(sel);
    const iconOf = (btn) => btn?.querySelector(".icon, .icon-sm")?.querySelector("svg") ?? btn?.querySelector("svg");
    const entry = (btn) => {
      if (!btn) return null;
      const svg = iconOf(btn);
      return {
        button: round(btn.getBoundingClientRect()),
        icon: round(svg?.getBoundingClientRect() ?? null),
        iconColor: svg ? getComputedStyle(svg).color : null,
        buttonBg: getComputedStyle(btn).backgroundColor,
        buttonColor: getComputedStyle(btn).color,
        label: (btn.getAttribute("aria-label") ?? btn.textContent ?? "").trim().slice(0, 30),
      };
    };
    return {
      nav: entry(q(".analysis-nav-btn")),
      themeToggle: entry(q(".app-header .icon-btn")),
      nextGreen: entry(q(".coach-next-btn")),
      tab: entry(q('[role="tab"]')),
    };
  });
  console.log("light:", JSON.stringify(boxes.measureLight, null, 2));
  await browser.close();
} finally {
  kill(web);
  kill(server);
}
writeFileSync(`${OUT}icon-fix-boxes.json`, JSON.stringify(boxes, null, 2));
console.log("DONE measure-icons");
