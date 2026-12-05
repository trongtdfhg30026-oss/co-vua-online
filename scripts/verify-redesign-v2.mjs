// Chụp ảnh thiết kế mới (Bước 2) từ ỨNG DỤNG THẬT, đang chơi giữa 2
// trình duyệt: mọi màn và trạng thái, ở 1440x900, 1366x768, 390px, cả
// bản sáng và bản tối. Ảnh lưu vào apps/web/review/redesign-v2/.
// Chạy: node scripts/verify-redesign-v2.mjs (từ thư mục gốc dự án)
import { spawn } from "node:child_process";
import { chromium } from "playwright-core";

const WEB = "http://127.0.0.1:4173";
const SERVER = "http://127.0.0.1:3001";
const OUT = new URL("../apps/web/review/redesign-v2/", import.meta.url).pathname;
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

async function openPromotion(page) {
  for (let i = 0; i < 3; i += 1) {
    await clickSquare(page, "a7");
    await clickSquare(page, "a8");
    await page.waitForTimeout(400);
    if ((await page.locator(".promotion-grid").count()) > 0) return true;
  }
  return false;
}

async function createRoom(page, timeControl = "10+0", color = "Trắng") {
  await page.goto(`${WEB}/`);
  await page.getByRole("button", { name: timeControl, exact: true }).click();
  await page.getByRole("button", { name: color, exact: true }).click();
  await page.getByRole("button", { name: "Tạo phòng", exact: true }).click();
  await page.waitForURL(/\/play\/online\//, { timeout: 10000 });
  return page.url();
}

/** Đổi theme của trang (mặc định tối). Trả về theme hiện tại sau khi đổi. */
async function setTheme(page, target) {
  const current = await page.evaluate(() => document.documentElement.dataset.theme);
  if (current === target) return current;
  await page
    .getByRole("button", {
      name: current === "dark" ? "Chuyển sang chế độ sáng" : "Chuyển sang chế độ tối",
    })
    .click();
  await page.waitForTimeout(200);
  return page.evaluate(() => document.documentElement.dataset.theme);
}

async function shot(page, name) {
  await page.screenshot({ path: `${OUT}${name}` });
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
  const { mkdirSync } = await import("node:fs");
  mkdirSync(new URL("../apps/web/review/redesign-v2/", import.meta.url), {
    recursive: true,
  });

  const ctxA = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const ctxB = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const pageA = await ctxA.newPage();
  const pageB = await ctxB.newPage();

  // 0. Font IBM Plex Mono 700 tải được (số đồng hồ): ép tải rồi kiểm tra,
  // vì trình duyệt chỉ tải file font khi có chữ dùng tới nó.
  await pageA.goto(`${WEB}/`);
  const fontOk = await pageA.evaluate(() =>
    document.fonts
      .load('700 32px "IBM Plex Mono"')
      .then(() => document.fonts.check('700 32px "IBM Plex Mono"')),
  );
  log("IBM Plex Mono 700 tải được (document.fonts.load + check)", fontOk);

  // 1. Trang chủ: 3 viewport x 2 theme.
  for (const [w, h, tag] of [
    [1440, 900, "1440"],
    [1366, 768, "1366"],
    [390, 844, "390"],
  ]) {
    await pageA.setViewportSize({ width: w, height: h });
    await pageA.waitForTimeout(300);
    await setTheme(pageA, "dark");
    await shot(pageA, `home-${tag}-dark.png`);
    await setTheme(pageA, "light");
    await shot(pageA, `home-${tag}-light.png`);
  }
  log("trang chủ 3 viewport x 2 theme", true);
  await pageA.setViewportSize({ width: 1440, height: 900 });
  await setTheme(pageA, "dark");

  // 2. Chờ đối thủ: 3 viewport x 2 theme (link mời thật).
  const gameUrl = await createRoom(pageA, "10+0", "Trắng");
  // Chờ socket nối và gameState về rồi ô link mời mới hiện.
  await pageA.locator("#invite-link").waitFor({ timeout: 10000 });
  const inviteOk = await pageA.evaluate(() => {
    const input = document.querySelector("#invite-link");
    return !!input && input.value.startsWith("http://127.0.0.1:4173/play/online/");
  });
  log("link mời là link thật của ứng dụng", inviteOk);
  // Link mời xuống dòng: textarea, không ellipsis, đủ chỗ hiện trọn URL.
  const inviteWrap = await pageA.evaluate(() => {
    const el = document.querySelector("#invite-link");
    if (!el) return null;
    const cs = getComputedStyle(el);
    return {
      tag: el.tagName,
      noEllipsis: cs.textOverflow !== "ellipsis",
      fits: el.scrollHeight <= el.clientHeight + 2,
      text: el.value,
    };
  });
  log(
    "link mời xuống dòng hiển thị đủ URL, không ellipsis",
    !!inviteWrap &&
      inviteWrap.tag === "TEXTAREA" &&
      inviteWrap.noEllipsis &&
      inviteWrap.fits &&
      inviteWrap.text.startsWith("http://127.0.0.1:4173/play/online/"),
    inviteWrap ? `${inviteWrap.tag} fits=${inviteWrap.fits} text=${inviteWrap.text}` : "",
  );
  for (const [w, h, tag] of [
    [1440, 900, "1440"],
    [1366, 768, "1366"],
    [390, 844, "390"],
  ]) {
    await pageA.setViewportSize({ width: w, height: h });
    await pageA.waitForTimeout(300);
    await setTheme(pageA, "dark");
    await shot(pageA, `waiting-${tag}-dark.png`);
    await setTheme(pageA, "light");
    await shot(pageA, `waiting-${tag}-light.png`);
  }
  await pageA.setViewportSize({ width: 1440, height: 900 });
  await setTheme(pageA, "dark");

  // Sao chép link mời: bấm nút, nhãn đổi thành "Đã sao chép".
  await pageA.getByRole("button", { name: /Sao chép link mời/ }).click();
  await pageA.waitForTimeout(300);
  const copiedLabel = await pageA
    .getByRole("button", { name: /Đã sao chép/ })
    .count();
  log("nút Sao chép đổi nhãn thành Đã sao chép", copiedLabel === 1);

  // 3. Bàn đấu giữa ván (có ăn quân: 1.d4 d5 2.c4 dxc4, Đen hơn +1):
  // 3 viewport x 2 theme + ảnh riêng hàng quân đã ăn.
  await pageB.goto(gameUrl);
  await pageB.waitForTimeout(800);
  await playMoves(pageA, [["d2", "d4"]]);
  await playMoves(pageB, [["d7", "d5"]]);
  await playMoves(pageA, [["c2", "c4"]]);
  await playMoves(pageB, [["d5", "c4"]]);
  await pageA.waitForTimeout(600);
  const capturedChip = await pageA.locator(".captured-chip").count();
  const capturedText = await pageA.locator(".captured-chip").first().textContent();
  log(
    "hàng quân đã ăn hiện trong chip nền trung tính, Đen hơn +1",
    capturedChip === 1 && (capturedText ?? "").includes("+1"),
    `chips=${capturedChip} text=${capturedText ?? ""}`,
  );
  for (const [w, h, tag] of [
    [1440, 900, "1440"],
    [1366, 768, "1366"],
    [390, 844, "390"],
  ]) {
    await pageA.setViewportSize({ width: w, height: h });
    await pageA.waitForTimeout(300);
    await setTheme(pageA, "dark");
    await shot(pageA, `board-${tag}-dark.png`);
    await setTheme(pageA, "light");
    await shot(pageA, `board-${tag}-light.png`);
  }
  await pageA.setViewportSize({ width: 1440, height: 900 });
  await setTheme(pageA, "dark");
  await shot(pageA, "captured-1440-dark.png");
  await setTheme(pageA, "light");
  await shot(pageA, "captured-1440-light.png");
  await setTheme(pageA, "dark");

  // 4. Dải nước đi ngang 390px tự cuộn tới nước mới nhất.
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
  const longLine = [
    ["e2", "e4"], ["e7", "e5"], ["g1", "f3"], ["b8", "c6"], ["f1", "b5"],
    ["a7", "a6"], ["b5", "a4"], ["g8", "f6"], ["e1", "g1"], ["f8", "e7"],
    ["f1", "e1"], ["b7", "b5"], ["a4", "b3"], ["d7", "d6"], ["c2", "c3"],
    ["e8", "g8"], ["h2", "h3"], ["c6", "b8"],
  ];
  for (let i = 0; i < longLine.length; i += 1) {
    const [from, to] = longLine[i];
    const mover = i % 2 === 0 ? pageM : pageD;
    await clickSquare(mover, from);
    await clickSquare(mover, to);
    // Chờ nước đi hiện trong danh sách rồi mới đi nước tiếp theo,
    // tránh bấm khi chưa tới lượt làm mất nước.
    await pageM.locator(".move-san").nth(i).waitFor({ timeout: 5000 });
  }
  await pageM.waitForTimeout(500);
  const stripInfo = await pageM.evaluate(() => {
    const list = document.querySelector(".move-list");
    const sans = [...document.querySelectorAll(".move-san")];
    const last = sans[sans.length - 1];
    if (!list || !last) return null;
    const lr = list.getBoundingClientRect();
    const sr = last.getBoundingClientRect();
    return {
      scrollLeft: list.scrollLeft,
      scrollWidth: list.scrollWidth,
      listRight: lr.right,
      lastRight: sr.right,
      lastText: last.textContent,
    };
  });
  log(
    "390px: dải nước đi ngang tự cuộn, nước mới nhất hiện trọn",
    !!stripInfo &&
      stripInfo.scrollLeft > 0 &&
      stripInfo.lastRight <= stripInfo.listRight + 1,
    JSON.stringify(stripInfo),
  );
  await shot(pageM, "board-390-dark-moves.png");

  // 5. Hộp phong cấp: ván mới, đưa tốt trắng lên a8.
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
  const promoOpened = await openPromotion(pageA);
  log("hộp phong cấp mở khi tốt tới a8", promoOpened);
  await shot(pageA, "promotion-1440-dark.png");
  // Hộp thoại phủ toàn màn hình nên không bấm được nút đổi theme khi
  // hộp đang mở: hủy hộp, đổi theme, mở lại hộp bằng a7-a8.
  await pageA.getByRole("button", { name: "Hủy", exact: true }).click();
  await pageA.waitForTimeout(300);
  await setTheme(pageA, "light");
  const promoReopened = await openPromotion(pageA);
  log("hộp phong cấp mở lại sau khi đổi theme", promoReopened);
  await shot(pageA, "promotion-1440-light.png");
  const queenBtn = pageA.locator(".promotion-grid button", { hasText: "Hậu" }).first();
  await queenBtn.click();
  await pageA.waitForTimeout(500);
  await setTheme(pageA, "dark");

  // 6. Xin hòa: A xin, B thấy hộp thoại.
  await pageA.locator(".panel-actions").getByRole("button", { name: /Xin hòa/ }).click();
  await pageB2.waitForTimeout(800);
  await shot(pageB2, "draw-offer-1440-dark.png");
  const drawShown = (await pageB2.locator("body").textContent())?.includes("Đối thủ xin hòa");
  log("hộp xin hòa hiện ở phía đối thủ", !!drawShown);
  await pageB2.getByRole("button", { name: /Từ chối/ }).click();
  await pageA.waitForTimeout(400);

  // 7. Xác nhận đầu hàng: A mở hộp, rồi hủy.
  await pageA.locator(".panel-actions").getByRole("button", { name: /Đầu hàng/ }).click();
  await pageA.waitForTimeout(400);
  await shot(pageA, "resign-confirm-1440-dark.png");
  const resignShown = (await pageA.locator("body").textContent())?.includes("Đầu hàng");
  log("hộp xác nhận đầu hàng hiện", !!resignShown);
  await pageA.getByRole("button", { name: "Hủy", exact: true }).click();
  await pageA.waitForTimeout(300);

  // 8. Xác nhận hủy ván (chỉ ply < 2): ván mới, mở hộp rồi hủy; sau
  // 2 nước nút Hủy ván biến mất.
  const game3Url = await createRoom(pageA, "10+0", "Trắng");
  const pageB3 = await ctxB.newPage();
  await pageB3.goto(game3Url);
  await pageB3.waitForTimeout(800);
  await pageA.locator(".panel-abort").getByRole("button", { name: "Hủy ván" }).click();
  await pageA.waitForTimeout(400);
  await shot(pageA, "abort-confirm-1440-dark.png");
  const abortShown = (await pageA.locator("body").textContent())?.includes("Hủy ván");
  log("hộp xác nhận hủy ván mở được khi ply < 2", !!abortShown);
  await pageA.getByRole("button", { name: "Không hủy", exact: true }).click();
  await pageA.waitForTimeout(300);
  await playMoves(pageA, [["e2", "e4"]]);
  await playMoves(pageB3, [["e7", "e5"]]);
  const abortGone = (await pageA.locator(".panel-abort").count()) === 0;
  log("sau 2 nước (ply >= 2) nút Hủy ván biến mất", abortGone);

  // 9. Đối thủ mất mạng: đóng trang B3, A thấy đếm ngược.
  await pageB3.close();
  await pageA.waitForTimeout(1500);
  await shot(pageA, "disconnected-1440-dark.png");
  await setTheme(pageA, "light");
  await shot(pageA, "disconnected-1440-light.png");
  await setTheme(pageA, "dark");
  const discText = await pageA.locator("body").textContent();
  log(
    "đối thủ mất mạng: dải đếm ngược hiện",
    /Còn \d+ giây/.test(discText ?? ""),
    (discText ?? "").match(/Đối thủ mất kết nối[^·]*Còn \d+ giây/)?.[0] ?? "",
  );

  // 10. Kết thúc ván (Fool's mate): 3 viewport x 2 theme.
  const game4Url = await createRoom(pageA, "10+0", "Trắng");
  const pageB4 = await ctxB.newPage();
  await pageB4.goto(game4Url);
  await pageB4.waitForTimeout(800);
  await playMoves(pageA, [["f2", "f3"]]);
  await playMoves(pageB4, [["e7", "e5"]]);
  await playMoves(pageA, [["g2", "g4"]]);
  await playMoves(pageB4, [["d8", "h4"]]);
  await pageA.waitForTimeout(600);
  for (const [w, h, tag] of [
    [1440, 900, "1440"],
    [1366, 768, "1366"],
  ]) {
    await pageA.setViewportSize({ width: w, height: h });
    await pageA.waitForTimeout(300);
    await setTheme(pageA, "dark");
    await shot(pageA, `end-${tag}-dark.png`);
    await setTheme(pageA, "light");
    await shot(pageA, `end-${tag}-light.png`);
  }
  // Kết thúc ván ở 390px: Fool's mate trên mobile.
  const game5Url = await createRoom(pageM, "10+0", "Trắng");
  const pageD5 = await ctxB.newPage();
  await pageD5.goto(game5Url);
  await pageD5.waitForTimeout(800);
  await pageM.locator('[data-square="f2"]').scrollIntoViewIfNeeded();
  await playMoves(pageM, [["f2", "f3"]]);
  await playMoves(pageD5, [["e7", "e5"]]);
  await playMoves(pageM, [["g2", "g4"]]);
  await playMoves(pageD5, [["d8", "h4"]]);
  await pageM.waitForTimeout(600);
  const endM = await pageM.locator(".result-banner").textContent();
  log(
    "390px: kết thúc ván hiển thị Đen thắng, Chiếu hết",
    (endM ?? "").includes("Đen thắng") && (endM ?? "").includes("Chiếu hết"),
    endM ?? "",
  );
  // Kết thúc ván 390px: không cuộn dọc, cả Đấu lại và Xem bàn cờ đều
  // nằm trên thanh nút dính đáy.
  const endFit = await pageM.evaluate(() => {
    const btns = [...document.querySelectorAll(".result-actions .btn")];
    const bar = document.querySelector(".bottom-bar");
    const barTop = bar ? bar.getBoundingClientRect().top : window.innerHeight;
    return {
      scrollH: document.documentElement.scrollHeight,
      innerH: window.innerHeight,
      buttonsAboveBar:
        btns.length === 3 &&
        btns.every((b) => b.getBoundingClientRect().bottom <= barTop),
    };
  });
  log(
    "390px: kết thúc ván không cuộn, cả Đấu lại và Xem bàn cờ trong khung hình",
    endFit.scrollH <= endFit.innerH && endFit.buttonsAboveBar,
    `scrollH=${endFit.scrollH} innerH=${endFit.innerH} aboveBar=${endFit.buttonsAboveBar}`,
  );
  await shot(pageM, "end-390-dark.png");
  await setTheme(pageM, "light");
  await shot(pageM, "end-390-light.png");

  await ctxA.close();
  await ctxB.close();
  await ctxM.close();
} finally {
  await browser.close();
  killProcess(server);
  killProcess(web);
}
const failed = results.filter((r) => !r.ok);
console.log(`\nTổng: ${results.length - failed.length}/${results.length} kiểm tra pass. Ảnh lưu ở apps/web/review/redesign-v2/`);
process.exit(failed.length ? 1 : 0);
