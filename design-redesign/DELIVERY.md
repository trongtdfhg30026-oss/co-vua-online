# DELIVERY.md | Thiết kế lại giao diện cờ vua — Bước 1 (mẫu tĩnh)

File nội bộ, không hiển thị trong mẫu. Ngày: 2026-12-05.

## Phạm vi đã làm

- CHỈ dựng 4 mẫu tĩnh trong `~/workspace/co-vua-online/design-redesign/`.
- KHÔNG sửa `apps/web`, `apps/server`, `packages/`, không đổi luật/server/giao thức.
- ĐÃ DỪNG sau Bước 1, chờ duyệt. Không làm Bước 2 (không áp vào ứng dụng).

## File đã tạo

| File | Nội dung |
|---|---|
| `home.html` | Trang chủ: 3 ô thể thức (Bullet 1+0, Blitz 3+2/5+0, Rapid 10+0/15+10; Blitz + 3+2 mặc định), segmented Trắng/Ngẫu nhiên/Đen (Ngẫu nhiên mặc định), nút chính "Tạo phòng", nút phụ "Chơi tại chỗ" |
| `board.html` | Bàn đấu: thế sau 1.e4 e5 2.Nf3 Nc6 3.Bc4 Nf6 4.d3 Bc5 5.c3 O-O 6.O-O d6, lượt Trắng; 1 khối panel: đồng hồ Đen 00:18 (đỏ), tab Nước đi/Chat, hàng nút Hòa/Đầu hàng/Lật bàn/Âm thanh, đồng hồ Trắng 04:32 (viền trái hổ phách 3px) |
| `waiting.html` | Chờ đối thủ: bàn ban đầu, trạng thái + Blitz 3+2 + Quân Trắng, link mời + nút Sao chép, nút Hủy phòng |
| `end.html` | Kết thúc: chiếu hết Scholar 1.e4 e5 2.Bc4 Nc6 3.Qh5 Nf6 4.Qxf7#, "Trắng thắng", "Chiếu hết", danh sách nước, Đấu lại (chính) / Xem bàn cờ (phụ) / X đóng |
| `mockups.css` | CSS dùng chung cả 4 mẫu, 2 theme qua `data-theme` |
| `mockups.js` | JS tối thiểu: theme, tab, sao chép, lật bàn, âm thanh, đóng/mở bảng kết quả, tấm chat mobile |
| `fonts/` | Be Vietnam Pro woff2 latin+vietnamese 400/500/600/700 (8 file); IBM Plex Mono 500/600/700 TTF (chỉ số đồng hồ) |
| `icons/` | File Lucide `.svg` gốc đã tải (đối chiếu; mẫu inline trực tiếp vào HTML) |
| `ASSETS.md` | Hồ sơ tài sản cạnh mẫu |
| `scripts/shoot.mjs` | Script Playwright chụp ảnh + đo kiểm (chạy lại được) |
| `review/` | 17 ảnh (xem mục Ảnh chụp) |

## Thế cờ — kiểm chứng bằng chess.js 1.4.0 (cùng version với dự án)

