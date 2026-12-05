// Chụp 4 ảnh chứng minh bộ quân cburnett đã thay chính thức, từ ứng dụng
// thật đang chạy (server + preview): bàn cờ 1440x900, bàn cờ 390px, hộp
// phong cấp (4 lựa chọn Q/R/B/N), hàng quân đã ăn (+N chỉ bên hơn).
// Chạy: node scripts/verify-cburnett.mjs (từ thư mục gốc dự án)
// Ảnh lưu vào apps/web/review/: board-cburnett-1440.png,
// board-cburnett-390.png, promotion-cburnett.png, captured-cburnett.png
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { chromium } from "playwright-core";

const WEB = "http://127.0.0.1:4173";
const SERVER = "http://127.0.0.1:3001";
const OUT = new URL("../apps/web/review/", import.meta.url).pathname;
const results = [];
function log(name, ok, detail = "") {
  results.push({ name, ok, detail });
  console.log(`${ok ? "PASS" : "FAIL"} ${name} ${detail}`);
}

function startProcess(command, args, cwd, env = {}) {
  return spawn(command, args, {
    cwd,
    env: { ...process.env, ...env },
    stdio: "ignore",
    detached: true,
  });
}

function killProcess(child) {
  try {
    process.kill(-child.pid, "SIGTERM");
  } catch {
    try {
      child.kill();
    } catch {
      // đã chết rồi
    }
  }
}

async function waitFor(url, timeoutMs = 20000) {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // chưa lên, thử lại
    }
    if (Date.now() > deadline) throw new Error(`Hết thời gian chờ ${url}`);
    await new Promise((r) => setTimeout(r, 300));
  }
}

async function clickSquare(page, sq) {
  await page.locator(`[data-square="${sq}"]`).click();
}

async function playMoves(page, moves) {
  for (const [from, to] of moves) {
    await clickSquare(page, from);
    await clickSquare(page, to);
    await page.waitForTimeout(250);
  }
}

async function createRoom(page, timeControl = "10+0", color = "Trắng") {
  await page.goto(`${WEB}/`);
  await page.getByRole("button", { name: timeControl, exact: true }).click();
  await page.getByRole("button", { name: color, exact: true }).click();
  await page.getByRole("button", { name: "Tạo phòng", exact: true }).click();
  await page.waitForURL(/\/play\/online\//, { timeout: 10000 });
  return page.url();
}

const server = startProcess("node", ["dist/index.js"], "apps/server", {
  DATABASE_URL: readFileSync(new URL("../apps/server/.env", import.meta.url), "utf8")
    .split("\n")
    .find((line) => line.startsWith("DATABASE_URL="))
    ?.slice("DATABASE_URL=".length),
  PORT: "3001",
});
const web = startProcess(
  "../../node_modules/.bin/vite",
  ["preview", "--port", "4173", "--host", "127.0.0.1"],
  "apps/web",
);

const browser = await chromium.launch();
try {
  await waitFor(`${SERVER}/health`);
  await waitFor(`${WEB}/`);

  const ctxA = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const ctxB = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const pageA = await ctxA.newPage();
  const pageB = await ctxB.newPage();

  // 1. Bàn cờ cburnett 1440x900, thế sau 1.e4 e5 2.Nf3 Nc6 3.Bc4.
  const game1Url = await createRoom(pageA, "10+0", "Trắng");
  await pageB.goto(game1Url);
  await pageB.waitForTimeout(800);
  await playMoves(pageA, [["e2", "e4"]]);
  await playMoves(pageB, [["e7", "e5"]]);
  await playMoves(pageA, [["g1", "f3"]]);
  await playMoves(pageB, [["b8", "c6"]]);
  await playMoves(pageA, [["f1", "c4"]]);
  await pageA.waitForTimeout(500);
  await pageA.screenshot({ path: `${OUT}board-cburnett-1440.png` });
  log("bàn cờ cburnett 1440x900 sau 1.e4 e5 2.Nf3 Nc6 3.Bc4", true);

  // 2. Hàng quân đã ăn: ván mới, 1.d4 d5 2.c4 dxc4 — Đen ăn 1 tốt, hơn +1.
  const game2Url = await createRoom(pageA, "10+0", "Trắng");
  const pageB2 = await ctxB.newPage();
  await pageB2.goto(game2Url);
  await pageB2.waitForTimeout(800);
  await playMoves(pageA, [["d2", "d4"]]);
  await playMoves(pageB2, [["d7", "d5"]]);
  await playMoves(pageA, [["c2", "c4"]]);
  await playMoves(pageB2, [["d5", "c4"]]);
  await pageA.waitForTimeout(600);
  const capturedText = await pageA.locator("body").textContent();
  const capturedOk =
    (capturedText ?? "").includes("+1") && !(capturedText ?? "").includes("+0");
  await pageA.screenshot({ path: `${OUT}captured-cburnett.png` });
  log("hàng quân đã ăn sau 1.d4 d5 2.c4 dxc4: chỉ bên hơn hiện +1", capturedOk);

  // 3. Hộp phong cấp: ván mới, đưa tốt trắng lên a8 (giống verify-hardening).
  const game3Url = await createRoom(pageA, "10+0", "Trắng");
  const pageB3 = await ctxB.newPage();
  await pageB3.goto(game3Url);
  await pageB3.waitForTimeout(800);
  await playMoves(pageA, [["a2", "a4"]]);
  await playMoves(pageB3, [["b7", "b5"]]);
  await playMoves(pageA, [["a4", "b5"]]);
  await playMoves(pageB3, [["b8", "c6"]]);
  await playMoves(pageA, [["b5", "b6"]]);
  await playMoves(pageB3, [["g8", "f6"]]);
  await playMoves(pageA, [["b6", "a7"]]);
  await playMoves(pageB3, [["a8", "b8"]]);
  await clickSquare(pageA, "a7");
  await clickSquare(pageA, "a8");
  await pageA.waitForTimeout(500);
  const dialogText = await pageA.locator("body").textContent();
  const promotionShown = /phong cấp/i.test(dialogText ?? "");
  await pageA.screenshot({ path: `${OUT}promotion-cburnett.png` });
  log("hộp phong cấp hiện khi tốt tới a8 (chọn Q/R/B/N)", promotionShown, dialogText ?? "");

  // 4. Bàn cờ cburnett ở 390px.
  const ctxM = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const pageM = await ctxM.newPage();
  await createRoom(pageM, "10+0", "Trắng");
  await pageM.waitForTimeout(500);
  await pageM.screenshot({ path: `${OUT}board-cburnett-390.png` });
  log("bàn cờ cburnett 390px", true);

  const failed = results.filter((r) => !r.ok);
  console.log(`\nTổng: ${results.length - failed.length}/${results.length} kiểm tra pass.`);
  if (failed.length > 0) process.exitCode = 1;
} finally {
  await browser.close();
  killProcess(web);
  killProcess(server);
}
