// Kiểm chứng tính năng Biên bản ván đấu (ván tại chỗ) bằng Chromium thật.
// Tự khởi động server (PostgreSQL dev, cổng 3001) và web preview (4173).
// CHỈ CHẠY khi web + server đã build xong (dist mới nhất).
// Chạy: node scripts/verify-records.mjs (từ thư mục gốc dự án)
// Kết quả: in ra từng check PASS/FAIL + ảnh trong apps/web/review/records/
import { spawn } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { chromium } from "playwright-core";

const WEB = "http://127.0.0.1:4173";
const SERVER = "http://127.0.0.1:3001";
const OUT = new URL("../apps/web/review/records/", import.meta.url).pathname;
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

async function waitAnalysisDone(page, timeoutMs = 120000) {
  await page.locator(".analysis-accuracy").waitFor({ state: "visible", timeout: timeoutMs });
}

async function overflowX(page) {
  return page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
}

async function setTheme(page, theme) {
  const current = await page.evaluate(() => document.documentElement.getAttribute("data-theme"));
  if (current === theme) return;
  await page
    .getByRole("button", {
      name: theme === "light" ? "Chuyển sang chế độ sáng" : "Chuyển sang chế độ tối",
      exact: true,
    })
    .click();
  await page.waitForTimeout(400);
}