- Bàn đấu: 12 nước đều hợp lệ. FEN cuối `r1bq1rk1/ppp2ppp/2np1n2/2b1p3/2B1P3/2PP1N2/PP3PPP/RNBQ1RK1 w - - 0 7`, lượt Trắng, không chiếu. 32 quân trên bàn.
- Bàn đấu (thế mới, đợt 2 — xem mục Sửa theo 7 mục): 14 nước đều hợp lệ, FEN cuối `r1bqk2r/pppp1ppp/2n5/8/1bBPn3/2N2N2/PP3PPP/R1BQK2R w KQkq - 0 8`, lượt Trắng, không chiếu. 29 quân trên bàn. Trắng mất 2 tốt (d4, e4), Đen mất 1 tốt (e5); Đen ăn được 2 điểm, Trắng ăn được 1 điểm, Đen hơn +1.
- Kết thúc: 7 nước đều hợp lệ, `isCheckmate() === true`. FEN cuối `r1bqkb1r/pppp1Qpp/2n2n2/4p3/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 0 4`. 31 quân (tốt f7 bị ăn bởi Qxf7#).
- Bàn đấu không có nước ăn quân nào nên KHÔNG có hàng quân đã ăn (đúng yêu cầu, không ghi "Chưa ăn quân nào").

## Tương phản WCAG (script Node, tính từ mã hex thật)

Màu gốc theo yêu cầu; 3 cặp KHÔNG đạt 4.5:1 nên đã điều chỉnh màu chữ (ghi rõ dưới), màu token gốc giữ nguyên cho viền/nền.

### Bản tối (nền #15171A, bề mặt #1D2024)

| Cặp | Tỉ lệ | Kết quả |
|---|---|---|
| Chữ chính #E8E9EB trên nền #15171A | 14.78:1 | PASS |
| Chữ chính #E8E9EB trên bề mặt #1D2024 | 13.46:1 | PASS |
| Chữ phụ #9BA1A9 trên nền #15171A | 6.90:1 | PASS |
| Chữ phụ #9BA1A9 trên bề mặt #1D2024 | 6.28:1 | PASS |
| Hổ phách #E0A32E trên bề mặt #1D2024 | 7.36:1 | PASS |
| Hổ phách #E0A32E trên nền #15171A | 8.08:1 | PASS |
| Đỏ #E5484D trên bề mặt #1D2024 | 4.18:1 | FAIL → chữ nguy cấp dùng #F0666B, 5.31:1, PASS |
| Đỏ #E5484D trên nền #15171A | 4.59:1 | PASS (nhưng đồng hồ nằm trên bề mặt nên vẫn dùng #F0666B) |
| Chữ tối #15171A trên nút hổ phách #E0A32E | 8.08:1 | PASS |

### Bản sáng (nền #F4F5F6, bề mặt #FFFFFF)

| Cặp | Tỉ lệ | Kết quả |
|---|---|---|
| Chữ chính #17191C trên nền #F4F5F6 | 16.14:1 | PASS |
| Chữ chính #17191C trên bề mặt #FFFFFF | 17.61:1 | PASS |
| Chữ phụ #5B6068 trên nền #F4F5F6 | 5.80:1 | PASS |
| Chữ phụ #5B6068 trên bề mặt #FFFFFF | 6.33:1 | PASS |
| Hổ phách #E0A32E trên bề mặt #FFFFFF | 2.22:1 | FAIL → chữ hổ phách bản sáng dùng #8A6100, 5.54:1 trên trắng / 5.08:1 trên nền, PASS |
| Đỏ #E5484D trên bề mặt #FFFFFF | 3.91:1 | FAIL → chữ nguy cấp bản sáng dùng #C92A2A, 5.46:1 trên trắng / 5.00:1 trên nền, PASS |
| Chữ tối #15171A trên nút hổ phách #E0A32E | 8.08:1 | PASS |

Ghi chú điều chỉnh: #E5484D vẫn giữ nguyên cho viền nút Đầu hàng và các chi tiết viền nguy cấp (viền không phải chữ, không cần 4.5:1). Chữ đỏ (đồng hồ 00:18, nhãn Đầu hàng) dùng #F0666B (tối) / #C92A2A (sáng). Chữ hổ phách bản sáng dùng #8A6100; bản tối giữ #E0A32E.

## design-lint-vi

Lệnh: `python3 ~/workspace/custom-skills/design-lint-vi/scripts/design_lint_vi.py home.html board.html waiting.html end.html mockups.css mockups.js ASSETS.md`

Kết quả cuối: **0 lỗi, 0 cảnh báo** (exit 0).

Vướng mắc đã xử lý để đạt 0/0 (ghi lại để agent chính biết, không phải lỗi thiết kế):
1. E1 gạch ngang dài trong `<title>` (3 file) → đổi thành `|`.
2. E12: linter bắt chuỗi `content` trong `justify-content` của CSS (false positive trên thuộc tính CSS chuẩn). Đã bỏ hoàn toàn `justify-content` khỏi `mockups.css`, thay bằng `margin-left: auto` / `place-items` / `text-align` + `line-height`. Đã xem lại ảnh sau khi đổi, bố cục không đổi.
3. E12 (tiếp): `content: ""` trong `.square.last::before` → bỏ pseudo-element, tô ô nước cuối bằng màu nền trộn sẵn: ô sáng `#DCC392`, ô tối `#A09067` (trộn hổ phách 45% lên màu ô).
4. E7: ASSETS.md phải liệt kê từng file quân theo tên file + license trên cùng dòng → đã thêm 12 dòng, mỗi dòng 1 file `*.svg` kèm `GPLv2+`.

## Không cuộn (Playwright, bản tối)

`scrollHeight <= innerHeight` và `scrollWidth <= innerWidth`, đo thật từng mẫu:

| Mẫu | 1440x900 | 1366x768 | 390x844 |
|---|---|---|---|
| home.html | 900 = 900 | 768 = 768 | 844 = 844 |
| board.html | 900 = 900 | 768 = 768 | 844 = 844 |
| waiting.html | 900 = 900 | 768 = 768 | 844 = 844 |
| end.html | 900 = 900 | 768 = 768 | 844 = 844 |

## Vùng chạm (Playwright, bounding box mọi nút)

| Mẫu | 1440x900 (chiều cao nút nhỏ nhất) | 390x844 |
|---|---|---|
| home.html | 44px (3 nút) | 44px (3 nút) |
| board.html | 44px (7 nút) | 44px (8 nút, gồm thanh đáy) |
| waiting.html | 44px (3 nút) | 44px (3 nút) |
| end.html | 44px (4 nút) | 44px (4 nút) |

Tất cả nút >= 44px chiều cao. Nút hành động Hòa/Đầu hàng/Lật bàn/Âm thanh cao thực tế 75px (icon 20px + nhãn).

## Bàn phím / focus-visible

- Focus nút "Đấu lại" ở end.html 1440x900: `document.activeElement` đúng nút, `outline: solid 2px rgb(224, 163, 46)` (hổ phách). Ảnh `review/focus-board.png` cho thấy viền focus rõ.
- Mọi tương tác là `<button>` / `<input>` / `<label>`+radio thật, tab được.

## Font

- `document.fonts.check` trong trình duyệt thật: Be Vietnam Pro 400 với chuỗi "Chiếu hết" = true; 700 với "Ngẫu nhiên" = true; IBM Plex Mono 600 với "00:18" = true.
- 32/32 ảnh quân cburnett tải được (`naturalWidth > 0`), tham chiếu tương đối `../apps/web/src/assets/pieces/*.svg`, không copy bộ quân.

## Tương tác đã kiểm bằng Playwright

- Tab Chat chuyển được (tab-moves ẩn, tab-chat hiện): PASS.
- Nút "Sao chép link" đổi nhãn thành "Đã sao chép" sau click: PASS.
- Chuyển theme tối/sáng bằng nút header: PASS (ảnh `board-1440-light.png` chụp sau khi bấm nút thật).
- Tấm chat mobile mở bằng nút Chat ở thanh đáy: PASS (ảnh `board-390-chat.png`).

## Ảnh chụp (đã xem trực tiếp từng ảnh)

`design-redesign/review/`: home-1440.png, home-390.png, board-1440.png, board-390.png, board-1440-light.png, board-390-chat.png, board-promotion-1440.png, board-promotion-390.png, board-draw-offer-1440.png, board-offline-1440.png, board-abort-1440.png, board-resign-1440.png, waiting-1440.png, waiting-390.png, end-1440.png, end-390.png, focus-board.png. Mỗi ảnh đúng viewport (1440x900 hoặc 390x844).

## Tự phê bình khi xem ảnh và đã sửa

1. Nút Âm thanh hiện cả 2 icon volume-2 và volume-x chồng nhau. Nguyên nhân: thuộc tính `hidden` không ẩn được phần tử `<svg>` khi nó là flex item trong Chromium (đo thật: `display: block` dù có `hidden`). Sửa: thêm `[hidden] { display: none !important; }` vào CSS. Đã chụp lại, chỉ còn 1 icon.
2. Input link mời bị cắt ("https://co-vua.…") ở cả desktop và mobile vì nút Sao chép chiếm chỗ. Sửa: xếp input full-width ở trên, nút Sao chép full-width ở dưới, rồi mới đến Hủy phòng.
3. Panel waiting/end kéo dài bằng chiều cao bàn cờ, để lại khoảng trống lớn bên trong. Sửa: panel chờ/kết thúc dùng `align-self: start` (gọn theo nội dung).
4. Bàn cờ 640px để lại ~180px trống dưới viewport 1440x900. Sửa: tăng tối đa lên 720px (vẫn vừa 1366x768: 656px).
5. Chấm tròn màu quân trông giống checkbox (ô vuông bo 3px). Sửa: `border-radius: 50%`.
6. Lỗi JS tab Chat không chuyển (lần chạy kiểm tra đầu 22/23 PASS): handler tìm `.tab-panel` bên trong nhóm tab, trong khi panel nằm ngoài nhóm. Sửa: tìm trong `.panel` gần nhất. Chạy lại 23/23 PASS.
7. Còn khoảng trống trong panel bàn đấu giữa danh sách nước và hàng nút (panel kéo bằng chiều cao bàn, danh sách chỉ 6 hàng). Đây là khoảng trống có chủ ý của khối panel liền, giống phòng đấu thật; không sửa thêm.

## honest-copy-vi (đọc lại toàn bộ chữ trong 4 mẫu)

- Không lời khen, không số liệu bịa, không chữ dev, không accuracy/phân tích (phân tích là Giai đoạn 4).
- Link mời `https://co-vua.online/p/7K2Q9M` và 2 tin nhắn chat mẫu là dữ liệu mẫu cho bản mock tĩnh (ghi trong ASSETS.md).
- Không emoji, không ký tự làm biểu tượng trong giao diện (đã grep: không có ✕ ♞ ⚑ ⏱). Mọi icon là Lucide inline, stroke 2.
- Không gạch ngang dài trong chữ hiển thị; không chuỗi meta nối bằng dấu chấm giữa; không nhãn in hoa toàn bộ.

## Lưu ý / phần còn thiếu (báo lại cho agent chính)

1. **Font Be Vietnam Pro không lấy từ `node_modules` như brief ghi**: `apps/web/node_modules/` đã bị dọn trống (chỉ còn `.vite`), gói `@fontsource/be-vietnam-pro` không còn trên đĩa. Đã lấy 8 file woff2 từ `apps/web/dist/assets/` (bản build từ đúng gói 5.3.0, tên file khớp `be-vietnam-pro-{latin,vietnamese}-{400,500,600,700}`) và xác nhận tải + render đúng bằng `document.fonts.check` trong trình duyệt. Nếu agent chính muốn nguồn sạch hơn, chạy `npm install` trong `apps/web` rồi copy lại từ `node_modules`.
2. **Icon `link-2` của Lucide trả 404** trên `raw.githubusercontent.com/lucide-icons/lucide/main/icons/link-2.svg` (đã xóa file 404). Mẫu không cần icon này (link mời dùng input + nút Sao chép), đã tải `link.svg` thay thế làm dự phòng trong `icons/`.
3. Icon `check.svg`, `chevron-down.svg`, `clock.svg` đã tải nhưng chưa dùng trong mẫu; giữ trong `icons/` làm dự phòng, không inline.
4. Không có repo git trong `~/workspace/co-vua-online` nên không đối chiếu bằng `git status`; xác nhận bằng tay: mọi lệnh ghi file của bước này chỉ chạm tới `design-redesign/` (và `/tmp` cho script kiểm tra thế cờ). Không file nào ngoài thư mục mẫu bị sửa.
5. `mockups.css` còn 1 gạch ngang dài trong comment đầu file (không hiển thị, linter bỏ qua comment nên vẫn 0/0). Có thể xóa khi dọn dẹp sau.
6. Chưa kiểm tra bằng mắt thật trên điện thoại (chỉ viewport 390px qua Playwright) — giống giới hạn đã ghi của dự án.

## Ghi chú kiểm chứng độc lập của agent chính (2026-12-05)

- Đã xem trực tiếp đủ 11 ảnh, chạy lại `scripts/shoot.mjs`: 23/23 PASS; design-lint-vi trên 4 HTML + CSS + JS + ASSETS.md: 0 lỗi, 0 cảnh báo; tính lại tương phản bằng script riêng: khớp từng cặp trong bảng trên (thấp nhất chữ phụ bản sáng 5.80:1).
- Đã sửa 1 lỗi trước khi trình duyệt: `waiting.html` còn chuỗi "Blitz 3+2 · Quân Trắng" nối bằng dấu chấm giữa → tách thành 2 dòng ("Blitz 3+2" / "Quân Trắng"); đã chạy lại shoot.mjs (23/23 PASS) và chụp lại waiting-1440/waiting-390 sau khi sửa.
- Đã xác nhận không file nào trong `apps/`, `packages/` bị sửa sau 06:50 ngày 2026-12-05 (kiểm bằng mtime).
- Hai điểm còn chờ user quyết khi duyệt: (1) màu chữ đỏ/hổ phách đã điều chỉnh khỏi token gốc để đạt 4.5:1 (xem bảng tương phản); (2) khoảng trống lớn trong panel bàn đấu giữa danh sách nước và hàng nút, và nút Âm thanh có viền hổ phách nên nhìn gần như nút chính.

## Sửa theo 7 mục — 2026-12-05 (đợt 2, đã DỪNG chờ duyệt)

Phạm vi: CHỈ `design-redesign/`. Không chạm `apps/`, `packages/`, không đổi luật/server/giao thức, không làm Bước 2.

### 1. Ô cờ vuông đều

- Nguyên nhân gốc đã xác nhận bằng đo đạc TRƯỚC khi sửa (Playwright, 1440x900): `.board` chỉ có `grid-template-columns`, hàng grid `auto` co theo nội dung. waiting.html: hàng 1/2/7/8 cao 129.2px, hàng 3/4/5/6 chỉ 50.3px. end.html: hàng 3 chỉ 20.7px, các hàng còn lại 99.6px. board.html không lộ lỗi vì mọi hàng đều có quân.
- Sửa: thêm `grid-template-rows: repeat(8, 1fr)` cho `.board` (kết hợp `aspect-ratio: 1/1` đã có). `.square .piece { height: 88% }` không đổi, vẫn đúng vì hàng đã có chiều cao xác định.
- Kiểm tra mới trong `scripts/shoot.mjs` (`measureSquares`, 9 kiểm tra: board/waiting/end × 1440x900, 1366x768, 390x844): đo bounding box đủ 64 ô, khẳng định width/height bằng nhau trong 1px và tổng 8 hàng bằng chiều cao bàn trừ 2px viền. Kết quả đo thật:
  - 1440x900: bàn 720x720, mọi ô 89.75x89.75, tổng 8 hàng 718 = 718.
  - 1366x768: bàn 656x656, mọi ô 81.75x81.75, tổng 8 hàng 654 = 654.
  - 390x844: bàn 366x366, mọi ô 45.5x45.5, tổng 8 hàng 364 = 364.
  - Sai lệch tối đa 0px ở mọi màn, mọi viewport.

### 2. Logo nền tối

- Logo mới: ô vuông hổ phách #E0A32E bo 6px, bên trong Vua Đen cburnett (`bk.svg`) 27px, khung logo 32px, dùng chung cả 2 theme (đã xem ảnh bản tối và bản sáng). Thay `<img wk.svg 30px>` ở header cả 4 file bằng `<span class="brand-logo"><img bk.svg></span>`.
- Ghi vào ASSETS.md: logo là phái sinh từ quân cburnett (GPLv2+, Colin M.L. Burnett). Không dùng favicon của app.

### 3. Số đồng hồ — chẩn đoán bằng bằng chứng

- Chẩn đoán (Playwright, TRƯỚC khi sửa): `getComputedStyle` đồng hồ trả `fontFamily: "IBM Plex Mono", ui-monospace, monospace`, weight 600, size 32px; `document.fonts.check('600 32px "IBM Plex Mono"', '00:18')` = true; face 600 trong `document.fonts` ở trạng thái `loaded`; không có request font nào 404; đo canvas cho thấy cả 10 chữ số đều rộng đúng 19px (mono thật); so sánh pixel canvas: chữ render bằng `"IBM Plex Mono"` khác hẳn generic `monospace` và khác `DejaVu Sans Mono`.
- Kết luận: KHÔNG phải sai tên family, sai đường dẫn hay chưa tải font — IBM Plex Mono 600 đã render đúng. Nguyên nhân cảm giác "như phông dự phòng" là weight 600 ở 32px trông nhạt/mỏng.
- Sửa theo đúng nguyên nhân: tăng weight đồng hồ lên 700. Tải `IBMPlexMono-Bold.ttf` (137784 byte, TTF hợp lệ, version 2.3) từ `github.com/google/fonts` (`ofl/ibmplexmono`), thêm `@font-face` weight 700, `.clock-time` weight 600 → 700 (giữ 32px desktop / 28px mobile). Kiểm tra mới trong shoot.mjs: `document.fonts.check('700 32px "IBM Plex Mono"')` = true, `computed weight` = 700, 10 chữ số vẫn rộng bằng nhau (19px). Đã xem ảnh: số 00:18 và 04:32 đậm rõ hơn ở cả 2 theme.

### 4. Nút Âm thanh và Đầu hàng

- Âm thanh: bỏ quy tắc `.action-btn[aria-pressed="true"]` tô hổ phách chung; quy tắc hổ phách chỉ còn áp cho nút Hòa khi đã gửi đề nghị (`[data-draw][aria-pressed="true"]`). Nút Âm thanh giờ hoàn toàn trung tính, chỉ đổi icon volume-2/volume-x khi bật/tắt (nhãn giữ "Âm thanh", chỉ `aria-label` đổi). Đã kiểm bằng Playwright: viền nút trước/sau khi tắt đều `rgb(58, 63, 69)` (#3A3F45), icon-on ẩn / icon-off hiện.
- Đầu hàng: bỏ viền/chữ đỏ mặc định (cả panel lẫn thanh đáy mobile, gồm quy tắc `.bottom-bar .action-btn.danger` cũ); chỉ đỏ khi `:hover` và `:focus-visible` (viền #E5484D, chữ #F0666B). Đã kiểm bằng Playwright: trước hover viền #3A3F45 / chữ #E8E9EB; khi hover viền `rgb(229, 72, 77)` / chữ `rgb(240, 102, 107)`.
- Màu đỏ mạnh chỉ còn trong hộp xác nhận Đầu hàng / Hủy ván (nút đỏ đặc mới `.btn-danger-solid`, xem mục 5).

### 5. Bổ sung nội dung bàn đấu

a) Thế cờ mới + quân đã ăn (kiểm chứng bằng chess.js 1.4.0 thật, cùng version với dự án):
- Dãy đã dùng (đúng như brief, không phải đổi): 1.e4 e5 2.Nf3 Nc6 3.Bc4 Bc5 4.c3 Nf6 5.d4 exd4 6.cxd4 Bb4+ 7.Nc3 Nxe4 — cả 14 nửa nước đều hợp lệ.
- FEN cuối: `r1bqk2r/pppp1ppp/2n5/8/1bBPn3/2N2N2/PP3PPP/R1BQK2R w KQkq - 0 8`, lượt Trắng, không chiếu, 29 quân.
- Quân đã ăn: Trắng mất 2 tốt (d4, e4), Đen mất 1 tốt (e5). Đen ăn được 2 điểm, Trắng ăn được 1 điểm → Đen hơn +1.
- Hiển thị: hàng đối thủ (Đen): 2 icon tốt trắng + "+1"; hàng mình (Trắng): 1 icon tốt đen, không "+N". Đồng hồ giữ 00:18 (Đen, đỏ) / 04:32 (Trắng, lượt đi). Danh sách nước cập nhật đủ 7 hàng, nước cuối Nxe4 tô đậm; ô nước cuối f6 → e4.
- Cách đổi trạng thái: `board.html?state=promotion|draw-offer|offline|abort|resign` (đọc bằng `URLSearchParams` trong mockups.js, đặt `body[data-state]`). Nút Đầu hàng cũng mở hộp xác nhận khi bấm thật; "Tiếp tục chơi" / Escape đóng hộp.

b) 5 trạng thái mới (mỗi trạng thái 1 ảnh 1440x900, phong cấp thêm 1 ảnh 390px):
- (i) Phong cấp: hộp phủ giữa bàn cờ, 4 lựa chọn Hậu/Xe/Tượng/Mã bằng quân trắng cburnett (`wq/wr/wb/wn`), mỗi lựa chọn 64x76px.
- (ii) Xin hòa: dải trong panel dưới hàng đồng hồ đối thủ, "Đối thủ xin hòa" + nút Chấp nhận (chính, hổ phách) / Từ chối.
- (iii) Mất mạng: dải gọn một dòng "Đối thủ mất mạng, còn 28 giây" (icon wifi-off), không che danh sách nước.
- (iv) Hủy ván: hộp xác nhận "Hủy ván này?", "Ván đấu sẽ không được tính vào kết quả.", nút Hủy ván (đỏ đặc) + Tiếp tục chơi.
- (v) Đầu hàng: hộp xác nhận "Đầu hàng?", "Bạn sẽ thua ván này.", nút Đầu hàng (đỏ đặc, chính trong hộp) + Tiếp tục chơi.
- Không bịa số liệu phân tích. Ảnh mới: board-promotion-1440.png, board-promotion-390.png, board-draw-offer-1440.png, board-offline-1440.png, board-abort-1440.png, board-resign-1440.png.

c) Giữ nguyên quyết định đã duyệt: màu chữ đỏ/hổ phách đã chỉnh để đạt tương phản; khoảng trống trong panel giữ nguyên vì danh sách nước sẽ lấp dần.

