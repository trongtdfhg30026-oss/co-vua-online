// Kiểm chứng Giai đoạn 1 v2 bằng Playwright thật. Chạy: node scripts/verify-v2.mjs
// Yêu cầu vite preview đang chạy ở http://localhost:4173
import { chromium } from "playwright-core";

const BASE = "http://localhost:4173";
const OUT = new URL("../apps/web/review/", import.meta.url).pathname;
const results = [];
function log(name, ok, detail = "") {
  results.push({ name, ok, detail });
  console.log(`${ok ? "PASS" : "FAIL"} ${name} ${detail}`);
}

async function squareCenter(page, sq) {
  const box = await page.locator(`[data-square="${sq}"]`).boundingBox();
  if (!box) throw new Error(`không thấy ô ${sq}`);
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

async function clickSquare(page, sq) {
  await page.locator(`[data-square="${sq}"]`).click();
}

async function startGame(page, tc = "10+0") {
  await page.goto(`${BASE}/play`);
  await page.waitForTimeout(400);
  await page.getByRole("button", { name: tc, exact: true }).click();
  await page.getByRole("button", { name: /Bắt đầu ván/ }).click();
  await page.waitForTimeout(300);
}

async function measure(page) {
  return page.evaluate(() => ({
    scrollH: document.documentElement.scrollHeight,
    innerH: window.innerHeight,
    scrollW: document.documentElement.scrollWidth,
    innerW: window.innerWidth,
  }));
}

const browser = await chromium.launch();
try {
  // 1. Bố cục 1440x900: trạng thái setup và sau 5 nước
  {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await page.goto(`${BASE}/play`);
    await page.waitForTimeout(500);
    let m = await measure(page);
    log("1440x900 setup không cuộn dọc", m.scrollH <= m.innerH, `scrollH=${m.scrollH} innerH=${m.innerH}`);
    await page.screenshot({ path: `${OUT}play-1440x900-v2.png` });
    await page.getByRole("button", { name: "10+0", exact: true }).click();
    await page.getByRole("button", { name: /Bắt đầu ván/ }).click();
    await page.waitForTimeout(300);
    for (const [from, to] of [["e2", "e4"], ["e7", "e5"], ["g1", "f3"], ["b8", "c6"], ["f1", "c4"]]) {
      await clickSquare(page, from);
      await clickSquare(page, to);
      await page.waitForTimeout(120);
    }
    const moves = await page.locator(".move-san").allTextContents();
    log("1440x900 chơi 5 nước bằng click", moves.join(" ").includes("e4") && moves.join(" ").includes("Bc4"), moves.join(" "));
    m = await measure(page);
    log("1440x900 sau 5 nước không cuộn dọc", m.scrollH <= m.innerH, `scrollH=${m.scrollH} innerH=${m.innerH}`);
    await page.screenshot({ path: `${OUT}play-1440x900-v2.png` });
    // Lật bàn: a1 vẫn tối, h1 vẫn sáng theo tên ô
    // Nút Lật bàn có 2 bản sao trong DOM (cột phải + thanh đáy mobile,
    // bản mobile display:none trên desktop): giới hạn trong cột phải.
    await page.locator(".panel-actions").getByRole("button", { name: /Lật bàn/ }).click();
    await page.waitForTimeout(200);
    const a1 = await page.locator('[data-square="a1"]').getAttribute("class");
    const h1 = await page.locator('[data-square="h1"]').getAttribute("class");
    log("bàn lật: a1 vẫn tối, h1 vẫn sáng", a1.includes("square-dark") && h1.includes("square-light"), `a1=${a1} h1=${h1}`);
    await page.screenshot({ path: `${OUT}play-1440-flipped-v2.png` });
    await page.close();
  }

  // 2. Bố cục 1366x768
  {
    const page = await browser.newPage({ viewport: { width: 1366, height: 768 } });
    await startGame(page, "10+0");
    await clickSquare(page, "e2");
    await clickSquare(page, "e4");
    await page.waitForTimeout(200);
    const m = await measure(page);
    log("1366x768 sau 1 nước không cuộn dọc", m.scrollH <= m.innerH, `scrollH=${m.scrollH} innerH=${m.innerH}`);
    await page.screenshot({ path: `${OUT}play-1366x768-v2.png` });
    await page.close();
  }

  // 3. Mobile 390
  {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    await page.goto(`${BASE}/play`);
    await page.waitForTimeout(500);
    const m = await measure(page);
    log("390 không tràn ngang", m.scrollW <= m.innerW, `scrollW=${m.scrollW} innerW=${m.innerW}`);
    await page.screenshot({ path: `${OUT}play-390-v2.png` });
    await page.close();
  }

  // 4. Đồng hồ chạy thật ở 1+0: đọc đồng hồ TRẮNG (bên đến lượt đầu),
  // không đọc đồng hồ Đen ở trên cùng (chưa tới lượt nên đứng yên).
  {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await startGame(page, "1+0");
    const whiteClock = page.locator('[aria-label^="Đồng hồ Trắng"]');
    const before = await whiteClock.textContent();
    await page.waitForTimeout(2600);
    const after = await whiteClock.textContent();
    log("đồng hồ Trắng 1+0 giảm sau 2.6 giây thật", after !== "01:00" && /00:5[678]/.test(after ?? ""), `trước=${before} sau=${after}`);
    await page.screenshot({ path: `${OUT}clock-running-v2.png` });
    await page.close();
  }

  // 5. Mũi tên chuột phải và tô ô
  {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await startGame(page, "10+0");
    const e2 = await squareCenter(page, "e2");
    const e4 = await squareCenter(page, "e4");
    await page.mouse.move(e2.x, e2.y);
    await page.mouse.down({ button: "right" });
    await page.mouse.move(e4.x, e4.y, { steps: 5 });
    await page.mouse.up({ button: "right" });
    await page.waitForTimeout(200);
    const lines = await page.locator(".board-arrow-layer line").count();
    log("chuột phải kéo e2-e4 vẽ mũi tên", lines === 1, `lines=${lines}`);
    const e5 = await squareCenter(page, "e5");
    await page.mouse.click(e5.x, e5.y, { button: "right" });
    await page.waitForTimeout(200);
    const e5Class = await page.locator('[data-square="e5"]').getAttribute("class");
    log("chuột phải bấm một ô thì tô ô", (e5Class ?? "").includes("square-arrow-highlight"), `e5=${e5Class}`);
    await page.close();
  }

  // 6. Cảm ứng: tap để đi, và kéo bằng CDP touch
  {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
    const page = await ctx.newPage();
    await startGame(page, "10+0");
    // Sau khi bấm "Bắt đầu ván", trang trên mobile đã cuộn xuống thẻ chọn
    // thể thức nên bàn cờ nằm ngoài viewport; phải cuộn bàn vào giữa khung
    // hình trước khi tap. Chỉ cuộn riêng e2 vào khung hình là chưa đủ:
    // e2 có thể nằm sát mép trên khiến e4 (cao hơn 2 ô) rơi ngoài viewport
    // và tap trượt.
    await page.evaluate(() => {
      document.querySelector(".board-wrap")?.scrollIntoView({ block: "center" });
    });
    await page.waitForTimeout(200);
    const e2 = await squareCenter(page, "e2");
    const e4 = await squareCenter(page, "e4");
    await page.touchscreen.tap(e2.x, e2.y);
    await page.waitForTimeout(150);
    await page.touchscreen.tap(e4.x, e4.y);
    await page.waitForTimeout(300);
    const moves = await page.locator(".move-san").allTextContents();
    log("cảm ứng tap e2 rồi e4 đi được nước", moves.join(" ").includes("e4"), moves.join(" "));
    // Kéo cảm ứng e7-e5 qua CDP Input.dispatchTouchEvent
    await page.evaluate(() => {
      document.querySelector(".board-wrap")?.scrollIntoView({ block: "center" });
    });
    await page.waitForTimeout(200);
    const e7 = await squareCenter(page, "e7");
    const e5 = await squareCenter(page, "e5");
    const cdp = await ctx.newCDPSession(page);
    const touch = async (type, x, y) => {
      await cdp.send("Input.dispatchTouchEvent", { type, touchPoints: [{ x, y, id: 1 }] });
    };
    await touch("touchStart", e7.x, e7.y);
    for (let i = 1; i <= 5; i += 1) {
      await touch("touchMove", e7.x + ((e5.x - e7.x) * i) / 5, e7.y + ((e5.y - e7.y) * i) / 5);
      await page.waitForTimeout(30);
    }
    await touch("touchEnd", e5.x, e5.y);
    await page.waitForTimeout(300);
    const moves2 = await page.locator(".move-san").allTextContents();
    log("cảm ứng kéo e7-e5 đi được nước", moves2.join(" ").includes("e5"), moves2.join(" "));
    await ctx.close();
  }
} finally {
  await browser.close();
}
const failed = results.filter((r) => !r.ok);
console.log(`\nTổng: ${results.length - failed.length}/${results.length} kiểm tra Playwright pass.`);
process.exit(failed.length ? 1 : 0);
