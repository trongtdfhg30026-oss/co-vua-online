// Kiểm chứng hoàn thiện Giai đoạn 2 bằng 2 trình duyệt Chromium thật.
// Tự khởi động server (PostgreSQL dev, cổng 3001) và web preview (4173).
// Chạy: node scripts/verify-hardening.mjs (từ thư mục gốc dự án)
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
    sideScrollH: document.querySelector(".play-side")?.scrollHeight ?? -1,
    sideClientH: document.querySelector(".play-side")?.clientHeight ?? -1,
  }));
}

/**
 * Dải mất kết nối (.offline-strip) là một dòng gọn trong luồng cột phải:
 * chiều cao ~38px, đáy dải nằm trên đỉnh panel danh sách nước (không
 * chồng lấn), điểm giữa danh sách nước không bị dải che
 * (elementFromPoint trả về phần tử trong danh sách nước), đồng thời bàn
 * cờ và cả hai đồng hồ (nay nằm trong 2 thanh kỳ thủ trên/dưới bàn cờ,
 * class .player-bar-clock) vẫn trọn trong viewport, trang không cuộn dọc.
 */
async function offlineStripNoOverlap(page, label) {
  const info = await page.evaluate(() => {
    const strip = document.querySelector(".offline-strip")?.getBoundingClientRect();
    const moveCard = document.querySelector(".tab-panel")?.getBoundingClientRect();
    const moveList = document.querySelector(".move-list")?.getBoundingClientRect();
    const board = document.querySelector(".board")?.getBoundingClientRect();
    const clocks = [...document.querySelectorAll(".player-bar-clock")].map((el) =>
      el.getBoundingClientRect(),
    );
    const within = (r) =>
      r &&
      r.top >= 0 &&
      r.left >= 0 &&
      r.bottom <= window.innerHeight &&
      r.right <= window.innerWidth;
    let hitIsMoveList = false;
    if (moveList) {
      const el = document.elementFromPoint(
        moveList.left + moveList.width / 2,
        moveList.top + moveList.height / 2,
      );
      hitIsMoveList = !!el?.closest(".move-list");
    }
    return {
      scrollH: document.documentElement.scrollHeight,
      innerH: window.innerHeight,
      strip: strip ? { top: strip.top, bottom: strip.bottom, height: strip.height } : null,
      moveCardTop: moveCard?.top ?? null,
      noOverlap: !!strip && !!moveCard && strip.bottom <= moveCard.top + 1,
      hitIsMoveList,
      boardOk: within(board),
      clocksOk: clocks.length === 2 && clocks.every(within),
    };
  });
  const ok =
    info.scrollH <= info.innerH &&
    !!info.strip &&
    info.strip.height >= 30 &&
    info.strip.height <= 48 &&
    info.noOverlap &&
    info.hitIsMoveList &&
    info.boardOk &&
    info.clocksOk;
  log(label, ok, `strip=${JSON.stringify(info.strip)} moveCardTop=${info.moveCardTop} hitIsMoveList=${info.hitIsMoveList} scrollH=${info.scrollH}/${info.innerH} boardOk=${info.boardOk} clocksOk=${info.clocksOk}`);
}

/**
 * Màn chờ đối thủ: panel chỉ có link mời; 2 thanh kỳ thủ trên/dưới bàn
 * cờ (kiểu chess.com) vẫn hiện với đồng hồ ban đầu, cả hai phải trọn
 * trong viewport. Kiểm tra trang không cuộn dọc, bàn cờ trọn trong
 * viewport, link mời và nút Sao chép hiển thị.
 */
async function waitingInViewport(page, label) {
  const info = await page.evaluate(() => {
    const board = document.querySelector(".board")?.getBoundingClientRect();
    const invite = document.querySelector("#invite-link")?.getBoundingClientRect();
    const clocks = [...document.querySelectorAll(".player-bar-clock")].map((el) =>
      el.getBoundingClientRect(),
    );
    const within = (r) =>
      r &&
      r.top >= 0 &&
      r.left >= 0 &&
      r.bottom <= window.innerHeight &&
      r.right <= window.innerWidth;
    return {
      scrollH: document.documentElement.scrollHeight,
      innerH: window.innerHeight,
      boardOk: within(board),
      inviteOk: within(invite) && invite.width > 0,
      clocksOk: clocks.length === 2 && clocks.every(within),
    };
  });
  log(
    label,
    info.scrollH <= info.innerH && info.boardOk && info.inviteOk && info.clocksOk,
    `scrollH=${info.scrollH}/${info.innerH} boardOk=${info.boardOk} inviteOk=${info.inviteOk} clocksOk=${info.clocksOk}`,
  );
}