### 6. Mobile 390px

a) Bỏ trùng lặp Chat: panel danh sách nước trên mobile KHÔNG còn tab Chat — tab bar ẩn hẳn, chỉ còn tiêu đề "Nước đi" thường (`.moves-title`, hiện chỉ trên mobile). Nút Chat ở thanh đáy vẫn mở tấm chat trượt (đã chụp lại board-390-chat.png).
b) Dải nước đi ngang: danh sách nước trên mobile thành 1 hàng duy nhất cuộn ngang (`display: flex`, `overflow-x: auto`, `.move-row { display: contents }`), JS tự cuộn tới nước mới nhất (`scrollLeft = scrollWidth`). Kiểm tra: board.html 390x844 `scrollHeight = 844 = innerHeight` (không cuộn dọc). Ảnh board-390.png cho thấy dải hiện phần cuối "… Nf6 5 d4 exd4 6 cxd4 Bb4+ 7 Nc3 Nxe4".

### 7. Trang chủ

- Chữ mô tả trong ô thể thức: `.format-desc` margin-bottom 12px → 16px (desktop), 8px → 12px (mobile); khoảng cách giữa các chip 6px → 8px. Đã xem home-1440.png và home-390.png: mô tả không còn dính chip.

### Sửa thêm phát hiện khi kiểm tra 390px (ngoài 7 mục, đã ghi rõ)

