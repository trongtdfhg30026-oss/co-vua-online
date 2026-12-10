// Kiểm chứng tính năng Biên bản chung (lưu trên server) bằng Chromium thật.
// Tự khởi động server (PostgreSQL dev, cổng 3001) và web preview (4173).
// CHỈ CHẠY khi web + server đã build xong (dist mới nhất).
// Chạy: node scripts/verify-records-shared.mjs (từ thư mục gốc dự án)
// Kết quả: in ra từng check PASS/FAIL + ảnh trong apps/web/review/records-shared/
// Dùng 2 context trình duyệt riêng (2 máy khác nhau): ctxA là người lưu
// (giữ delete token), ctxB là người khác (không có token).
import { spawn } from "node:child_process";
import { mkdirSync, readFileSync } from "node:fs";
import { chromium } from "playwright-core";

const WEB = "http://127.0.0.1:4173";
const SERVER = "http://127.0.0.1:3001";
const OUT = new URL("../apps/web/review/records-shared/", import.meta.url).pathname;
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

/** Bấm tab "Chung"/"Máy này" (nút thường hoặc role tab). */
async function clickTab(page, name) {
  const button = page.getByRole("button", { name, exact: true });
  if ((await button.count()) > 0) {
    await button.first().click();
    return;
  }
  await page.getByRole("tab", { name, exact: true }).first().click();
}

