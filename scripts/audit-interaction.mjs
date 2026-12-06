// Kiểm chứng tương tác thật (audit 2026-12-05): chạy server + web thật,
// dùng 2 trình duyệt Chromium, bấm mọi nút, kéo thả và đi đủ ván (kể cả
// phong cấp / nhập thành / bắt tốt qua đường), đo kẹt/đơ, chụp ảnh mới.
// Chạy: node scripts/audit-interaction.mjs (từ thư mục gốc dự án)
// Kết quả: in ra từng check PASS/FAIL + ghi apps/web/review/audit/report.json
// Yêu cầu: build web/server mới nhất trước khi chạy; cổng 3001/4173 phải trống.
import { spawn } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { chromium } from "playwright-core";

const WEB = "http://127.0.0.1:4173";
const SERVER = "http://127.0.0.1:3001";
const OUT = new URL("../apps/web/review/audit/", import.meta.url).pathname;
mkdirSync(OUT, { recursive: true });
const results = [];
const consoleErrors = [];
function log(name, ok, detail = "") {
  results.push({ name, ok, detail });
  console.log(`${ok ? "PASS" : "FAIL"} ${name} ${detail}`);
}
function check(name, cond, detail = "") {
  log(name, !!cond, detail);
  return !!cond;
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
async function waitFor(url, timeoutMs = 30000) {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // chưa lên, thử lại
    }
    if (Date.now() > deadline) throw new Error(`Timeout chờ ${url}`);
    await new Promise((r) => setTimeout(r, 500));
  }
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function trackPage(page, label) {
  page.on("console", (msg) => {
    if (msg.type() === "error") consoleErrors.push(`${label}: ${msg.text()}`);
  });
  page.on("pageerror", (err) => consoleErrors.push(`${label} pageerror: ${err.message}`));
  page.on("requestfailed", (req) =>
    consoleErrors.push(`${label} requestfailed: ${req.url()} ${req.failure()?.errorText ?? ""}`),
  );
}

const sq = (page, square) => page.locator(`[data-square="${square}"]`);
async function squareCenter(page, square) {
  const box = await sq(page, square).boundingBox();
  if (!box) throw new Error(`Không thấy ô ${square}`);
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}
async function moveSans(page) {
  return page.locator(".move-san").allTextContents();
}
async function hasPiece(page, square, alt) {
  return (await sq(page, square).locator(`img[alt="${alt}"]`).count()) === 1;
}
async function clickMove(page, from, to) {
  await sq(page, from).click();
  await sq(page, to).click();
}
async function dragMove(page, from, to) {
  const a = await squareCenter(page, from);
  const b = await squareCenter(page, to);
  const t0 = Date.now();
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  const samples = [];
  for (let i = 1; i <= 12; i++) {
    const x = a.x + ((b.x - a.x) * i) / 12;
    const y = a.y + ((b.y - a.y) * i) / 12;
    await page.mouse.move(x, y);
    if (i === 6) {
      const ghost = await page.locator(".drag-piece").boundingBox().catch(() => null);
      samples.push(ghost ? { x: Math.round(ghost.x), y: Math.round(ghost.y) } : null);
    }
  }
  await page.mouse.up();
  return { ms: Date.now() - t0, ghostSamples: samples };
}
// Bấm mọi nút đang hiện trên trang và kiểm tra điểm giữa nút có bị lớp
// khác che không (elementFromPoint phải trúng chính nút hoặc con của nó).
async function auditButtons(page, label) {
  const bad = [];
  const buttons = page.locator("button:visible, [role='button']:visible");
  const count = await buttons.count();
  for (let i = 0; i < count; i++) {
    const el = buttons.nth(i);
    const box = await el.boundingBox().catch(() => null);
    if (!box || box.width < 2 || box.height < 2) continue;
    const text = ((await el.textContent().catch(() => "")) ?? "").trim().slice(0, 30);
    const aria = (await el.getAttribute("aria-label").catch(() => "")) ?? "";
    const name = text || aria || el.toString().slice(0, 40);
    const disabled = await el.isDisabled().catch(() => false);
    const hit = await page.evaluate(
      ({ x, y }) => {
        const elAt = document.elementFromPoint(x, y);
        return elAt ? elAt.tagName + "." + (elAt.className?.toString().split(" ")[0] ?? "") : "none";
      },
      { x: box.x + box.width / 2, y: box.y + box.height / 2 },
    );
    const handle = await el.evaluateHandle((node) => node);
    const isHit = await page.evaluate(
      ({ node, x, y }) => {
        const elAt = document.elementFromPoint(x, y);
        return !!elAt && (elAt === node || node.contains(elAt));
      },
      { node: handle, x: box.x + box.width / 2, y: box.y + box.height / 2 },
    ).catch(() => false);
    if (!isHit) bad.push(`${name} (điểm giữa trúng ${hit}, disabled=${disabled})`);
  }
  log(`nút bấm được, không bị che: ${label}`, bad.length === 0, bad.length ? `${count} nút, che: ${bad.join(" | ")}` : `${count} nút đều bấm được`);
  return bad;
}
async function noHorizontalOverflow(page, label) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  log(`không tràn ngang: ${label}`, overflow <= 0, overflow > 0 ? `tràn ${overflow}px` : "");
}
async function noPageScroll(page, label) {
  const over = await page.evaluate(
    () => document.documentElement.scrollHeight - window.innerHeight,
  );
  log(`không cuộn dọc trang: ${label}`, over <= 0, over > 0 ? `cuộn ${over}px` : "");
}
// Icon hiển thị thật (hồi quy lỗi icon vô hình 2026-12-06): icon Lucide
// render SVG inline nên stroke="currentColor" kế thừa màu chữ của nút
// chứa nó. Kiểm tra bằng computed style: màu chữ của svg phải tương phản
// >= 4.5:1 với nền của nút chứa nó (nền trong suốt thì lấy tổ tiên gần
// nhất có nền). Đồng thời khẳng định không còn <img class="icon">: SVG
// trong <img> là document riêng, currentColor về đen, không kế thừa.
async function auditIcons(page, label) {
  const res = await page.evaluate(() => {
    const parse = (s) => {
      const m = (s ?? "").match(/rgba?\(([^)]+)\)/);
      if (!m) return null;
      const [r, g, b, a = 1] = m[1].split(",").map(Number);
      return [r, g, b, a];
    };
    const lum = ([r, g, b]) => {
      const f = (c) => {
        c /= 255;
        return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
      };
      return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
    };
    const contrast = (a, b) => {
      const l1 = lum(a);
      const l2 = lum(b);
      return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
    };
    const bgOf = (el) => {
      let node = el;
      while (node) {
        const c = parse(getComputedStyle(node).backgroundColor);
        if (c && c[3] > 0) return c.slice(0, 3);
        node = node.parentElement;
      }
      return [255, 255, 255];
    };
    const items = [];
    for (const svg of document.querySelectorAll(".icon svg, .icon-sm svg")) {
      const box = svg.getBoundingClientRect();
      if (box.width < 2 || box.height < 2) continue;
      const host = svg.closest("button, a, [role='button']") ?? svg.parentElement;
      const fg = parse(getComputedStyle(svg).color);
      const bg = bgOf(host);
      if (!fg) continue;
      const ratio = contrast(fg.slice(0, 3), bg);
      const name =
        host.getAttribute("aria-label") ??
        (host.textContent ?? "").trim().slice(0, 24) ??
        svg.parentElement.className;
      items.push({ name, ratio: Math.round(ratio * 100) / 100 });
    }
    return {
      imgIcons: document.querySelectorAll("img.icon, img.icon-sm").length,
      inlineIcons: items.length,
      items: items.sort((a, b) => a.ratio - b.ratio),
    };
  });
  log(
    `icon không còn render bằng <img>: ${label}`,
    res.imgIcons === 0,
    `img.icon=${res.imgIcons}`,
  );
  const worst = res.items[0];
  log(
    `icon SVG inline tương phản >= 4.5:1 với nền nút: ${label}`,
    res.inlineIcons > 0 && res.items.every((i) => i.ratio >= 4.5),
    res.inlineIcons === 0
      ? "không thấy icon inline nào"
      : `${res.inlineIcons} icon, thấp nhất ${worst.name} ${worst.ratio}:1`,
  );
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
async function loginViaUi(page, username) {
  await page.goto(`${WEB}/login`);
  await page.getByLabel("Tên đăng nhập", { exact: true }).fill(username);
  await page.getByLabel("Mật khẩu", { exact: true }).fill("matkhau123");
  await page.getByRole("button", { name: "Đăng nhập", exact: true }).click();
  await page.waitForURL(`${WEB}/`, { timeout: 10000 });
}