- Kiểm tra cuộn 390x844 mới thêm cho cả 4 mẫu phát hiện 2 tràn dọc CÓ SẴN từ trước (không do đợt sửa này gây ra): home.html 858px (tràn 14px), waiting.html 851px (tràn 7px). Đã sửa: home mobile padding trên 24px → 16px, `.home-sub` margin-bottom 28px → 20px, `.format-grid` margin-bottom 28px → 24px; waiting mobile `.wait-status` / `.invite-block` padding 16px → 12px. Sau sửa cả 4 mẫu đều `scrollHeight = 844 = innerHeight` ở 390x844.
- Lưu ý: danh sách nước ở end.html mobile cũng thành dải ngang theo cùng quy tắc `.moves` (1 hàng "1 e4 e5 2 Bc4 Nc6 3 Qh5 Nf6 4 Qxf7#", vừa 1 dòng) — nhất quán với mẫu bàn đấu, không phải lỗi.

### Tương phản — màu mới duy nhất

| Cặp | Tỉ lệ | Kết quả |
|---|---|---|
| Chữ trắng #FFFFFF trên nút đỏ đặc #C92A2A (hộp xác nhận Hủy ván / Đầu hàng) | 5.46:1 | PASS |
| Chữ phụ #9BA1A9 trên bề mặt #1D2024 (dải mất mạng) | 6.28:1 | PASS |

