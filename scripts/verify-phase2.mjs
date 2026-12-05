// Kiểm chứng Giai đoạn 2 bằng 2 trình duyệt Chromium thật.
// Tự khởi động server (PostgreSQL dev, cổng 3001) và web preview (4173).
// Chạy: node scripts/verify-phase2.mjs (từ thư mục gốc dự án)
import { spawn } from "node:child_process";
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
  const child = spawn(command, args, {
    cwd,
    env: { ...process.env, ...env },
    stdio: "ignore",
    detached: true,
  });
  return child;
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

async function measure(page) {
  return page.evaluate(() => ({
    scrollH: document.documentElement.scrollHeight,
    innerH: window.innerHeight,
    scrollW: document.documentElement.scrollWidth,
    innerW: window.innerWidth,
  }));
}

const server = startProcess("node", ["dist/index.js"], "apps/server", {
  DATABASE_URL: "postgresql://covua:covua-dev-pass@127.0.0.1:5432/co_vua_online",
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

  // 1. Desktop 1440x900: tạo phòng, vào bằng link, đấu Fool's mate.
  const ctxA = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const ctxB = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const pageA = await ctxA.newPage();
  const pageB = await ctxB.newPage();
  await pageA.goto(`${WEB}/`);
  await pageA.getByRole("button", { name: "10+0", exact: true }).click();
  await pageA.getByRole("button", { name: "Trắng", exact: true }).click();
  await pageA.getByRole("button", { name: "Tạo phòng", exact: true }).click();
  await pageA.waitForURL(/\/play\/online\//, { timeout: 10000 });
  const gameUrl = pageA.url();
  log("tạo phòng online và vào ván", /\/play\/online\//.test(gameUrl), gameUrl);
  await pageA.waitForTimeout(500);
  await pageB.goto(gameUrl);
  await pageB.waitForTimeout(800);
  const turnText = await pageB.locator(".turn-line").textContent();
  log("người thứ hai vào bằng link, tới lượt Trắng", (turnText ?? "").includes("Lượt đi: Trắng"), turnText ?? "");
  let m = await measure(pageA);
  log("1440x900 online không cuộn dọc", m.scrollH <= m.innerH, `scrollH=${m.scrollH} innerH=${m.innerH}`);
  await playMoves(pageA, [["f2", "f3"]]);
  await playMoves(pageB, [["e7", "e5"]]);
  await pageA.screenshot({ path: `${OUT}online-1440-v2.png` });
  await playMoves(pageA, [["g2", "g4"]]);
  // Chiếu hết: Đen Qh4# (Fool's mate hoàn chỉnh: f3 e5 g4 Qh4#).
  await playMoves(pageB, [["d8", "h4"]]);
  await pageA.waitForTimeout(600);
  const resultA = await pageA.locator(".result-banner").textContent();
  const resultB = await pageB.locator(".result-banner").textContent();
  log(
    "Fool's mate: cả hai bên thấy Đen thắng, Chiếu hết",
    (resultA ?? "").includes("Đen thắng") &&
      (resultA ?? "").includes("Chiếu hết") &&
      (resultB ?? "").includes("Đen thắng"),
    `A=${resultA ?? ""} B=${resultB ?? ""}`,
  );
  await pageA.screenshot({ path: `${OUT}online-checkmate-v2.png` });

  // 2. Ván mới: premove + chat + tải lại trang.
  await pageA.goto(`${WEB}/`);
  await pageA.getByRole("button", { name: "10+0", exact: true }).click();
  await pageA.getByRole("button", { name: "Trắng", exact: true }).click();
  await pageA.getByRole("button", { name: "Tạo phòng", exact: true }).click();
  await pageA.waitForURL(/\/play\/online\//, { timeout: 10000 });
  const game2Url = pageA.url();
  await pageB.goto(game2Url);
  await pageB.waitForTimeout(800);
  // Chat nằm trong tab Chat của cột phải: mở tab trước rồi mới nhập.
  await pageA.getByRole("tab", { name: "Chat", exact: true }).click();
  await pageA.getByLabel("Tin nhắn chat").fill("Chào bạn, chúc vui vẻ");
  await pageA.getByRole("button", { name: "Gửi", exact: true }).click();
  await pageB.waitForTimeout(800);
  const chatText = await pageB.locator(".chat-panel .chat-list").textContent();
  log("chat trong ván tới được đối thủ", (chatText ?? "").includes("Chào bạn, chúc vui vẻ"), chatText ?? "");
  // Premove: sau e4 e5 đang tới lượt Trắng, Đen đặt trước Nc6; Trắng đi
  // Nf3 thì premove tự chạy.
  await playMoves(pageA, [["e2", "e4"]]);
  await playMoves(pageB, [["e7", "e5"]]);
  await pageB.waitForTimeout(400);
  await clickSquare(pageB, "b8");
  await clickSquare(pageB, "c6");
  await pageB.waitForTimeout(300);
  const premoveText = await pageB.locator(".turn-line").textContent();
  log("premove Đen b8-c6 được đặt khi chưa tới lượt", (premoveText ?? "").includes("Premove đang chờ: b8-c6"), premoveText ?? "");
  await playMoves(pageA, [["g1", "f3"]]);
  await pageB.waitForTimeout(600);
  const movesAfterPremove = await pageB.locator(".move-san").allTextContents();
  log("premove tự chạy thành Nc6 khi tới lượt Đen", movesAfterPremove.join(" ").includes("Nc6"), movesAfterPremove.join(" "));
  await playMoves(pageA, [["f1", "c4"]]);

  // 3. Tải lại trang (mất mạng/giả lập đóng tab): vào lại đúng ván.
  await pageB.reload();
  await pageB.waitForTimeout(1000);
  const afterReload = await pageB.locator(".move-san").allTextContents();
  log("tải lại trang vẫn đúng ván, còn nước e4 e5 Nf3 Nc6 Bc4", afterReload.join(" ").includes("Bc4"), afterReload.join(" "));
  await pageB.screenshot({ path: `${OUT}online-reconnect-v2.png` });

  // 4. Mobile 390px: vào link bằng điện thoại, đi được nước bằng tap.
  const ctxM = await browser.newContext({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });
  const pageM = await ctxM.newPage();
  // Mobile tự tạo phòng mới (làm Trắng), desktop vào làm Đen.
  await pageM.goto(`${WEB}/`);
  await pageM.getByRole("button", { name: "10+0", exact: true }).click();
  await pageM.getByRole("button", { name: "Trắng", exact: true }).click();
  await pageM.getByRole("button", { name: "Tạo phòng", exact: true }).click();
  await pageM.waitForURL(/\/play\/online\//, { timeout: 10000 });
  const gameMUrl = pageM.url();
  await pageB.goto(gameMUrl);
  await pageB.waitForTimeout(800);
  await pageM.locator('[data-square="e2"]').scrollIntoViewIfNeeded();
  await pageM.locator('[data-square="e2"]').tap();
  await pageM.waitForTimeout(200);
  await pageM.locator('[data-square="e4"]').tap();
  await pageM.waitForTimeout(600);
  const movesM = await pageM.locator(".move-san").allTextContents();
  log("mobile 390 tap e2-e4 đi được nước", movesM.join(" ").includes("e4"), movesM.join(" "));
  const mm = await measure(pageM);
  log("mobile 390 không tràn ngang", mm.scrollW <= mm.innerW, `scrollW=${mm.scrollW} innerW=${mm.innerW}`);
  await pageM.screenshot({ path: `${OUT}online-390-v2.png` });

  await ctxA.close();
  await ctxB.close();
  await ctxM.close();
} finally {
  await browser.close();
  killProcess(server);
  killProcess(web);
}
const failed = results.filter((r) => !r.ok);
console.log(`\nTổng: ${results.length - failed.length}/${results.length} kiểm tra Playwright pass.`);
process.exit(failed.length ? 1 : 0);
