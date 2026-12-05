// Chụp ảnh + đo kiểm mẫu tĩnh. Chạy: node design-redesign/scripts/shoot.mjs
// Mở bằng HTTP server tĩnh cục bộ trên cổng 8931.
import { chromium } from "playwright-core";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.join(ROOT, "review");
fs.mkdirSync(OUT, { recursive: true });

const MIME = { ".html": "text/html", ".css": "text/css", ".js": "text/javascript", ".svg": "image/svg+xml", ".woff2": "font/woff2", ".ttf": "font/ttf" };
const server = http.createServer((req, res) => {
  const p = path.join(ROOT, decodeURIComponent(req.url.split("?")[0]).replace(/^\/+/, "") || "home.html");
  // Chỉ phục vụ trong design-redesign và thư mục pieces (đường dẫn tương đối ../apps/...)
  let file = p;
  if (!fs.existsSync(file) || !fs.statSync(file).isFile()) {
    const alt = path.resolve(ROOT, "..", decodeURIComponent(req.url.split("?")[0]).replace(/^\/+/, ""));
    if (fs.existsSync(alt) && fs.statSync(alt).isFile()) file = alt;
    else { res.writeHead(404); res.end("not found"); return; }
  }
  res.writeHead(200, { "Content-Type": MIME[path.extname(file)] || "application/octet-stream" });
  fs.createReadStream(file).pipe(res);
});
await new Promise((r) => server.listen(8931, r));
const BASE = "http://127.0.0.1:8931";

const browser = await chromium.launch();
const results = [];
function log(name, ok, detail = "") {
  results.push({ name, ok, detail });
  console.log(`${ok ? "PASS" : "FAIL"} ${name} ${detail}`);
}

async function shot(pageName, w, h, file, setup) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h } });
  const page = await ctx.newPage();
  await page.goto(`${BASE}/${pageName}`, { waitUntil: "networkidle" });
  await page.waitForTimeout(300);
  if (setup) await setup(page);
  await page.waitForTimeout(200);
  await page.screenshot({ path: path.join(OUT, file) });
  await ctx.close();
}

async function measureScroll(pageName, w, h) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h } });
  const page = await ctx.newPage();
  await page.goto(`${BASE}/${pageName}`, { waitUntil: "networkidle" });
  await page.waitForTimeout(200);
  const m = await page.evaluate(() => ({
    scrollH: document.documentElement.scrollHeight,
    innerH: window.innerHeight,
    scrollW: document.documentElement.scrollWidth,
    innerW: window.innerWidth,
  }));
  log(`no-scroll ${pageName} ${w}x${h}`, m.scrollH <= m.innerH && m.scrollW <= m.innerW,
    `scrollHeight=${m.scrollH} innerHeight=${m.innerH} scrollWidth=${m.scrollW} innerWidth=${m.innerW}`);
  await ctx.close();
  return m;
}

async function measureTouch(pageName, w, h) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h } });
  const page = await ctx.newPage();
  await page.goto(`${BASE}/${pageName}`, { waitUntil: "networkidle" });
  await page.waitForTimeout(200);
  const boxes = await page.evaluate(() => {
    const out = [];
    document.querySelectorAll("button, input, a.btn, label.format-card, .segmented label").forEach((el) => {
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== "hidden") {
        out.push({ tag: el.tagName, label: (el.textContent || el.value || el.getAttribute("aria-label") || "").trim().slice(0, 30), h: Math.round(r.height * 10) / 10, w: Math.round(r.width * 10) / 10 });
      }
    });
    return out;
  });
  const btns = boxes.filter((b) => b.tag === "BUTTON" || b.tag === "A");
  const minH = Math.min(...btns.map((b) => b.h));
  const small = btns.filter((b) => b.h < 44);
  log(`touch ${pageName} ${w}x${h}`, small.length === 0, `min button height=${minH}px, ${btns.length} buttons${small.length ? " FAIL: " + JSON.stringify(small) : ""}`);
  await ctx.close();
  return { minH, boxes };
}