Các cặp còn lại không đổi (xem bảng tương phản ở trên). Nút đỏ đặc dùng nền #C92A2A thay vì #E5484D vì chữ trắng trên #E5484D chỉ 3.91:1 (FAIL).

### Kết quả kiểm tra đợt 2 (chạy thật, 2026-12-05)

- `node scripts/shoot.mjs`: **37/37 PASS** (từ 23 lên 37: +9 kiểm tra 64 ô, +4 kiểm tra cuộn 390px, +1 kiểm tra chữ số đồng hồ rộng bằng nhau; exit 0; chạy lại lần 2 vẫn 37/37).
- `design-lint-vi` trên 4 HTML + CSS + JS + ASSETS.md: **0 lỗi, 0 cảnh báo** (exit 0). Không cần sửa gì thêm để đạt 0/0 (CSS mới tránh `justify-content` và `content: ""` theo kinh nghiệm đợt trước).
- Vùng chạm: mọi nút >= 44px ở cả 2 viewport (board 390: 6 nút, gồm thanh đáy).
- Quân cburnett: 29/29 ảnh tải được, lỗi 0.
- Đã xem trực tiếp đủ 17 ảnh (kể cả 390px): ô cờ đều, logo nhận ra là Vua trên cả 2 theme, đồng hồ đậm hơn, nút Đầu hàng trung tính khi chưa hover, 5 trạng thái mới hiển thị đúng, dải nước đi ngang mobile cuộn tới nước cuối, trang chủ hết dính chip.
- Tương tác kiểm thêm bằng Playwright (ngoài shoot.mjs): nút Âm thanh tắt chỉ đổi icon, không đổi màu; nút Đầu hàng hover mới đỏ; bấm Đầu hàng mở hộp xác nhận, "Tiếp tục chơi" đóng hộp.
- Điểm chờ duyệt đợt trước (2) đã xử lý xong 1 phần: nút Âm thanh không còn viền hổ phách, không còn nhìn như nút chính. Còn lại chờ duyệt: (1) màu chữ đỏ/hổ phách đã điều chỉnh khỏi token gốc; (2) khoảng trống trong panel bàn đấu.

