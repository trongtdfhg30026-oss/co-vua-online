# Cờ vua online 1 đấu 1

Chơi cờ vua 1 đấu 1, trọng tâm là ván cờ và phân tích sau ván. Giao diện
tiếng Việt. Giai đoạn 1 có chơi tại chỗ hai người trên cùng một máy, đầy đủ
luật, đồng hồ và hệ thống thiết kế. Giai đoạn 2 có phòng online qua link
mời, đồng hồ server, kết nối lại và premove. Giai đoạn 3 có tài khoản
(đăng ký/đăng nhập), ghép trận ngẫu nhiên tính Elo (Glicko-2), hồ sơ và
lịch sử ván đấu có xem lại từng nước. Phân tích Stockfish làm ở Giai
đoạn 4, theo `ARCHITECTURE.md`.

**Trạng thái: đã xong Giai đoạn 4 và DỪNG. Không làm Giai đoạn 5.**

Thay đổi mới nhất (2026-12-06): **Redesign toàn bộ giao diện kiểu
chess.com (đã commit local, chưa deploy, đang chờ duyệt)** — bảng màu mới
(nền tối `#2E2D29`, panel `#262421`, accent xanh lá `#7FA650`, ô cờ xám,
highlight nước cuối xanh dương nhạt `#7993A0`, mũi tên nước tốt nhất
vàng, premove cam), thanh kỳ thủ trên/dưới bàn cờ (tên + Elo + quân đã
ăn + đồng hồ), danh sách nước có icon quân, màn Phân tích re-skin
(bong bóng coach trắng + chip eval + nút "Giải thích"/"Tiếp theo" +
mục "Kỹ năng" tính từ thế cờ thật), premove hiển thị rõ (mũi tên cam +
hủy bằng bấm lại quân). Sửa 3 lỗi user báo: **giữ quân bị biến mất**
(gốc: `.drag-piece` dùng `position: fixed` nhưng không có `left`/`top`
nên bóng kéo rơi ngoài viewport — đã thêm `left: 0; top: 0`, đo lại
bóng nằm đúng dưới con trỏ 0px cả chuột lẫn cảm ứng), quân di chuyển
(animation 140ms, bóng ma biến mất sau ~330ms, 31 quân sau Nxe5),
icon (0 emoji, 0 icon vỡ). Kiểm chứng độc lập: test 216/216,
`verify-phase4.mjs` 35/35, audit tương tác 79/79, verify-v2 11/11,
verify-phase2 10/10, verify-hardening 18/18, verify-cburnett 4/4,
verify-redesign-v2 16/16, verify-phase3 12/12, design-lint-vi 0/0.
Chi tiết ở `ARCHITECTURE.md` mục 0.9. Sửa mũi tên quá bự + tương phản
(2026-12-06): mũi tên nước tốt nhất thu từ đầu 142% cạnh ô về 44%
(`markerUnits="userSpaceOnUse"`, thân 28%, opacity 0.65, đo từ frame
video), highlight nước cuối tách 2 màu theo ô (`#7891A0`/`#667F8E`),
highlight xem lại xanh lá `#78975D`, chấm nước đi đen mờ 32%/14%,
nút chính gradient `#7FBD50 → #62A74A`; audit tương tác lên **81/81**
(+2 hồi quy mũi tên). Chi tiết ở `ARCHITECTURE.md` mục 0.10. Viết lại
màn Phân tích 1:1 chess.com theo chỉ thị mới (2026-12-06): huy hiệu
nhãn to lên 38% cạnh ô ở góc trên-phải và nằm trên lớp mũi tên (bằng
chứng pixel: huy hiệu xanh lá nguyên chất trên đầu mũi tên vàng ở
nước Nf6 ván Ruy Lopez), biểu đồ thành area chart 2 tông
(tối `#484645`/trắng `#FDFDFD`) + tooltip "Nước N. SAN", danh sách
nước 1 dòng/hàng, nút Giải thích tối + chip eval pill tối, thanh nav
5 mục kiểu frame; tương phản WCAG mọi chữ nội dung ≥4.5:1 (bảng số đo
đầy đủ ở mục 0.11); test 216/216, verify-phase4 35/35, audit 81/81,
không cuộn trang ở 1440x900/1366x768. Lưu ý: lint chuẩn 0/0, còn 1
lỗi E16 cố ý giữ lại (tên nhãn dài cắt bằng "…" trong ô nước — xem
mục 0.11.7, cần user xác nhận như E16 ở `.invite-input`). Chi tiết
ở `ARCHITECTURE.md` mục 0.11. Viết lại màn Phân tích vòng 3
(2026-12-06): huy hiệu chuẩn chess.com (Thiên tài #26c2a3, Tuyệt vời
#5c8bb0, Tốt nhất sao #81b64c, Xuất sắc #96bc4b, Tốt #96af8b, Lý thuyết
sách #d5a47d, Thiếu chính xác #f7c631, Sai lầm #ffa459, Bỏ lỡ #ff7769,
Sai lầm nghiêm trọng #fa412d — tương phản ký hiệu tối ≥4.5:1 ở cả 11
nhãn), danh sách nước chỉ còn huy hiệu + icon quân + SAN (bỏ chữ tên
nhãn; lỗi E16 cố ý cũ hết hẳn), mũi tên nước tốt nhất đổi sang xanh lá
#81b64c opacity 0.75 và CHỈ vẽ khi nước sai hoặc Thử lại (không vẽ ở
Qh4#), header gọn 40px chỉ trong màn Phân tích để bàn cờ lên **728px**
ở 1440x900, biểu đồ nằm trong từng tab (Tổng quan: trên cùng; Nước đi:
ngay dưới danh sách), nav 5 nút có ▶ Tự chạy (1 nước/1.2s, bấm ở cuối
ván quay về đầu). Kiểm chứng: test 216/216, verify-phase4 **37/37**
(+2 assert mũi tên mới), audit 81/81, các script cũ 11/11, 10/10,
18/18, 4/4, 16/16, 12/12, design-lint-vi 0/0, không cuộn trang ở
1440x900/1366x768. Chi tiết ở `ARCHITECTURE.md` mục 0.12. Trước đó (2026-12-05):
**Giai đoạn 4 xong** — phân tích ván đấu
bằng Stockfish 19 Lite WASM (chạy trong Web Worker, depth 16, MultiPV 2,
chỉ sau khi ván kết thúc), thanh eval, mũi tên nước tốt nhất, nhãn từng
nước, biểu đồ lợi thế bấm được, chế độ Thử lại, nhập/xuất PGN; lý thuyết
khai cuộc từ bộ dữ liệu lichess (CC0, 3.756 vị trí). Trong lúc
kiểm chứng Giai đoạn 4, audit tìm được **lỗi thật số 7**: đồng hồ server
có thể ra số lẻ ms (RTT/2) làm PostgreSQL từ chối nước đi (`db-error`) —
đã sửa (làm tròn về ms nguyên) + 2 test hồi quy. Trước đó: Giai đoạn 3 —
đăng ký/đăng nhập (mật khẩu argon2id, phiên HttpOnly cookie), ghép trận
ngẫu nhiên tính Elo (Glicko-2, người mới 1500/RD 350), hồ sơ 3 thể thức,
lịch sử ván đấu và xem lại từng nước; ván mời link vẫn chơi khách không
tính điểm. Trước đó cùng ngày: user đã chọn bộ quân **cburnett (GPLv2+,
Colin M.L. Burnett)** làm bộ chính thức ở mọi nơi — bàn cờ, quân đã ăn,
hộp phong cấp, logo, favicon; hai bộ ứng viên còn lại và bộ tự vẽ cũ đã
xóa, giấy phép GPL-2.0 đầy đủ lưu ở
`apps/web/src/assets/pieces/LICENSE-GPLv2.txt`, xem `apps/web/ASSETS.md`.
Banner mất kết nối đổi thành dải gọn một dòng ở đầu cột phải, không che
danh sách nước, không đẩy bàn cờ. Trước đó (2026-12-04): ba bộ quân ứng
viên từ lila (chessnut, cburnett, rhosgfx) đã tải về để chờ chọn — xem ảnh
`apps/web/review/pieces-compare-v2.png` và `apps/web/ASSETS.md`; quân đã
ăn lấy từ lịch sử nước đi (đúng cả khi phong cấp, bắt tốt qua đường, ăn
quân đã phong cấp), chỉ bên đang hơn mới hiện `+N`; banner chờ đối thủ
là lớp phủ, không đẩy bàn cờ xuống; PostgreSQL có thể chạy bằng Docker
Compose, xem bên dưới.

