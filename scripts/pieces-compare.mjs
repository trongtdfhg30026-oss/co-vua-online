// So sánh 3 bộ quân ứng viên (chessnut, cburnett, rhosgfx) trên CÙNG MỘT
// thế cờ sau 1.e4 e5 2.Nf3 Nc6 3.Bc4, và lưới 12 quân từng bộ.
// Chạy: node scripts/pieces-compare.mjs (từ thư mục gốc dự án)
// Ảnh lưu vào apps/web/review/. Các bộ quân CHƯA dùng chính thức.
import { writeFileSync } from "node:fs";
import { chromium } from "playwright-core";

const BASE = new URL("../apps/web/src/assets/pieces-candidates/", import.meta.url).pathname;
const OUT = new URL("../apps/web/review/", import.meta.url).pathname;
const SETS = ["chessnut", "cburnett", "rhosgfx"];
const LIGHT = "#EADFC6";
const DARK = "#8A6B4A";

// Thế cờ sau 1.e4 e5 2.Nf3 Nc6 3.Bc4, hàng 8 xuống hàng 1.
// "" = ô trống, mã quân dạng "wP", "bN"...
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
const ALL_PIECES = ["wP", "wN", "wB", "wR", "wQ", "wK", "bP", "bN", "bB", "bR", "bQ", "bK"];

function boardHtml(set, size) {
  let cells = "";
  for (let r = 0; r < 8; r += 1) {
    for (let f = 0; f < 8; f += 1) {
      // a1 tối, h1 sáng: ô sáng khi (file + hàng) chẵn.
      const light = (f + (8 - r)) % 2 === 0;
      const code = POSITION[r]?.[f] ?? "";
      cells += `<div style="background:${light ? LIGHT : DARK};width:${size}px;height:${size}px;display:flex;align-items:center;justify-content:center">${code ? `<img src="${BASE}${set}/${code}.svg" style="width:92%;height:92%" alt="${code}">` : ""}</div>`;
    }
  }
  return `<div style="display:grid;grid-template-columns:repeat(8,${size}px);border:3px solid #211D16;border-radius:6px;overflow:hidden">${cells}</div>`;
}

function gridHtml(set, size) {
  let cells = "";
  ALL_PIECES.forEach((code, i) => {
    const light = i % 2 === 0;
    cells += `<div style="background:${light ? LIGHT : DARK};width:${size}px;height:${size}px;display:flex;align-items:center;justify-content:center;flex-direction:column"><img src="${BASE}${set}/${code}.svg" style="width:88%;height:88%" alt="${code}"><span style="font:12px sans-serif">${code}</span></div>`;
  });
  return `<div style="display:grid;grid-template-columns:repeat(6,${size}px);border:3px solid #211D16;border-radius:6px;overflow:hidden">${cells}</div>`;
}

const html = `<!DOCTYPE html><html lang="vi"><head><meta charset="utf-8"><title>So sánh bộ quân</title></head>
<body style="margin:0;padding:24px;background:#F7F3EA;font-family:sans-serif;color:#211D16">
<h1 style="font-size:22px;margin:0 0 4px">So sánh 3 bộ quân ứng viên — thế cờ sau 1.e4 e5 2.Nf3 Nc6 3.Bc4</h1>
<p style="margin:0 0 20px;font-size:14px">Chưa thay chính thức, chờ user chọn. Từ trái qua phải: chessnut (Apache 2.0), cburnett (GPLv2+), rhosgfx (CC0).</p>
<div id="compare" style="display:flex;gap:24px">
${SETS.map((s) => `<div><h2 style="font-size:18px;margin:0 0 8px">${s}</h2>${boardHtml(s, 52)}</div>`).join("")}
</div>
${SETS.map((s) => `<div id="grid-${s}" style="margin-top:32px;width:fit-content"><h2 style="font-size:18px;margin:0 0 8px">Lưới 12 quân — ${s}</h2>${gridHtml(s, 92)}</div>`).join("")}
</body></html>`;

writeFileSync("/tmp/pieces-compare.html", html);
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  await page.goto("file:///tmp/pieces-compare.html");
  await page.waitForTimeout(500);
  await page.locator("#compare").screenshot({ path: `${OUT}pieces-compare-v2.png` });
  for (const s of SETS) {
    await page.locator(`#grid-${s}`).screenshot({ path: `${OUT}pieces-${s}-v2.png` });
  }
  console.log("Đã chụp pieces-compare-v2.png và 3 lưới 12 quân.");
} finally {
  await browser.close();
}