// ---- Ảnh chụp ----
await shot("home.html", 1440, 900, "home-1440.png");
await shot("home.html", 390, 844, "home-390.png");
await shot("board.html", 1440, 900, "board-1440.png");
await shot("board.html", 390, 844, "board-390.png");
await shot("board.html", 1440, 900, "board-1440-light.png", async (p) => {
  await p.locator("[data-theme-toggle]").click();
});
await shot("board.html", 390, 844, "board-390-chat.png", async (p) => {
  await p.locator("[data-open-chat]").click();
});
await shot("waiting.html", 1440, 900, "waiting-1440.png");
await shot("waiting.html", 390, 844, "waiting-390.png");
await shot("end.html", 1440, 900, "end-1440.png");
await shot("end.html", 390, 844, "end-390.png");

// ---- Ảnh trạng thái mới của bàn đấu (?state=) ----
await shot("board.html?state=promotion", 1440, 900, "board-promotion-1440.png");
await shot("board.html?state=promotion", 390, 844, "board-promotion-390.png");
await shot("board.html?state=draw-offer", 1440, 900, "board-draw-offer-1440.png");
await shot("board.html?state=offline", 1440, 900, "board-offline-1440.png");
await shot("board.html?state=abort", 1440, 900, "board-abort-1440.png");
await shot("board.html?state=resign", 1440, 900, "board-resign-1440.png");

// ---- Ảnh focus-visible: nút "Đấu lại" ở end.html ----
{
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  await page.goto(`${BASE}/end.html`, { waitUntil: "networkidle" });
  await page.waitForTimeout(200);
  await page.getByRole("button", { name: "Đấu lại" }).focus();
  await page.waitForTimeout(150);
  const outline = await page.evaluate(() => {
    const el = [...document.querySelectorAll("button")].find((b) => b.textContent.includes("Đấu lại"));
    const cs = getComputedStyle(el);
    return { outline: cs.outlineStyle + " " + cs.outlineWidth + " " + cs.outlineColor, isFocused: document.activeElement === el };
  });
  log("focus-visible Đấu lại", outline.isFocused && outline.outline.startsWith("solid"), JSON.stringify(outline));
  await page.screenshot({ path: path.join(OUT, "focus-board.png") });
  await ctx.close();
}

// ---- Đo cuộn ----
for (const pg of ["home.html", "board.html", "waiting.html", "end.html"]) {
  await measureScroll(pg, 1440, 900);
  await measureScroll(pg, 1366, 768);
  await measureScroll(pg, 390, 844);
}

// ---- Đo 64 ô cờ: vuông đều mọi màn, mọi viewport ----
async function measureSquares(pageName, w, h) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h } });
  const page = await ctx.newPage();
  await page.goto(`${BASE}/${pageName}`, { waitUntil: "networkidle" });
  await page.waitForTimeout(200);
  const m = await page.evaluate(() => {
    const board = document.querySelector(".board");
    if (!board) return null;
    const b = board.getBoundingClientRect();
    const cells = [...document.querySelectorAll(".square")].map((el) => {
      const r = el.getBoundingClientRect();
      return { w: r.width, h: r.height };
    });
    const ws = cells.map((c) => c.w), hs = cells.map((c) => c.h);
    const rowH = {};
    [...document.querySelectorAll(".square")].forEach((el) => {
      rowH[el.dataset.sq[1]] = el.getBoundingClientRect().height;
    });
    const sumRows = Object.values(rowH).reduce((a, x) => a + x, 0);
    const r2 = (x) => Math.round(x * 100) / 100;
    return {
      n: cells.length,
      boardW: r2(b.width), boardH: r2(b.height),
      minW: r2(Math.min(...ws)), maxW: r2(Math.max(...ws)),
      minH: r2(Math.min(...hs)), maxH: r2(Math.max(...hs)),
      rowH: Object.fromEntries(Object.entries(rowH).map(([k, v]) => [k, r2(v)])),
      sumRows: r2(sumRows), contentH: r2(b.height - 2),
    };
  });
  if (!m) { log(`64 o ${pageName} ${w}x${h}`, false, "khong co ban co"); await ctx.close(); return; }
  const ok = m.n === 64 && (m.maxW - m.minW) <= 1 && (m.maxH - m.minH) <= 1
    && Math.abs(m.maxW - m.maxH) <= 1 && Math.abs(m.sumRows - m.contentH) <= 1;
  log(`64 o ${pageName} ${w}x${h}`, ok,
    `n=${m.n} board=${m.boardW}x${m.boardH} w ${m.minW}-${m.maxW} h ${m.minH}-${m.maxH} ` +
    `hang=${JSON.stringify(m.rowH)} tong8hang=${m.sumRows} vs ${m.contentH}`);
  await ctx.close();
}
for (const pg of ["board.html", "waiting.html", "end.html"]) {
  await measureSquares(pg, 1440, 900);
  await measureSquares(pg, 1366, 768);
  await measureSquares(pg, 390, 844);
}