## Triển khai online (miễn phí)

Hướng đã chọn: **Oracle Cloud Always Free, vùng Singapore** — một máy ảo
ARM (2 CPU/12 GB RAM, $0 vĩnh viễn) chạy cả web, server game và Postgres,
qua Caddy với HTTPS tự động, tên miền tạm `<IP>.sslip.io`. Xem hướng dẫn
đầy đủ ở `deploy/README-DEPLOY.md` (tạo tài khoản Oracle, tạo máy ảo, mở
cổng 80/443, chạy `deploy/deploy.sh`). Gói deploy đã chuẩn bị xong nhưng
chưa chạy trên máy Oracle thật — lần chạy đầu trên đó mới là kiểm chứng
thật. Cần lưu ý: cron giữ máy + sao lưu database mỗi đêm là bắt buộc
(Oracle có thể thu hồi máy bỏ không 7 ngày).

**Không có thẻ ngân hàng?** Dùng hướng thay thế **Render free +
Neon free** (đều không cần thẻ), xem `deploy/README-RENDER.md` và
`deploy/render.yaml`: một Web Service Render ở Singapore chạy cả web lẫn
server game trên cùng origin, database Postgres ở Neon Singapore.
Giới hạn: service ngủ sau 15 phút không có traffic (lần mở đầu chờ
khoảng 15 giây–1 phút), 750 giờ chạy/tháng.