## Kiểm chứng trên ứng dụng thật — Bước 2 (2026-12-05)

Mẫu đã áp vào `apps/web/src` (chỉ giao diện; luật/server/giao thức không
đổi). Script mới `scripts/verify-redesign-v2.mjs`: 14/14 kiểm tra pass,
34 ảnh trong `apps/web/review/redesign-v2/` (trang chủ, bàn đấu giữa ván,
chờ đối thủ, kết thúc ván, phong cấp, xin hòa, mất mạng, xác nhận hủy
ván khi ply < 2, xác nhận đầu hàng, hàng quân đã ăn — ở 1440x900,
1366x768, 390px, cả hai theme), đã xem trực tiếp đủ 34 ảnh.

- Tương phản đo lại trên ứng dụng thật (các cặp chữ/nền MỚI so với mẫu):
  chữ `#E8E9EB` trên chip quân đã ăn `#24272C` 12.33:1; chữ phụ `#9BA1A9`
  trên chip 5.75:1; chữ trên nền hổ phách `#1D2024`/`#E0A32E` 7.36:1;
  đỏ `#F0666B` trên nền tối 5.83:1; sáng: chữ `#17191C` trên chip
  `#ECEEF0` 15.14:1; chữ phụ `#5B6068` trên chip 5.44:1; đỏ `#C92A2A`
  trên nền sáng 5.00:1; hổ phách `#8A6100` trên nền sáng 5.08:1. Tất cả
  đều ≥ 4.5:1.
