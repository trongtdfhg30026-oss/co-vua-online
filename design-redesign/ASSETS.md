# ASSETS.md | Mẫu tĩnh thiết kế lại giao diện cờ vua (Bước 1)

Hồ sơ tài sản dùng trong `design-redesign/`. Mọi ảnh/icon/font đều có nguồn và giấy phép kiểm chứng được. Không dùng ảnh AI, không dùng ảnh tự vẽ.

## Font chữ

| Tài sản | Nguồn | Giấy phép | File trong mẫu |
|---|---|---|---|
| Be Vietnam Pro 400/500/600/700, subset latin + vietnamese | Gói npm `@fontsource/be-vietnam-pro` 5.3.0 (bản build `apps/web/dist/assets/`, do `node_modules` của dự án đã bị dọn trống) | SIL Open Font License 1.1 | `fonts/be-vietnam-pro-latin-400/500/600/700.woff2`, `fonts/be-vietnam-pro-vietnamese-400/500/600/700.woff2` |
| IBM Plex Mono 500/600/700 (chỉ dùng cho số đồng hồ) | `github.com/google/fonts`, thư mục `ofl/ibmplexmono` (`IBMPlexMono-Medium.ttf`, `IBMPlexMono-SemiBold.ttf`, `IBMPlexMono-Bold.ttf`) | SIL Open Font License 1.1 | `fonts/ibm-plex-mono-500.ttf`, `fonts/ibm-plex-mono-600.ttf`, `fonts/ibm-plex-mono-700.ttf` |

## Biểu tượng

| Tài sản | Nguồn | Giấy phép | Icon đã dùng |
|---|---|---|---|
| Lucide | `raw.githubusercontent.com/lucide-icons/lucide/main/icons/` (tải từng file `.svg`, inline trực tiếp vào HTML, stroke 2) | ISC | sun, moon, zap, timer, hourglass, copy, check (dự phòng), flag, handshake, repeat, refresh-ccw, volume-2, volume-x, message-square, x, trophy, users, eye, wifi-off |

File gốc đã tải lưu tại `icons/` để đối chiếu (không dùng trực tiếp trong mẫu).

## Logo

| Tài sản | Nguồn | Giấy phép | Ghi chú |
|---|---|---|---|
| Logo header: ô vuông hổ phách #E0A32E bo 6px, bên trong Vua Đen cburnett (`bk.svg`) 27px, khung logo 32px, dùng chung cả 2 theme | Phái sinh từ quân cburnett (tác giả Colin M.L. Burnett, lichess.org lila public/piece); ô nền hổ phách là hình khối vẽ bằng CSS, không phải ảnh | GPLv2+ (phần quân Vua Đen) | Tham chiếu tương đối `../apps/web/src/assets/pieces/bk.svg`, KHÔNG copy. Không dùng favicon của app (thuộc ứng dụng thật). |

## Quân cờ

| Tài sản | Nguồn | Giấy phép | Ghi chú |
|---|---|---|---|
| Bộ quân cburnett, 12 file SVG | lichess.org (lila public/piece), tác giả Colin M.L. Burnett | GPLv2+ | Tham chiếu tương đối `../apps/web/src/assets/pieces/*.svg`, KHÔNG copy sang thư mục mẫu (giữ 1 nguồn thật duy nhất). Văn bản giấy phép: `apps/web/src/assets/pieces/LICENSE-GPLv2.txt`. Ghi trong `apps/web/ASSETS.md`. |

Từng file quân (đều là svg, GPLv2+, Colin M.L. Burnett, lichess):

- `bb.svg` | quân Đen, Tượng | GPLv2+ | svg | Colin M.L. Burnett | lichess
- `bk.svg` | quân Đen, Vua | GPLv2+ | svg | Colin M.L. Burnett | lichess
- `bn.svg` | quân Đen, Mã | GPLv2+ | svg | Colin M.L. Burnett | lichess
- `bp.svg` | quân Đen, Tốt | GPLv2+ | svg | Colin M.L. Burnett | lichess
- `bq.svg` | quân Đen, Hậu | GPLv2+ | svg | Colin M.L. Burnett | lichess
- `br.svg` | quân Đen, Xe | GPLv2+ | svg | Colin M.L. Burnett | lichess
- `wb.svg` | quân Trắng, Tượng | GPLv2+ | svg | Colin M.L. Burnett | lichess
- `wk.svg` | quân Trắng, Vua | GPLv2+ | svg | Colin M.L. Burnett | lichess
- `wn.svg` | quân Trắng, Mã | GPLv2+ | svg | Colin M.L. Burnett | lichess
- `wp.svg` | quân Trắng, Tốt | GPLv2+ | svg | Colin M.L. Burnett | lichess
- `wq.svg` | quân Trắng, Hậu | GPLv2+ | svg | Colin M.L. Burnett | lichess
- `wr.svg` | quân Trắng, Xe | GPLv2+ | svg | Colin M.L. Burnett | lichess

## Lưu ý

- Link mời trong `waiting.html` (`https://co-vua.online/p/7K2Q9M`) là dữ liệu mẫu cho bản mock tĩnh, chưa phải link phòng thật.
- 2 tin nhắn trong tab Chat của `board.html` là nội dung mẫu cho bản mock tĩnh.
- Các trạng thái mới của bàn đấu (phong cấp, xin hòa, mất mạng, hủy ván, đầu hàng) không thêm tài sản mới: hộp phong cấp dùng lại 4 quân trắng cburnett (`wq.svg`, `wr.svg`, `wb.svg`, `wn.svg`); dải mất mạng dùng icon Lucide `wifi-off` (ISC, đã tải về `icons/`); dải xin hòa dùng lại icon `handshake`; hộp xác nhận chỉ dùng chữ + nút có sẵn.
- Không có ảnh chụp màn hình hay ảnh trang trí nào khác trong 4 mẫu.
