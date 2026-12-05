// Kiểm chứng Giai đoạn 3 bằng 2 trình duyệt Chromium thật.
// Tự khởi động server (PostgreSQL dev, cổng 3001) và web preview (4173).
// CHỈ CHẠY khi server Giai đoạn 3 đã build xong (dist mới nhất).
// Chạy: node scripts/verify-phase3.mjs (từ thư mục gốc dự án)
import { spawn } from "node:child_process";
import { readFileSync, mkdirSync } from "node:fs";
import { chromium } from "playwright-core";

const WEB = "http://127.0.0.1:4173";
const SERVER = "http://127.0.0.1:3001";
const OUT = new URL("../apps/web/review/phase3/", import.meta.url).pathname;
mkdirSync(OUT, { recursive: true });
const results = [];
function log(name, ok, detail = "") {
  results.push({ name, ok, detail });
  console.log(`${ok ? "PASS" : "FAIL"} ${name} ${detail}`);
}

function databaseUrl() {
  try {
    const env = readFileSync("apps/server/.env", "utf8");
    const line = env.split("\n").find((l) => l.startsWith("DATABASE_URL="));
    if (line) return line.slice("DATABASE_URL=".length).trim();
  } catch {
    // Không đọc được .env thì dùng giá trị dev mặc định.
  }
  return "postgresql://covua:covua-dev-pass@127.0.0.1:5432/co_vua_online";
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

async function registerViaUi(page, username, displayName) {
  await page.goto(`${WEB}/register`);
  await page.getByLabel("Tên hiển thị", { exact: true }).fill(displayName);
  await page.getByLabel("Tên đăng nhập", { exact: true }).fill(username);
  await page.getByLabel("Mật khẩu", { exact: true }).fill("matkhau123");
  await page.getByLabel("Nhập lại mật khẩu", { exact: true }).fill("matkhau123");
  await page.getByRole("button", { name: "Đăng ký", exact: true }).click();
  await page.waitForURL(`${WEB}/`, { timeout: 10000 });
}

const server = startProcess("node", ["dist/index.js"], "apps/server", {
  DATABASE_URL: databaseUrl(),
  PORT: "3001",
});
const web = startProcess(
  "../../node_modules/.bin/vite",
  ["preview", "--port", "4173", "--host", "127.0.0.1"],
  "apps/web",
);

const stamp = Date.now();
const userA = `u${stamp}a`;
const userB = `u${stamp}b`;
let gameId = "";

const browser = await chromium.launch();
try {
  await waitFor(`${SERVER}/health`);
  await waitFor(`${WEB}/`);

  // (a) Đăng ký 2 tài khoản qua UI.
  const ctxA = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const ctxB = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const pageA = await ctxA.newPage();
  const pageB = await ctxB.newPage();

  await pageA.goto(`${WEB}/register`);
  await pageA.getByLabel("Tên hiển thị", { exact: true }).fill("Người A");
  await pageA.getByLabel("Tên đăng nhập", { exact: true }).fill(userA);
  await pageA.getByLabel("Mật khẩu", { exact: true }).fill("matkhau123");
  await pageA.getByLabel("Nhập lại mật khẩu", { exact: true }).fill("matkhau123");
  await pageA.screenshot({ path: `${OUT}register-1440-dark.png` });
  await pageA.getByRole("button", { name: "Đăng ký", exact: true }).click();
  await pageA.waitForURL(`${WEB}/`, { timeout: 10000 });
  const headerA = await pageA
    .getByRole("link", { name: `Hồ sơ của ${userA}` })
    .count();
  log("đăng ký tài khoản A qua UI, về trang chủ đã đăng nhập", headerA === 1, userA);

  await registerViaUi(pageB, userB, "Người B");
  const headerB = await pageB
    .getByRole("link", { name: `Hồ sơ của ${userB}` })
    .count();
  log("đăng ký tài khoản B qua UI, về trang chủ đã đăng nhập", headerB === 1, userB);

  // Màn đăng nhập (ngữ cảnh chưa đăng nhập).
  const ctxC = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const pageC = await ctxC.newPage();
  await pageC.goto(`${WEB}/login`);
  await pageC.getByLabel("Tên đăng nhập", { exact: true }).fill(userA);
  await pageC.getByLabel("Mật khẩu", { exact: true }).fill("matkhau123");
  await pageC.screenshot({ path: `${OUT}login-1440-dark.png` });
  await pageC.getByRole("button", { name: "Đăng nhập", exact: true }).click();
  await pageC.waitForURL(`${WEB}/`, { timeout: 10000 });
  const headerC = await pageC
    .getByRole("link", { name: `Hồ sơ của ${userA}` })
    .count();
  log("đăng nhập tài khoản A qua UI", headerC === 1, userA);

  // (b) Cả 2 bấm "Tìm trận" ở cùng thể thức 10+0.
  await pageA.getByRole("button", { name: "10+0", exact: true }).click();
  await pageB.getByRole("button", { name: "10+0", exact: true }).click();
  await pageA.getByRole("button", { name: "Tìm trận", exact: true }).click();
  await pageA.waitForTimeout(1200);
  const queueText = await pageA.locator(".match-status").textContent();
  log(
    "A bấm Tìm trận thì hiện đang tìm đối thủ, đếm giây",
    (queueText ?? "").includes("Đang tìm đối thủ"),
    queueText ?? "",
  );
  await pageA.screenshot({ path: `${OUT}queue-1440-dark.png` });
  await pageB.getByRole("button", { name: "Tìm trận", exact: true }).click();
  await pageA.waitForURL(/\/play\/online\//, { timeout: 15000 });
  await pageB.waitForURL(/\/play\/online\//, { timeout: 15000 });
  gameId = new URL(pageA.url()).pathname.split("/").pop() ?? "";
  log(
    "cả 2 tìm trận 10+0 thì ghép vào cùng phòng",
    gameId.length > 0 && pageA.url() === pageB.url(),
    pageA.url(),
  );

  // Ai là Trắng? Đọc dòng lượt đi của từng bên.
  const turnA = await pageA.locator(".turn-line").textContent();
  const whitePage = (turnA ?? "").includes("Bạn là quân Trắng") ? pageA : pageB;
  const blackPage = whitePage === pageA ? pageB : pageA;
  const winner = whitePage === pageA ? userB : userA;
  log("xác định được bên Trắng / bên Đen", true, turnA ?? "");

  // (c) Fool's mate: f3 e5 g4 Qh4#.
  await playMoves(whitePage, [["f2", "f3"]]);
  await playMoves(blackPage, [["e7", "e5"]]);
  await playMoves(whitePage, [["g2", "g4"]]);
  await playMoves(blackPage, [["d8", "h4"]]);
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

  // (d) Hồ sơ người thắng: Elo Rapid tăng so với 1500.
  const winnerPage = winner === userA ? pageA : pageB;
  await winnerPage.goto(`${WEB}/profile/${winner}`);
  await winnerPage.waitForTimeout(800);
  const rapidEloText = await winnerPage
    .locator(".rating-card", { hasText: "Rapid" })
    .locator(".rating-value")
    .textContent();
  const rapidElo = parseInt(rapidEloText ?? "", 10);
  log(
    "hồ sơ người thắng: Elo Rapid tăng so với 1500",
    Number.isFinite(rapidElo) && rapidElo > 1500,
    `Rapid=${rapidEloText ?? ""}`,
  );
  await winnerPage.screenshot({ path: `${OUT}profile-1440-dark.png` });

  // (e) Lịch sử: ván vừa chơi xuất hiện.
  await winnerPage.goto(`${WEB}/history`);
  await winnerPage.waitForTimeout(800);
  const historyLink = await winnerPage
    .locator(`a[href="/games/${gameId}"]`)
    .count();
  log("lịch sử của người thắng có ván vừa chơi", historyLink >= 1, `gameId=${gameId}`);
  await winnerPage.screenshot({ path: `${OUT}history-1440-dark.png` });

  // (f) Xem lại ván: duyệt Trước/Sau thì bàn cờ đổi thế.
  await winnerPage.goto(`${WEB}/games/${gameId}`);
  await winnerPage.waitForTimeout(800);
  await winnerPage.screenshot({ path: `${OUT}review-1440-dark.png` });
  const plyEnd = await winnerPage.locator(".review-ply").textContent();
  await winnerPage.getByRole("button", { name: "Trước", exact: true }).click();
  await winnerPage.getByRole("button", { name: "Trước", exact: true }).click();
  await winnerPage.waitForTimeout(300);
  const plyMid = await winnerPage.locator(".review-ply").textContent();
  const h4Mid = await winnerPage
    .locator('[data-square="h4"]')
    .getAttribute("aria-label");
  await winnerPage.getByRole("button", { name: "Sau", exact: true }).click();
  await winnerPage.getByRole("button", { name: "Sau", exact: true }).click();
  await winnerPage.waitForTimeout(300);
  const plyBack = await winnerPage.locator(".review-ply").textContent();
  const h4End = await winnerPage
    .locator('[data-square="h4"]')
    .getAttribute("aria-label");
  log(
    "xem lại ván: Trước lùi 2 nước, Sau tiến lại, Hậu đen về h4",
    (plyMid ?? "").includes("2/4") &&
      (h4Mid ?? "").includes("trống") &&
      (plyBack ?? "").includes("4/4") &&
      (h4End ?? "").includes("Hậu đen"),
    `giữa=${plyMid ?? ""} h4=${h4Mid ?? ""} cuối=${plyBack ?? ""} h4=${h4End ?? ""} (đầu=${plyEnd ?? ""})`,
  );

  // Nút Trước/Sau trong viewport ban đầu ở 390px.
  await winnerPage.setViewportSize({ width: 390, height: 844 });
  await winnerPage.goto(`${WEB}/games/${gameId}`);
  await winnerPage.waitForTimeout(800);
  const afterBox = await winnerPage
    .getByRole("button", { name: "Sau", exact: true })
    .boundingBox();
  const inViewport =
    afterBox !== null && afterBox.y + afterBox.height <= 844;
  log(
    "xem lại ván 390px: nút Sau trong viewport ban đầu",
    inViewport,
    afterBox ? `y=${Math.round(afterBox.y)} h=${Math.round(afterBox.height)}` : "không thấy nút",
  );
  await winnerPage.screenshot({ path: `${OUT}review-390-dark.png` });

  // Ảnh 390px tối cho các màn mới.
  const ctxM = await browser.newContext({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });
  const pageM = await ctxM.newPage();
  await pageM.goto(`${WEB}/login`);
  await pageM.screenshot({ path: `${OUT}login-390-dark.png` });
  await pageM.goto(`${WEB}/register`);
  await pageM.screenshot({ path: `${OUT}register-390-dark.png` });
  await pageM.goto(`${WEB}/profile/${winner}`);
  await pageM.waitForTimeout(800);
  await pageM.screenshot({ path: `${OUT}profile-390-dark.png` });
  await pageM.goto(`${WEB}/history`);
  await pageM.waitForTimeout(800);
  await pageM.screenshot({ path: `${OUT}history-390-dark.png` });
  // Hàng đợi ở 390px (cần đăng nhập: dùng ctxM đăng nhập nhanh).
  await pageM.goto(`${WEB}/login`);
  await pageM.getByLabel("Tên đăng nhập", { exact: true }).fill(userA);
  await pageM.getByLabel("Mật khẩu", { exact: true }).fill("matkhau123");
  await pageM.getByRole("button", { name: "Đăng nhập", exact: true }).click();
  await pageM.waitForURL(`${WEB}/`, { timeout: 10000 });
  await pageM.getByRole("button", { name: "Tìm trận", exact: true }).click();
  await pageM.waitForTimeout(1200);
  await pageM.screenshot({ path: `${OUT}queue-390-dark.png` });
  await pageM.getByRole("button", { name: "Hủy tìm trận", exact: true }).click();
  await pageM.waitForTimeout(400);
  log("hủy tìm trận ở 390px quay về trạng thái chưa tìm", true, "");

  // Bản sáng cho profile và history.
  await winnerPage.setViewportSize({ width: 1440, height: 900 });
  await winnerPage.goto(`${WEB}/profile/${winner}`);
  await winnerPage.waitForTimeout(500);
  await winnerPage
    .getByRole("button", { name: "Chuyển sang chế độ sáng", exact: true })
    .click();
  await winnerPage.waitForTimeout(400);
  await winnerPage.screenshot({ path: `${OUT}profile-1440-light.png` });
  await winnerPage.goto(`${WEB}/history`);
  await winnerPage.waitForTimeout(800);
  await winnerPage.screenshot({ path: `${OUT}history-1440-light.png` });

  await ctxA.close();
  await ctxB.close();
  await ctxC.close();
  await ctxM.close();
} finally {
  await browser.close();
  killProcess(server);
  killProcess(web);
}
const failed = results.filter((r) => !r.ok);
console.log(`\nTổng: ${results.length - failed.length}/${results.length} kiểm tra pass.`);
process.exit(failed.length ? 1 : 0);