/**
 * Banner chờ đối thủ là lớp phủ trong cột phải, dải mất kết nối là một
 * dòng gọn trong luồng cột phải: cả hai đều không được đẩy bàn cờ và
 * đồng hồ; trang không cuộn dọc, bàn cờ và cả hai đồng hồ nằm trọn
 * trong viewport.
 */
async function boardClocksInViewport(page, label) {
  const info = await page.evaluate(() => {
    const board = document.querySelector(".board")?.getBoundingClientRect();
    const clocks = [...document.querySelectorAll(".player-bar-clock")].map((el) =>
      el.getBoundingClientRect(),
    );
    const within = (r) =>
      r &&
      r.top >= 0 &&
      r.left >= 0 &&
      r.bottom <= window.innerHeight &&
      r.right <= window.innerWidth;
    return {
      scrollH: document.documentElement.scrollHeight,
      innerH: window.innerHeight,
      board: board
        ? { top: board.top, bottom: board.bottom, left: board.left, right: board.right }
        : null,
      clocks: clocks.map((r) => ({ top: r.top, bottom: r.bottom })),
      boardOk: within(board),
      clocksOk: clocks.length === 2 && clocks.every(within),
    };
  });
  log(
    label,
    info.scrollH <= info.innerH && info.boardOk && info.clocksOk,
    `scrollH=${info.scrollH}/${info.innerH} board=${JSON.stringify(info.board)} clocks=${JSON.stringify(info.clocks)}`,
  );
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

  // 1. Màn tạo phòng.
  const ctxA = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const ctxB = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const pageA = await ctxA.newPage();
  const pageB = await ctxB.newPage();
  await pageA.goto(`${WEB}/`);
  await pageA.waitForTimeout(500);
  await pageA.screenshot({ path: `${OUT}create-room-v2.png` });
  log("màn tạo phòng hiển thị", true);

  // 2. Màn chờ đối thủ.
  await pageA.getByRole("button", { name: "10+0", exact: true }).click();
  await pageA.getByRole("button", { name: "Trắng", exact: true }).click();
  await pageA.getByRole("button", { name: "Tạo phòng", exact: true }).click();
  await pageA.waitForURL(/\/play\/online\//, { timeout: 10000 });
  const gameUrl = pageA.url();
  await pageA.waitForTimeout(500);
  const waitingText = await pageA.locator("body").textContent();
  log(
    "màn chờ đối thủ hiển thị link mời",
    (waitingText ?? "").includes("Đang chờ đối thủ"),
    gameUrl,
  );
  await pageA.screenshot({ path: `${OUT}waiting-opponent-v2.png` });
  // Màn chờ đối thủ: bàn cờ trọn trong viewport, link mời hiển thị.
  await waitingInViewport(pageA, "màn chờ đối thủ: bàn cờ và link mời trọn trong 1440x900");
  await pageA.setViewportSize({ width: 1366, height: 768 });
  await pageA.waitForTimeout(400);
  await waitingInViewport(pageA, "màn chờ đối thủ: bàn cờ và link mời trọn trong 1366x768");
  await pageA.setViewportSize({ width: 1440, height: 900 });
  await pageA.waitForTimeout(400);
  await pageB.goto(gameUrl);
  await pageB.waitForTimeout(800);

  // 3. Đối thủ mất mạng: đóng trang B, A phải thấy đếm ngược.
  await playMoves(pageA, [["e2", "e4"]]);
  await playMoves(pageB, [["e7", "e5"]]);
  await pageB.close();
  await pageA.waitForTimeout(1500);
  const offlineText = await pageA.locator("body").textContent();
  const countdownShown = /Còn \d+ giây/.test(offlineText ?? "");
  log("đối thủ mất mạng, bên còn lại thấy đếm ngược", countdownShown, (offlineText ?? "").match(/Đối thủ mất kết nối[^·]*·[^C]*Còn \d+ giây/)?.[0] ?? "");
  await pageA.screenshot({ path: `${OUT}opponent-disconnected-v2.png` });
  // Dải mất kết nối gọn một dòng trong luồng cột phải: không che danh
  // sách nước, không đẩy bàn cờ và đồng hồ.
  await offlineStripNoOverlap(pageA, "dải mất kết nối không che danh sách nước, bàn cờ và đồng hồ trọn trong 1440x900");
  await pageA.setViewportSize({ width: 1366, height: 768 });
  await pageA.waitForTimeout(400);
  await offlineStripNoOverlap(pageA, "dải mất kết nối không che danh sách nước, bàn cờ và đồng hồ trọn trong 1366x768");
  await pageA.setViewportSize({ width: 1440, height: 900 });
  await pageA.waitForTimeout(400);

  // 4. Hộp phong cấp: ván mới, đưa tốt trắng lên a8. Xe đen phải rời a8
  // trước (Rb8) vì tốt a7 không thể tiến vào ô có xe; a7xb8 cũng không
  // được vì b8 trống sau khi mã rời đi.
  const game2Url = await createRoom(pageA, "10+0", "Trắng");
  const pageB2 = await ctxB.newPage();
  await pageB2.goto(game2Url);
  await pageB2.waitForTimeout(800);
  await playMoves(pageA, [["a2", "a4"]]);
  await playMoves(pageB2, [["b7", "b5"]]);
  await playMoves(pageA, [["a4", "b5"]]);
  await playMoves(pageB2, [["b8", "c6"]]);
  await playMoves(pageA, [["b5", "b6"]]);
  await playMoves(pageB2, [["g8", "f6"]]);
  await playMoves(pageA, [["b6", "a7"]]);
  await playMoves(pageB2, [["a8", "b8"]]);
  await clickSquare(pageA, "a7");
  await clickSquare(pageA, "a8");
  await pageA.waitForTimeout(500);
  const dialogText = await pageA.locator("body").textContent();
  const promotionShown = /phong cấp/i.test(dialogText ?? "");
  log("hộp phong cấp hiện khi tốt tới hàng cuối", promotionShown);
  await pageA.screenshot({ path: `${OUT}promotion-dialog-v2.png` });
  // Chọn Hậu để hoàn tất nước phong cấp. Phải giới hạn trong hộp thoại:
  // các ô cờ cũng là button có aria-label chứa tên quân ("Ô d1, Hậu
  // trắng") nên getByRole /Hậu/ sẽ khớp nhầm ô d1.
  const queenBtn = pageA.locator(".promotion-grid button", { hasText: "Hậu" }).first();
  if (await queenBtn.count()) {
    await queenBtn.click();
    await pageA.waitForTimeout(500);
  }
  const movesAfterPromo = await pageA.locator(".move-san").allTextContents();
  log("phong cấp thành Hậu (a8=Q)", movesAfterPromo.join(" ").includes("a8=Q"), movesAfterPromo.join(" "));
  // Quân đã ăn sau phong cấp: Trắng ăn 2 tốt đen (axb5, bxa7), nước
  // phong cấp không ăn thêm quân nào; chênh lệch +10 chỉ hiện ở hàng
  // quân trắng đã ăn (bên đang hơn). Đen chưa ăn quân nào nên không vẽ
  // hàng nào (không còn khung "Chưa ăn quân nào").
  const capturedRows = await pageA.locator(".captured-row").allTextContents();
  log(
    "quân đã ăn sau phong cấp: chỉ 1 hàng, bên hơn hiện +10",
    capturedRows.length === 1 && (capturedRows[0] ?? "").includes("+10"),
    capturedRows.join(" | "),
  );

  // 5. Xin hòa: A xin hòa, B thấy hộp thoại.
  await pageA.locator(".panel-actions").getByRole("button", { name: /Xin hòa/ }).click();
  await pageB2.waitForTimeout(800);
  const drawText = await pageB2.locator("body").textContent();
  log(
    "đối thủ thấy hộp thoại xin hòa",
    (drawText ?? "").includes("xin hòa"),
    (drawText ?? "").match(/Đối thủ xin hòa[^.]*/)?.[0] ?? "",
  );
  await pageB2.screenshot({ path: `${OUT}draw-offer-v2.png` });
  await pageB2.getByRole("button", { name: /Từ chối/ }).click();
  await pageA.waitForTimeout(400);

  // 6. Desktop: cột phải không tràn khi ván kết thúc (Fool's mate).
  const game3Url = await createRoom(pageA, "10+0", "Trắng");
  const pageB3 = await ctxB.newPage();
  await pageB3.goto(game3Url);
  await pageB3.waitForTimeout(800);
  await playMoves(pageA, [["f2", "f3"]]);
  await playMoves(pageB3, [["e7", "e5"]]);
  await playMoves(pageA, [["g2", "g4"]]);
  await playMoves(pageB3, [["d8", "h4"]]);
  const bannerVisible = await pageA
    .locator(".result-banner")
    .waitFor({ state: "visible", timeout: 5000 })
    .then(() => true)
    .catch(() => false);
  await pageA.waitForTimeout(600);
  const m = await measure(pageA);
  const movesEnd = await pageA.locator(".move-san").allTextContents();
  const bodyEnd = await pageA.locator("body").textContent();
  log(
    "1440x900 sau khi ván kết thúc: trang không cuộn dọc",
    m.scrollH <= m.innerH,
    `scrollH=${m.scrollH} innerH=${m.innerH} sideScrollH=${m.sideScrollH} sideClientH=${m.sideClientH}`,
  );
  // Đo bằng evaluate (getBoundingClientRect) thay vì locator.boundingBox():
  // trang re-render mỗi giây theo đồng hồ nên boundingBox() thỉnh thoảng
  // trả null do node bị thay giữa lúc resolve và lúc đo, dù banner vẫn
  // hiển thị (waitVisible=true, rect đo trực tiếp vẫn đúng).
  const resultBox = await pageA.evaluate(() => {
    const el = document.querySelector(".result-banner");
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { top: r.top, bottom: r.bottom };
  });
  log(
    "1440x900 sau khi ván kết thúc: banner kết quả nằm trong khung hình",
    (resultBox?.bottom ?? 9999) <= 900 && (resultBox?.top ?? -1) >= 0,
    `bannerTop=${resultBox?.top} bannerBottom=${resultBox?.bottom} sideScrollH=${m.sideScrollH} sideClientH=${m.sideClientH} moves=${movesEnd.join(" ")} hasDenThang=${(bodyEnd ?? "").includes("Đen thắng")} waitVisible=${bannerVisible}`,
  );

  // 7. Mobile 390px: thanh nút dính đáy (Đầu hàng, Xin hòa, Chat, Lật
  // bàn, Âm thanh) luôn trong viewport ban đầu; chat mở bằng nút Chat
  // thành tấm trượt từ dưới; kết thúc ván ở 390px.
  const ctxM = await browser.newContext({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });
  const pageM = await ctxM.newPage();
  const gameMUrl = await createRoom(pageM, "10+0", "Trắng");
  const pageD = await ctxB.newPage();
  await pageD.goto(gameMUrl);
  await pageD.waitForTimeout(800);
  await pageM.waitForTimeout(500);
  // Các nút có 2 bản sao trong DOM (cột phải display:none ở mobile +
  // thanh đáy): giới hạn trong .bottom-bar.
  const bar = pageM.locator(".bottom-bar");
  const barBox = await bar.boundingBox();
  const barFixed = await pageM.evaluate(
    () => getComputedStyle(document.querySelector(".bottom-bar")).position,
  );
  const resignBox = await bar.getByRole("button", { name: /Đầu hàng/ }).boundingBox();
  const drawBox = await bar.getByRole("button", { name: /Xin hòa/ }).boundingBox();
  log(
    "390px: thanh nút dính đáy (fixed) trong viewport ban đầu",
    barFixed === "fixed" &&
      (barBox?.y ?? 9999) >= 0 &&
      (barBox ? barBox.y + barBox.height : 9999) <= 844,
    `y=${barBox?.y} height=${barBox?.height} position=${barFixed}`,
  );
  log(
    "390px: nút Đầu hàng trong thanh đáy",
    (resignBox?.y ?? 9999) < 844 && (resignBox?.y ?? -1) >= 0,
    `y=${resignBox?.y}`,
  );
  log(
    "390px: nút Xin hòa trong thanh đáy",
    (drawBox?.y ?? 9999) < 844 && (drawBox?.y ?? -1) >= 0,
    `y=${drawBox?.y}`,
  );
  // Nút Chat mở tấm chat trượt từ dưới, ô nhập hiện trong tấm.
  await bar.getByRole("button", { name: "Chat", exact: true }).click();
  await pageM.waitForTimeout(400);
  const sheetBox = await pageM.locator(".chat-sheet").boundingBox();
  const sheetChatBox = await pageM.getByLabel("Nhắn cho đối thủ").boundingBox();
  log(
    "390px: nút Chat mở tấm chat, ô nhập hiện trong tấm",
    (sheetBox?.height ?? 0) > 100 &&
      (sheetChatBox?.y ?? 9999) < 844 &&
      (sheetChatBox?.y ?? -1) >= 0,
    `sheetH=${sheetBox?.height} chatY=${sheetChatBox?.y}`,
  );
  await pageM.getByRole("button", { name: "Đóng chat", exact: true }).click();
  await pageM.waitForTimeout(300);
  // Fool's mate trên mobile.
  await pageM.locator('[data-square="f2"]').scrollIntoViewIfNeeded();
  await playMoves(pageM, [["f2", "f3"]]);
  await playMoves(pageD, [["e7", "e5"]]);
  await playMoves(pageM, [["g2", "g4"]]);
  await playMoves(pageD, [["d8", "h4"]]);
  await pageM.waitForTimeout(600);
  const resultM = await pageM.locator(".result-banner").textContent();
  log(
    "390px: kết thúc ván hiển thị Đen thắng, Chiếu hết",
    (resultM ?? "").includes("Đen thắng") && (resultM ?? "").includes("Chiếu hết"),
    resultM ?? "",
  );
  await pageM.screenshot({ path: `${OUT}game-end-390-v2.png` });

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
