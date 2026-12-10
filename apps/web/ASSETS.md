# ASSETS.md

Hồ sơ tài sản dùng trong trang web, Giai đoạn 1.

| Tài sản | Đường dẫn | Nguồn | Giấy phép | Ghi chú |
| --- | --- | --- | --- | --- |
| Quân cờ trắng Tốt, Mã, Tượng, Xe, Hậu, Vua | `src/assets/pieces/wp.svg`, `wn.svg`, `wb.svg`, `wr.svg`, `wq.svg`, `wk.svg` | lichess-org/lila, `public/piece/cburnett` | GPLv2+ | Bộ quân CHÍNH THỨC từ 2026-12-05 (user đã chọn cburnett). Tác giả Colin M.L. Burnett. Xem mục "Bộ quân chính thức — cburnett" bên dưới |
| Quân cờ đen Tốt, Mã, Tượng, Xe, Hậu, Vua | `src/assets/pieces/bp.svg`, `bn.svg`, `bb.svg`, `br.svg`, `bq.svg`, `bk.svg` | lichess-org/lila, `public/piece/cburnett` | GPLv2+ | Bộ quân CHÍNH THỨC từ 2026-12-05 (user đã chọn cburnett). Tác giả Colin M.L. Burnett |
| Logo vua trắng | `public/favicon.svg` | Bản sao của `src/assets/pieces/wk.svg` (cburnett) | GPLv2+ | Dùng làm favicon; cập nhật 2026-12-05 theo bộ quân chính thức |
| Logo thương hiệu (ô vuông hổ phách + Vua Đen) | `src/App.tsx` dùng `src/assets/pieces/bk.svg` | Phái sinh từ cburnett (Vua Đen), ô hổ phách `#E0A32E` vẽ thêm | GPLv2+ (phần quân cờ) | Từ Bước 2 (2026-12-05), dùng chung cả hai theme; ghi chú phái sinh trong mục "Logo thương hiệu" bên dưới |
| Icon giao diện (34 file: chevron-left, chevron-right, chevrons-left, chevrons-right, copy, download, eye, flag, handshake, history, hourglass, lightbulb, log-in, log-out, message-square, moon, pause, play, refresh-ccw, repeat, save, search, sun, timer, trash-2, trophy, user, users, volume-2, volume-x, wifi-off, x, zap) | `src/assets/icons/*.svg`, dùng qua `src/components/ui/Icon.tsx` | Lucide, copy từ `design-redesign/icons/` (bộ Lucide duy nhất); 7 icon Giai đoạn 3 (user, log-in, log-out, history, chevron-left, chevron-right, search) tải từ `raw.githubusercontent.com/lucide-icons/lucide/main/icons/<tên>.svg` ngày 2026-12-05, riêng history tải từ `cdn.jsdelivr.net/npm/lucide-static@latest/icons/history.svg` (cùng dự án Lucide, file `history.svg` trên nhánh main trả 404) rồi gỡ dòng license comment và class cho khớp định dạng các icon cũ; 2 icon chevrons-left/chevrons-right thêm 2026-12-06 theo đúng đường path của Lucide (ISC), dùng cho nút Đầu/Cuối ở trang phân tích; 2 icon play/pause thêm 2026-12-06 từ cùng nguồn Lucide raw, dùng cho nút Tự chạy ở thanh điều hướng phân tích; 3 icon save/download/trash-2 thêm 2026-12-09 cho tính năng biên bản ván đấu, tải từ `cdn.jsdelivr.net/npm/lucide-static@1.89.0/icons/<tên>.svg` (cùng dự án Lucide, `raw.githubusercontent.com/lucide-icons/lucide/main/icons/<tên>.svg` trả 404 ngày 2026-12-09, cùng trường hợp history) rồi gỡ dòng license comment và class cho khớp định dạng các icon cũ | ISC | Không emoji, không ký tự làm biểu tượng |
| Phông IBM Plex Mono 500, 600, 700, subset latin | Gói npm `@fontsource/ibm-plex-mono`, file woff2 tự host trong bản build | Google Fonts, đóng gói qua Fontsource | OFL 1.1 | Chỉ dùng cho số đồng hồ (weight 700); không tải phông từ mạng ngoài |
| Phông Be Vietnam Pro 400, 500, 600, 700, subset latin và vietnamese | Gói npm `@fontsource/be-vietnam-pro`, file woff2 tự host trong bản build | Google Fonts, đóng gói qua Fontsource | OFL 1.1 | Không tải phông từ mạng ngoài |
| Âm thanh đi quân, ăn quân, chiếu, hết giờ | Tổng hợp bằng Web Audio trong `src/lib/sounds.ts` | Tự tạo bằng mã | Tự thiết kế, thuộc dự án | Không dùng file âm thanh ngoài |
| Stockfish 19 Lite WASM (engine phân tích sau ván) | Gói npm `stockfish@19.0.1`, 2 file `stockfish-19-lite-single.js` + `stockfish-19-lite-single.wasm` copy vào `dist/engine/` lúc build (xem `vite.config.ts`) | nmrugg/stockfish.js, `https://github.com/nmrugg/stockfish.js` | GPL-3.0 | Engine "Stockfish 19 Lite WASM", NNUE nn-61e7af4bb97d. Chỉ chạy khi người dùng bấm phân tích ván đã kết thúc, không chạy trong ván. Văn bản GPL-3.0 đầy đủ: `public/licenses/stockfish-GPLv3.txt` |
| Bộ dữ liệu khai cuộc ECO (3.756 vị trí ply ≤ 20) | `public/openings.json` (EPD → tên khai cuộc), fetch lazy khi phân tích | lichess-org/chess-openings, commit 48a8c0e7 (2026-11-20), DOI 10.5281/zenodo.19608774 | CC0 1.0 | Khóa tra cứu: EPD 3 trường đầu, trường en passant chuẩn hóa thành "-". Văn bản CC0: `public/licenses/openings-CC0.txt` |

