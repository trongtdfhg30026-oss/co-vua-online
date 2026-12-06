// Probe tái hiện lỗi "giữ quân bị biến mất" (2026-12-06).
// Chạy: node scripts/probe-drag-hold.mjs (server :3001 + web :4173 phải chạy sẵn)
// Đếm img quân trên bàn ở từng giai đoạn: trước khi giữ, giữ 500ms không
// di chuyển, giữa lúc kéo, sau khi thả. Chụp ảnh từng giai đoạn.
import { chromium } from "playwright-core";

const WEB = "http://127.0.0.1:4173";
const OUT = new URL("../apps/web/review/probe-drag/", import.meta.url).pathname;
import { mkdirSync } from "node:fs";
mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const sq = (page, square) => page.locator(`[data-square="${square}"]`);
async function squareCenter(page, square) {
  const box = await sq(page, square).boundingBox();
  if (!box) throw new Error(`Không thấy ô ${square}`);
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}
async function countBoardPieces(page) {
  return page.locator(".board .piece-img").count();
}
async function countAllPieceImgs(page) {
  // img quân trên bàn + bóng kéo (.drag-piece) + bóng animation (.move-anim-piece)
  return {
    board: await countBoardPieces(page),
    ghost: await page.locator(".drag-piece img").count(),
    anim: await page.locator(".move-anim-piece img").count(),
    dragState: await page.locator(".drag-piece").count(),
  };
}
async function report(page, label) {
  const c = await countAllPieceImgs(page);
  const e2has = await sq(page, "e2").locator("img").count();
  console.log(`${label}: board=${c.board} ghost=${c.ghost} anim=${c.anim} dragEl=${c.dragState} e2img=${e2has}`);
  return c;
}