const stamp = String(Date.now()).slice(-6);
const userA = `audit${stamp}a`;
const userB = `audit${stamp}b`;

const server = startProcess("node", ["dist/index.js"], "apps/server", {
  DATABASE_URL: databaseUrl(),
  PORT: "3001",
});
const web = startProcess("npx", ["vite", "preview", "--port", "4173", "--host", "127.0.0.1"], "apps/web");

const browser = await chromium.launch();
try {
  await waitFor(`${SERVER}/health`);
  await waitFor(`${WEB}/`);

  // Trang desktop dùng chung cho mục desktop và mục chụp giao diện sáng.
  let page = null;

  // ================= DESKTOP 1440x900 =================
  // Mỗi mục bọc try/catch riêng: một lỗi ngoài dự kiến không giết các mục sau.
  try {
  const ctxD = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  page = await ctxD.newPage();
  trackPage(page, "desktop");
  await page.goto(`${WEB}/`);
  await page.waitForSelector(".format-grid");
  await page.screenshot({ path: `${OUT}home-1440-dark.png` });
  check("trang chủ tải đủ 3 thể thức", (await page.locator(".format-card").count()) === 3);
  await auditButtons(page, "trang chủ desktop");
  await auditIcons(page, "trang chủ desktop tối");
  await noHorizontalOverflow(page, "trang chủ desktop");
  await noPageScroll(page, "trang chủ desktop");

  // ---- Ván tại chỗ: nhập thành, bắt tốt qua đường, phong cấp, hoàn tác ----
  await page.getByRole("link", { name: "Chơi tại chỗ" }).click();
  await page.waitForSelector(".chip-row");
  await page.getByRole("button", { name: "Bắt đầu ván", exact: true }).click();
  await page.waitForSelector(".board");
  await auditButtons(page, "ván tại chỗ desktop");
  // Nhập thành: e4 e5 Nf3 Nc6 Bc4 Bc5 O-O (click-to-move).
  for (const [from, to] of [["e2", "e4"], ["e7", "e5"], ["g1", "f3"], ["b8", "c6"], ["f1", "c4"], ["f8", "c5"]]) {
    await clickMove(page, from, to);
  }
  await clickMove(page, "e1", "g1");
  await sleep(300);
  check(
    "nhập thành O-O: vua sang g1, xe sang f1",
    (await hasPiece(page, "g1", "Vua trắng")) && (await hasPiece(page, "f1", "Xe trắng")) && !(await hasPiece(page, "e1", "Vua trắng")),
    (await moveSans(page)).join(" "),
  );
  // Đầu hàng -> Ván mới -> bắt tốt qua đường.
  await page.getByRole("button", { name: "Đầu hàng", exact: true }).first().click();
  await page.getByRole("button", { name: "Đầu hàng", exact: true }).last().click();
  await sleep(300);
  await page.getByRole("button", { name: "Ván mới", exact: true }).click();
  await sleep(300);
  for (const [from, to] of [["e2", "e4"], ["a7", "a6"], ["e4", "e5"], ["d7", "d5"]]) {
    await clickMove(page, from, to);
  }
  await clickMove(page, "e5", "d6");
  await sleep(300);
  check(
    "bắt tốt qua đường exd6: tốt trắng đứng d6, tốt đen d5 biến mất",
    (await hasPiece(page, "d6", "Tốt trắng")) && !(await sq(page, "d5").locator("img").count()),
    (await moveSans(page)).join(" "),
  );
  // Hoàn tác 1 nước rồi đi lại: bàn không kẹt.
  await page.getByRole("button", { name: "Hoàn tác", exact: true }).first().click();
  await sleep(200);
  check("hoàn tác: tốt trắng về lại e5", await hasPiece(page, "e5", "Tốt trắng"));
  await clickMove(page, "e5", "d6");
  await sleep(200);
  check("đi lại sau hoàn tác: exd6 vẫn ăn được", await hasPiece(page, "d6", "Tốt trắng"));
  // Lật bàn + âm thanh.
  const firstBefore = await page.locator(".square").first().getAttribute("data-square");
  await page.getByRole("button", { name: "Lật bàn", exact: true }).first().click();
  await sleep(200);
  const firstAfter = await page.locator(".square").first().getAttribute("data-square");
  check("lật bàn đổi hướng (ô đầu a8 -> h1)", firstBefore === "a8" && firstAfter === "h1", `${firstBefore} -> ${firstAfter}`);
  await page.getByRole("button", { name: "Lật bàn", exact: true }).first().click();
  const soundBtn = page.getByRole("button", { name: /âm thanh/i }).first();
  const pressedBefore = await soundBtn.getAttribute("aria-pressed");
  await soundBtn.click();
  const pressedAfter = await soundBtn.getAttribute("aria-pressed");
  check("nút âm thanh đổi trạng thái khi bấm", pressedBefore !== pressedAfter, `${pressedBefore} -> ${pressedAfter}`);
  await soundBtn.click();
  await auditIcons(page, "ván tại chỗ desktop tối");
  await page.screenshot({ path: `${OUT}local-1440-dark.png` });

  // Phong cấp: a4 b5 axb5 a6 bxa6 Nf6 a7 d5 axb8=Q (click-to-move + hộp chọn).
  await page.getByRole("button", { name: "Đầu hàng", exact: true }).first().click();
  await page.getByRole("button", { name: "Đầu hàng", exact: true }).last().click();
  await sleep(300);
  await page.getByRole("button", { name: "Ván mới", exact: true }).click();
  await sleep(300);
  for (const [from, to] of [["a2", "a4"], ["b7", "b5"], ["a4", "b5"], ["a7", "a6"], ["b5", "a6"], ["g8", "f6"], ["a6", "a7"], ["d7", "d5"]]) {
    await clickMove(page, from, to);
  }
  await sq(page, "a7").click();
  await sq(page, "b8").click();
  await sleep(300);
  const dialogVisible = await page.locator(".dialog").count();
  check("hộp phong cấp hiện khi tốt tới hàng cuối", dialogVisible === 1, `dialog count=${dialogVisible}`);
  await page.screenshot({ path: `${OUT}promotion-1440-dark.png` });
  // BUG đã biết (2026-12-05): bấm Hủy để hộp đóng rồi bấm lại a7 phải mở lại hộp.
  await page.getByRole("button", { name: "Hủy", exact: true }).click();
  await sleep(200);
  await sq(page, "a7").click();
  await sq(page, "b8").click();
  await sleep(300);
  const dialogReopened = await page.locator(".dialog").count();
  check("hủy phong cấp rồi bấm lại a7-b8: hộp mở lại (không kẹt)", dialogReopened === 1, `dialog count=${dialogReopened}`);
  // Bền hơn: nếu hộp không mở (lỗi phong cấp chưa sửa) thì ghi FAIL rồi
  // chạy tiếp, không để một click timeout giết cả audit.
  // Lưu ý: nút "Hậu" chứa <img alt="Hậu trắng"> nên accessible name đầy
  // đủ là "Hậu trắng Hậu", và các ô d1/d8 cũng chứa "Hậu" trong tên —
  // getByRole("Hậu") khớp 3 phần tử. Chọn đúng nút phong cấp bằng class.
  if ((await page.locator(".dialog").count()) === 1) {
    await page.locator(".promotion-btn").first().click();
    await sleep(300);
    const sans = await moveSans(page);
    check(
      "phong cấp thành Hậu: nước cuối axb8=Q, hậu trắng đứng b8",
      sans[sans.length - 1] === "axb8=Q" && (await hasPiece(page, "b8", "Hậu trắng")),
      sans.join(" "),
    );
  } else {
    log("phong cấp thành Hậu: không có hộp để bấm", false, "dialog count=0, bỏ qua bước này để audit chạy tiếp");
  }
  // Xin hòa -> Từ chối, rồi Đồng ý.
  await page.getByRole("button", { name: "Xin hòa", exact: true }).first().click();
  await sleep(200);
  check("hộp xin hòa hiện (ván tại chỗ)", (await page.locator(".dialog").count()) === 1);
  await page.getByRole("button", { name: "Từ chối", exact: true }).click();
  await sleep(200);
  check("từ chối hòa: ván tiếp tục, không có bảng kết quả", (await page.locator(".result-banner").count()) === 0);
  await page.getByRole("button", { name: "Xin hòa", exact: true }).first().click();
  await sleep(200);
  await page.getByRole("button", { name: "Đồng ý hòa", exact: true }).click();
  await sleep(300);
  check("đồng ý hòa: bảng kết quả hiện Hòa", (await page.locator(".result-title").first().textContent())?.includes("Hòa") ?? false);
  await page.screenshot({ path: `${OUT}end-1440-dark.png` });
  await noPageScroll(page, "màn kết thúc ván tại chỗ 1440x900");
  await auditButtons(page, "màn kết thúc ván tại chỗ");

  // ---- Kéo thả + độ trễ click-to-move (ván tại chỗ mới) ----
  await page.getByRole("button", { name: "Ván mới", exact: true }).click();
  await sleep(300);
  const drag = await dragMove(page, "e2", "e4");
  await sleep(300);
  const dragSans = await moveSans(page);
  check(
    "kéo thả e2-e4: nước đi ăn, bóng quân theo con trỏ giữa đường",
    dragSans[0] === "e4" && drag.ghostSamples[0] !== null,
    `drag ${drag.ms}ms, ghost=${JSON.stringify(drag.ghostSamples)}, sans=${dragSans.join(" ")}`,
  );
  const t0 = Date.now();
  await clickMove(page, "e7", "e5");
  await page.waitForFunction(() => document.querySelectorAll(".move-san").length >= 2, undefined, { timeout: 5000 });
  const clickLatency = Date.now() - t0;
  log(`độ trễ click-to-move tới khi nước hiện (ván tại chỗ)`, clickLatency < 300, `${clickLatency}ms`);
  // Hồi quy lỗi 8a (giữ quân bị biến mất, 2026-12-06): nguyên nhân gốc
  // là .drag-piece dùng position:fixed nhưng không có left/top nên bóng
  // kéo rơi khỏi viewport. Kéo chỉ bắt đầu sau khi di chuyển > 8px
  // (giữ yên không kéo thì quân vẫn nằm nguyên trên ô, đúng hành vi),
  // nên kéo nhẹ 20px rồi giữ 500ms: quân trên bàn 31 (quân đang giữ
  // ẩn ở ô gốc đúng logic) + 1 bóng kéo, bóng kéo phải nằm dưới con
  // trỏ (<=40px).
  const holdFrom = await squareCenter(page, "g1");
  await page.mouse.move(holdFrom.x, holdFrom.y);
  await page.mouse.down();
  await page.mouse.move(holdFrom.x + 20, holdFrom.y + 12, { steps: 3 });
  await sleep(500);
  const holdCounts = await page.evaluate(() => ({
    board: document.querySelectorAll(".board .piece-img").length,
    ghost: document.querySelectorAll(".drag-piece img").length,
  }));
  const holdGhostCtr = await page.evaluate(() => {
    const g = document.querySelector(".drag-piece");
    if (!g) return null;
    const r = g.getBoundingClientRect();
    return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
  });
  const holdDist = holdGhostCtr ? Math.round(Math.hypot(holdGhostCtr.x - (holdFrom.x + 20), holdGhostCtr.y - (holdFrom.y + 12))) : -1;
  await page.mouse.up();
  check(
    "giữ quân 500ms sau khi kéo nhẹ: đủ 32 quân thấy được, bóng kéo dưới con trỏ",
    holdCounts.board === 31 && holdCounts.ghost === 1 && holdDist >= 0 && holdDist <= 40,
    `tren ban=${holdCounts.board} bong=${holdCounts.ghost} khoang cach=${holdDist}px`,
  );

  } catch (err) {
    log("mục desktop 1440x900 lỗi ngoài dự kiến", false, err instanceof Error ? err.message : String(err));
  }

  // ================= ONLINE 2 TRÌNH DUYỆT (desktop) =================
  try {
  const ctxA = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const ctxB = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const pageA = await ctxA.newPage();
  const pageB = await ctxB.newPage();
  trackPage(pageA, "online-A");
  trackPage(pageB, "online-B");
  await pageA.goto(`${WEB}/`);
  await pageA.locator(".segmented").getByRole("button", { name: "Trắng", exact: true }).click();
  await pageA.getByRole("button", { name: "Tạo phòng", exact: true }).click();
  await pageA.waitForURL(/\/play\/online\//, { timeout: 10000 });
  const gameId = pageA.url().split("/play/online/")[1];
  // Chờ server trả gameState (trạng thái chờ) rồi mới đếm: check ngay sau
  // navigate sẽ race với socket join và FAIL oan.
  await pageA.waitForSelector(".wait-status", { timeout: 10000 });
  check("tạo phòng online: vào được phòng chờ", (await pageA.locator(".wait-status").count()) === 1, gameId);
  await pageB.goto(`${WEB}/play/online/${gameId}`);
  await pageB.waitForSelector(".board", { timeout: 10000 });
  await pageA.waitForFunction(
    () => document.querySelector(".turn-line")?.textContent?.includes("Lượt đi: Trắng"),
    undefined,
    { timeout: 10000 },
  );
  check("khách vào link mời: ván bắt đầu, tới lượt Trắng", true, gameId);
  await auditButtons(pageA, "ván online (Trắng) desktop");
  await auditButtons(pageB, "ván online (Đen) desktop");
  await pageA.screenshot({ path: `${OUT}online-1440-dark.png` });
  // Bằng chứng xác định của optimistic UI: cắt mạng của A TRƯỚC khi đi —
  // nước hiện ngay mà chưa thể có xác nhận server (server không nhận được
  // gì khi mất mạng), nên thời gian đo được là thuần thời gian hiển thị
  // phía client. Sau đó nối mạng lại: socket.io gửi nốt nước đã đệm,
  // server xác nhận, B thấy f3.
  await ctxA.setOffline(true);
  await sleep(1500);
  await sq(pageA, "f2").click();
  const tMove0 = Date.now();
  await sq(pageA, "f3").click();
  await pageA.waitForFunction(() => document.querySelectorAll(".move-san").length >= 1, undefined, { timeout: 5000 });
  const onlineLatency = Date.now() - tMove0;
  log("độ trễ nước đi online (optimistic UI, <100ms)", onlineLatency < 100, `${onlineLatency}ms (nước hiện khi đang mất mạng, trước mọi xác nhận server)`);
  await ctxA.setOffline(false);
  await pageB.waitForFunction(() => document.querySelectorAll(".move-san").length >= 1, undefined, { timeout: 10000 });
  check("đồng bộ nước đi: B thấy f3 của A", (await moveSans(pageB))[0] === "f3");
  // Fool's mate: e5, g4, Qh4#. Chờ 10s (như các chờ khác trong mục này):
  // dưới CPU chia sẻ, click + đồng bộ qua socket có thể chậm hơn 5s
  // và làm FAIL oan dù nước đi vẫn đúng.
  await clickMove(pageB, "e7", "e5");
  await pageA.waitForFunction(() => document.querySelectorAll(".move-san").length >= 2, undefined, { timeout: 10000 });
  await clickMove(pageA, "g2", "g4");
  await pageB.waitForFunction(() => document.querySelectorAll(".move-san").length >= 3, undefined, { timeout: 10000 });
  await clickMove(pageB, "d8", "h4");
  await pageA.waitForFunction(() => document.querySelector(".result-title"), undefined, { timeout: 10000 });
  check(
    "chiếu hết Fool's mate: bảng kết quả hiện ở cả hai bên",
    (await pageA.locator(".result-title").first().textContent())?.includes("Đen thắng") &&
      (await pageB.locator(".result-title").first().textContent())?.includes("Đen thắng"),
    (await moveSans(pageA)).join(" "),
  );
  // Hồi quy: nước lạc quan vừa được server xác nhận không được hiện nhầm
  // dải "Không đồng bộ" (trước đây displayMoves nhân đôi SAN rồi dải
  // báo lỗi dính lại tới hết ván dù ván vẫn đúng).
  for (const [label, pg] of [["A", pageA], ["B", pageB]]) {
    const strips = await pg.locator(".state-strip").allTextContents();
    check(
      `không hiện nhầm dải lỗi đồng bộ sau khi ván kết thúc (${label})`,
      !strips.some((t) => t.includes("Không đồng bộ")),
      strips.join(" | "),
    );
  }
  await pageB.screenshot({ path: `${OUT}online-end-1440-dark.png` });
  // Đấu lại: A đề nghị, B đồng ý -> ván mới, đổi màu.
  await pageA.getByRole("button", { name: "Đấu lại", exact: true }).click();
  await pageB.waitForSelector(".dialog", { timeout: 5000 });
  check("đối thủ nhận được đề nghị đấu lại", true);
  await pageB.getByRole("button", { name: "Đồng ý đấu lại", exact: true }).click();
  await pageA.waitForFunction(
    (oldId) => window.location.pathname.includes("/play/online/") && !window.location.pathname.includes(oldId),
    gameId,
    { timeout: 10000 },
  );
  const gameId2 = pageA.url().split("/play/online/")[1];
  check("đấu lại: vào ván mới (gameId đổi)", gameId2 !== gameId, gameId2);
  await pageB.waitForFunction(
    () => document.querySelector(".turn-line")?.textContent?.includes("Lượt đi: Trắng"),
    undefined,
    { timeout: 10000 },
  );
  const lineA2 = (await pageA.locator(".turn-line").textContent()) ?? "";
  const lineB2 = (await pageB.locator(".turn-line").textContent()) ?? "";
  check("đấu lại đổi màu: A thành Đen, B thành Trắng", lineA2.includes("Bạn là quân Đen") && lineB2.includes("Bạn là quân Trắng"), `${lineA2} | ${lineB2}`);
  // Premove: A (Đen) đặt e7-e5 khi chưa tới lượt; B đi e4 -> premove tự chạy.
  await sq(pageA, "e7").click();
  await sq(pageA, "e5").click();
  await sleep(300);
  const premoveText = (await pageA.locator(".turn-line").textContent()) ?? "";
  check("premove: hiện chữ chờ khi đặt nước trước lượt", premoveText.includes("Premove đang chờ: e7-e5"), premoveText);
  await clickMove(pageB, "e2", "e4");
  await pageA.waitForFunction(() => document.querySelectorAll(".move-san").length >= 2, undefined, { timeout: 5000 });
  check("premove tự chạy khi tới lượt: e5 xuất hiện sau e4", (await moveSans(pageA)).join(" ") === "e4 e5");
  // Premove hiển thị rõ + hủy được: A (Đen) đặt Ng8-f6 khi chưa tới
  // lượt — mũi tên cam phải hiện, ô g8/f6 highlight cam; bấm lại g8
  // thì premove bị hủy, mũi tên cam biến mất, chữ chờ cũng mất.
  await sq(pageA, "g8").click();
  await sq(pageA, "f6").click();
  await sleep(300);
  const premoveArrow = await pageA.locator('line[marker-end="url(#arrow-head-premove)"]').count();
  const premoveSquares = await pageA.locator(".square-premove").count();
  const premoveText2 = (await pageA.locator(".turn-line").textContent()) ?? "";
  check(
    "premove hiển thị rõ: mũi tên cam + 2 ô highlight cam + chữ chờ",
    premoveArrow === 1 && premoveSquares === 2 && premoveText2.includes("Premove đang chờ: g8-f6"),
    `mui ten=${premoveArrow} o cam=${premoveSquares} "${premoveText2}"`,
  );
  await sq(pageA, "g8").click();
  await sleep(300);
  const premoveArrowAfter = await pageA.locator('line[marker-end="url(#arrow-head-premove)"]').count();
  const premoveTextAfter = (await pageA.locator(".turn-line").textContent()) ?? "";
  check(
    "bấm lại quân đã đặt premove thì hủy premove (mũi tên + chữ chờ mất)",
    premoveArrowAfter === 0 && !premoveTextAfter.includes("Premove đang chờ"),
    `mui ten=${premoveArrowAfter} "${premoveTextAfter}"`,
  );
  // Xin hòa: B bấm vào nền (backdrop) thay vì nút -> hộp có đóng không?
  await pageB.getByRole("button", { name: "Xin hòa", exact: true }).first().click();
  await pageA.waitForSelector(".dialog", { timeout: 5000 });
  await pageA.mouse.click(20, 20); // bấm vào nền ngoài hộp thoại
  await sleep(300);
  const dialogAfterBackdrop = await pageA.locator(".dialog").count();
  const resultAfterBackdrop = await pageA.locator(".result-banner").count();
  log(
    "bấm nền ngoài hộp xin hòa: KHÔNG được tự từ chối (hộp phải còn đó)",
    dialogAfterBackdrop === 1,
    dialogAfterBackdrop === 0 ? "BUG: hộp đóng + hòa bị từ chối im lặng, ván vẫn chơi" : "hộp vẫn mở",
  );
  if (dialogAfterBackdrop === 0 && resultAfterBackdrop === 0) {
    // Hộp đã đóng do bấm nền: đề nghị lại để kiểm tra nút Đồng ý.
    await pageB.getByRole("button", { name: "Xin hòa", exact: true }).first().click();
    await pageA.waitForSelector(".dialog", { timeout: 5000 });
  }
  await pageA.getByRole("button", { name: "Đồng ý hòa", exact: true }).click();
  await pageB.waitForFunction(() => document.querySelector(".result-title"), undefined, { timeout: 5000 });
  check("đồng ý hòa: cả hai thấy bảng Hòa", (await pageB.locator(".result-title").first().textContent())?.includes("Hòa") ?? false);
  // Chat: A nhắn, B thấy. Nút Chat là tab (role=tab), không phải button.
  // Ô nhập của tab chat có aria-label "Tin nhắn chat"; tấm chat trượt
  // mobile (đang đóng) cũng có một ô ".chat-box input" khác ("Nhắn cho đối
  // thủ") nên phải chọn đúng bằng role+label, không dùng selector class.
  await pageA.getByRole("tab", { name: "Chat", exact: true }).click();
  await pageA.getByRole("textbox", { name: "Tin nhắn chat", exact: true }).fill("Chào bạn, ván hay!");
  await pageA.getByRole("button", { name: "Gửi", exact: true }).click();
  await pageB.getByRole("tab", { name: "Chat", exact: true }).click();
  await pageB.waitForFunction(
    () => document.querySelector(".chat-list")?.textContent?.includes("Chào bạn, ván hay!"),
    undefined,
    { timeout: 5000 },
  );
  check("chat: B nhận được tin nhắn của A", true);
  // Hủy ván ở ply < 2: phòng mới.
  await pageA.goto(`${WEB}/`);
  await pageA.locator(".segmented").getByRole("button", { name: "Trắng", exact: true }).click();
  await pageA.getByRole("button", { name: "Tạo phòng", exact: true }).click();
  await pageA.waitForURL(/\/play\/online\//, { timeout: 10000 });
  const gameId3 = pageA.url().split("/play/online/")[1];
  await pageB.goto(`${WEB}/play/online/${gameId3}`);
  await pageA.waitForFunction(
    () => document.querySelector(".turn-line")?.textContent?.includes("Lượt đi: Trắng"),
    undefined,
    { timeout: 10000 },
  );
  const abortVisible = await pageA.getByRole("button", { name: "Hủy ván", exact: true }).count();
  check("nút Hủy ván hiện khi ply < 2", abortVisible === 1, `count=${abortVisible}`);
  await pageA.getByRole("button", { name: "Hủy ván", exact: true }).click();
  await pageA.getByRole("button", { name: "Hủy ván", exact: true }).last().click();
  await pageA.waitForFunction(() => document.querySelector(".result-title"), undefined, { timeout: 5000 });
  check("hủy ván: bảng kết quả hiện Ván bị hủy", (await pageA.locator(".result-title").first().textContent())?.includes("Ván bị hủy") ?? false);
  // Mất mạng rồi kết nối lại: B offline 3s rồi online lại, vẫn thấy đúng thế cờ.
  await pageA.goto(`${WEB}/`);
  await pageA.locator(".segmented").getByRole("button", { name: "Trắng", exact: true }).click();
  await pageA.getByRole("button", { name: "Tạo phòng", exact: true }).click();
  await pageA.waitForURL(/\/play\/online\//, { timeout: 10000 });
  const gameId4 = pageA.url().split("/play/online/")[1];
  await pageB.goto(`${WEB}/play/online/${gameId4}`);
  await pageA.waitForFunction(
    () => document.querySelector(".turn-line")?.textContent?.includes("Lượt đi: Trắng"),
    undefined,
    { timeout: 10000 },
  );
  await clickMove(pageA, "e2", "e4");
  await pageB.waitForFunction(() => document.querySelectorAll(".move-san").length >= 1, undefined, { timeout: 5000 });
  await ctxB.setOffline(true);
  await sleep(3000);
  await ctxB.setOffline(false);
  await pageB.waitForFunction(
    () => document.querySelector(".turn-line")?.textContent?.includes("Lượt đi: Đen"),
    undefined,
    { timeout: 15000 },
  );
  check(
    "mất mạng rồi kết nối lại: B thấy đúng thế cờ (e4 đã đi, tới lượt Đen)",
    (await moveSans(pageB))[0] === "e4" && (await hasPiece(pageB, "e4", "Tốt trắng")),
    (await moveSans(pageB)).join(" "),
  );
  // Copy link mời.
  await pageA.goto(`${WEB}/`);
  await pageA.locator(".segmented").getByRole("button", { name: "Trắng", exact: true }).click();
  await pageA.getByRole("button", { name: "Tạo phòng", exact: true }).click();
  await pageA.waitForSelector("#invite-link", { timeout: 10000 });
  const inviteVal = await pageA.locator("#invite-link").inputValue();
  await pageA.getByRole("button", { name: /Sao chép link mời/, exact: false }).click();
  await sleep(300);
  // Sau khi sao chép thành công nút đổi nhãn thành "Đã sao chép" nên phải
  // tìm bằng nhãn mới, không tìm lại bằng nhãn cũ (tìm lại ra 0 nút).
  const copiedShown = (await pageA.getByRole("button", { name: "Đã sao chép", exact: true }).count()) === 1;
  check("sao chép link mời: hiện Đã sao chép, link đủ URL", inviteVal.startsWith("http://127.0.0.1:4173/play/online/") && copiedShown, inviteVal);
  await auditButtons(pageA, "phòng chờ desktop");
  // Hồi quy: tạo phòng với màu mặc định (Ngẫu nhiên) — trước bản sửa,
  // người tạo tự ngồi cả hai ghế, ván tự bắt đầu, mất luôn phòng chờ và
  // link mời (lỗi nặng nhất của audit: nút Tạo phòng mặc định hỏng).
  await pageA.goto(`${WEB}/`);
  await pageA.getByRole("button", { name: "Tạo phòng", exact: true }).click();
  await pageA.waitForURL(/\/play\/online\//, { timeout: 10000 });
  await pageA.waitForSelector(".wait-status", { timeout: 10000 });
  check(
    "tạo phòng màu mặc định (Ngẫu nhiên): vẫn ở phòng chờ, không tự bắt đầu",
    (await pageA.locator(".wait-status").count()) === 1 &&
      (await pageA.locator("#invite-link").count()) === 1,
  );
  const gameIdR = pageA.url().split("/play/online/")[1];
  await pageB.goto(`${WEB}/play/online/${gameIdR}`);
  await pageA.waitForFunction(
    () => document.querySelector(".turn-line")?.textContent?.includes("Lượt đi: Trắng"),
    undefined,
    { timeout: 10000 },
  );
  check("khách vào phòng Ngẫu nhiên: ván bắt đầu", true, gameIdR);

  } catch (err) {
    // TẠM: in stack để xác định đúng dòng waitForFunction nào timeout (flake đang điều tra).
    console.error("ONLINE-SECTION-STACK:", err instanceof Error ? err.stack : String(err));
    log("mục online 2 trình duyệt lỗi ngoài dự kiến", false, err instanceof Error ? err.message : String(err));
  }

  // ================= GHÉP TRẬN + ELO + XEM LẠI (desktop) =================
  try {
  const ctxU1 = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const ctxU2 = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const pageU1 = await ctxU1.newPage();
  const pageU2 = await ctxU2.newPage();
  trackPage(pageU1, "match-U1");
  trackPage(pageU2, "match-U2");
  await registerViaUi(pageU1, userA, "Người A");
  await registerViaUi(pageU2, userB, "Người B");
  check("đăng ký 2 tài khoản qua UI", true, `${userA} / ${userB}`);
  await pageU1.getByRole("button", { name: "Tìm trận", exact: true }).click();
  await pageU2.getByRole("button", { name: "Tìm trận", exact: true }).click();
  await pageU1.waitForURL(/\/play\/online\//, { timeout: 15000 });
  await pageU2.waitForURL(/\/play\/online\//, { timeout: 15000 });
  const matchGameId = pageU1.url().split("/play/online/")[1];
  check(
    "ghép trận: 2 tài khoản vào cùng 1 ván",
    pageU2.url().includes(matchGameId),
    matchGameId,
  );
  const lineU1 = (await pageU1.locator(".turn-line").textContent()) ?? "";
  const lineU2 = (await pageU2.locator(".turn-line").textContent()) ?? "";
  const whitePage = lineU1.includes("Bạn là quân Trắng") ? pageU1 : pageU2;
  const blackPage = whitePage === pageU1 ? pageU2 : pageU1;
  // Fool's mate tính Elo: f3 e5 g4 Qh4#.
  await clickMove(whitePage, "f2", "f3");
  await blackPage.waitForFunction(() => document.querySelectorAll(".move-san").length >= 1, undefined, { timeout: 5000 });
  await clickMove(blackPage, "e7", "e5");
  await whitePage.waitForFunction(() => document.querySelectorAll(".move-san").length >= 2, undefined, { timeout: 5000 });
  await clickMove(whitePage, "g2", "g4");
  await blackPage.waitForFunction(() => document.querySelectorAll(".move-san").length >= 3, undefined, { timeout: 5000 });
  await clickMove(blackPage, "d8", "h4");
  await whitePage.waitForFunction(() => document.querySelector(".result-title"), undefined, { timeout: 5000 });
  check("ván ghép trận kết thúc chiếu hết", true, (await moveSans(whitePage)).join(" "));
  // Elo người thắng tăng (Glicko-2, ván đầu nhảy lớn là đúng).
  const winnerPage = blackPage; // Đen thắng Fool's mate
  const winnerName = whitePage === pageU1 ? userB : userA;
  await winnerPage.goto(`${WEB}/profile/${winnerName}`);
  await winnerPage.waitForSelector(".rating-grid", { timeout: 10000 });
  const rapidRating = await winnerPage
    .locator(".rating-card", { hasText: "Rapid" })
    .locator(".rating-value")
    .first()
    .textContent();
  check("Elo Rapid người thắng tăng sau ván tính Elo", Number(rapidRating) > 1500, `Rapid=${rapidRating}`);
  await winnerPage.screenshot({ path: `${OUT}profile-1440-dark.png` });
  await auditButtons(winnerPage, "hồ sơ desktop");
  // Lịch sử: không được hiện lỗi tải; bấm vào ván đầu -> trang xem lại.
  await winnerPage.goto(`${WEB}/history`);
  await winnerPage.waitForSelector(".history-wrap", { timeout: 10000 });
  const historyError = await winnerPage.locator(".status-box").count();
  check("lịch sử tải được, không hiện lỗi (lead từ site live)", historyError === 0, `status-box count=${historyError}`);
  await winnerPage.screenshot({ path: `${OUT}history-1440-dark.png` });
  const firstRow = winnerPage.locator(".game-row").first();
  await firstRow.click();
  await winnerPage.waitForURL(/\/games\//, { timeout: 10000 });
  await winnerPage.waitForSelector(".review-nav", { timeout: 10000 });
  check("xem lại ván: vào được trang /games/:id", true);
  await auditButtons(winnerPage, "trang xem lại desktop");
  const plyBefore = (await winnerPage.locator(".review-ply").textContent()) ?? "";
  await winnerPage.getByRole("button", { name: "Trước", exact: true }).click();
  await sleep(200);
  const plyAfterPrev = (await winnerPage.locator(".review-ply").textContent()) ?? "";
  check("nút Trước: số nước giảm 1", plyBefore !== plyAfterPrev && plyAfterPrev.includes("3/4"), `${plyBefore} -> ${plyAfterPrev}`);
  await winnerPage.keyboard.press("ArrowLeft");
  await sleep(200);
  const plyAfterKey = (await winnerPage.locator(".review-ply").textContent()) ?? "";
  check("phím mũi tên trái: số nước giảm tiếp", plyAfterKey.includes("2/4"), plyAfterKey);
  await winnerPage.getByRole("button", { name: "Sau", exact: true }).click();
  await winnerPage.getByRole("button", { name: "Sau", exact: true }).click();
  await sleep(200);
  const plyAfterNext = (await winnerPage.locator(".review-ply").textContent()) ?? "";
  check("nút Sau: số nước tăng lại về cuối", plyAfterNext.includes("4/4"), plyAfterNext);
  check(
    "xem lại ở cuối ván: hậu đen đứng h4 (chiếu hết)",
    await hasPiece(winnerPage, "h4", "Hậu đen"),
  );
  await winnerPage.screenshot({ path: `${OUT}review-1440-dark.png` });
  // Đăng nhập lại bằng tài khoản đã có (màn đăng nhập).
  const ctxL = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const pageL = await ctxL.newPage();
  trackPage(pageL, "login");
  await loginViaUi(pageL, userA);
  check("đăng nhập tài khoản đã đăng ký", true, userA);
  await pageL.screenshot({ path: `${OUT}login-1440-dark.png` });
  // Giao diện sáng: bật theme sáng, chụp trang chủ + ván tại chỗ.
  await page.goto(`${WEB}/`);
  const themeBtn = page.getByRole("button", { name: /chế độ/i }).first();
  if ((await themeBtn.count()) === 1) {
    await themeBtn.click();
    await sleep(300);
    await page.screenshot({ path: `${OUT}home-1440-light.png` });
    await auditIcons(page, "trang chủ desktop sáng");
    await page.getByRole("link", { name: "Chơi tại chỗ" }).click();
    await page.waitForSelector(".chip-row");
    await page.screenshot({ path: `${OUT}local-1440-light.png` });
    await themeBtn.click();
    await sleep(200);
    log("chụp ảnh giao diện sáng (trang chủ + tại chỗ)", true);
  } else {
    log("nút đổi giao diện sáng/tối không tìm thấy", false, "không chụp được ảnh sáng");
  }

  } catch (err) {
    log("mục ghép trận + Elo + xem lại lỗi ngoài dự kiến", false, err instanceof Error ? err.message : String(err));
  }

  // ================= MOBILE 390px (cảm ứng thật) =================
  try {
  const ctxM = await browser.newContext({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
    userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1",
  });
  const pageM = await ctxM.newPage();
  trackPage(pageM, "mobile");
  await pageM.goto(`${WEB}/`);
  await pageM.waitForSelector(".format-grid");
  await pageM.screenshot({ path: `${OUT}home-390-dark.png` });
  // Trang chủ mobile là trang nội dung (xếp chồng các thẻ): cuộn dọc là
  // đúng, chỉ cấm tràn ngang. Không cuộn chỉ áp dụng cho màn ván cờ.
  await auditButtons(pageM, "trang chủ mobile");
  await noHorizontalOverflow(pageM, "trang chủ mobile");
  // Chạm để đi (tap): e2 -> e4.
  await pageM.getByRole("link", { name: "Chơi tại chỗ" }).click();
  await pageM.waitForSelector(".chip-row");
  await pageM.getByRole("button", { name: "Bắt đầu ván", exact: true }).click();
  await pageM.waitForSelector(".board");
  const e2 = await squareCenter(pageM, "e2");
  const e4 = await squareCenter(pageM, "e4");
  await pageM.touchscreen.tap(e2.x, e2.y);
  await pageM.touchscreen.tap(e4.x, e4.y);
  await sleep(300);
  check("mobile tap-to-move e2-e4", (await moveSans(pageM))[0] === "e4", (await moveSans(pageM)).join(" "));
  // Kéo thả bằng touch thật (CDP Input.dispatchTouchEvent).
  const cdp = await ctxM.newCDPSession(pageM);
  async function touchDrag(from, to) {
    const a = await squareCenter(pageM, from);
    const b = await squareCenter(pageM, to);
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: a.x, y: a.y, id: 1 }] });
    for (let i = 1; i <= 10; i++) {
      await cdp.send("Input.dispatchTouchEvent", {
        type: "touchMove",
        touchPoints: [{ x: a.x + ((b.x - a.x) * i) / 10, y: a.y + ((b.y - a.y) * i) / 10, id: 1 }],
      });
      await sleep(16);
    }
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  }
  await touchDrag("e7", "e5");
  await sleep(300);
  check("mobile kéo thả touch e7-e5", (await moveSans(pageM))[1] === "e5", (await moveSans(pageM)).join(" "));
  // Hồi quy lỗi 8a (cảm ứng): chạm rồi kéo nhẹ 20px (> 8px mới bắt đầu
  // kéo), giữ 800ms — quân trên bàn 31 + 1 bóng kéo dưới ngón tay,
  // không quân nào biến mất.
  const holdM = await squareCenter(pageM, "b1");
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: holdM.x, y: holdM.y, id: 1 }] });
  await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: holdM.x + 20, y: holdM.y + 12, id: 1 }] });
  await sleep(800);
  const holdCountsM = await pageM.evaluate(() => ({
    board: document.querySelectorAll(".board .piece-img").length,
    ghost: document.querySelectorAll(".drag-piece img").length,
  }));
  const holdGhostM = await pageM.evaluate(() => {
    const g = document.querySelector(".drag-piece");
    if (!g) return null;
    const r = g.getBoundingClientRect();
    return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
  });
  const holdDistM = holdGhostM ? Math.round(Math.hypot(holdGhostM.x - (holdM.x + 20), holdGhostM.y - (holdM.y + 12))) : -1;
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  check(
    "mobile chạm-giữ 800ms sau khi kéo nhẹ: đủ 32 quân thấy được, bóng kéo dưới ngón tay",
    holdCountsM.board === 31 && holdCountsM.ghost === 1 && holdDistM >= 0 && holdDistM <= 40,
    `tren ban=${holdCountsM.board} bong=${holdCountsM.ghost} khoang cach=${holdDistM}px`,
  );
  await auditButtons(pageM, "ván tại chỗ mobile");
  await noHorizontalOverflow(pageM, "ván tại chỗ mobile");
  // Thanh nút dính đáy ở ván tại chỗ: Xin hòa / Đầu hàng / Hoàn tác /
  // Lật bàn / Âm thanh (không có Chat — ván tại chỗ không có đối thủ).
  const bottomBar = pageM.locator(".bottom-bar");
  check("thanh nút dính đáy hiện ở 390px", await bottomBar.isVisible());
  const bottomLabels = await bottomBar.locator("button").allTextContents();
  const wantLabels = ["Xin hòa", "Đầu hàng", "Hoàn tác", "Lật bàn", "Âm thanh"];
  check(
    "thanh nút dính đáy đủ 5 nút đúng nhãn (ván tại chỗ)",
    wantLabels.every((label) => bottomLabels.some((t) => t.includes(label))),
    bottomLabels.map((t) => t.trim()).join(" | "),
  );
  // Nút Hoàn tác ở thanh đáy: hoàn lại e5 vừa kéo thả bằng touch.
  await pageM.getByRole("button", { name: "Hoàn tác", exact: true }).last().click();
  await sleep(300);
  check("nút Hoàn tác ở thanh đáy hoạt động", (await moveSans(pageM)).join(" ") === "e4");
  await pageM.getByRole("button", { name: "Xin hòa", exact: true }).last().click();
  await sleep(200);
  check("nút Xin hòa ở thanh đáy mở hộp thoại", (await pageM.locator(".dialog").count()) === 1);
  await pageM.getByRole("button", { name: "Từ chối", exact: true }).click();
  await pageM.screenshot({ path: `${OUT}local-390-dark.png` });
  // Kết thúc ván ở 390px: chiếu hết nhanh rồi đo cuộn.
  await pageM.getByRole("button", { name: "Đầu hàng", exact: true }).last().click();
  await pageM.getByRole("button", { name: "Đầu hàng", exact: true }).last().click();
  await sleep(300);
  await pageM.getByRole("button", { name: "Ván mới", exact: true }).click();
  await sleep(300);
  for (const [from, to] of [["f2", "f3"], ["e7", "e5"], ["g2", "g4"], ["d8", "h4"]]) {
    const c1 = await squareCenter(pageM, from);
    const c2 = await squareCenter(pageM, to);
    await pageM.touchscreen.tap(c1.x, c1.y);
    await pageM.touchscreen.tap(c2.x, c2.y);
    await sleep(200);
  }
  await pageM.waitForFunction(() => document.querySelector(".result-title"), undefined, { timeout: 5000 });
  check("mobile chiếu hết: bảng kết quả hiện", (await pageM.locator(".result-title").first().textContent())?.includes("Đen thắng") ?? false);
  await pageM.screenshot({ path: `${OUT}end-390-dark.png` });
  await noPageScroll(pageM, "màn kết thúc ván tại chỗ 390px");
  await noHorizontalOverflow(pageM, "màn kết thúc ván tại chỗ 390px");
  // Phòng chờ ở 390px: link mời hiện đủ, nút sao chép bấm được.
  await pageM.goto(`${WEB}/`);
  await pageM.getByRole("button", { name: "Tạo phòng", exact: true }).click();
  await pageM.waitForSelector("#invite-link", { timeout: 10000 });
  // Nút Chat ở thanh đáy (ván online): mở tấm chat trượt ngay cả khi chờ.
  await pageM.getByRole("button", { name: "Chat", exact: true }).last().click();
  await sleep(300);
  check("nút Chat ở thanh đáy mở tấm chat trượt (phòng chờ mobile)", await pageM.locator(".chat-sheet").isVisible());
  await pageM.getByRole("button", { name: "Đóng chat", exact: true }).click();
  await sleep(200);
  const inviteBox = await pageM.locator("#invite-link").boundingBox();
  check("phòng chờ mobile: ô link mời hiện trong khung hình", !!inviteBox && inviteBox.x >= 0 && inviteBox.x + inviteBox.width <= 390, JSON.stringify(inviteBox));
  await pageM.screenshot({ path: `${OUT}waiting-390-dark.png` });
  await noHorizontalOverflow(pageM, "phòng chờ mobile");
  } catch (err) {
    log("mục mobile 390px lỗi ngoài dự kiến", false, err instanceof Error ? err.message : String(err));
  }

  // ---- Hồi quy mũi tên (2026-12-06, user báo mũi tên Nc3 quá bự che
  // mất quân): vào /analysis, nhập PGN Fool's mate, bấm nước g4 — nước
  // tốt nhất là Nc3 (b1->c3) — rồi đo hình học mũi tên từ DOM và đếm
  // quân còn hiện đủ dưới đầu mũi tên. Chuẩn chess.com đo từ video:
  // thân ~28% cạnh ô, đầu rộng ~44%, đầu dài ~52%. Từ vòng 3, mũi tên
  // nước tốt nhất đổi vàng opacity 0.65 sang xanh lá #81b64c
  // opacity 0.75 (chỉ vẽ khi nước vừa đi chưa tối ưu; g4 là blunder
  // nên vẫn có mũi tên Nc3 ở đây).
  try {
    const ctxArrow = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const pageArrow = await ctxArrow.newPage();
    trackPage(pageArrow, "arrow");
    await pageArrow.goto(`${WEB}/analysis`);
    await pageArrow.locator("#pgn-input").fill("1. f3 e5 2. g4 Qh4#");
    await pageArrow.getByRole("button", { name: "Phân tích PGN", exact: true }).click();
    await pageArrow.locator(".analysis-accuracy").waitFor({ state: "visible", timeout: 120000 });
    await pageArrow.getByRole("tab", { name: "Nước đi", exact: true }).click();
    await sleep(300);
    await pageArrow.locator(".analysis-move-cell", { hasText: "g4" }).click();
    await sleep(400);
    const arrow = await pageArrow.evaluate(() => {
      const board = document.querySelector(".board");
      const line = document.querySelector('svg.board-arrow-layer line[marker-end*="best"]');
      const marker = document.querySelector("#arrow-head-best");
      if (!board || !line || !marker) return null;
      return {
        strokeWidth: Number(line.getAttribute("stroke-width")),
        markerUnits: marker.getAttribute("markerUnits"),
        markerWidth: Number(marker.getAttribute("markerWidth")),
        markerHeight: Number(marker.getAttribute("markerHeight")),
        opacity: line.getAttribute("stroke"),
        pieces: document.querySelectorAll(".board img.piece-img").length,
        b1: !!document.querySelector('[data-square="b1"] img.piece-img'),
        c1: !!document.querySelector('[data-square="c1"] img.piece-img'),
        b2: !!document.querySelector('[data-square="b2"] img.piece-img'),
        c2: !!document.querySelector('[data-square="c2"] img.piece-img'),
      };
    });
    await pageArrow.screenshot({ path: `${OUT}analysis-arrow-1440-dark.png` });
    await ctxArrow.close();
    check(
      "mũi tên nước tốt nhất: thân 28% ô, đầu 44%x52%, marker userSpaceOnUse",
      arrow !== null &&
        arrow.markerUnits === "userSpaceOnUse" &&
        arrow.strokeWidth >= 24 &&
        arrow.strokeWidth <= 32 &&
        arrow.markerHeight >= 36 &&
        arrow.markerHeight <= 50 &&
        arrow.markerWidth >= 44 &&
        arrow.markerWidth <= 60 &&
        (arrow.opacity ?? "").includes("0.75"),
      JSON.stringify(arrow),
    );
    check(
      "mũi tên Nc3 không che mất quân: đủ 32 quân, b1/c1/b2/c2 còn hiện",
      arrow !== null && arrow.pieces === 32 && arrow.b1 && arrow.c1 && arrow.b2 && arrow.c2,
      JSON.stringify(arrow),
    );
  } catch (err) {
    log("hồi quy mũi tên lỗi ngoài dự kiến", false, err instanceof Error ? err.message : String(err));
  }
} catch (err) {
  console.log(`ERROR ${err instanceof Error ? err.message : String(err)}`);
  results.push({ name: "audit chạy hết không lỗi ngoài dự kiến", ok: false, detail: err instanceof Error ? err.message : String(err) });
} finally {
  if (consoleErrors.length > 0) {
    console.log(`\n--- console/page errors (${consoleErrors.length}) ---`);
    for (const e of consoleErrors.slice(0, 30)) console.log(`  ${e}`);
  }
  const passed = results.filter((r) => r.ok).length;
  const failed = results.filter((r) => !r.ok);
  console.log(`\n==== AUDIT: ${passed}/${results.length} PASS ====`);
  for (const f of failed) console.log(`  FAIL ${f.name} :: ${f.detail}`);
  writeFileSync(
    `${OUT}report.json`,
    JSON.stringify({ passed, total: results.length, results, consoleErrors }, null, 2),
  );
  await browser.close().catch(() => undefined);
  killProcess(web);
  killProcess(server);
  process.exit(failed.length === 0 ? 0 : 1);
}