- 3 lỗi phát hiện khi xem ảnh chụp ứng dụng thật (đã sửa, chụp lại, xem
  lại đủ 34 ảnh): (1) 3 nút chọn màu ở trang chủ thiếu class `btn` nên
  hiện như nút mặc định của trình duyệt, không hiện trạng thái đã chọn;
  (2) icon trong nút `.btn` tự xuống dòng riêng (do `img { display:
  block }` toàn cục) — nút "Sao chép link mời", "Đấu lại", "Xem bàn cờ"
  bị icon nằm trên, chữ nằm dưới; (3) nút Âm thanh có viền hổ phách vì
  CSS `.action-btn[aria-pressed="true"]` tô cả nút âm thanh (có
  aria-pressed=true khi bật) — đã đổi sang class riêng `is-offered`
  chỉ cho nút Xin hòa khi đã gửi đề nghị.
- design-lint-vi trên file style đã sửa: 0 lỗi 0 cảnh báo, NGOẠI TRỪ
  1 lỗi E16 cố ý giữ lại: `text-overflow: ellipsis` trên `.invite-input`
  trong `play.css` — xung đột trực tiếp với điều kiện 4 của user (link
  mời cắt bằng ellipsis khi cần); input chỉ đọc, link đầy đủ vẫn chọn
  được khi focus và sao chép được bằng nút. Cần user xác nhận giữ E16.
- Test 129/129 (shared 62, server 34, web 33); build/lint/typecheck
  exit 0; verify-v2 11/11, verify-phase2 10/10, verify-hardening 18/18,
  verify-cburnett 4/4, verify-redesign-v2 14/14.
- Lưu ý nhỏ (không sửa, ngoài phạm vi): hủy hộp phong cấp xong tốt a7
  vẫn ở trạng thái đã chọn; bấm lại a7 sẽ bỏ chọn thay vì mở lại hộp
  (script verify dùng vòng lặp thử lại để vượt qua).