## Chạy

Yêu cầu: Node.js 20 trở lên, npm 10 trở lên, PostgreSQL 16.

```sh
npm install
```

Tạo database và user cho dev (lần đầu, cách thủ công bằng PostgreSQL đã
cài trên máy):

```sh
sudo -u postgres psql -c "CREATE USER covua PASSWORD 'covua-dev-pass';"
sudo -u postgres psql -c "CREATE DATABASE co_vua_online OWNER covua;"
sudo -u postgres psql -c "CREATE DATABASE co_vua_online_test OWNER covua;"
```

## Chạy PostgreSQL bằng Docker Compose (khuyến nghị)

Cách này không phụ thuộc vào PostgreSQL đã cài sẵn trên máy đang làm
(nếu máy bị thay thế thì cài lại PostgreSQL hệ thống sẽ mất, còn dữ liệu
nằm trong volume Docker thì chỉ cần chạy lại compose).

Yêu cầu: đã cài Docker và Docker Compose (xem
https://docs.docker.com/compose/install/).

```sh
docker compose up -d          # chạy database PostgreSQL 16 ở nền
docker compose ps             # kiểm tra service db đang healthy
docker compose logs db        # xem log nếu chưa healthy
```

`docker-compose.yml` ở gốc dự án dùng image `postgres:16`, user `covua`,
database `co_vua_online`, cổng `5432`, dữ liệu bền trong volume đặt tên
`pgdata`, healthcheck bằng `pg_isready`. Mật khẩu `covua-dev-pass` trong
file chỉ dùng cho dev trên máy cá nhân, đổi khi triển khai thật.

Cấu hình server trong `apps/server/.env` (xem bên dưới) rồi chạy server
như bình thường; migration chạy tự động khi server khởi động. Dừng
database:

```sh
docker compose down           # dừng, giữ lại dữ liệu trong volume pgdata
docker compose down -v        # dừng và XÓA dữ liệu (làm lại từ đầu)
```

Lưu ý: máy làm Giai đoạn 2 không có Docker nên `docker-compose.yml` ở
đây mới chỉ được kiểm tra cú pháp YAML bằng Python, chưa được chạy thử
bằng Docker thật trên máy đó. Đừng coi đây là bằng chứng đã chạy Docker
thành công.

Cấu hình server trong `apps/server/.env` (không commit; xem
`apps/server/.env.example`):

```sh
DATABASE_URL=postgresql://covua:covua-dev-pass@127.0.0.1:5432/co_vua_online
PORT=3001
FIRST_MOVE_TIMEOUT_MS=30000
```

Migration chạy tự động khi server khởi động: runner đánh số trong
`apps/server/src/db.ts` đọc mọi file `NN_ten.sql` trong
`apps/server/migrations/` theo thứ tự, mỗi file chạy trong một transaction
và ghi vào bảng `schema_migrations`; file đã chạy thì bỏ qua, chạy được
từ database trống. Mọi truy vấn SQL đều dùng tham số `$1`, `$2`... (không
nối chuỗi giá trị người dùng vào SQL). Nước đi và snapshot ván ghi trong
cùng một transaction, lỗi thì rollback và undo nước đi.

Chạy web và server ở hai terminal:

```sh
npm run dev            # web ở http://localhost:5173
npm run dev --workspace=co-vua-server   # server ở http://localhost:3001
```

Mở http://localhost:5173, vào mục "Chơi online" ở trang chủ, chọn thể thức
và màu rồi bấm "Tạo phòng online", gửi link `/play/online/:gameId` cho đối
thủ. Hoặc vào trang Chơi tại chỗ để chơi hai người trên cùng một máy.

## Cách chơi online

- Người tạo phòng chọn thể thức (1+0, 3+2, 5+0, 10+0, 15+10) và màu
  (Trắng/Đen/Ngẫu nhiên). Người thứ hai mở link sẽ nhận màu còn lại.
- Mỗi người chơi có token riêng lưu ở trình duyệt (localStorage, theo
  gameId). Mất mạng, tải lại trang hay đóng tab rồi mở lại đều vào lại
  đúng ván, đúng đồng hồ.
- Đồng hồ chỉ chạy sau khi mỗi bên đã đi nước đầu. Không đi nước đầu
  trong 30 giây thì ván bị hủy.
- Mất mạng trong ván đang chơi: đối thủ thấy đếm ngược, 30 giây ở 1+0,
  60 giây ở thể thức khác, hết hạn thì xử thua (hòa nếu đối thủ không
  còn cách nào chiếu hết). Cả hai cùng mất mạng thì không xử oan ai.
  Kết nối lại trước hạn thì hủy đếm ngược. Server tự đo độ trễ mạng và
  bù tối đa 300ms cho mỗi nước đi.
- Giới hạn tần suất socket: move 20/phút, tạo/vào phòng 10/phút, chat
  30/phút, xin hòa/đầu hàng/đấu lại 5/phút; vượt quá thì bị từ chối với
  lỗi `rate-limited`. Chat tối đa 200 ký tự, cấm link và từ tục, 1 tin
  mỗi 2 giây.
- Premove: khi chưa tới lượt, bấm quân của mình rồi bấm ô đích để đặt nước
  chờ; tới lượt thì nước chờ tự gửi nếu còn hợp lệ. Nút "Hủy premove" để bỏ.
- Xin hòa (đối thủ đồng ý/từ chối), đầu hàng (có hộp thoại xác nhận), hủy
  ván (chỉ trước nước đầu của cả hai), đấu lại (đổi màu, ván mới cùng thể
  thức), chat trong ván (tối đa 200 ký tự).
- Không có nút Hoàn tác trong ván online. Không có tài khoản, ghép trận
  ngẫu nhiên hay Elo ở giai đoạn này.

## Kiểm tra

```sh
npm run build
npm run test
npm run lint
npm run typecheck
```

Test gồm: shared 89, server 71 (test tích hợp dùng socket.io-client thật
và PostgreSQL thật, database `co_vua_online_test`; test migration dùng
database trống `co_vua_online_migtest`; test Giai đoạn 3 dùng database
`co_vua_online_test` với tài khoản và ván ghép trận thật), web 63 (gồm 7
test biên bản ván đấu tại chỗ) — tổng 223. Xem số test hiện tại trong kết
quả `npm run test`.

Giao diện (thiết kế mới Bước 2, 2026-12-05): tối là mặc định, sáng/tối
chuyển bằng nút ở header, lựa chọn lưu vào localStorage (`co-vua-theme`).
Nhấn hổ phách `#E0A32E`; số đồng hồ dùng IBM Plex Mono weight 700.
Xem chi tiết token và kiểm chứng ở `ARCHITECTURE.md` mục 8.1 và
`design-redesign/DELIVERY.md`.

Kiểm tra lint thiết kế cho trang chính và token:

```sh
python3 ~/workspace/custom-skills/design-lint-vi/scripts/design_lint_vi.py apps/web/index.html apps/web/src/styles/tokens.css
```

## Chưa có (Giai đoạn 4/5)

- Phân tích sau ván bằng Stockfish.
- Deploy production.

## Kiểm chứng bằng Playwright

Chơi tại chỗ (Giai đoạn 1):

```sh
npm run build
npx vite preview --port 4173 --strictPort   # ở apps/web, giữ chạy ở một terminal
node scripts/verify-v2.mjs                  # ở thư mục gốc
```

Phòng online (Giai đoạn 2, tự khởi động server + web preview):

```sh
npm run build
node scripts/verify-phase2.mjs              # ở thư mục gốc
```

`verify-phase2.mjs` dùng 2 trình duyệt Chromium thật đấu Fool's mate
(f3 e5 g4 Qh4#) tới chiếu hết, kiểm tra premove, chat, tải lại trang và
mobile 390px. Ảnh chụp lưu ở `apps/web/review/`:
`pieces-light-dark-v2.png`, `online-1440-v2.png`, `online-390-v2.png`,
`online-checkmate-v2.png`, `online-reconnect-v2.png`.

Hoàn thiện Giai đoạn 2 (mất mạng, bố cục, migration):

```sh
npm run build
node scripts/verify-hardening.mjs           # ở thư mục gốc
```

`verify-hardening.mjs` kiểm tra đếm ngược khi đối thủ mất mạng, hộp phong
cấp, xin hòa, cột phải không tràn khi ván kết thúc ở 1440x900, nút Đầu
hàng/Xin hòa và ô chat ở 390px không phải cuộn qua danh sách nước. Ảnh
chụp lưu ở `apps/web/review/`: `create-room-v2.png`,
`waiting-opponent-v2.png`, `opponent-disconnected-v2.png`,
`promotion-dialog-v2.png`, `draw-offer-v2.png`, `game-end-390-v2.png`.

Tài khoản, ghép trận, Elo, lịch sử (Giai đoạn 3, tự khởi động server +
web preview):

```sh
npm run build
node scripts/verify-phase3.mjs              # ở thư mục gốc
```

`verify-phase3.mjs` dùng 2 trình duyệt Chromium thật: đăng ký 2 tài khoản
→ tìm trận 10+0 → ghép vào cùng phòng → đấu Fool's mate tới chiếu hết →
kiểm Elo người thắng trên trang Hồ sơ và ván trong Lịch sử → xem lại ván
bằng nút Trước/Sau → kiểm 390px. Ảnh chụp lưu ở
`apps/web/review/phase3/`: `register-1440-dark.png`,
`login-1440-dark.png`, `queue-1440-dark.png`, `profile-1440-dark.png`,
`history-1440-dark.png`, `review-1440-dark.png` và các bản 390px, cùng
`profile-1440-light.png`, `history-1440-light.png`.

Biên bản ván đấu tại chỗ (tự khởi động server + web preview):

```sh
npm run build
node scripts/verify-records.mjs           # ở thư mục gốc
```

`verify-records.mjs` dùng 1 trình duyệt Chromium thật, 1 context xuyên
suốt (localStorage): nhập tên An/Bình + giải FCL vòng 1 bàn 3 → đánh
Fool's mate tại chỗ → lưu biên bản kèm ghi chú → kiểm danh sách hiện
đúng tên/kết quả 0-1/điểm 0–1 → mở lại tua nước đi → sửa ghi chú → phân
tích bằng Stockfish thật → tải lại trang vẫn thấy tóm tắt đã lưu → xuất
PGN rồi nhập lại ở /analysis và phân tích chạy xong → xóa biên bản →
danh sách về trạng thái rỗng; kiểm 1440x900 và 390px, light + dark, không
tràn ngang. Ảnh chụp lưu ở `apps/web/review/records/`:
`records-list-1440-dark.png`, `records-list-1440-light.png`,
`records-list-390-dark.png`, `records-list-390-light.png`,
`record-detail-1440-dark.png`, `record-detail-summary-1440-dark.png`,
`record-detail-1440-light.png`, `record-detail-summary-1440-light.png`,
`record-detail-390-dark.png`, `record-detail-390-light.png`.

Biên bản chung — lưu trên server, mọi máy cùng xem (tự khởi động server +
web preview):

```sh
npm run build
node scripts/verify-records-shared.mjs    # ở thư mục gốc
```

`verify-records-shared.mjs` dùng 2 trình duyệt Chromium thật, 2 context
riêng (2 máy khác nhau): máy A đánh Fool's mate tại chỗ → bấm Lưu chung →
tab Chung hiện biên bản, tab Máy này trống → máy B thấy cùng biên bản, mở
chi tiết tua nước đi, không sửa được ghi chú, không thấy nút xóa → máy B
phân tích bằng Stockfish thật, tải lại trang vẫn thấy tóm tắt đã lưu từ
server → xóa bằng token sai bị 403, tạo với nước đi bất hợp lệ bị 400 →
máy A sửa ghi chú còn sau tải lại → máy A xóa bằng đúng token, biên bản
biến mất ở cả 2 máy; kiểm 1440x900 và 390px, không tràn ngang. Không cần
đăng nhập: ai lưu biên bản thì trình duyệt đó giữ token xóa (localStorage
`covua-record-tokens-v1`); mất token thì không sửa/xóa được nữa. Ảnh chụp
lưu ở `apps/web/review/records-shared/`: `shared-list-1440-dark.png`,
`shared-detail-1440-dark.png`, `shared-list-390-dark.png`,
`shared-detail-390-dark.png`.

## Cấu trúc

```text
apps/web/            Trang React + Vite + TypeScript
apps/server/         Server Node + TypeScript + Socket.IO + pg + PostgreSQL
packages/shared/     Luật cờ (chess.js), hàm chấm điểm thuần túy, cấu hình
                     chấm điểm phiên bản 3
ARCHITECTURE.md      Kiến trúc v2/v3, đã chốt trước khi code
```

## Ghi chú: Prisma thay bằng pg

Nhiệm vụ gốc yêu cầu Prisma, nhưng `npm install` Prisma 6.19.3 thất bại
lặp lại ở bước postinstall của `@prisma/engines` (tải engine từ
`binaries.prisma.sh` bị ngắt kết nối qua egress proxy), kèm cảnh báo hệ
thống về kiểm tra rủi ro thực thi đối với nội dung đã tải. Vì vậy lớp DB
dùng `pg` (node-postgres) + migration SQL thuần, giữ nguyên schema và
PostgreSQL thật. Chi tiết ở mục 5 trong `ARCHITECTURE.md`.

## Deploy

Chưa deploy. Hướng deploy production (web tĩnh + server Node + Postgres)
làm ở Giai đoạn 5, theo mục 3 và mục 12 trong `ARCHITECTURE.md`.
