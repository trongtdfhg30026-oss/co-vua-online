// Kiểm chứng Giai đoạn 4 bằng Chromium thật.
// Tự khởi động server (PostgreSQL dev, cổng 3001) và web preview (4173).
// CHỈ CHẠY khi web + server đã build xong (dist mới nhất).
// Chạy: node scripts/verify-phase4.mjs (từ thư mục gốc dự án)
import { spawn } from "node:child_process";
import { readFileSync, mkdirSync } from "node:fs";
import { chromium } from "playwright-core";

const WEB = "http://127.0.0.1:4173";
const SERVER = "http://127.0.0.1:3001";
const OUT = new URL("../apps/web/review/phase4/", import.meta.url).pathname;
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

/** Chờ phân tích xong (hiện độ chính xác) trên trang đang mở. */
async function waitAnalysisDone(page, timeoutMs = 120000) {
  await page.locator(".analysis-accuracy").waitFor({ state: "visible", timeout: timeoutMs });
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

  // (0) Stockfish WASM phục vụ đúng MIME qua cả preview lẫn server game.
  const wasmPreview = await fetch(`${WEB}/engine/stockfish-19-lite-single.wasm`);
  log(
    "preview phục vụ stockfish wasm đúng MIME application/wasm",
    wasmPreview.status === 200 &&
      (wasmPreview.headers.get("content-type") ?? "").includes("application/wasm"),
    `status=${wasmPreview.status} type=${wasmPreview.headers.get("content-type")}`,
  );
  const wasmServer = await fetch(`${SERVER}/engine/stockfish-19-lite-single.wasm`);
  log(
    "server game phục vụ stockfish wasm đúng MIME application/wasm",
    wasmServer.status === 200 &&
      (wasmServer.headers.get("content-type") ?? "").includes("application/wasm"),
    `status=${wasmServer.status} type=${wasmServer.headers.get("content-type")}`,
  );
  const openingsRes = await fetch(`${WEB}/openings.json`);
  log(
    "openings.json phục vụ được qua preview",
    openingsRes.status === 200,
    `status=${openingsRes.status}`,
  );

  const ctxA = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const ctxB = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const pageA = await ctxA.newPage();
  const pageB = await ctxB.newPage();

  // (1) Không có nút phân tích khi ván chưa kết thúc (trang chơi tại chỗ).
  await pageA.goto(`${WEB}/play`);
  const analyzeBefore = await pageA
    .getByRole("button", { name: "Phân tích ván đấu", exact: true })
    .count();
  log("trang chơi tại chỗ chưa bắt đầu thì không có nút phân tích", analyzeBefore === 0, `count=${analyzeBefore}`);

  // (2) Đăng ký 2 tài khoản, ghép trận 10+0, đấu Fool's mate.
  await registerViaUi(pageA, userA, "Người A");
  await registerViaUi(pageB, userB, "Người B");
  await pageA.getByRole("button", { name: "10+0", exact: true }).click();
  await pageB.getByRole("button", { name: "10+0", exact: true }).click();
  await pageA.getByRole("button", { name: "Tìm trận", exact: true }).click();
  await pageB.getByRole("button", { name: "Tìm trận", exact: true }).click();
  await pageA.waitForURL(/\/play\/online\//, { timeout: 15000 });
  await pageB.waitForURL(/\/play\/online\//, { timeout: 15000 });
  gameId = new URL(pageA.url()).pathname.split("/").pop() ?? "";
  log("ghép trận 10+0 vào cùng phòng", gameId.length > 0, `gameId=${gameId}`);

  const turnA = await pageA.locator(".turn-line").textContent();
  const whitePage = (turnA ?? "").includes("Bạn là quân Trắng") ? pageA : pageB;
  const blackPage = whitePage === pageA ? pageB : pageA;
  const winnerPage = blackPage;
  await playMoves(whitePage, [["f2", "f3"]]);
  await playMoves(blackPage, [["e7", "e5"]]);
  await playMoves(whitePage, [["g2", "g4"]]);
  await playMoves(blackPage, [["d8", "h4"]]);
  await pageA.waitForTimeout(600);
  const resultA = await pageA.locator(".result-banner").textContent();
  log(
    "Fool's mate: cả hai thấy Đen thắng, Chiếu hết",
    (resultA ?? "").includes("Đen thắng") && (resultA ?? "").includes("Chiếu hết"),
    resultA ?? "",
  );

  // Thu thập lỗi request/console trên trang phân tích (404/MIME/WASM).
  const failedRequests = [];
  const consoleErrors = [];
  winnerPage.on("response", (res) => {
    if (res.status() >= 400) failedRequests.push(`${res.status()} ${res.url()}`);
  });
  winnerPage.on("console", (msg) => {
    if (msg.type() === "error") consoleErrors.push(msg.text().slice(0, 200));
  });

  // (3) Nút phân tích hiện ở màn kết thúc ván online -> sang /analysis.
  const analyzeBtn = winnerPage.getByRole("button", { name: "Phân tích ván đấu", exact: true });
  log("màn kết thúc ván online có nút Phân tích ván đấu", (await analyzeBtn.count()) === 1);
  await analyzeBtn.click();
  await winnerPage.waitForURL(`${WEB}/analysis`, { timeout: 10000 });
  await winnerPage.locator(".analysis-progress").waitFor({ state: "visible", timeout: 10000 });
  await winnerPage.screenshot({ path: `${OUT}analysis-running-1440-dark.png` });
  const t0 = Date.now();
  await waitAnalysisDone(winnerPage);
  const analysisMs = Date.now() - t0;
  log(
    "Stockfish thật phân tích xong ván Fool's mate (4 nước)",
    true,
    `~${Math.round(analysisMs / 1000)}s từ lúc chụp ảnh đang chạy`,
  );

  // (4) Đủ thành phần: eval bar, biểu đồ, nhãn nước, độ chính xác, bước ngoặt.
  const hasEvalBar = (await winnerPage.locator(".eval-bar").count()) === 1;
  const hasChart = (await winnerPage.locator(".win-chart").count()) === 1;
  const labelCount = await winnerPage.locator(".analysis-label").count();
  const accuracyText = await winnerPage.locator(".analysis-accuracy").textContent();
  const disclaimer = await winnerPage.locator(".analysis-disclaimer").textContent();
  const turningCount = await winnerPage.locator(".turning-item").count();
  log(
    "trang phân tích có eval bar, biểu đồ, nhãn nước, độ chính xác, bước ngoặt, ghi chú ước tính",
    hasEvalBar && hasChart && labelCount === 4 && (accuracyText ?? "").includes("%") &&
      (disclaimer ?? "").includes("ước tính") && turningCount >= 1,
    `evalBar=${hasEvalBar} chart=${hasChart} labels=${labelCount} turning=${turningCount} acc=${accuracyText ?? ""}`,
  );
  const blackAcc = await winnerPage
    .locator(".accuracy-cell", { hasText: "Đen" })
    .locator(".accuracy-value")
    .textContent();
  const whiteAcc = await winnerPage
    .locator(".accuracy-cell", { hasText: "Trắng" })
    .locator(".accuracy-value")
    .textContent();
  log(
    "độ chính xác Đen cao hơn Trắng sau Fool's mate",
    Number.parseFloat(blackAcc ?? "0") > Number.parseFloat(whiteAcc ?? "0"),
    `Trắng=${whiteAcc ?? ""} Đen=${blackAcc ?? ""}`,
  );
  // g4 phải là blunder (nhãn trong danh sách nước).
  const g4Label = await winnerPage
    .locator(".analysis-move-cell", { hasText: "g4" })
    .locator(".analysis-label")
    .textContent();
  log(
    "g4 gắn nhãn Sai lầm nghiêm trọng trong danh sách nước",
    (g4Label ?? "").includes("Sai lầm nghiêm trọng"),
    `label=${g4Label ?? ""}`,
  );
  await winnerPage.screenshot({ path: `${OUT}analysis-1440-dark.png` });

  // (5) Thử lại: bấm g4 rồi đi d4 thay thế, engine chấm nước thử.
  await winnerPage.locator(".analysis-move-cell", { hasText: "g4" }).click();
  await winnerPage.waitForTimeout(300);
  // Huy hiệu "??" hiện trên ô g4 khi đang xem nước g4.
  const g4Badge = await winnerPage.locator('[data-square="g4"] .square-badge').textContent();
  log(
    "khi xem nước g4 thì huy hiệu ?? hiện trên ô g4",
    (g4Badge ?? "") === "??",
    `badge=${g4Badge ?? ""}`,
  );
  await winnerPage.getByRole("button", { name: /Thử lại nước này/ }).click();
  await winnerPage.waitForTimeout(300);
  await clickSquare(winnerPage, "d2");
  await clickSquare(winnerPage, "d4");
  await winnerPage.locator(".retry-message").waitFor({ state: "visible", timeout: 60000 });
  const retryMsg = await winnerPage.locator(".retry-message").textContent();
  log(
    "thử lại d4: engine chấm nước thử và báo tốt hơn / nước tốt nhất",
    (retryMsg ?? "").includes("d4") &&
      ((retryMsg ?? "").includes("tốt hơn") || (retryMsg ?? "").includes("tốt nhất")),
    retryMsg ?? "",
  );
  await winnerPage.screenshot({ path: `${OUT}analysis-retry-1440-dark.png` });
  await winnerPage.getByRole("button", { name: "Quay lại ván gốc", exact: true }).click();
  await winnerPage.waitForTimeout(300);

  // (6) Không có lỗi 404/MIME/console khi nạp engine.
  log(
    "không lỗi 404 hay lỗi console khi nạp Stockfish WASM",
    failedRequests.length === 0 && consoleErrors.length === 0,
    `failed=[${failedRequests.join("; ")}] console=[${consoleErrors.join("; ")}]`,
  );

  // (7) Xem lại từ Lịch sử: /games/:id có nút phân tích, bấm thì xong
  // ngay nhờ cache (cùng ván, cùng trình duyệt).
  await winnerPage.goto(`${WEB}/games/${gameId}`);
  await winnerPage.waitForTimeout(800);
  const reviewAnalyzeBtn = winnerPage.getByRole("button", { name: "Phân tích ván đấu", exact: true });
  log("trang xem lại ván có nút Phân tích ván đấu", (await reviewAnalyzeBtn.count()) === 1);
  const t1 = Date.now();
  await reviewAnalyzeBtn.click();
  await waitAnalysisDone(winnerPage);
  const cachedMs = Date.now() - t1;
  log(
    "phân tích lại cùng ván dùng cache nên xong nhanh",
    cachedMs < 15000,
    `~${Math.round(cachedMs / 1000)}s`,
  );
  await winnerPage.screenshot({ path: `${OUT}review-analysis-1440-dark.png` });
  // Nhảy nước bằng biểu đồ: bấm vào biểu đồ thì ply đổi.
  const plyBefore = await winnerPage.locator(".review-ply").textContent();
  await winnerPage.locator(".win-chart").scrollIntoViewIfNeeded();
  await winnerPage.waitForTimeout(300);
  const chartBox = await winnerPage.locator(".win-chart").boundingBox();
  if (chartBox) {
    await winnerPage.mouse.click(chartBox.x + chartBox.width * 0.1, chartBox.y + chartBox.height / 2);
    await winnerPage.waitForTimeout(400);
  }
  const plyAfter = await winnerPage.locator(".review-ply").textContent();
  log(
    "bấm biểu đồ lợi thế thì nhảy tới nước khác",
    (plyBefore ?? "") !== (plyAfter ?? "") && (plyAfter ?? "").includes("Nước 0/4"),
    `trước=${plyBefore ?? ""} sau=${plyAfter ?? ""}`,
  );
  // Bản sáng 1440.
  await winnerPage.getByRole("button", { name: "Chuyển sang chế độ sáng", exact: true }).click();
  await winnerPage.waitForTimeout(400);
  await winnerPage.screenshot({ path: `${OUT}review-analysis-1440-light.png` });
  // 390px tối.
  await winnerPage.setViewportSize({ width: 390, height: 844 });
  await winnerPage.getByRole("button", { name: "Chuyển sang chế độ tối", exact: true }).click();
  await winnerPage.waitForTimeout(400);
  const overflow390 = await winnerPage.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  log("trang phân tích 390px không tràn ngang", overflow390 <= 0, `tràn ${overflow390}px`);
  await winnerPage.screenshot({ path: `${OUT}review-analysis-390-dark.png` });

  // (8) Nhập PGN: ngữ cảnh mới, PGN Fool's mate -> phân tích xong.
  const ctxP = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const pageP = await ctxP.newPage();
  await pageP.goto(`${WEB}/analysis`);
  await pageP.locator("#pgn-input").fill("1. f3 e5 2. g4 Qh4#");
  await pageP.getByRole("button", { name: "Phân tích PGN", exact: true }).click();
  await waitAnalysisDone(pageP);
  const pgnAcc = await pageP.locator(".analysis-accuracy").textContent();
  log("nhập PGN đúng thì phân tích xong, có độ chính xác", (pgnAcc ?? "").includes("%"), pgnAcc ?? "");
  await pageP.screenshot({ path: `${OUT}pgn-1440-dark.png` });
  // PGN sai báo lỗi rõ.
  await pageP.getByRole("button", { name: "Quay lại xem ván", exact: true }).click();
  await pageP.waitForTimeout(300);
  await pageP.locator("#pgn-input").fill("1. e4 e5 2. Zz9");
  await pageP.getByRole("button", { name: "Phân tích PGN", exact: true }).click();
  const pgnError = await pageP.locator(".pgn-error").textContent();
  log("nhập PGN sai thì báo lỗi rõ", (pgnError ?? "").includes("không hợp lệ"), pgnError ?? "");
  await pageP.setViewportSize({ width: 390, height: 844 });
  await pageP.screenshot({ path: `${OUT}pgn-390-dark.png` });

  await ctxA.close();
  await ctxB.close();
  await ctxP.close();
} finally {
  await browser.close();
  killProcess(server);
  killProcess(web);
}
const failed = results.filter((r) => !r.ok);
console.log(`\nTổng: ${results.length - failed.length}/${results.length} kiểm tra pass.`);
process.exit(failed.length ? 1 : 0);