/** Chuyển sang tab "Máy này" (danh sách local) ở /records. */
async function clickLocalTab(page) {
  const button = page.getByRole("button", { name: "Máy này", exact: true });
  if ((await button.count()) > 0) {
    await button.first().click();
  } else {
    await page.getByRole("tab", { name: "Máy này", exact: true }).first().click();
  }
  await page.waitForTimeout(400);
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

const browser = await chromium.launch();
let recordUrl = "";
let pgnText = "";
try {
  await waitFor(`${SERVER}/health`);
  await waitFor(`${WEB}/`);

  // MỘT context xuyên suốt (localStorage chứa biên bản).
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  const failedRequests = [];
  const consoleErrors = [];
  page.on("response", (res) => {
    // 401 /api/auth/me là check đăng nhập bình thường của khách chưa
    // đăng nhập, không phải lỗi của tính năng biên bản.
    if (res.url().includes("/api/auth/me") && res.status() === 401) return;
    if (res.status() >= 400) failedRequests.push(`${res.status()} ${res.url()}`);
  });
  page.on("console", (msg) => {
    // Console chỉ ghi "Failed to load resource ... 401" chung chung,
    // không kèm URL; 401 duy nhất trong luồng là /api/auth/me (đã
    // kiểm bằng log response ở trên: failedRequests rỗng sau khi lọc).
    if (msg.type() === "error" && !msg.text().includes("401")) {
      consoleErrors.push(msg.text().slice(0, 200));
    }
  });
  page.on("pageerror", (err) => consoleErrors.push(`pageerror: ${err.message}`));

  // (1) Trang chủ có link "Biên bản đã lưu".
  await page.goto(`${WEB}/`);
  const homeLink = page.getByRole("link", { name: "Biên bản đã lưu", exact: true });
  log("trang chủ có link Biên bản đã lưu", (await homeLink.count()) === 1);
  await homeLink.click();
  await page.waitForURL(`${WEB}/records`);
  await clickLocalTab(page);
  const emptyState = await page.locator(".status-box").textContent();
  log(
    "danh sách trống hiện trạng thái rỗng khi chưa có biên bản",
    (emptyState ?? "").includes("Chưa có biên bản nào"),
    emptyState ?? "",
  );

  // (2) Nhập tên An/Bình + giải/vòng/bàn, đánh Fool's mate tại chỗ.
  await page.goto(`${WEB}/play`);
  await page.locator("#white-name").fill("An");
  await page.locator("#black-name").fill("Bình");
  await page.locator("#tournament-name").fill("Giải FCL");
  await page.locator("#round-name").fill("1");
  await page.locator("#board-no").fill("3");
  await page.getByRole("button", { name: "Bắt đầu ván", exact: true }).click();
  await page.waitForTimeout(400);
  const topLabel = await page.locator(".player-bar-name").first().textContent();
  const bottomLabel = await page.locator(".player-bar-name").last().textContent();
  log(
    "thanh kỳ thủ trong ván hiện tên đã nhập (Bình trên, An dưới)",
    (topLabel ?? "").includes("Bình") && (bottomLabel ?? "").includes("An"),
    `trên=${topLabel ?? ""} dưới=${bottomLabel ?? ""}`,
  );
  await playMoves(page, [
    ["f2", "f3"],
    ["e7", "e5"],
    ["g2", "g4"],
    ["d8", "h4"],
  ]);
  await page.locator(".result-banner").waitFor({ state: "visible", timeout: 10000 });
  const resultText = await page.locator(".result-banner").textContent();
  log(
    "Fool's mate tại chỗ: Bình thắng, kết quả 0-1, điểm 0 – 1",
    (resultText ?? "").includes("Bình thắng") &&
      (resultText ?? "").includes("0-1") &&
      (resultText ?? "").includes("0 – 1"),
    (resultText ?? "").slice(0, 200),
  );

  // (3) Lưu biên bản kèm ghi chú; chống lưu trùng.
  await page.locator("#record-notes").fill("Ván mở màn giải FCL.");
  await page.getByRole("button", { name: "Lưu trên máy này", exact: true }).click();
  await page.waitForTimeout(500);
  const savedMsg = await page.locator(".record-saved").textContent();
  const saveBtnText = await page
    .getByRole("button", { name: "Đã lưu trên máy này", exact: true })
    .count();
  log(
    "lưu xong báo đã lưu rõ ràng, nút đổi thành Đã lưu biên bản, có link Xem biên bản",
    (savedMsg ?? "").includes("Đã lưu biên bản") &&
      (savedMsg ?? "").includes("Xem biên bản") &&
      saveBtnText === 1,
    savedMsg ?? "",
  );
  await page.getByRole("link", { name: "Xem biên bản", exact: true }).click();
  await page.waitForURL(/\/records\//, { timeout: 10000 });
  recordUrl = page.url();
  log("link Xem biên bản mở đúng trang chi tiết", recordUrl.includes("/records/"), recordUrl);

  // (4) Danh sách hiện đúng tên / kết quả / điểm.
  await page.goto(`${WEB}/records`);
  await clickLocalTab(page);
  const rowText = await page.locator(".record-row").first().textContent();
  log(
    "danh sách hiện đúng An – Bình, kết quả 0-1, điểm 0 – 1, giải FCL",
    (rowText ?? "").includes("An") &&
      (rowText ?? "").includes("Bình") &&
      (rowText ?? "").includes("0-1") &&
      (rowText ?? "").includes("0 – 1") &&
      (rowText ?? "").includes("Giải FCL"),
    rowText ?? "",
  );
  await page.screenshot({ path: `${OUT}records-list-1440-dark.png` });

  // (5) Mở lại biên bản: tua nước đi được.
  await page.goto(recordUrl);
  await page.locator(".review-ply").waitFor({ state: "visible", timeout: 10000 });
  const plyAtEnd = await page.locator(".review-ply").textContent();
  await page.getByRole("button", { name: "Trước", exact: true }).click();
  await page.waitForTimeout(300);
  const plyAfterPrev = await page.locator(".review-ply").textContent();
  await page.getByRole("button", { name: "Sau", exact: true }).click();
  await page.waitForTimeout(300);
  const plyAfterNext = await page.locator(".review-ply").textContent();
  const detailText = await page.locator(".review-side").textContent();
  log(
    "trang chi tiết tua nước đi được (4/4 -> 3/4 -> 4/4), hiện đúng tên/giải/vòng/bàn",
    (plyAtEnd ?? "").includes("Nước 4/4") &&
      (plyAfterPrev ?? "").includes("Nước 3/4") &&
      (plyAfterNext ?? "").includes("Nước 4/4") &&
      (detailText ?? "").includes("Giải FCL") &&
      (detailText ?? "").includes("Vòng 1") &&
      (detailText ?? "").includes("Bàn 3"),
    `ply=${plyAtEnd ?? ""} -> ${plyAfterPrev ?? ""} -> ${plyAfterNext ?? ""}`,
  );

  // (6) Sửa ghi chú sau khi mở lại.
  await page.locator("#record-detail-notes").fill("Ghi chú đã sửa: g4 là sai lầm.");
  await page.getByRole("button", { name: "Lưu ghi chú", exact: true }).click();
  await page.waitForTimeout(400);
  const notesSaved = await page.locator(".record-saved-inline").textContent();
  await page.reload();
  await page.waitForTimeout(500);
  const notesAfterReload = await page.locator("#record-detail-notes").inputValue();
  log(
    "sửa ghi chú lưu được (hiện Đã lưu) và còn sau khi tải lại trang",
    (notesSaved ?? "").includes("Đã lưu") &&
      notesAfterReload === "Ghi chú đã sửa: g4 là sai lầm.",
    `sau tải lại=${notesAfterReload}`,
  );

  // (7) Phân tích từ biên bản: engine chạy xong, có độ chính xác.
  const t0 = Date.now();
  await page.getByRole("button", { name: "Phân tích ván đấu", exact: true }).click();
  await waitAnalysisDone(page);
  const analysisMs = Date.now() - t0;
  const accText = await page.locator(".analysis-accuracy").textContent();
  log(
    "phân tích từ biên bản chạy xong bằng Stockfish thật, có độ chính xác",
    (accText ?? "").includes("%"),
    `~${Math.round(analysisMs / 1000)}s acc=${accText ?? ""}`,
  );

  // (8) Quay lại biên bản: tóm tắt đã lưu hiện ngay, không cần chạy lại.
  await page.getByRole("button", { name: "Quay lại xem ván", exact: true }).click();
  await page.waitForTimeout(500);
  const summaryText = await page.locator(".record-analysis").textContent();
  const summaryRows = await page.locator(".record-counts tr").count();
  log(
    "tóm tắt phân tích đã lưu hiện ngay (độ chính xác, bảng 11 nhãn, engine + sâu)",
    (summaryText ?? "").includes("%") &&
      summaryRows === 11 &&
      (summaryText ?? "").includes("Stockfish") &&
      (summaryText ?? "").includes("sâu 16"),
    (summaryText ?? "").slice(0, 200),
  );
  await page.reload();
  await page.waitForTimeout(500);
  const summaryAfterReload = await page.locator(".record-accuracy").count();
  log(
    "tải lại trang chi tiết vẫn thấy tóm tắt đã lưu mà không cần bấm phân tích",
    summaryAfterReload === 1,
    `count=${summaryAfterReload}`,
  );
  await page.screenshot({ path: `${OUT}record-detail-1440-dark.png` });

  // (9) Xuất PGN rồi nhập lại ở /analysis và phân tích chạy xong.
  const downloadPromise = page.waitForEvent("download", { timeout: 10000 });
  await page.getByRole("button", { name: "Xuất PGN", exact: true }).click();
  const download = await downloadPromise;
  const pgnPath = `${OUT}exported.pgn`;
  await download.saveAs(pgnPath);
  pgnText = readFileSync(pgnPath, "utf8");
  const pgnOk =
    pgnText.includes('[Event "Giải FCL"]') &&
    pgnText.includes('[White "An"]') &&
    pgnText.includes('[Black "Bình"]') &&
    pgnText.includes("1. f3 e5 2. g4 Qh4# 0-1");
  log("file PGN xuất ra có đủ header và nước đi Fool's mate", pgnOk, pgnText.slice(0, 200));
  await page.goto(`${WEB}/analysis`);
  await page.locator("#pgn-input").fill(pgnText);
  await page.getByRole("button", { name: "Phân tích PGN", exact: true }).click();
  await waitAnalysisDone(page);
  const pgnAcc = await page.locator(".analysis-accuracy").textContent();
  const pgnNames = await page.$$eval(".analysis-player-name", (els) =>
    els.map((el) => el.textContent ?? ""),
  );
  log(
    "nhập lại PGN đã xuất ở /analysis thì phân tích xong, tên An/Bình hiện đúng",
    (pgnAcc ?? "").includes("%") &&
      pgnNames.includes("An") &&
      pgnNames.includes("Bình"),
    `acc=${pgnAcc ?? ""} tên=[${pgnNames.join(" | ")}]`,
  );

  // (10) Xóa biên bản (xác nhận) -> danh sách về trạng thái rỗng.
  await page.goto(recordUrl);
  await page.getByRole("button", { name: "Xóa biên bản", exact: true }).click();
  await page.waitForTimeout(300);
  await page
    .getByRole("button", { name: "Xóa biên bản", exact: true })
    .last()
    .click();
  await page.waitForURL(`${WEB}/records`, { timeout: 10000 });
  await clickLocalTab(page);
  const emptyAfter = await page.locator(".status-box").textContent();
  log(
    "xóa biên bản xong danh sách về trạng thái rỗng",
    (emptyAfter ?? "").includes("Chưa có biên bản nào"),
    emptyAfter ?? "",
  );

  // (11) Không lỗi 404 hay lỗi console trong toàn bộ luồng.
  log(
    "không lỗi 404 hay lỗi console trong toàn bộ luồng biên bản",
    failedRequests.length === 0 && consoleErrors.length === 0,
    `failed=[${failedRequests.join("; ")}] console=[${consoleErrors.join("; ")}]`,
  );

  // (12) Ảnh + tràn ngang: danh sách và chi tiết ở 1440 và 390, light + dark.
  // Tạo lại một biên bản để chụp danh sách/chi tiết (luồng trên đã xóa).
  await page.goto(`${WEB}/play`);
  await page.locator("#white-name").fill("An");
  await page.locator("#black-name").fill("Bình");
  await page.getByRole("button", { name: "Bắt đầu ván", exact: true }).click();
  await playMoves(page, [
    ["f2", "f3"],
    ["e7", "e5"],
    ["g2", "g4"],
    ["d8", "h4"],
  ]);
  await page.locator(".result-banner").waitFor({ state: "visible", timeout: 10000 });
  await page.getByRole("button", { name: "Lưu trên máy này", exact: true }).click();
  await page.waitForTimeout(400);
  await page.getByRole("link", { name: "Xem biên bản", exact: true }).click();
  await page.waitForURL(/\/records\//, { timeout: 10000 });
  const shotUrl = page.url();
  // Phân tích nhanh nhờ cache engine (cùng ván đã phân tích ở trên).
  await page.getByRole("button", { name: "Phân tích ván đấu", exact: true }).click();
  await waitAnalysisDone(page);
  await page.getByRole("button", { name: "Quay lại xem ván", exact: true }).click();
  await page.waitForTimeout(500);

  await setTheme(page, "light");
  await page.goto(`${WEB}/records`);
  await clickLocalTab(page);
  log("danh sách 1440 light không tràn ngang", (await overflowX(page)) <= 0, `tràn ${await overflowX(page)}px`);
  await page.screenshot({ path: `${OUT}records-list-1440-light.png` });
  await page.goto(shotUrl);
  await page.waitForTimeout(400);
  // Panel phải cuộn trong ở 1440 nên chụp 2 ảnh: đầu trang và sau khi
  // cuộn panel tới thẻ tóm tắt phân tích.
  await page.screenshot({ path: `${OUT}record-detail-1440-light.png` });
  await page.locator(".record-analysis").scrollIntoViewIfNeeded();
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${OUT}record-detail-summary-1440-light.png` });
  await setTheme(page, "dark");
  await page.goto(shotUrl);
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${OUT}record-detail-1440-dark.png` });
  await page.locator(".record-analysis").scrollIntoViewIfNeeded();
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${OUT}record-detail-summary-1440-dark.png` });
  await page.goto(`${WEB}/records`);
  await clickLocalTab(page);
  await page.screenshot({ path: `${OUT}records-list-1440-dark.png` });

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${WEB}/records`);
  await clickLocalTab(page);
  const ov390List = await overflowX(page);
  log("danh sách 390px không tràn ngang", ov390List <= 0, `tràn ${ov390List}px`);
  await page.screenshot({ path: `${OUT}records-list-390-dark.png` });
  await page.goto(shotUrl);
  await page.waitForTimeout(500);
  const ov390Detail = await overflowX(page);
  log("chi tiết biên bản 390px không tràn ngang", ov390Detail <= 0, `tràn ${ov390Detail}px`);
  await page.screenshot({ path: `${OUT}record-detail-390-dark.png`, fullPage: true });
  await setTheme(page, "light");
  await page.goto(`${WEB}/records`);
  await clickLocalTab(page);
  await page.screenshot({ path: `${OUT}records-list-390-light.png` });
  await page.goto(shotUrl);
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${OUT}record-detail-390-light.png`, fullPage: true });

  // Dọn: xóa biên bản chụp ảnh để lần chạy sau bắt đầu từ trạng thái rỗng.
  await page.setViewportSize({ width: 1440, height: 900 });
  await setTheme(page, "dark");
  await page.goto(shotUrl);
  await page.getByRole("button", { name: "Xóa biên bản", exact: true }).click();
  await page.waitForTimeout(300);
  await page
    .getByRole("button", { name: "Xóa biên bản", exact: true })
    .last()
    .click();
  await page.waitForURL(`${WEB}/records`, { timeout: 10000 });

  await ctx.close();
} finally {
  await browser.close();
  killProcess(server);
  killProcess(web);
}
const failed = results.filter((r) => !r.ok);
console.log(`\nTổng: ${results.length - failed.length}/${results.length} kiểm tra pass.`);
process.exit(failed.length ? 1 : 0);