// ---- Đo vùng chạm (desktop + mobile) ----
for (const pg of ["home.html", "board.html", "waiting.html", "end.html"]) {
  await measureTouch(pg, 1440, 900);
  await measureTouch(pg, 390, 844);
}

// ---- Font + quân cờ tải được ----
{
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  await page.goto(`${BASE}/board.html`, { waitUntil: "networkidle" });
  await page.waitForTimeout(300);
  const fonts = await page.evaluate(async () => {
    await document.fonts.ready;
    const el = document.querySelector(".clock-time");
    const cs = getComputedStyle(el);
    const probe = document.createElement("canvas").getContext("2d");
    probe.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
    const widths = [];
    for (let d = 0; d <= 9; d++) widths.push(Math.round(probe.measureText(String(d)).width * 100) / 100);
    return {
      bvp400: document.fonts.check('400 16px "Be Vietnam Pro"', "Chiếu hết"),
      bvp700: document.fonts.check('700 16px "Be Vietnam Pro"', "Ngẫu nhiên"),
      plex: document.fonts.check('700 32px "IBM Plex Mono"', "00:18"),
      plexWeight: cs.fontWeight,
      digitWidths: widths,
      digitsEqual: new Set(widths).size === 1,
    };
  });
  log("font Be Vietnam Pro 400 (vietnamese)", fonts.bvp400, JSON.stringify(fonts));
  log("font Be Vietnam Pro 700", fonts.bvp700, "");
  log("font IBM Plex Mono 700 (đồng hồ)", fonts.plex && fonts.plexWeight === "700", `weight=${fonts.plexWeight}`);
  log("chữ số đồng hồ rộng bằng nhau", fonts.digitsEqual, JSON.stringify(fonts.digitWidths));
  const imgs = await page.evaluate(() =>
    [...document.querySelectorAll("img.piece")].map((i) => ({ ok: i.complete && i.naturalWidth > 0, src: i.getAttribute("src") }))
  );
  const bad = imgs.filter((i) => !i.ok);
  log("quân cburnett tải đủ", bad.length === 0, `${imgs.length} ảnh, lỗi ${bad.length}`);
  await ctx.close();
}

// ---- Tương tác: theme, tab, copy ----
{
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  await page.goto(`${BASE}/board.html`, { waitUntil: "networkidle" });
  await page.getByRole("tab", { name: "Chat" }).click();
  await page.waitForTimeout(150);
  const chatVisible = await page.evaluate(() => !document.getElementById("tab-chat").hidden && document.getElementById("tab-moves").hidden);
  log("tab Chat chuyển được", chatVisible, "");
  await ctx.close();
  const ctx2 = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page2 = await ctx2.newPage();
  await page2.goto(`${BASE}/waiting.html`, { waitUntil: "networkidle" });
  await page2.getByRole("button", { name: "Sao chép link" }).click();
  await page2.waitForTimeout(300);
  const copied = await page2.evaluate(() => document.querySelector("[data-copy] .copy-label").textContent);
  log("nút Sao chép đổi trạng thái", copied === "Đã sao chép", `label="${copied}"`);
  await ctx2.close();
}

await browser.close();
server.close();
const fails = results.filter((r) => !r.ok);
console.log(`\nTổng: ${results.length - fails.length}/${results.length} PASS`);
if (fails.length) process.exitCode = 1;
