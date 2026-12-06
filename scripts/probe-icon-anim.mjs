// Probe: (1) mọi icon <img class=icon> tải được; (2) animation nước đi mượt,
// không bóng ma kẹt; đo thời gian quân tới ô đích.
import { chromium } from "playwright-core";

const WEB = "http://127.0.0.1:4173";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const browser = await chromium.launch();
try {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();

  // 1) Icon trên các màn chính.
  for (const path of ["/", "/play", "/login", "/analysis"]) {
    await page.goto(`${WEB}${path}`);
    await sleep(600);
    const bad = await page.evaluate(() => {
      const imgs = [...document.querySelectorAll("img.icon, .icon img, img[class*='icon']")];
      return imgs
        .filter((img) => !img.complete || img.naturalWidth === 0)
        .map((img) => img.getAttribute("src") ?? img.alt ?? "?");
    });
    const total = await page.evaluate(() => document.querySelectorAll("img.icon").length);
    console.log(`${path}: icon <img> = ${total}, loi = ${bad.length}`, bad.length ? bad : "");
  }

  // 2) Animation: ván tại chỗ, click-to-move rồi đo bóng ma.
  await page.goto(`${WEB}/play`);
  await page.waitForSelector(".chip-row");
  await page.getByRole("button", { name: "Bắt đầu ván", exact: true }).click();
  await page.waitForSelector(".board");
  const sq = (s) => page.locator(`[data-square="${s}"]`);
  async function countAnim() {
    return page.evaluate(() => document.querySelectorAll(".move-anim-piece").length);
  }
  async function countPieces() {
    return page.evaluate(() => document.querySelectorAll(".square img.piece-img").length);
  }
  // Click-to-move e2->e4: bấm e2, đo bóng ma ngay sau khi bấm e4.
  await sq("e2").click();
  const t0 = Date.now();
  await sq("e4").click();
  const atClick = await countAnim();
  await sleep(80);
  const at80 = await countAnim();
  await sleep(250);
  const at330 = await countAnim();
  const piecesAfter = await countPieces();
  console.log(`click-to-move e2-e4: bong ma ngay sau click=${atClick}, sau 80ms=${at80}, sau 330ms=${at330} (phai ve 0), quan tren ban=${piecesAfter} (phai 32)`);
  // Nước đối thủ e7->e5: bấm 2 ô, bóng ma phải biến mất < 500ms.
  await sq("e7").click();
  await sq("e5").click();
  await sleep(60);
  console.log("nuoc doi thu e7-e5: bong ma sau 60ms =", await countAnim());
  await sleep(300);
  console.log("nuoc doi thu e7-e5: bong ma sau 360ms =", await countAnim(), "(phai 0), quan =", await countPieces());
  // Bắt quân: Nf3, Nc6, rồi Nxe5 — kiểm tra không nhân đôi quân.
  await sq("g1").click();
  await sq("f3").click();
  await sleep(300);
  await sq("b8").click();
  await sq("c6").click();
  await sleep(300);
  await sq("f3").click();
  await sq("e5").click();
  await sleep(300);
  console.log("sau Nxe5: quan =", await countPieces(), "(phai 31), bong ma =", await countAnim());
  console.log("XONG");
} finally {
  await browser.close();
}
