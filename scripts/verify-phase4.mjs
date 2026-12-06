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

  // (3b) Thanh kỳ thủ ván online hiện tên thật + Elo (lấy từ API xem
  // lại ván khi bấm nút phân tích): 2 tài khoản mới đều 1500.
  const playerNames = await winnerPage.$$eval(".analysis-player-name", (els) =>
    els.map((el) => el.textContent ?? ""),
  );
  const playerRatings = await winnerPage.$$eval(".analysis-player-rating", (els) =>
    els.map((el) => el.textContent ?? ""),
  );
  log(
    "thanh kỳ thủ ván online hiện tên thật + Elo 1500 của 2 tài khoản",
    playerNames.some((n) => n.includes("Người A")) &&
      playerNames.some((n) => n.includes("Người B")) &&
      playerRatings.length === 2 &&
      playerRatings.every((r) => r === "1500"),
    `tên=[${playerNames.join(" | ")}] elo=[${playerRatings.join(", ")}]`,
  );

  // (4) Đủ thành phần: eval bar, biểu đồ, nhãn nước, độ chính xác, bước ngoặt.
  // Tab Tổng quan là mặc định sau khi phân tích xong.
  const hasEvalBar = (await winnerPage.locator(".eval-bar").count()) === 1;
  const hasChart = (await winnerPage.locator(".win-chart").count()) === 1;
  const tabCount = await winnerPage.getByRole("tab").count();
  const overviewSelected = await winnerPage
    .getByRole("tab", { name: "Tổng quan", exact: true })
    .getAttribute("aria-selected");
  log(
    "có 2 tab Tổng quan / Nước đi, tab Tổng quan mặc định sau khi phân tích xong",
    tabCount === 2 && overviewSelected === "true",
    `tabs=${tabCount} overviewSelected=${overviewSelected}`,
  );
  // Biểu đồ nằm trong panel phải (dưới hộp nhận xét), không ở dưới trang.
  const chartInPanel = await winnerPage.locator(".analysis-side .win-chart").count();
  log(
    "biểu đồ lợi thế nằm trong panel phải",
    chartInPanel === 1,
    `count=${chartInPanel}`,
  );
  // Bảng thống kê 3 cột đủ 10 hàng, số liệu đúng cho Fool's mate thật
  // (đo từ engine depth 16: f3 Lý thuyết, e5 Tốt nhất, g4 Blunder,
  // Qh4# Tốt nhất).
  const statRows = await winnerPage.$$eval(".stat-row", (rows) =>
    rows.map((r) => {
      // Tên loại nước là text node sau SVG huy hiệu, không phải ký hiệu
      // trong SVG (ký hiệu "K"/"T" là chữ cái nên không tách bằng regex).
      const labelEl = r.querySelector(".stat-label");
      const name = [...(labelEl?.childNodes ?? [])]
        .filter((n) => n.nodeType === 3)
        .map((n) => n.textContent ?? "")
        .join("")
        .trim();
      return {
        label: name,
        counts: [...r.querySelectorAll(".stat-count")].map((c) => c.textContent ?? ""),
      };
    }),
  );
  const statMap = new Map(statRows.map((r) => [r.label, r.counts]));
  const expectedStats = new Map([
    ["Thiên tài", ["0", "0"]],
    ["Tuyệt vời", ["0", "0"]],
    ["Lý thuyết", ["1", "0"]],
    ["Tốt nhất", ["0", "2"]],
    ["Xuất sắc", ["0", "0"]],
    ["Tốt", ["0", "0"]],
    ["Thiếu chính xác", ["0", "0"]],
    ["Sai lầm", ["0", "0"]],
    ["Bỏ lỡ", ["0", "0"]],
    ["Sai lầm nghiêm trọng", ["1", "0"]],
  ]);
  let statsOk = statRows.length === 10;
  for (const [label, counts] of expectedStats) {
    const got = statMap.get(label);
    if (!got || got[0] !== counts[0] || got[1] !== counts[1]) statsOk = false;
  }
  log(
    "bảng thống kê đủ 10 hàng, số liệu đúng cho Fool's mate",
    statsOk,
    JSON.stringify(statRows),
  );
  // Không cuộn dọc trang ở 1440x900 và 1366x768, cả 2 tab.
  let noScrollOk = true;
  let noScrollDetail = "";
  for (const [w, h] of [[1440, 900], [1366, 768]]) {
    await winnerPage.setViewportSize({ width: w, height: h });
    await winnerPage.waitForTimeout(400);
    for (const tabName of ["Tổng quan", "Nước đi"]) {
      await winnerPage.getByRole("tab", { name: tabName, exact: true }).click();
      await winnerPage.waitForTimeout(300);
      const m = await winnerPage.evaluate(() => ({
        scrollH: document.documentElement.scrollHeight,
        innerH: window.innerHeight,
      }));
      if (m.scrollH > m.innerH) noScrollOk = false;
      noScrollDetail += ` ${w}x${h}/${tabName}:${m.scrollH}/${m.innerH}`;
    }
  }
  await winnerPage.setViewportSize({ width: 1440, height: 900 });
  await winnerPage.waitForTimeout(400);
  log(
    "không cuộn dọc trang ở 1440x900 và 1366x768, cả 2 tab",
    noScrollOk,
    noScrollDetail,
  );
  await winnerPage.getByRole("tab", { name: "Tổng quan", exact: true }).click();
  await winnerPage.waitForTimeout(300);
  await winnerPage.screenshot({ path: `${OUT}analysis-overview-1440-dark.png` });
  const accuracyText = await winnerPage.locator(".analysis-accuracy").textContent();
  const disclaimer = await winnerPage.locator(".analysis-disclaimer").textContent();
  const turningCount = await winnerPage.locator(".turning-item").count();
  // Ô accuracy theo thứ tự DOM: ô đầu = Trắng, ô sau = Đen (không lọc
  // theo tên vì thanh kỳ thủ giờ hiện tên thật, không còn chữ Trắng/Đen).
  const whiteAcc = await winnerPage
    .locator(".accuracy-cell")
    .nth(0)
    .locator(".accuracy-value")
    .textContent();
  const blackAcc = await winnerPage
    .locator(".accuracy-cell")
    .nth(1)
    .locator(".accuracy-value")
    .textContent();
  log(
    "độ chính xác Đen cao hơn Trắng sau Fool's mate",
    Number.parseFloat(blackAcc ?? "0") > Number.parseFloat(whiteAcc ?? "0"),
    `Trắng=${whiteAcc ?? ""} Đen=${blackAcc ?? ""}`,
  );
  // Chuyển sang tab Nước đi để đếm huy hiệu trong danh sách nước (từ
  // vòng 3, danh sách chỉ có huy hiệu icon, không còn chữ tên nhãn;
  // tên đầy đủ chỉ còn trong hộp nhận xét và bảng thống kê).
  await winnerPage.getByRole("tab", { name: "Nước đi", exact: true }).click();
  await winnerPage.waitForTimeout(300);
  const badgeCount = await winnerPage.locator(".analysis-move-cell .label-badge").count();
  log(
    "trang phân tích có eval bar, biểu đồ, huy hiệu nước, độ chính xác, bước ngoặt, ghi chú ước tính",
    hasEvalBar && hasChart && badgeCount === 4 && (accuracyText ?? "").includes("%") &&
      (disclaimer ?? "").includes("ước tính") && turningCount >= 1,
    `evalBar=${hasEvalBar} chart=${hasChart} badges=${badgeCount} turning=${turningCount} acc=${accuracyText ?? ""}`,
  );
  // g4 phải là blunder, Qh4# phải là Tốt nhất (chiếu hết + nước tốt
  // nhất thì luôn là Tốt nhất, không gán Lý thuyết). Nhãn đọc qua
  // aria-label của huy hiệu trong ô nước; tên đầy đủ tiếng Việt đọc
  // qua hộp nhận xét khi chọn nước đó.
  const g4BadgeLabel = await winnerPage
    .locator(".analysis-move-cell", { hasText: "g4" })
    .locator(".label-badge")
    .getAttribute("aria-label");
  await winnerPage.locator(".analysis-move-cell", { hasText: "g4" }).click();
  await winnerPage.waitForTimeout(300);
  const g4CoachTitle = await winnerPage.locator(".coach-title").textContent();
  log(
    "g4 gắn huy hiệu blunder, hộp nhận xét ghi đủ tên Sai lầm nghiêm trọng",
    g4BadgeLabel === "blunder" && (g4CoachTitle ?? "").includes("Sai lầm nghiêm trọng"),
    `badge=${g4BadgeLabel ?? ""} coach=${g4CoachTitle ?? ""}`,
  );
  // (4c) Mũi tên xanh lá: CÓ khi đứng ở nước sai (g4, blunder — nước
  // tốt nhất Nc3), KHÔNG có khi đứng ở nước tốt nhất (Qh4#).
  const arrowAtG4 = await winnerPage.evaluate(() => {
    const line = document.querySelector('svg.board-arrow-layer line[marker-end*="best"]');
    return line ? line.getAttribute("stroke") : null;
  });
  log(
    "đứng ở nước sai g4 thì có mũi tên xanh lá #81b64c opacity 0.75",
    arrowAtG4 === "rgba(129, 182, 76, 0.75)",
    `stroke=${arrowAtG4 ?? "không có mũi tên"}`,
  );
  const mateBadgeLabel = await winnerPage
    .locator(".analysis-move-cell", { hasText: "Qh4#" })
    .locator(".label-badge")
    .getAttribute("aria-label");
  await winnerPage.locator(".analysis-move-cell", { hasText: "Qh4#" }).click();
  await winnerPage.waitForTimeout(300);
  const mateCoachTitle = await winnerPage.locator(".coach-title").textContent();
  log(
    "Qh4# gắn huy hiệu best, hộp nhận xét ghi đủ tên Tốt nhất (không còn Lý thuyết)",
    mateBadgeLabel === "best" && (mateCoachTitle ?? "").includes("Tốt nhất"),
    `badge=${mateBadgeLabel ?? ""} coach=${mateCoachTitle ?? ""}`,
  );
  const arrowAtMate = await winnerPage.evaluate(() => {
    const line = document.querySelector('svg.board-arrow-layer line[marker-end*="best"]');
    return line ? line.getAttribute("stroke") : null;
  });
  log(
    "đứng ở nước tốt nhất Qh4# thì KHÔNG có mũi tên nước tốt nhất",
    arrowAtMate === null,
    `stroke=${arrowAtMate ?? "không có mũi tên"}`,
  );
  await winnerPage.screenshot({ path: `${OUT}analysis-moves-1440-dark.png` });

  // (4b) Redesign chess.com: chip eval trong hộp coach, nút Giải thích /
  // Tiếp theo, danh sách nước có icon quân, mục Kỹ năng tính từ thế cờ thật.
  const coachChip = await winnerPage.locator(".coach-eval-chip").textContent();
  const explainBtn = winnerPage.getByRole("button", { name: "Giải thích", exact: true });
  const nextBtn = winnerPage.getByRole("button", { name: "Tiếp theo", exact: true });
  log(
    "hộp coach có chip điểm và 2 nút Giải thích / Tiếp theo",
    (await winnerPage.locator(".coach-eval-chip").count()) === 1 &&
      (coachChip ?? "").length > 0 &&
      (await explainBtn.count()) === 1 &&
      (await nextBtn.count()) === 1,
    `chip=${coachChip ?? ""}`,
  );
  // Đang ở cuối ván (ply 4): Giải thích nhảy về nước đáng giải thích
  // gần nhất (g4, ply 3), Tiếp theo quay lại cuối ván.
  await explainBtn.click();
  await winnerPage.waitForTimeout(300);
  const plyAfterExplain = await winnerPage.locator(".review-ply").textContent();
  await nextBtn.click();
  await winnerPage.waitForTimeout(300);
  const plyAfterNext = await winnerPage.locator(".review-ply").textContent();
  log(
    "nút Giải thích nhảy tới nước đáng giải thích (g4), Tiếp theo sang nước sau",
    (plyAfterExplain ?? "").includes("Nước 3/4") &&
      (plyAfterNext ?? "").includes("Nước 4/4"),
    `sau Giải thích=${plyAfterExplain ?? ""} sau Tiếp theo=${plyAfterNext ?? ""}`,
  );
  const moveIcons = await winnerPage.locator(".analysis-move-cell .move-piece-icon").count();
  log(
    "danh sách nước phân tích có icon quân ở cả 4 nước",
    moveIcons === 4,
    `icons=${moveIcons}`,
  );
  // Mục Kỹ năng nằm trong tab Tổng quan (không render khi đang ở tab
  // Nước đi) nên phải chuyển tab trước khi đếm.
  await winnerPage.getByRole("tab", { name: "Tổng quan", exact: true }).click();
  await winnerPage.waitForTimeout(300);
  // Mục Kỹ năng: 3 hàng, đếm từ thế cờ thật ở nước 4 (Fool's mate:
  // chưa ai phát triển quân hay nhập thành; Đen chiếm e5 nên trung tâm 1/4).
  const skillRows = await winnerPage.$$eval(".skill-row", (rows) =>
    rows.map((r) => [...r.querySelectorAll(".skill-value")].map((c) => c.textContent ?? "")),
  );
  log(
    "mục Kỹ năng có 3 hàng, số liệu đúng với thế cờ ở nước 4",
    skillRows.length === 3 &&
      JSON.stringify(skillRows[0]) === JSON.stringify(["0/4", "0/4"]) &&
      JSON.stringify(skillRows[1]) === JSON.stringify(["Chưa nhập thành", "Chưa nhập thành"]) &&
      JSON.stringify(skillRows[2]) === JSON.stringify(["0/4", "1/4"]),
    JSON.stringify(skillRows),
  );
  // Trở lại tab Nước đi cho mục (5) Thử lại phía dưới.
  await winnerPage.getByRole("tab", { name: "Nước đi", exact: true }).click();
  await winnerPage.waitForTimeout(300);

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
  // (5a) Hồi quy: ở chế độ Thử lại, tab Nước đi không bị co (từng còn
  // 24px ở 1440x900 và 0px ở 1366x768 khi hộp Thử lại nở ra sau nước
  // thử). Kiểm tra ở cả 2 viewport: tab panel cao >= 100px, cả 2 hàng
  // nước đều hiện đủ sau khi cuộn trong, trang không cuộn.
  await winnerPage.getByRole("tab", { name: "Nước đi", exact: true }).click();
  await winnerPage.waitForTimeout(300);
  let retryPanelOk = true;
  let retryPanelDetail = "";
  for (const [w, h] of [[1440, 900], [1366, 768]]) {
    await winnerPage.setViewportSize({ width: w, height: h });
    await winnerPage.waitForTimeout(400);
    const m = await winnerPage.evaluate(() => {
      const panel = document.querySelector(".analysis-tab-panel");
      if (!panel) return null;
      const pr = panel.getBoundingClientRect();
      const rows = [...document.querySelectorAll(".analysis-move-list tr")].map((tr) => {
        tr.scrollIntoView({ block: "nearest" });
        const r = tr.getBoundingClientRect();
        return r.top >= pr.top - 1 && r.bottom <= pr.bottom + 1;
      });
      return {
        panelH: Math.round(pr.height),
        rows,
        pageScroll: document.documentElement.scrollHeight - window.innerHeight,
      };
    });
    const ok =
      m !== null &&
      m.panelH >= 100 &&
      m.rows.length === 2 &&
      m.rows.every(Boolean) &&
      m.pageScroll === 0;
    if (!ok) retryPanelOk = false;
    retryPanelDetail += ` ${w}x${h}:panel=${m?.panelH ?? "?"} rows=${JSON.stringify(m?.rows ?? [])} pageScroll=${m?.pageScroll ?? "?"}`;
  }
  await winnerPage.setViewportSize({ width: 1440, height: 900 });
  await winnerPage.waitForTimeout(400);
  log(
    "chế độ Thử lại: tab Nước đi cao >= 100px, cả 2 hàng nước hiện đủ sau khi cuộn, trang không cuộn",
    retryPanelOk,
    retryPanelDetail,
  );
  // Ảnh Thử lại bản sáng 1440 + tối 390 (bản tối 1440 đã chụp ở trên).
  await winnerPage.getByRole("button", { name: "Chuyển sang chế độ sáng", exact: true }).click();
  await winnerPage.waitForTimeout(400);
  await winnerPage.screenshot({ path: `${OUT}analysis-retry-1440-light.png` });
  await winnerPage.setViewportSize({ width: 390, height: 844 });
  await winnerPage.getByRole("button", { name: "Chuyển sang chế độ tối", exact: true }).click();
  await winnerPage.waitForTimeout(400);
  await winnerPage.screenshot({ path: `${OUT}analysis-retry-390-dark.png` });
  await winnerPage.setViewportSize({ width: 1440, height: 900 });
  await winnerPage.waitForTimeout(400);
  await winnerPage.getByRole("button", { name: "Quay lại ván gốc", exact: true }).click();
  await winnerPage.waitForTimeout(300);

  // (5b) Huy hiệu trên ô đích h4 khi xem Qh4#: nằm ở góc trên-phải của
  // ô, z-index trên lớp mũi tên (4 > 3). Nhãn Tốt nhất dùng sao xanh
  // lá #81b64c vẽ bằng path trong LabelBadge (không còn BestMoveStar
  // riêng, không còn huy hiệu vàng "✓"). Từ vòng 3, đứng ở Qh4# thì
  // không còn mũi tên nước tốt nhất (đã assert ở (4c)) nên huy hiệu
  // không còn chồng lên mũi tên nữa.
  await winnerPage.locator(".analysis-move-cell", { hasText: "Qh4#" }).click();
  await winnerPage.waitForTimeout(400);
  const badgeBox = await winnerPage.evaluate(() => {
    const sq = document.querySelector('[data-square="h4"]');
    const b = sq?.querySelector(".square-badge");
    if (!sq || !b) return null;
    const s = sq.getBoundingClientRect();
    const bb = b.getBoundingClientRect();
    const cs = getComputedStyle(b);
    return {
      hasStar: b.querySelector("svg") !== null,
      visible: bb.width > 0 && bb.height > 0,
      zIndex: cs.zIndex,
      topRight:
        bb.x >= s.x + s.width / 2 &&
        bb.y <= s.y + s.height / 2 &&
        bb.x + bb.width <= s.x + s.width + 1 &&
        bb.y >= s.y - 1,
    };
  });
  log(
    "sao xanh lá Tốt nhất trên ô h4 nằm góc trên-phải, z-index trên lớp mũi tên",
    badgeBox !== null &&
      badgeBox.hasStar &&
      badgeBox.visible &&
      badgeBox.topRight &&
      Number.parseInt(badgeBox.zIndex, 10) > 3,
    JSON.stringify(badgeBox),
  );

  // (5c) Nút Đầu/Cuối: bấm Cuối thì về ply cuối, bấm Đầu thì về ply 0.
  await winnerPage.getByRole("button", { name: "Về đầu ván", exact: true }).click();
  await winnerPage.waitForTimeout(300);
  const plyAtStart = await winnerPage.locator(".review-ply").textContent();
  await winnerPage.getByRole("button", { name: "Tới cuối ván", exact: true }).click();
  await winnerPage.waitForTimeout(300);
  const plyAtEnd = await winnerPage.locator(".review-ply").textContent();
  log(
    "nút Đầu về ply 0, nút Cuối về ply cuối",
    (plyAtStart ?? "").includes("Nước 0/4") && (plyAtEnd ?? "").includes("Nước 4/4"),
    `đầu=${plyAtStart ?? ""} cuối=${plyAtEnd ?? ""}`,
  );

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
  await winnerPage.screenshot({ path: `${OUT}analysis-overview-games-1440-dark.png` });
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
  // Bản sáng 1440 (tab Tổng quan).
  await winnerPage.getByRole("button", { name: "Chuyển sang chế độ sáng", exact: true }).click();
  await winnerPage.waitForTimeout(400);
  await winnerPage.screenshot({ path: `${OUT}analysis-overview-1440-light.png` });
  // 390px tối: tab Tổng quan rồi tab Nước đi.
  await winnerPage.setViewportSize({ width: 390, height: 844 });
  await winnerPage.getByRole("button", { name: "Chuyển sang chế độ tối", exact: true }).click();
  await winnerPage.waitForTimeout(400);
  const overflow390 = await winnerPage.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  log("trang phân tích 390px không tràn ngang", overflow390 <= 0, `tràn ${overflow390}px`);
  await winnerPage.screenshot({ path: `${OUT}analysis-overview-390-dark.png` });
  await winnerPage.getByRole("tab", { name: "Nước đi", exact: true }).click();
  await winnerPage.waitForTimeout(300);
  const overflow390Moves = await winnerPage.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  log("tab Nước đi 390px không tràn ngang", overflow390Moves <= 0, `tràn ${overflow390Moves}px`);
  await winnerPage.screenshot({ path: `${OUT}analysis-moves-390-dark.png` });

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
  // PGN có tag tên + Elo thì thanh kỳ thủ hiện đúng tên + Elo đó.
  await pageP.getByRole("button", { name: "Quay lại xem ván", exact: true }).click();
  await pageP.waitForTimeout(300);
  await pageP.locator("#pgn-input").fill(
    '[White "Carlsen"]\n[Black "Nepo"]\n[WhiteElo "2830"]\n[BlackElo "2790"]\n\n1. f3 e5 2. g4 Qh4#',
  );
  await pageP.getByRole("button", { name: "Phân tích PGN", exact: true }).click();
  await waitAnalysisDone(pageP);
  const pgnNames = await pageP.$$eval(".analysis-player-name", (els) =>
    els.map((el) => el.textContent ?? ""),
  );
  const pgnElos = await pageP.$$eval(".analysis-player-rating", (els) =>
    els.map((el) => el.textContent ?? ""),
  );
  log(
    "PGN có tag tên + Elo thì thanh kỳ thủ hiện Carlsen 2830 / Nepo 2790",
    pgnNames.includes("Carlsen") &&
      pgnNames.includes("Nepo") &&
      pgnElos.includes("2830") &&
      pgnElos.includes("2790"),
    `tên=[${pgnNames.join(" | ")}] elo=[${pgnElos.join(", ")}]`,
  );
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