const browser = await chromium.launch();
try {
  // ===== DESKTOP chuột =====
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => console.log("pageerror:", e.message));
  await page.goto(`${WEB}/play`);
  await page.waitForSelector(".chip-row");
  await page.getByRole("button", { name: "Bắt đầu ván", exact: true }).click();
  await page.waitForSelector(".board");
  await sleep(300);
  await report(page, "DESKTOP ban đầu (32 quân)");
  const e2 = await squareCenter(page, "e2");
  const e4 = await squareCenter(page, "e4");

  // 1. Giữ chuột 500ms KHÔNG di chuyển.
  await page.mouse.move(e2.x, e2.y);
  await page.mouse.down();
  await sleep(500);
  await page.screenshot({ path: `${OUT}desktop-hold-500ms.png` });
  await report(page, "DESKTOP giữ 500ms không di chuyển");
  await page.mouse.up();
  await sleep(200);
  await report(page, "DESKTOP sau khi nhả (đã chọn quân)");

  // 2. Kéo chậm e2->e4, chụp giữa đường.
  await page.mouse.move(e2.x, e2.y);
  await page.mouse.down();
  for (let i = 1; i <= 6; i++) {
    await page.mouse.move(e2.x + ((e4.x - e2.x) * i) / 6, e2.y + ((e4.y - e2.y) * i) / 6);
    await sleep(50);
  }
  await page.screenshot({ path: `${OUT}desktop-mid-drag.png` });
  const mid = await report(page, "DESKTOP giữa lúc kéo");
  const ghostBox = await page.locator(".drag-piece").boundingBox().catch(() => null);
  const ptrMid = { x: Math.round((e2.x + e4.x) / 2), y: Math.round((e2.y + e4.y) / 2) };
  // Con trỏ lúc chụp đang ở e4 (i=6); bóng phải ở ngay dưới con trỏ (±40px).
  const ghostCtr = ghostBox ? { x: Math.round(ghostBox.x + ghostBox.width / 2), y: Math.round(ghostBox.y + ghostBox.height / 2) } : null;
  const dist = ghostCtr ? Math.round(Math.hypot(ghostCtr.x - e4.x, ghostCtr.y - e4.y)) : -1;
  console.log(`  ghost box giữa lúc kéo: ${JSON.stringify(ghostBox)} con trỏ e4=(${Math.round(e4.x)},${Math.round(e4.y)}) ghostCtr=${JSON.stringify(ghostCtr)} khoang cach=${dist}px (<=40 la dung)`);
  for (let i = 7; i <= 12; i++) {
    await page.mouse.move(e2.x + ((e4.x - e2.x) * i) / 12, e2.y + ((e4.y - e2.y) * i) / 12);
    await sleep(30);
  }
  await page.mouse.up();
  await sleep(400);
  await report(page, "DESKTOP sau khi thả e4");
  await page.screenshot({ path: `${OUT}desktop-after-drop.png` });
  console.log(`  nước đi: ${(await page.locator(".move-san").allTextContents()).join(" ")}`);

  // 3. Giữ chuột LÂU 2000ms không di chuyển (long-press chuột).
  const e7 = await squareCenter(page, "e7");
  await page.mouse.move(e7.x, e7.y);
  await page.mouse.down();
  await sleep(2000);
  await page.screenshot({ path: `${OUT}desktop-hold-2000ms.png` });
  await report(page, "DESKTOP giữ 2000ms không di chuyển (tốt đen e7)");
  await page.mouse.up();
  await sleep(200);

  // 4. Kéo rồi NHẢ NGOÀI BÀN (kéo ra khỏi bàn cờ rồi nhả).
  const g1 = await squareCenter(page, "g1");
  await page.mouse.move(g1.x, g1.y);
  await page.mouse.down();
  await page.mouse.move(g1.x, g1.y - 200, { steps: 10 });
  await sleep(300);
  await page.screenshot({ path: `${OUT}desktop-drag-out.png` });
  await report(page, "DESKTOP kéo mã g1 ra ngoài bàn");
  await page.mouse.move(100, 100, { steps: 5 });
  await page.mouse.up();
  await sleep(300);
  await report(page, "DESKTOP sau khi nhả ngoài bàn (quân phải còn)");

  // ===== MOBILE touch =====
  const ctxM = await browser.newContext({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });
  const pageM = await ctxM.newPage();
  pageM.on("pageerror", (e) => console.log("mobile pageerror:", e.message));
  await pageM.goto(`${WEB}/play`);
  await pageM.waitForSelector(".chip-row");
  await pageM.getByRole("button", { name: "Bắt đầu ván", exact: true }).click();
  await pageM.waitForSelector(".board");
  await sleep(300);
  await report(pageM, "MOBILE ban đầu (32 quân)");
  const cdp = await ctxM.newCDPSession(pageM);
  const mE2 = await squareCenter(pageM, "e2");
  const mE4 = await squareCenter(pageM, "e4");
  // Long-press 800ms không di chuyển.
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: mE2.x, y: mE2.y, id: 1 }] });
  await sleep(800);
  await pageM.screenshot({ path: `${OUT}mobile-longpress-800ms.png` });
  await report(pageM, "MOBILE long-press 800ms không di chuyển");
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await sleep(200);
  await report(pageM, "MOBILE sau khi nhả long-press");
  // Touch drag e2->e4.
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: mE2.x, y: mE2.y, id: 1 }] });
  for (let i = 1; i <= 10; i++) {
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchMove",
      touchPoints: [{ x: mE2.x + ((mE4.x - mE2.x) * i) / 10, y: mE2.y + ((mE4.y - mE2.y) * i) / 10, id: 1 }],
    });
    await sleep(16);
  }
  await pageM.screenshot({ path: `${OUT}mobile-mid-drag.png` });
  await report(pageM, "MOBILE giữa lúc kéo touch");
  const mGhostBox = await pageM.locator(".drag-piece").boundingBox().catch(() => null);
  const mGhostCtr = mGhostBox ? { x: Math.round(mGhostBox.x + mGhostBox.width / 2), y: Math.round(mGhostBox.y + mGhostBox.height / 2) } : null;
  const mDist = mGhostCtr ? Math.round(Math.hypot(mGhostCtr.x - mE4.x, mGhostCtr.y - mE4.y)) : -1;
  console.log(`  mobile ghostCtr=${JSON.stringify(mGhostCtr)} con trỏ e4=(${Math.round(mE4.x)},${Math.round(mE4.y)}) khoang cach=${mDist}px (<=40 la dung)`);
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await sleep(400);
  await report(pageM, "MOBILE sau khi thả touch e4");
  console.log(`  nước đi mobile: ${(await pageM.locator(".move-san").allTextContents()).join(" ")}`);
  console.log("PROBE XONG");
} finally {
  await browser.close();
}