Không dùng ảnh, quân cờ, logo hay âm thanh nào của chess.com hay của bên
thứ ba chưa có giấy phép. Không dùng ảnh AI.

## Bộ quân chính thức — cburnett (từ 2026-12-05, user đã chọn)

Bộ quân chính thức hiện tại là **cburnett**, tác giả **Colin M.L. Burnett**,
giấy phép **GPLv2+**, nguồn
`https://github.com/lichess-org/lila/tree/master/public/piece/cburnett`
(tải ngày 2026-12-04 từ `raw.githubusercontent.com`, 12 file
`src/assets/pieces/*.svg`). Văn bản giấy phép đầy đủ lưu tại
`src/assets/pieces/LICENSE-GPLv2.txt` (tải từ
`https://www.gnu.org/licenses/gpl-2.0.txt`, 338 dòng, kiểm tra đúng là văn
bản GNU GPL version 2, June 1991).

Nghĩa vụ khi dùng GPLv2+: giữ nguyên giấy phép và ghi nguồn (tác giả +
giấy phép) khi phân phối lại bộ quân; mọi file quân trong dự án này vẫn
giữ nguyên nội dung gốc của lichess, không sửa đổi. Bộ tự vẽ cũ đã xóa
hoàn toàn (kể cả favicon cũ, đã thay bằng bản sao của `wk.svg` cburnett).
Hai bộ ứng viên không được chọn (chessnut, rhosgfx) đã xóa cùng toàn bộ
thư mục `src/assets/pieces-candidates/`; chỉ còn 12 file cburnett trong
`src/assets/pieces/` (cộng file `LICENSE-GPLv2.txt`).

## Logo thương hiệu — ô hổ phách + Vua Đen (từ Bước 2, 2026-12-05)

Logo ở header là ô vuông hổ phách `#E0A32E` bo góc 6px, bên trong là Vua
Đen cburnett (`src/assets/pieces/bk.svg`, tác giả Colin M.L. Burnett,
GPLv2+), dùng chung cho cả hai theme (vua trắng trên nền tối trước đây
khó đọc nên đổi sang vua đen). Phần quân cờ giữ nguyên nội dung gốc của
lichess, không sửa đổi; ô hổ phách là phần vẽ thêm của dự án. Favicon
(`public/favicon.svg`) vẫn là bản sao Vua Trắng cburnett (`wk.svg`).
Nghĩa vụ GPLv2+ như mục cburnett ở trên: giữ nguyên giấy phép và ghi
nguồn khi phân phối lại bộ quân.

## Quân cờ ứng viên — ĐÃ XÓA (chỉ còn là bằng chứng so sánh)

Ba bộ ứng viên (chessnut của Alexis Luengas, Apache 2.0; cburnett của
Colin M.L. Burnett, GPLv2+; rhosgfx của RhosGFX, CC0 1.0) từng lưu riêng
trong `src/assets/pieces-candidates/` để chờ user chọn. Ngày 2026-12-05
user chọn **cburnett**, bộ này đã chép sang `src/assets/pieces/` làm bộ
chính thức, hai bộ còn lại và toàn bộ thư mục ứng viên đã xóa. Ảnh so
sánh cả ba bộ trên cùng thế cờ sau 1.e4 e5 2.Nf3 Nc6 3.Bc4 vẫn giữ trong
`review/` làm bằng chứng, không xóa:
`review/pieces-compare-v2.png`, `review/pieces-board-chessnut.png`,
`review/pieces-board-cburnett.png`, `review/pieces-board-rhosgfx.png`,
`review/pieces-board-390px.png`; lưới 12 quân từng bộ:
`review/pieces-chessnut-v2.png`, `review/pieces-cburnett-v2.png`,
`review/pieces-rhosgfx-v2.png`. Giấy phép từng bộ đã kiểm trong
`COPYING.md` của lila, mục "Exceptions (free)": lila nói chung là AGPLv3+,
nhưng các file trong bảng ngoại lệ này mang giấy phép riêng ghi trong
bảng. Cả ba bộ đều không có điều khoản NC.

| Bộ | Đường dẫn cũ (đã xóa) | Tác giả | Giấy phép | Dòng trong COPYING.md |
| --- | --- | --- | --- | --- |
| chessnut | `src/assets/pieces-candidates/chessnut/*.svg` (12 file wP/wN/wB/wR/wQ/wK/bP/bN/bB/bR/bQ/bK) | Alexis Luengas | Apache 2.0 | `public/piece/chessnut \| [Alexis Luengas](https://github.com/LexLuengas) \| [Apache 2.0](https://github.com/LexLuengas/chessnut-pieces/blob/master/LICENSE.txt)` |
| cburnett | `src/assets/pieces-candidates/cburnett/*.svg` (12 file) — nay là bộ chính thức trong `src/assets/pieces/` | Colin M.L. Burnett | GPLv2+ | `public/piece/cburnett \| [Colin M.L. Burnett](https://en.wikipedia.org/wiki/User:Cburnett) \| [GPLv2+](https://www.gnu.org/licenses/gpl-2.0.txt)` |
| rhosgfx | `src/assets/pieces-candidates/rhosgfx/*.svg` (12 file) | RhosGFX | CC0 1.0 | `public/piece/rhosgfx \| [RhosGFX](https://rhosgfx.itch.io/) \| [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/)` |
