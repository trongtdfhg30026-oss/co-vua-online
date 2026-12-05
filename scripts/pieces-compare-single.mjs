// Gửi lại 3 ảnh riêng: mỗi ảnh một bàn cờ cỡ thật (ô 80px, bàn 640px)
// của một bộ quân, cùng thế sau 1.e4 e5 2.Nf3 Nc6 3.Bc4, có ghi tên bộ;
// kèm một ảnh ở viewport 390px (3 bàn xếp dọc, mỗi bàn ~350px).
// Chạy: node scripts/pieces-compare-single.mjs (từ thư mục gốc dự án)
// Ảnh lưu vào apps/web/review/. Các bộ quân CHƯA dùng chính thức.
import { writeFileSync } from "node:fs";
import { chromium } from "playwright-core";

const BASE = new URL("../apps/web/src/assets/pieces-candidates/", import.meta.url).pathname;
const OUT = new URL("../apps/web/review/", import.meta.url).pathname;
const SETS = ["chessnut", "cburnett", "rhosgfx"];
const LICENSE = {
  chessnut: "Apache 2.0 — Alexis Luengas",
  cburnett: "GPLv2+ — Colin M.L. Burnett",
  rhosgfx: "CC0 1.0 — RhosGFX",
};
const LIGHT = "#EADFC6";
const DARK = "#8A6B4A";

// Thế cờ sau 1.e4 e5 2.Nf3 Nc6 3.Bc4, hàng 8 xuống hàng 1.
const POSITION = [
  ["bR", "", "bB", "bQ", "bK", "bB", "bN", "bR"],
  ["bP", "bP", "bP", "bP", "", "bP", "bP", "bP"],
  ["", "", "bN", "", "", "", "", ""],
  ["", "", "", "", "bP", "", "", ""],
  ["", "", "wB", "", "wP", "", "", ""],
  ["", "", "", "", "", "wN", "", ""],
  ["wP", "wP", "wP", "wP", "", "wP", "wP", "wP"],
  ["wR", "wN", "wB", "wQ", "wK", "", "", "wR"],
];

function boardHtml(set, size) {
  let cells = "";
  for (let r = 0; r < 8; r += 1) {
    for (let f = 0; f < 8; f += 1) {
      const light = (f + (8 - r)) % 2 === 0;
      const code = POSITION[r]?.[f] ?? "";
      cells += `<div style="background:${light ? LIGHT : DARK};width:${size}px;height:${size}px;display:flex;align-items:center;justify-content:center">${code ? `<img src="${BASE}${set}/${code}.svg" style="width:92%;height:92%" alt="${code}">` : ""}</div>`;
    }
  }
  return `<div style="display:grid;grid-template-columns:repeat(8,${size}px);border:3px solid #211D16;border-radius:6px;overflow:hidden">${cells}</div>`;
}

function pageHtml(inner) {
  return `<!DOCTYPE html><html lang="vi"><head><meta charset="utf-8"><title>Bộ quân</title></head>
<body style="margin:0;padding:20px;background:#F7F3EA;font-family:sans-serif;color:#211D16">${inner}</body></html>`;
}

const browser = await chromium.launch();
try {
  // 3 ảnh riêng, bàn cỡ thật 640px.
  for (const set of SETS) {
    const html = pageHtml(
      `<div style="width:fit-content"><h1 style="font-size:26px;margin:0 0 4px">${set}</h1>`
      + `<p style="margin:0 0 12px;font-size:15px">${LICENSE[set]} — thế sau 1.e4 e5 2.Nf3 Nc6 3.Bc4</p>`
      + `${boardHtml(set, 80)}</div>`,
    );
    writeFileSync("/tmp/pieces-single.html", html);
    const page = await browser.newPage({ viewport: { width: 760, height: 820 } });
    await page.goto("file:///tmp/pieces-single.html");
    await page.waitForTimeout(400);
    await page.locator("body > div").screenshot({ path: `${OUT}pieces-board-${set}.png` });
    await page.close();
  }
  // 1 ảnh ở 390px: 3 bàn xếp dọc, mỗi bàn ~350px.
  const mobile = pageHtml(
    `<div style="width:fit-content">${SETS.map((set) => `<h1 style="font-size:20px;margin:16px 0 4px">${set} — ${LICENSE[set]}</h1><p style="margin:0 0 8px;font-size:13px">Thế sau 1.e4 e5 2.Nf3 Nc6 3.Bc4</p>${boardHtml(set, 44)}`).join("")}</div>`,
  );
  writeFileSync("/tmp/pieces-mobile.html", mobile);
  const mpage = await browser.newPage({ viewport: { width: 390, height: 1400 } });
  await mpage.goto("file:///tmp/pieces-mobile.html");
  await mpage.waitForTimeout(400);
  await mpage.locator("body > div").screenshot({ path: `${OUT}pieces-board-390px.png` });
  await mpage.close();
  console.log("Đã chụp 3 bàn cỡ thật + 1 ảnh 390px.");
} finally {
  await browser.close();
}