/** Hàng biên bản chứa tên trắng (định danh duy nhất của lần chạy này). */
function rowFor(page, whiteName) {
  return page.locator(".record-row", { hasText: whiteName });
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
const stamp = Date.now().toString(36);
const whiteName = `An C${stamp}`;
const blackName = `Bình C${stamp}`;
const tournament = `Giải Chung ${stamp}`;
let recordId = "";
let recordUrl = "";
let deleteToken = "";
try {
  await waitFor(`${SERVER}/health`);
  await waitFor(`${WEB}/`);

  const ctxA = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const pageA = await ctxA.newPage();
  const ctxB = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const pageB = await ctxB.newPage();
  const failedRequests = [];
  const consoleErrors = [];
  for (const page of [pageA, pageB]) {
    page.on("response", (res) => {
      if (res.url().includes("/api/auth/me") && res.status() === 401) return;
      // DELETE token sai ở bước (5) cố tình trả 403, POST nước đi sai
      // ở bước (6) cố tình trả 400 — đều không phải lỗi.
      if (
        res.url().includes("/api/records/") &&
        res.request().method() === "DELETE" &&
        res.status() === 403
      )
        return;
      if (
        res.url().endsWith("/api/records") &&
        res.request().method() === "POST" &&
        res.status() === 400
      )
        return;
      if (res.status() >= 400) failedRequests.push(`${res.status()} ${res.url()}`);
    });
    page.on("console", (msg) => {
      // 401 /api/auth/me và 403/400 cố tình ở bước (5)/(6) thì bỏ qua.
      if (msg.type() === "error" && !/(401|403|400)/.test(msg.text())) {
        consoleErrors.push(msg.text().slice(0, 200));
      }
    });
    page.on("pageerror", (err) => consoleErrors.push(`pageerror: ${err.message}`));
  }

  // (1) Đánh Fool's mate tại chỗ, lưu chung từ máy A.
  await pageA.goto(`${WEB}/play`);
  await pageA.locator("#white-name").fill(whiteName);
  await pageA.locator("#black-name").fill(blackName);
  await pageA.locator("#tournament-name").fill(tournament);
  await pageA.locator("#round-name").fill("1");
  await pageA.locator("#board-no").fill("3");
  await pageA.getByRole("button", { name: "Bắt đầu ván", exact: true }).click();
  await pageA.waitForTimeout(400);
  await playMoves(pageA, [
    ["f2", "f3"],
    ["e7", "e5"],
    ["g2", "g4"],
    ["d8", "h4"],
  ]);
  await pageA.locator(".result-banner").waitFor({ state: "visible", timeout: 10000 });
  const sharedBtn = pageA.getByRole("button", { name: "Lưu chung", exact: true });
  const localBtn = pageA.getByRole("button", { name: "Lưu trên máy này", exact: true });
  log(
    "màn kết thúc có 2 nút Lưu chung và Lưu trên máy này",
    (await sharedBtn.count()) === 1 && (await localBtn.count()) === 1,
  );
  await sharedBtn.click();
  await pageA.locator(".record-saved").waitFor({ state: "visible", timeout: 10000 });
  const savedMsg = await pageA.locator(".record-saved").textContent();
  log(
    "Lưu chung báo đã lưu rõ ràng, có link Xem biên bản",
    (savedMsg ?? "").includes("Đã lưu biên bản chung") &&
      (savedMsg ?? "").includes("Xem biên bản"),
    savedMsg ?? "",
  );
  await pageA.getByRole("link", { name: "Xem biên bản", exact: true }).click();
  await pageA.waitForURL(/\/records\//, { timeout: 10000 });
  recordUrl = pageA.url();
  recordId = recordUrl.split("/records/")[1] ?? "";
  const tokens = await pageA.evaluate(() =>
    JSON.parse(localStorage.getItem("covua-record-tokens-v1") ?? "{}"),
  );
  deleteToken = tokens[recordId] ?? "";
  log(
    "link Xem biên bản mở đúng trang chi tiết, token xóa đã lưu local",
    recordUrl.includes("/records/") && deleteToken.length >= 32,
    `id=${recordId.slice(0, 8)} token=${deleteToken.length} ký tự`,
  );

  // (2) Tab Chung (mặc định) hiện biên bản; tab Máy này trống.
  await pageA.goto(`${WEB}/records`);
  await pageA.waitForTimeout(600);
  const rowA = await rowFor(pageA, whiteName).first().textContent();
  log(
    "tab Chung hiện đúng tên/kết quả/điểm/giải của biên bản vừa lưu",
    (rowA ?? "").includes(whiteName) &&
      (rowA ?? "").includes(blackName) &&
      (rowA ?? "").includes("0-1") &&
      (rowA ?? "").includes("0 – 1") &&
      (rowA ?? "").includes(tournament),
    rowA ?? "",
  );
  await pageA.screenshot({ path: `${OUT}shared-list-1440-dark.png` });
  await clickTab(pageA, "Máy này");
  await pageA.waitForTimeout(500);
  const localEmpty = await pageA.locator(".status-box").textContent();
  log(
    "tab Máy này vẫn trống (chỉ lưu chung, chưa lưu local)",
    (localEmpty ?? "").includes("Chưa có biên bản nào"),
    localEmpty ?? "",
  );

  // (3) Máy B (người khác, không token) cũng thấy biên bản trong tab Chung.
  await pageB.goto(`${WEB}/records`);
  await pageB.waitForTimeout(600);
  const rowB = await rowFor(pageB, whiteName).first().textContent();
  log(
    "máy khác thấy cùng biên bản trong tab Chung",
    (rowB ?? "").includes(whiteName) && (rowB ?? "").includes("0-1"),
    rowB ?? "",
  );
  await rowFor(pageB, whiteName).first().locator(".record-row-main").click();
  await pageB.waitForURL(/\/records\//, { timeout: 10000 });
  log("máy khác mở được trang chi tiết biên bản chung", pageB.url().includes(recordId), pageB.url());
  await pageB.locator(".review-ply").waitFor({ state: "visible", timeout: 10000 });
  const plyAtEnd = await pageB.locator(".review-ply").textContent();
  await pageB.getByRole("button", { name: "Trước", exact: true }).click();
  await pageB.waitForTimeout(300);
  const plyAfterPrev = await pageB.locator(".review-ply").textContent();
  const notesDisabled = await pageB.locator("#record-detail-notes").isDisabled();
  const deleteBtnB = await pageB
    .getByRole("button", { name: "Xóa biên bản", exact: true })
    .count();
  log(
    "máy khác tua nước đi được, không sửa được ghi chú, không thấy nút xóa",
    (plyAtEnd ?? "").includes("Nước 4/4") &&
      (plyAfterPrev ?? "").includes("Nước 3/4") &&
      notesDisabled &&
      deleteBtnB === 0,
    `ply=${plyAtEnd ?? ""} -> ${plyAfterPrev ?? ""} notesDisabled=${notesDisabled} deleteBtn=${deleteBtnB}`,
  );

  // (4) Máy B phân tích: tóm tắt lưu lên server, tải lại vẫn thấy.
  const t0 = Date.now();
  await pageB.getByRole("button", { name: "Phân tích ván đấu", exact: true }).click();
  await waitAnalysisDone(pageB);
  const analysisMs = Date.now() - t0;
  const accB = await pageB.locator(".analysis-accuracy").textContent();
  log(
    "máy khác phân tích biên bản chung bằng Stockfish thật",
    (accB ?? "").includes("%"),
    `~${Math.round(analysisMs / 1000)}s acc=${accB ?? ""}`,
  );
  await pageB.getByRole("button", { name: "Quay lại xem ván", exact: true }).click();
  await pageB.waitForTimeout(500);
  const summaryB = await pageB.locator(".record-analysis").textContent();
  log(
    "tóm tắt phân tích hiện ngay sau khi phân tích (máy khác)",
    (summaryB ?? "").includes("%") && (summaryB ?? "").includes("sâu 16"),
    (summaryB ?? "").slice(0, 150),
  );
  await pageB.reload();
  await pageB.waitForTimeout(600);
  const summaryAfterReload = await pageB.locator(".record-accuracy").count();
  log(
    "tải lại trang chi tiết (máy khác) vẫn thấy tóm tắt đã lưu từ server",
    summaryAfterReload === 1,
    `count=${summaryAfterReload}`,
  );
  await pageB.screenshot({ path: `${OUT}shared-detail-1440-dark.png` });

  // (5) API: xóa bằng token sai -> 403, biên bản còn nguyên.
  const wrongDelete = await pageB.evaluate(async (url) => {
    const res = await fetch(url, {
      method: "DELETE",
      headers: { "X-Record-Token": "00".repeat(32) },
    });
    return res.status;
  }, `${SERVER}/api/records/${recordId}`);
  await pageB.goto(`${WEB}/records`);
  await pageB.waitForTimeout(600);
  const stillThere = await rowFor(pageB, whiteName).count();
  log(
    "xóa bằng token sai bị 403, biên bản vẫn còn trong danh sách",
    wrongDelete === 403 && stillThere === 1,
    `status=${wrongDelete} rows=${stillThere}`,
  );

  // (6) API: tạo biên bản với nước đi bất hợp lệ -> 400.
  const illegalCreate = await pageB.evaluate(async (base) => {
    const res = await fetch(`${base}/api/records`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        whiteName: "X",
        blackName: "Y",
        result: "1-0",
        moves: ["e4", "Qh5"], // Qh5 bất hợp lệ sau 1.e4 (Hậu trắng bị chặn)
        notes: "",
      }),
    });
    return res.status;
  }, SERVER);
  log("tạo biên bản với nước đi bất hợp lệ bị 400", illegalCreate === 400, `status=${illegalCreate}`);

  // (7) Máy A (giữ token) sửa ghi chú, tải lại vẫn còn.
  await pageA.goto(recordUrl);
  await pageA.locator("#record-detail-notes").waitFor({ state: "visible", timeout: 10000 });
  await pageA.locator("#record-detail-notes").fill("Ghi chú chung: g4 là sai lầm.");
  await pageA.getByRole("button", { name: "Lưu ghi chú", exact: true }).click();
  await pageA.waitForTimeout(400);
  const notesSaved = await pageA.locator(".record-saved-inline").textContent();
  await pageA.reload();
  await pageA.waitForTimeout(600);
  const notesAfterReload = await pageA.locator("#record-detail-notes").inputValue();
  log(
    "máy giữ token sửa ghi chú lưu được và còn sau khi tải lại",
    (notesSaved ?? "").includes("Đã lưu") &&
      notesAfterReload === "Ghi chú chung: g4 là sai lầm.",
    `sau tải lại=${notesAfterReload}`,
  );

  // (8) Máy A xóa bằng đúng token -> biên bản biến mất ở cả 2 máy.
  await pageA.getByRole("button", { name: "Xóa biên bản", exact: true }).click();
  await pageA.waitForTimeout(300);
  await pageA
    .getByRole("button", { name: "Xóa biên bản", exact: true })
    .last()
    .click();
  await pageA.waitForURL(`${WEB}/records`, { timeout: 10000 });
  await pageA.waitForTimeout(600);
  const goneA = await rowFor(pageA, whiteName).count();
  await pageB.goto(`${WEB}/records`);
  await pageB.waitForTimeout(600);
  const goneB = await rowFor(pageB, whiteName).count();
  log(
    "xóa bằng đúng token: biên bản biến mất ở cả 2 máy",
    goneA === 0 && goneB === 0,
    `máy A rows=${goneA} máy B rows=${goneB}`,
  );
  recordId = "";

  // (9) Không lỗi 404 hay lỗi console trong toàn bộ luồng.
  log(
    "không lỗi 404 hay lỗi console trong toàn bộ luồng biên bản chung",
    failedRequests.length === 0 && consoleErrors.length === 0,
    `failed=[${failedRequests.join("; ")}] console=[${consoleErrors.join("; ")}]`,
  );

  // (10) Ảnh + tràn ngang ở 390px (tạo lại một biên bản chung để chụp).
  await pageA.goto(`${WEB}/play`);
  await pageA.locator("#white-name").fill(whiteName);
  await pageA.locator("#black-name").fill(blackName);
  await pageA.locator("#tournament-name").fill(tournament);
  await pageA.getByRole("button", { name: "Bắt đầu ván", exact: true }).click();
  await playMoves(pageA, [
    ["f2", "f3"],
    ["e7", "e5"],
    ["g2", "g4"],
    ["d8", "h4"],
  ]);
  await pageA.locator(".result-banner").waitFor({ state: "visible", timeout: 10000 });
  await pageA.getByRole("button", { name: "Lưu chung", exact: true }).click();
  await pageA.locator(".record-saved").waitFor({ state: "visible", timeout: 10000 });
  await pageA.getByRole("link", { name: "Xem biên bản", exact: true }).click();
  await pageA.waitForURL(/\/records\//, { timeout: 10000 });
  const shotUrl = pageA.url();
  recordId = shotUrl.split("/records/")[1] ?? "";
  const tokens2 = await pageA.evaluate(() =>
    JSON.parse(localStorage.getItem("covua-record-tokens-v1") ?? "{}"),
  );
  deleteToken = tokens2[recordId] ?? "";
  await pageA.setViewportSize({ width: 390, height: 844 });
  await pageA.goto(`${WEB}/records`);
  await pageA.waitForTimeout(500);
  const ov390List = await overflowX(pageA);
  log("danh sách chung 390px không tràn ngang", ov390List <= 0, `tràn ${ov390List}px`);
  await pageA.screenshot({ path: `${OUT}shared-list-390-dark.png` });
  await pageA.goto(shotUrl);
  await pageA.waitForTimeout(500);
  const ov390Detail = await overflowX(pageA);
  log("chi tiết biên bản chung 390px không tràn ngang", ov390Detail <= 0, `tràn ${ov390Detail}px`);
  await pageA.screenshot({ path: `${OUT}shared-detail-390-dark.png`, fullPage: true });

  // Dọn: xóa biên bản chụp ảnh để lần chạy sau không lẫn.
  await pageA.setViewportSize({ width: 1440, height: 900 });
  await pageA.goto(shotUrl);
  await pageA.getByRole("button", { name: "Xóa biên bản", exact: true }).click();
  await pageA.waitForTimeout(300);
  await pageA
    .getByRole("button", { name: "Xóa biên bản", exact: true })
    .last()
    .click();
  await pageA.waitForURL(`${WEB}/records`, { timeout: 10000 });
  recordId = "";

  await ctxA.close();
  await ctxB.close();
} finally {
  // Dọn lần cuối bằng API nếu biên bản còn sót (dùng token đã lưu).
  if (recordId && deleteToken) {
    try {
      await fetch(`${SERVER}/api/records/${recordId}`, {
        method: "DELETE",
        headers: { "X-Record-Token": deleteToken },
      });
    } catch {
      // bỏ qua, lần chạy sau dùng tên duy nhất khác
    }
  }
  await browser.close();
  killProcess(server);
  killProcess(web);
}
const failed = results.filter((r) => !r.ok);
console.log(`\nTổng: ${results.length - failed.length}/${results.length} kiểm tra pass.`);
process.exit(failed.length ? 1 : 0);
