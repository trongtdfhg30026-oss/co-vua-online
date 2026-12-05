# Kiến trúc web cờ vua online 1 đấu 1 — v2 (sửa lỗi Giai đoạn 1, 2026-12-04)

Ngày: 2026-12-04. Ngôn ngữ giao diện: tiếng Việt. Mục tiêu: dự án hoàn chỉnh để dùng thật, không phải demo.
Phiên bản này thay thế v1 đã trình bày trước đó. Mọi thay đổi theo yêu cầu chỉnh sửa ngày 2026-12-04 nằm ở mục 0.
Sửa lỗi Giai đoạn 1 cùng ngày nằm ở mục 0.1; cấu hình chấm điểm lên phiên bản 3.

## 0. Tóm tắt đã đổi gì so với v1

### A. Logic chấm điểm — đổi nhiều, là phần đổi lớn nhất
1. **Điểm UCI quy về người vừa đi.** Stockfish trả điểm theo bên đến lượt. Trước khi so sánh, đổi dấu khi cần để mọi điểm đều ở góc nhìn người vừa đi. Không so sánh điểm thô khác góc nhìn.
2. **Bỏ công thức mate `10000 - 500*|mate|`.** Mate thắng = win% 100, mate thua = win% 0, lưu riêng `mateIn` (số nước tới chiếu hết, dương là bên vừa đi chiếu hết). Xử lý riêng: thế đã chiếu hết, hòa, bỏ lỡ mate, tự đi vào mate, mate chậm hơn (xem mục 7.3).
3. **Loss định nghĩa lại, dùng phân số 0-1.** `loss = max(0, winPct(best) - winPct(played))`, với winPct ở dạng phân số. Biên: Tốt nhất `loss = 0`; Xuất sắc `<= 0.02`; Tốt `(0.02, 0.05]`; Thiếu chính xác `(0.05, 0.10]`; Sai lầm `(0.10, 0.20]`; Blunder `> 0.20`. Đây chính là 0%, 2%, 5%, 10%, 20% ở v1, chỉ đổi đơn vị trình bày cho khớp yêu cầu bổ sung.
4. **Mỗi nước chỉ một nhãn chính.** Thứ tự ưu tiên: Bắt buộc > Lý thuyết > Thiên tài > Tuyệt vời > Tốt nhất > Bỏ lỡ > nhãn theo loss. Một nước không bao giờ mang hai nhãn chính cùng lúc.
5. **Thiên tài siết lại.** Thí quân ròng >= 2 điểm (không tính thí tốt), tính bằng đánh giá trao đổi quân và biến chính của engine, không phải chỉ nhìn quân biến mất trên bàn. `loss <= 0.02`, sau nước đi không kém quá 0.5 tốt theo góc nhìn người đi, win% trước nước < 0.90. Loại trừ: ăn lại, đổi quân ngang, quân vốn đã không cứu được (quân bị bắt chắc chắn ở nước sau dù đi đâu).
6. **Tuyệt vời mở rộng.** Là nước tốt nhất, nước thứ hai kém >= 0.10 win%, không phải ăn lại hiển nhiên. Thêm hai trường hợp theo yêu cầu bổ sung: đổi thua thành cân, hoặc cân thành thắng (xem ngưỡng ở mục 7.4). Cả ba trường hợp đều phải là nước tốt nhất.
7. **Độ chính xác có công thức (đã sửa ở mục 0.1).** Mỗi nước: `accuracy = 103.1668 * exp(-0.04354 * (loss * 100)) - 3.1669`, giới hạn 0-100, với loss là phân số 0-1. Không còn bước quy đổi loss win% ra centipawn. Độ chính xác cả ván = trung bình của trung bình cộng và trung bình điều hòa của accuracy từng nước, đặt sàn 1 cho mỗi accuracy để tránh chia cho 0.
8. **Lý thuyết theo EPD, 20 ply đầu.** Tra theo EPD (FEN rút gọn, bỏ số đếm nước) trong 20 ply đầu, dùng bộ dữ liệu khai cuộc có giấy phép mở. Nguồn cụ thể chưa chốt ở v2: phải kiểm tra license trước khi dùng ở Giai đoạn 4, không giả định một bộ dữ liệu cụ thể đã hợp lệ.
9. **Mọi ngưỡng trong một file cấu hình có phiên bản.** `packages/shared/src/analysisConfig.ts`, `ANALYSIS_CONFIG_VERSION = 3` (tăng từ 2 sau sửa lỗi Giai đoạn 1: đổi công thức accuracy và quy tắc mate chậm hơn). Mọi hàm chấm điểm chỉ đọc ngưỡng từ file này, không hard-code ngưỡng rải rác. Giai đoạn 4 kèm bộ PGN mẫu có nhãn mong đợi để test hồi quy; Giai đoạn 1 đã có test đơn vị cho các hàm thuần túy (cp sang win%, loss, phân loại, accuracy).

### B. Hệ thống — đổi để dùng thật
1. **Khôi phục sau khi server khởi động lại.** Server lưu snapshot ván đang diễn ra vào DB sau mỗi nước đi (FEN, đồng hồ, lượt, trạng thái) và khi khởi động lại thì nạp lại các ván đang diễn ra. Không mất ván chỉ vì restart.
2. **Mỗi nước đi kèm số ply.** Client gửi `ply` dự kiến; server từ chối nếu ply trùng hoặc sai thứ tự, trả về trạng thái đúng để client đồng bộ lại.
3. **Giữ lịch sử trong chess.js, không dựng lại chỉ từ FEN.** Server giữ một instance `Chess` cho mỗi ván đang diễn ra, nạp lại bằng cách chơi lại toàn bộ nước đi từ DB khi khởi động lại. FEN đơn lẻ mất lịch sử lặp lại và số đếm 50 nước, nên không đủ để phán hòa lặp 3 lần hay 50 nước.
4. **Hết giờ, mất mạng, hủy ván.** Hết giờ: thua, trừ khi đối thủ không còn cách nào chiếu hết thì hòa. Viết hàm riêng `decideTimeoutResult()` cho trường hợp này, không dùng chung hàm kiểm tra hòa trên bàn. Mất mạng: đồng hồ vẫn chạy. Hủy ván nếu không đi nước đầu đúng hạn (xem mục 5.4). Bù độ trễ mạng có giới hạn: tối đa 300 ms cho mỗi nước đi, không cộng dồn vô hạn.
5. **Bảo mật.** Mật khẩu băm bằng argon2id. Kiểm tra quyền ở mọi sự kiện socket (người gửi có phải người chơi của ván đó không, ván có đang diễn ra không). Giới hạn tần suất theo IP và theo tài khoản. Lọc chat (từ cấm, link, spam lặp).
6. **Phân tích không đáng tin tuyệt đối.** Phân tích chạy ở trình duyệt nên không dùng cho Elo hay xử phạt. Lưu kèm phiên bản engine, depth, và phiên bản cấu hình chấm điểm với mỗi kết quả phân tích.
7. **Phân tích trên điện thoại.** Có tiến trình, hủy, tiếp tục, cache kết quả từng ply vào IndexedDB để không phân tích lại. Nếu dùng Stockfish đa luồng (SharedArrayBuffer) thì phải cấu hình header COOP/COEP; nếu dùng bản đơn luồng thì không cần. Tuân thủ GPL: kèm giấy phép, mã nguồn Stockfish, và ghi rõ đã sửa gì nếu có sửa.

### C. Giao diện và trải nghiệm — thêm hệ thống thiết kế
- Lập hệ thống thiết kế trước khi làm màn hình: màu, chữ, khoảng cách, nút, hộp thoại, sáng/tối. Bản sắc riêng, không sao chép chess.com. Hướng thẩm mỹ: xem mục 8.
- Bàn cờ là trung tâm, to nhất có thể; bố cục không nhảy khi danh sách nước dài ra (danh sách nước có chiều cao cố định, cuộn trong khung riêng).
- Mọi màn hình có trạng thái đang tải, trống, lỗi, mất kết nối.
- Đạt ở 360px, 390px, 768px, 1440px. Kéo quân không làm cuộn trang (`touch-action: none` trên bàn cờ).
- Dùng được bằng bàn phím, nhãn có cả biểu tượng và chữ (không chỉ dựa vào màu), tôn trọng `prefers-reduced-motion`.
- Xác nhận trước khi đầu hàng (hộp thoại xác nhận, không đầu hàng ngay khi bấm nhầm).

### 0.1 Sửa lỗi Giai đoạn 1 (2026-12-04, chưa sang Giai đoạn 2)
1. **Màu bàn cờ bị ngược, đã sửa.** Công thức cũ cho a1 là ô sáng, sai luật bàn cờ. Công thức đúng: ô sáng khi `(chỉ số cột + số hàng) % 2 === 0`, tức a1 tối, h1 sáng, d1 sáng, d8 tối. Helper thuần túy `squareIsLight(square)` nằm ở `apps/web/src/lib/board.ts`, Chessboard dùng helper đó. Màu chữ tọa độ theo class ô nên tự đúng khi class đổi.
2. **Độ chính xác đổi công thức.** Bỏ `winPctLossToCpLoss` và `accuracyFromWinPctLoss`. Công thức mới: `accuracy = 103.1668 * exp(-0.04354 * (loss * 100)) - 3.1669`, giới hạn 0-100, với loss là phân số 0-1. Thay bằng `accuracyFromLoss(bestWinPct, playedWinPct) = moveAccuracy(moveLoss(best, played))`.
3. **Mate chậm hơn không còn là Sai lầm hay Blunder.** Nước tốt nhất và nước đã đi đều là mate cho cùng bên thì loss = 0, nhãn chính là Xuất sắc, kèm ghi chú `mateSlowerBy = playedMateIn - bestMateIn`. Chỉ khi `mateSlowerBy <= 0` mới là Tốt nhất.
4. **Bắt buộc chỉ khi có đúng 1 nước hợp lệ.** Không gắn Bắt buộc chỉ vì mọi nước đều dẫn tới bị chiếu hết; thế chiếu hết có 0 nước hợp lệ nên cũng không phải Bắt buộc.
5. **Bố cục vừa 1440x900 và 1366x768, không cuộn dọc.** Cỡ bàn tính theo cả chiều cao: `min(720px, 100dvh - 350px)`, trong đó 350px là phần ngoài bàn đã đo thực tế (339px) cộng dự phòng. Ở màn hình thấp, header, đồng hồ, nút điều khiển và cột phụ được siết padding để vừa khung hình, không giấu nút nào.
6. **Đồng hồ tại chỗ tách thành `LocalClock` thuần túy** (`apps/web/src/lib/clock.ts`): `start`, `tick(nowMs)`, `applyMove` cộng increment cho bên vừa đi, `restore` cho hoàn tác. Test dùng thời gian giả. Ảnh cũ hiện 10:00 sau 5 nước vì các nước đi trong chưa tới 1 giây và `formatClock` dùng ceil, không phải đồng hồ đứng yên.
7. **Premove không có trong Giai đoạn 1.** Premove chỉ có nghĩa khi online, đối thủ đang suy nghĩ và server giữ nước đi chờ. Chuyển premove sang Giai đoạn 2, không làm premove giả ở chế độ tại chỗ.

### 0.2 Giai đoạn 2 — phòng online, đồng hồ, kết nối lại (2026-12-04, đã xong, DỪNG sau giai đoạn này)
- **Sửa trước:** quân đen vẽ lại cả 6 quân (viền ngoài tối `#0F0C08` width khoảng 2, thân tối, nét chi tiết sáng `#EADFC6` nằm trong silhouette); nút điều khiển chuyển từ cột bàn cờ sang cột phải (`aside play-side`, dưới danh sách nước), bỏ khung "Ghi chú"; cỡ bàn đổi thành `min(760px, calc(100dvh - 260px))` (phần ngoài bàn còn khoảng 252px sau khi bỏ nút khỏi cột bàn, đo lại bằng Playwright: 1440x900 và 1366x768 không cuộn dọc).
- **Server** (`apps/server`, Node + TypeScript + Socket.IO + `pg` + PostgreSQL 16 thật, database `co_vua_online` / `co_vua_online_test`, port mặc định 3001): `GameManager` giữ một instance `ChessGame` cho mỗi ván đang diễn ra; `ServerClock` thuần túy (test thời gian giả); token riêng cho từng màu (lưu sha256 hash, trả token gốc một lần, client lưu theo gameId vào localStorage); `guestId` lưu localStorage.
- **Kiểm tra ở mọi sự kiện socket:** token khớp với màu của ván đó, ván đang ở trạng thái cho phép, ply gửi kèm khớp ply hiện tại (sai ply/trùng ply/sai lượt/nước sai/người ngoài đều bị từ chối và trả lại `gameState` đúng). Người ngoài ván chỉ được xem (spectator): không đi quân, không chat, không xin hòa/đầu hàng. Vào ghế chỉ bằng `guestId` mà không có token là không được (đã bỏ đường fallback cũ — guestId không phải bí mật chứng thực).
- **Tạo phòng:** socket `createGame` (cũng có REST `POST /api/games`) với thể thức 1+0, 3+2, 5+0, 10+0, 15+10 và màu Trắng/Đen/Ngẫu nhiên; trả gameId và link mời `/play/online/:gameId`. Người thứ hai mở link thì vào phòng, nhận màu còn lại (random thì bốc thăm khi đủ 2 người). Trang chủ có mục "Chơi online" với form tạo phòng hoạt động thật; trang `OnlineGamePage` dùng lại Chessboard, hiện đồng hồ từ server, danh sách nước, quân đã ăn, chat, nút Xin hòa/Đầu hàng/Hủy ván/Đấu lại; không có nút Hoàn tác trong ván online.
- **Đồng hồ và kết quả:** xem mục 9. Hết giờ dùng hàm riêng `decideTimeoutResult`; xin hòa (đối thủ đồng ý/từ chối), đầu hàng (hộp thoại xác nhận), hủy ván (chỉ trước nước đầu của cả hai, ply < 2), đấu lại (đề nghị + đồng ý, tạo ván mới cùng thể thức, đổi màu, token mới gửi riêng từng người qua sự kiện `rematchToken`), chat (tối đa 200 ký tự, cấm link/từ tục, giới hạn 1 tin/2 giây), premove (client đặt khi chưa tới lượt, tự gửi khi tới lượt nếu còn hợp lệ, server kiểm tra như nước thường kèm ply; premove sai/hết hạn thì bỏ và báo cho client).
- **Lỗi đổi màu đã tìm ra và sửa khi kiểm chứng Playwright (hồi quy có test):** khi ván chuyển sang `playing`, server broadcast `gameState` mang `myColor` của người vừa vào cho cả phòng, khiến người tạo (Trắng) bị đổi thành Đen, không đi được quân, ván bị hủy sau 30 giây. Sửa: mọi broadcast cho cả phòng dùng `myColor: null`; mỗi client giữ màu của mình từ token đã lưu (client ưu tiên token đã lưu hơn `state.myColor`). Kèm sửa phụ: Chessboard không cho chọn quân đối thủ khi chưa tới lượt (trước đó quân Đen chọn được tốt trắng f2, hiện gợi ý nước rồi bị từ chối, gây nhầm lẫn).
- **Kiểm chứng:** test server 34 (đơn vị: clock 9, db/migration 2, chatFilter 7; tích hợp 16 bằng socket.io-client thật + PostgreSQL thật, gồm ván Fool's mate tới chiếu hết, nước sai/trùng ply/sai lượt/người ngoài bị từ chối, mất mạng rồi kết nối lại, restart server thật giữa ván, đồng hồ đứng yên trước nước đầu rồi chạy + cộng increment, hủy ván sau hạn nước đầu rút ngắn, xin hòa/đấu lại/chat/đầu hàng, transaction nước đi + snapshot khớp nhau, bù trễ tối đa 300ms, xử thua mất mạng quá hạn ở 1+0, cả hai cùng mất mạng không ai bị xử thua, kết nối lại trước hạn, flood join/move/chat bị rate-limited); test web 33 (gồm premove và không chọn được quân đối thủ; tăng từ 31 lên 33 ở Bước 2 nhờ 2 test mới cho hàng quân đã ăn); test shared 62. Playwright `scripts/verify-phase2.mjs` 10/10 (2 trình duyệt đấu Fool's mate, premove, chat, tải lại trang, mobile 390 tap); `scripts/verify-v2.mjs` 11/11 (chơi tại chỗ không bị phá); `scripts/verify-hardening.mjs` 13/13 (tạo phòng, chờ đối thủ, đếm ngược mất mạng, phong cấp a8=Q, xin hòa, cột phải không tràn sau khi ván kết thúc ở 1440x900, Đầu hàng/Xin hòa/chat trong viewport ban đầu ở 390px, kết thúc ván ở 390px). Ảnh ở `apps/web/review/` (xem trực tiếp).

### Điểm không đồng ý / làm rõ (không có điểm nào bị bác bỏ hoàn toàn)
1. **Hàm đổi điểm engine sang điểm kỳ vọng nhận cả Elo người chơi.** Đồng ý về chữ ký hàm `cpToWinPct(cp, elo?)`. Nhưng ở v1 của hàm này hệ số hiệu chỉnh theo Elo = 0, tức dùng đúng công thức đã cho. Lý do: chưa có dữ liệu ván thật để hiệu chỉnh, bịa một hệ số Elo sẽ là dữ liệu giả. Cấu hình ghi rõ `eloCalibration: { enabled: false, version: 1 }`, và việc hiệu chỉnh chỉ làm ở Giai đoạn 4 sau khi có dữ liệu.
2. **Bù độ trễ mạng.** Yêu cầu nói "có bù giới hạn" nhưng không cho con số. Kiến trúc này chốt 300 ms mỗi nước đi. Lý do: đủ bù jitter mạng thường, nhưng không đủ để làm sai lệch đồng hồ ở thể thức 1+0.
3. **Tuyệt vời: "đổi thua thành cân, cân thành thắng".** Yêu cầu bổ sung không cho ngưỡng số. Kiến trúc này chốt: thua là win% < 0.45, cân là [0.45, 0.55], thắng là > 0.55, tính theo góc nhìn người đi trước và sau nước đi. Nếu user muốn ngưỡng khác, đổi một chỗ trong `analysisConfig.ts`.
4. **Nguồn dữ liệu khai cuộc ECO.** Chưa chốt tên bộ dữ liệu cụ thể vì phải kiểm tra license thật trước khi đưa vào. Giai đoạn 4 sẽ ghi rõ nguồn và license vào ASSETS.md; không dùng bộ dữ liệu chưa kiểm tra license.
5. **"Bỏ lỡ" và "Bỏ lỡ mate" là một nhãn.** Yêu cầu bổ sung nhắc "bỏ lỡ mate" riêng, mục A nhắc "bỏ lỡ" khi đối thủ vừa sai. Kiến trúc này gộp cả hai vào nhãn Bỏ lỡ, với hai điều kiện kích hoạt riêng (mục 7.4). Không tạo thêm nhãn mới ngoài danh sách đã chốt.

## 1. Nguyên tắc nền tảng
- Server là nguồn đúng duy nhất: mọi nước đi, đồng hồ, kết quả do server quyết định bằng chess.js. Client chỉ hiển thị và gửi ý định đi.
- Không engine trong ván: Stockfish chỉ được tải sau khi ván kết thúc. Server không bao giờ gửi eval trong ván.
- Một luật cờ dùng chung: chess.js chạy ở cả client và server qua package dùng chung, tránh lệch luật.
- Tài sản tự làm: quân cờ vẽ SVG riêng, logo riêng, âm thanh tổng hợp bằng Web Audio hoặc file CC0. Không dùng tên, logo, quân cờ hay âm thanh của chess.com.

## 2. Tổng thể hệ thống
Người chơi ở trình duyệt React kết nối WebSocket tới Node server. Server giữ trạng thái ván trong bộ nhớ (một instance `Chess` cho mỗi ván đang diễn ra), ghi lịch sử vào PostgreSQL qua `pg` (node-postgres) + SQL migration (xem ghi chú Prisma ở mục 5), xử lý ghép trận, Elo, đăng nhập. Sau ván, trình duyệt chạy Stockfish WASM trong Web Worker để phân tích, rồi gửi kết quả về server lưu lại.

Luồng ván đấu: client gửi `move` kèm `ply` → server kiểm tra quyền, kiểm tra ply, kiểm tra bằng chess.js → cập nhật FEN, đồng hồ, trạng thái chiếu hết / hòa → lưu nước đi và snapshot vào DB → broadcast `gameState` cho cả hai người chơi. Broadcast cho cả phòng không mang `myColor` riêng (null); mỗi client giữ màu của mình từ token đã lưu (xem lỗi đổi màu ở mục 0.2).

Khôi phục sau restart: server khởi động, đọc các ván có `status = 'waiting'/'playing'` từ DB, chơi lại toàn bộ nước đi của mỗi ván vào một instance `Chess` mới, khôi phục đồng hồ từ snapshot, đặt `lastTickAt` = thời điểm khởi động lại (thời gian server ngừng hoạt động KHÔNG trừ vào đồng hồ người chơi) và dời `firstMoveDeadlineAt` đi đúng bằng thời gian ngừng hoạt động. Khác với phác thảo ban đầu (cộng thêm thời gian đã trôi kể từ `lastTickAt`): thời gian ngừng server không phải lỗi của người chơi nên không được trừ.

## 3. Công nghệ
- Frontend: React + TypeScript + Vite, chess.js, Socket.IO client, CSS thuần theo design token (không dùng Tailwind để giữ hệ thống thiết kế tự chủ), Zustand cho trạng thái ván
- Backend: Node.js + TypeScript + Socket.IO, Fastify hoặc Express cho REST, chess.js, argon2
- Database: PostgreSQL + `pg` (node-postgres) + SQL migration, KHÔNG dùng Prisma trong môi trường này (xem mục 5)
- Engine: Stockfish WASM, chạy trong Web Worker, UCI qua `postMessage`, MultiPV = 2, depth tối thiểu 16
- Test: Vitest cho unit, Socket.IO test client cho integration, Playwright cho 2 trình duyệt đấu nhau
- Deploy: Docker Compose cho dev, production tách web tĩnh và server Node, DB Neon Postgres

## 4. Cấu trúc thư mục
```
co-vua-online/
  ARCHITECTURE.md
  README.md
  docker-compose.yml
  apps/
    web/
      src/
        components/board/         # Chessboard, Piece, Arrows, PromotionDialog
        components/game/         # Clock, CapturedPieces, MoveList, Chat, GameControls
        components/analysis/      # EvalBar, WinChanceChart, AnalysisMoveList
        components/ui/            # Button, Dialog, Toast, EmptyState, ErrorState
        pages/                    # Home, Play, Game, History, Analysis, Profile, Login
        hooks/                    # useSocket, useGame, useClock, useSound
        workers/                  # stockfish.worker.ts
        lib/                      # api.ts, socket.ts, sounds.ts, eco.ts
        styles/                   # tokens.css, base.css, components.css
        assets/                   # pieces/*.svg, sounds/, logo.svg
      public/
    server/
      src/
        index.ts
        config/env.ts
        db/prisma.ts
        auth/                     # jwt.ts, guest.ts, password.ts (argon2)
        game/                     # GameManager.ts, Clock.ts, MoveValidator.ts, Timeout.ts
        matchmaking/              # Queue.ts, Rating.ts (Glicko-2)
        socket/                   # handlers.ts, events.ts, authSocket.ts, rateLimit.ts
        rest/                     # auth.ts, games.ts, analysis.ts, users.ts
        services/                 # gameService.ts, analysisService.ts
      prisma/
        schema.prisma
        migrations/
  packages/
    shared/
      src/
        types.ts                  # GameState, Move, TimeControl, GameResult
        chess.ts                  # wrapper chess.js: legal moves, status, FEN, history
        chessRules.ts             # insufficientMaterial, timeoutResult, draw checks
        rating.ts                 # Glicko-2
        analysis.ts               # cpToWinPct, loss, classifyMove, accuracy
        analysisConfig.ts         # mọi ngưỡng, ANALYSIS_CONFIG_VERSION = 3
        constants.ts              # time controls
        eco-openings.ts           # tra EPD, 20 ply đầu (Giai đoạn 4)
  tests/
    unit/
    integration/
    e2e/
```

## 5. Database — PostgreSQL thật, `pg` + SQL migration (không dùng Prisma)

**Quyết định thay Prisma bằng `pg` (2026-12-04, giữ nguyên):** `npm install` Prisma 6.19.3 thất bại lặp lại ở bước postinstall của `@prisma/engines`: tải engine từ `binaries.prisma.sh` bị ngắt kết nối (ECONNRESET) qua egress proxy, dù registry npm vẫn truy cập được. Ngoài ra có hai cảnh báo hệ thống về kiểm tra rủi ro thực thi đối với nội dung đã tải/giải nén (tarball Prisma trong `/tmp`, đã xóa) và nội dung file `postinstall.js` của `@prisma/engines` — không được chạy, giải nén, cài đặt, build, test, import hay trỏ cấu hình vào các nội dung đó. Vì vậy lớp DB dùng `pg` (node-postgres) + migration SQL thuần (`apps/server/migrations/001_init.sql`, chạy idempotent), giữ nguyên schema và PostgreSQL thật. `prisma` và `@prisma/client` đã gỡ khỏi `apps/server/package.json`; không import ở đâu (đã kiểm bằng grep). Nhiệm vụ gốc yêu cầu Prisma schema và `prisma migrate` — việc thay thế này được ghi rõ ở đây và trong README.

### 0.3 Hoàn thiện Giai đoạn 2 (2026-12-04, chưa sang Giai đoạn 3)
1. **pg an toàn.** Rà soát toàn bộ `apps/server/src`: 12 vị trí gọi SQL (4 ở `db.ts`: CREATE TABLE schema_migrations, SELECT version, chạy file migration, INSERT version; 8 ở `gameManager.ts`: SELECT Game, SELECT GameMove, SELECT ChatMessage, INSERT Game x2, INSERT GameMove, INSERT ChatMessage, UPDATE Game snapshot). Mọi giá trị (kể cả giá trị người dùng gửi qua socket) đều truyền qua tham số `$1`, `$2`...; không có giá trị nào được nối hay interpolation vào chuỗi SQL. Ngoại lệ duy nhất không tham số hóa được là nội dung file migration đọc từ thư mục `migrations/` local (không phải input người dùng) và các lệnh `BEGIN`/`COMMIT`/`ROLLBACK` cố định. `stateFor` — hàm duy nhất còn đường vào ghế chỉ bằng `guestId` — đã xóa hẳn (không còn ai dùng).
2. **Migration đánh số.** `db.ts` thành migration runner: đọc mọi file `NN_ten.sql` trong `apps/server/migrations` theo thứ tự, mỗi file chạy trong một transaction riêng, ghi vào bảng `schema_migrations (version, applied_at)`, file đã chạy thì bỏ qua, chạy được từ database trống và chạy lại lần hai không đổi gì. Thêm `002_disconnect.sql` (cột `disconnectedWAt/BAt`, `disconnectDeadlineWAt/BAt` ở bảng `Game`).
3. **Nước đi và snapshot cùng một transaction.** Trong `applyMove`, `INSERT GameMove` và `UPDATE Game` snapshot chạy trên cùng một client của pool trong `BEGIN`/`COMMIT`; lỗi thì `ROLLBACK` và khôi phục trọn vẹn trạng thái trước nước đi (undo cờ, khôi phục đồng hồ bằng `ServerClock.saveState/restoreState`, khôi phục status/result/reason/endedAt/clockStartedAt/drawOfferBy), trả lỗi `db-error`.
4. **Bù trễ mạng tối đa 300 ms.** Server gửi `ping` mỗi 5 giây kèm timestamp server, client trả `pong` ngay; RTT = lúc nhận pong trừ lúc gửi ping, one-way = RTT/2, lưu theo từng người chơi. Nước đi có hiệu lực lúc `now - min(oneWay, 300ms)`, đồng hồ tính tới thời điểm đó. Không tin số client gửi, không cộng dồn.
5. **Xử thua khi mất mạng quá hạn.** Một bên mất kết nối trong ván đang chơi thì đếm ngược 30 giây ở 1+0, 60 giây ở thể thức khác; đối thủ thấy đếm ngược theo từng giây trong `gameState.disconnected` (kèm sự kiện `opponentDisconnected`). Hết hạn thì xử thua bằng hàm `decideTimeoutResult` (không còn cách chiếu hết thì hòa, lý do `disconnect` / `disconnect-insufficient`). Không xử oan: cả hai cùng mất mạng thì không xử ai, ván chờ cả hai kết nối lại (bên kết nối lại sau được đặt lại đếm ngược cho bên còn mất mạng); server restart thì đặt lại đếm ngược từ lúc server lên (downtime không tính), trạng thái mất mạng lưu ở DB (`disconnectedWAt/BAt`).
6. **Giới hạn tần suất và lọc chat.** Chat đã có lọc (`chatFilter.ts`: tối đa 200 ký tự, cấm link, cấm từ tục, có test) và giới hạn 1 tin/2 giây ở `GameManager`. Thêm giới hạn chung theo từng sự kiện socket: move 20/phút, createGame/joinGame 10/phút, chat 30/phút, offerDraw/respondDraw/resign/abort/offerRematch/acceptRematch 5/phút; vượt quá thì ack lỗi `rate-limited` và không xử lý tiếp.
7. **Bố cục.** Desktop: cột phải luôn có `max-height: calc(100dvh - 77px)` và cuộn trong khung riêng, kể cả khi result-banner xuất hiện lúc ván kết thúc, trang không cuộn dọc. Mobile ≤ 900px: thứ tự trong cột phải là kết quả, điều khiển (Đầu hàng, Xin hòa), chat, rồi mới danh sách nước, để dùng được ngay mà không cuộn qua danh sách nước. Ngoài ra có thanh thao tác dính cuối màn hình (`.mobile-action-bar`, chỉ ≤ 900px, `position: fixed`) chứa Xin hòa, Đầu hàng và ô chat nhanh — vì chỉ xếp lại thứ tự vẫn chưa đủ để ô chat lọt vào viewport ban đầu 390×844; bản sao trong thẻ điều khiển/chat được ẩn ở mobile để không trùng tên truy cập, trang chừa `padding-bottom: 76px` để nội dung cuộn tới cuối không bị thanh che.

### 0.4 Sửa Giai đoạn 2 (2026-12-04, chưa sang Giai đoạn 3)
1. **Quân cờ ứng viên, chưa thay chính thức.** Bộ tự vẽ hiện tại bị đánh giá là xấu nên thay hẳn bằng bộ có giấy phép mở từ `github.com/lichess-org/lila`, thư mục `public/piece`, tải qua `raw.githubusercontent.com`. Ba bộ ứng viên lưu riêng trong `apps/web/src/assets/pieces-candidates/{chessnut,cburnett,rhosgfx}/` (đủ 12 file mỗi bộ), KHÔNG ghi đè bộ đang dùng, KHÔNG import vào code. Giấy phép kiểm tra trong `COPYING.md` của lila (bản sao lưu cạnh các bộ quân), mục "Exceptions (free)": chessnut của Alexis Luengas là Apache 2.0, cburnett của Colin M.L. Burnett là GPLv2+, rhosgfx của RhosGFX là CC0 1.0; cả ba đều không có điều khoản NC. Lưu ý: nếu chọn cburnett (GPLv2+) thì khi dùng chính thức phải tuân thủ GPL. Ảnh so sánh cả ba bộ trên cùng thế cờ sau 1.e4 e5 2.Nf3 Nc6 3.Bc4 ở `apps/web/review/pieces-compare-v2.png`, kèm lưới 12 quân từng bộ (`pieces-chessnut-v2.png`, `pieces-cburnett-v2.png`, `pieces-rhosgfx-v2.png`); màu ô trong ảnh so sánh đã kiểm bằng pixel (a1 tối, h1 sáng, a8 sáng, d8 tối). Nguồn, tác giả, giấy phép từng bộ ghi trong `apps/web/ASSETS.md`.
2. **Quân đã ăn (sửa lỗi).** Trước đây `capturedPieces` suy ra quân đã ăn từ số quân còn trên bàn so với số ban đầu nên sai khi phong cấp. Nay quân đã ăn lấy từ lịch sử nước đi (`historyVerbose()`): nước nào có trường `captured` thì ghi quân đó vào danh sách bên vừa đi, theo đúng thứ tự nước đi; hoàn tác tính lại từ lịch sử hiện tại nên tự đúng. Chênh lệch điểm tính từ quân ĐANG trên bàn (gồm quân phong cấp): tổng giá trị quân trắng trừ quân đen (P=1, N=3, B=3, R=5, Q=9, K=0). Chỉ bên đang hơn mới hiện `+N`: `CapturedRow` chỉ hiện khi `score > 0` (bên kém và hòa không hiện gì, không hiện số âm hay `+0`). Áp dụng chung cho cả `PlayPage` (tại chỗ) và `OnlineGamePage` (online, lịch sử từ server). Test: phong cấp không ăn quân, phong cấp kèm ăn quân, bắt tốt qua đường, ăn quân đã phong cấp (ghi Hậu, không ghi Tốt), hoàn tác, và chỉ bên hơn hiện `+N`.
3. **Banner không đẩy bàn cờ.** Trước đây banner "Đang chờ đối thủ", "Đối thủ mất kết nối" (đếm ngược), "Đang kết nối lại" và lỗi nằm trong luồng layout phía trên bàn cờ nên đẩy bàn cờ và đồng hồ xuống dưới nếp gấp ở 1440x900/1366x768. Nay các banner đó nằm trong `.banner-overlay` (lớp phủ tuyệt đối ở đầu cột phải, `.play-side` có `position: relative`), không chiếm chỗ trong layout: bàn cờ và cả hai đồng hồ giữ nguyên vị trí và kích thước dù banner hiện hay không. Kiểm bằng Playwright ở 1440x900 và 1366x768, cả khi banner chờ đối thủ hiện và khi banner mất kết nối hiện: `scrollHeight <= innerHeight` và bounding box của bàn cờ và cả hai đồng hồ nằm trọn trong viewport.
4. **PostgreSQL bằng Docker Compose.** Thêm `docker-compose.yml` ở gốc dự án: service `db` dùng image `postgres:16`, user `covua`, database `co_vua_online`, cổng `5432`, dữ liệu bền trong volume đặt tên `pgdata`, healthcheck `pg_isready`. Hướng dẫn đầy đủ trong `README.md` (cài Docker, `docker compose up -d`, `docker compose ps`, `DATABASE_URL`, `docker compose down` / `down -v`). Lưu ý: máy làm Giai đoạn 2 không có Docker nên file này mới chỉ được kiểm tra cú pháp YAML bằng Python, chưa chạy thử bằng Docker thật trên máy đó.

### 0.5 Thay bộ quân chính thức cburnett + dải mất kết nối gọn (2026-12-05, chưa sang Giai đoạn 3)
1. **Bộ quân chính thức là cburnett (GPLv2+).** User chọn cburnett trong 3 bộ ứng viên. 12 file SVG cburnett từ `apps/web/src/assets/pieces-candidates/cburnett/` đã chép đè vào `apps/web/src/assets/pieces/` (đổi tên `bB.svg` → `bb.svg`... để giữ nguyên import hiện tại; mọi chỗ dùng quân đều qua `PieceIcon` nên bàn cờ, hàng quân đã ăn, hộp phong cấp đều đổi theo, logo header dùng `pieces/wk.svg` cũng đổi theo). `public/favicon.svg` thay bằng bản sao của `wk.svg` cburnett. Thư mục `pieces-candidates/` đã xóa hoàn toàn (cả chessnut, rhosgfx không được chọn và bản sao cburnett); trong `pieces/` chỉ còn 12 file cburnett + `LICENSE-GPLv2.txt` (văn bản GPL-2.0 đầy đủ, tải từ `https://www.gnu.org/licenses/gpl-2.0.txt`, 338 dòng). `ASSETS.md` ghi rõ bộ chính thức, tác giả Colin M.L. Burnett, nguồn, file giấy phép và nghĩa vụ GPLv2+ (giữ giấy phép, ghi nguồn khi phân phối lại; file quân giữ nguyên nội dung gốc). Ảnh bằng chứng so sánh trong `review/` giữ nguyên, không xóa.
2. **Banner mất kết nối thành dải gọn.** Trước đây banner "Đối thủ mất kết nối" nằm trong `.banner-overlay` (lớp phủ tuyệt đối ở đầu cột phải) nên che danh sách nước. Nay là dải một dòng `.offline-strip` (~38px, chữ 13px, "Đối thủ mất kết nối · Còn N giây") nằm trong luồng bình thường ở đầu cột phải: cột phải chừa đúng chiều cao dải, phần còn lại (danh sách nước, điều khiển, chat) nằm dưới dải, không bị che; bàn cờ và đồng hồ không bị đẩy vì cột phải là cột lưới riêng có `max-height` và cuộn nội bộ. Banner "Đang chờ đối thủ" giữ nguyên dạng lớp phủ (lúc chờ chưa có nước đi nên không che gì). Kiểm bằng Playwright ở 1440x900 và 1366x768: đáy dải <= đỉnh thẻ danh sách nước, `elementFromPoint` ở giữa danh sách nước không trả về banner, `scrollHeight = innerHeight`, bàn cờ và cả hai đồng hồ trọn trong viewport.

### 0.6 Giai đoạn 3 — tài khoản, ghép trận, Glicko-2, lịch sử (2026-12-05, đã xong, DỪNG sau giai đoạn này)
1. **Tài khoản và xác thực.** Đăng ký / đăng nhập / đăng xuất qua REST trên handler `node:http` sẵn có (không thêm Express): `POST /api/auth/register`, `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me`, `GET /api/users/:username`, `GET /api/users/me/games`, `GET /api/games/:id`. Tên đăng nhập 3–20 ký tự `[a-zA-Z0-9_]`, mật khẩu tối thiểu 8 ký tự. Mật khẩu băm bằng **argon2id** (gói `argon2` ^0.45.2, `argon2.hash` mặc định là argon2id; không dùng hash yếu hơn). Phiên đăng nhập: token ngẫu nhiên 32 byte, chỉ lưu sha256 của token trong bảng `Session`, cookie HttpOnly `SameSite=Lax, Path=/`, hạn ~30 ngày. Socket.IO xác thực bằng cookie session đọc từ header handshake (trình duyệt tự gửi cookie theo handshake; JavaScript không đọc được HttpOnly cookie nên client không gửi `sessionToken` trong `auth` — khác với phác thảo ban đầu nhưng an toàn hơn và vẫn kiểm tra quyền trên cả REST lẫn socket). Chế độ khách giữ nguyên: tạo phòng bằng link mời không cần đăng nhập, ván khách luôn unrated. Rate limit đăng ký/đăng nhập 10/phút/IP, lỗi trả rõ ràng.
2. **Ghép trận.** Hàng đợi theo từng thể thức (1+0, 3+2, 5+0, 10+0, 15+10), tick 1 giây; khoảng Elo mở rộng theo thời gian chờ của người chờ lâu hơn: ±100 dưới 15 giây, ±200 dưới 30 giây, ±400 sau đó. Cùng một `userId` không bao giờ tự ghép với chính mình (kể cả 2 tab/socket). Có nút Hủy tìm trận; tìm thấy đối thủ thì server tạo ván rated qua `GameManager`, gửi `matchFound` (gameId + màu + token) cho cả hai, tự vào phòng như luồng online hiện tại. Ván đấu lại (rematch) luôn unrated — chỉ ván ghép trận mới rated.
3. **Glicko-2 (`packages/shared/src/rating.ts`).** Hàm thuần túy, dùng chung server + test. Thể thức: bullet = 1+0, blitz = 3+2 và 5+0, rapid = 10+0 và 15+10. Người mới 1500, RD 350, vol 0.06, tau 0.5. Kiểm bằng bộ test chuẩn trong bài báo Glickman: 1500/RD 200/vol 0.06 gặp 1400/RD 30 thắng, 1550/RD 100 thua, 1700/RD 300 thua → 1464.05 / RD 151.52 / vol 0.06000 (khớp bài báo trong sai số làm tròn; kiểm chéo độc lập bằng Python cho cùng kết quả). Cập nhật rating ở `GameManager.settleRatedGame`: chỉ khi ván rated, đủ 2 userId, có kết quả, chưa settle, ply >= 2 (ván abort trước nước đầu không tính điểm; hòa = 0.5 mỗi bên, kể cả hòa do hết giờ vì không đủ quân chiếu hết). Hai dòng `Rating` cập nhật + cột `white_rating_after`/`black_rating_after` của `Game` trong **một transaction** với `SELECT ... FOR UPDATE` (không tính trùng); lỗi DB thì rollback và chỉ ghi log, không làm hỏng kết thúc ván. **Lưu ý (lệch so với brief giao cho điều phối viên):** transaction cập nhật rating chạy sau khi snapshot kết quả ván đã ghi (2 transaction riêng, không phải cùng 1 transaction với lúc lưu kết quả ván). Nếu transaction rating lỗi thì kết quả ván vẫn đứng nhưng rating không đổi — chỉ ghi log, không tự thử lại. Đây là trường hợp hiếm (cần lỗi DB đúng lúc settle); chấp nhận ở Giai đoạn 3, ghi lại để xem lại ở giai đoạn sau nếu cần.
4. **Lịch sử và xem lại ván.** Lịch sử lưu ở PostgreSQL (PGN, danh sách SAN, kết quả, Elo trước/sau, thời gian, thể thức). Trang Lịch sử (`/history`, cần đăng nhập) liệt kê ván đã chơi; trang xem lại (`/games/:id`) mở bàn cờ duyệt từng nước bằng nút Trước/Sau (dùng lại `Chessboard` + `ChessGame` của shared; chưa có phân tích Stockfish — Giai đoạn 4). Trang Hồ sơ (`/profile/:username`): Elo hiện tại 3 thể thức kèm RD, số ván và thắng/hòa/thua từng thể thức, danh sách ván gần đây.
5. **Giao diện.** Trang Đăng nhập / Đăng ký, mục "Tìm trận ngẫu nhiên (tính Elo)" trên trang chủ (chọn thể thức, nút Tìm trận, trạng thái "Đang tìm đối thủ... N giây" + nút Hủy tìm trận; khi ghép được thì tự vào phòng), header hiện tên tài khoản + nút Đăng xuất khi đã đăng nhập, nút Đăng nhập khi chưa. Giữ hệ thống thiết kế Bước 2 (tối/sáng, Be Vietnam Pro, IBM Plex Mono, icon Lucide — thêm 7 icon: user, log-in, log-out, history, chevron-left, chevron-right, search — ghi trong `apps/web/ASSETS.md`), quân cburnett. Không có chữ kỹ thuật nội bộ trong UI.
6. **Kiểm chứng độc lập (2026-12-05).** Test 181/181 (shared 73, server 60, web 48 — gồm test Glicko-2 theo bộ chuẩn Glickman, test auth, test điều kiện tính/không tính điểm, test ghép trận, test tích hợp 2 tài khoản → ghép trận → chơi hết ván → Elo đổi đúng hướng → có trong lịch sử). Build/lint/typecheck exit 0, design-lint-vi 0 lỗi 0 cảnh báo. Script verify mới `scripts/verify-phase3.mjs` 12/12 (2 trình duyệt thật: đăng ký 2 tài khoản → tìm trận 10+0 → Fool's mate → người thắng Rapid 1500 → 1662, RD 350 → 290, người thua 1500 → 1338; lịch sử có ván; xem lại ván Trước/Sau đổi thế cờ). 5 script verify cũ chạy lại vẫn pass: v2 11/11, phase2 10/10, hardening 18/18, cburnett 4/4, redesign-v2 16/16. Ảnh màn mới ở `apps/web/review/phase3/` (14 ảnh: đăng nhập, đăng ký, hàng đợi, hồ sơ, lịch sử, xem lại ván ở 1440x900 và 390px, tối + sáng cho hồ sơ/lịch sử), đã xem trực tiếp từng ảnh. **Ghi chú về Elo ván đầu:** người thắng ván đầu tiên tăng +162 (1500 → 1662) — đây là hành vi đúng của Glicko-2 với RD 350 của người mới (đã tính tay kiểm lại), không phải lỗi; Elo sẽ ổn định dần khi RD giảm.

Schema đã chạy thật trên PostgreSQL 16 (database `co_vua_online` và `co_vua_online_test`):
- `Game`: id, whiteGuestId, blackGuestId nullable tới khi có người vào, creatorGuestId, whiteTokenHash, blackTokenHash, creatorTokenHash, timeControl, incrementSeconds, status (`waiting`/`playing`/`finished`/`aborted`), result, reason, fen, pgn, currentPly, whiteClockMs, blackClockMs, lastTickAt, firstMoveDeadlineAt, clockStartedAt nullable, startedAt, endedAt, createdAt, disconnectedWAt, disconnectedBAt, disconnectDeadlineWAt, disconnectDeadlineBAt (thêm ở migration 002), white_user_id, black_user_id nullable, rated (mặc định false), white_rating_before, black_rating_before, white_rating_after, black_rating_after nullable (thêm ở migration 003).
- `schema_migrations`: version, applied_at — bảng theo dõi migration đã chạy (migration runner ở `db.ts`).
- `GameMove`: gameId, ply, san, uci, fenAfter, clockWhiteMs, clockBlackMs.
- `ChatMessage`: gameId, senderGuestId, senderColor, text.
- `User` (migration 003): id, username unique, password_hash (argon2id), display_name, created_at. Khách có `guestId` lưu localStorage.
- `Rating` (migration 003): user_id, category (`bullet` / `blitz` / `rapid`), rating, rd, vol, games_played, updated_at; khóa chính (user_id, category). Glicko-2 tính riêng theo thể thức.
- `Session` (migration 003): token_hash (sha256 của token phiên, không lưu token gốc), user_id, expires_at, created_at.

Phác thảo cho các giai đoạn sau (chưa làm):
- `Analysis`: gameId, status, depth, engineVersion, analysisConfigVersion, createdAt. `AnalysisMove`: analysisId, ply, cp, mateIn, bestMove, secondBestCp, secondBestMateIn, winPctBefore, winPctAfter, loss, classification, label.

### 0.7 Triển khai online — Oracle Always Free, Singapore (2026-12-05, gói deploy đã chuẩn bị, chưa chạy trên máy thật)

Quyết định sau khi tra giá tháng 12/2026: **Oracle Cloud Always Free, vùng Singapore, 1 máy ảo ARM** (`VM.Standard.A1.Flex`, 2 OCPU/12 GB RAM, 200 GB ổ, 10 TB băng thông/tháng, $0 vĩnh viễn). Toàn bộ app (web tĩnh + server game + Postgres) chạy trên một máy, một origin qua Caddy — web và server cùng tên miền nên cookie session `SameSite=Lax` chạy bình thường, không sửa CORS hay code thêm. Tên miền tạm `<IP công khai>.sslip.io` (khỏi mua tên miền), Caddy cấp HTTPS tự động bằng Let's Encrypt.

Lý do loại các lựa chọn khác: Fly.io không còn free thật cho tài khoản mới (chỉ $1 dùng thử 7 ngày, thêm thẻ được $5/tháng nhưng dùng hết thì tự chuyển sang trả phí và tính cả tháng từ đầu); Render/Koyeb tắt máy khi không có traffic (15 phút / 1 giờ) nên không hợp game đang đánh dở; Vercel chỉ host được web tĩnh, server game Socket.IO không chạy được trên serverless (gói Hobby cắt WebSocket sau 300 giây, state trong bộ nhớ không chia sẻ giữa các lần chạy — phải viết lại server dùng Redis). Neon free (1 GB, 100 CU-giờ/tháng, không cần thẻ) vẫn là lựa chọn dự phòng cho database, đã có sẵn project ở Singapore.

Gói deploy ở `deploy/`: `Dockerfile.server` (multi-stage, Node 22 Debian để argon2 có prebuild arm64, builder có sẵn gcc/python3 để biên dịch từ source nếu thiếu), `Caddyfile` (phục vụ `apps/web/dist` + proxy `/api/*`, `/socket.io/*`, `/health` về `app:3001`), `docker-compose.prod.yml` (db Postgres 16 + app + caddy), `deploy.sh` (cài Node 22 + Docker, sinh mật khẩu Postgres, build web với `VITE_SERVER_URL=https://<tên miền>`, up compose, chờ `/health`), `backup.sh` (pg_dump, giữ 7 bản), `README-DEPLOY.md` (hướng dẫn đầy đủ: tạo tài khoản Oracle, tạo máy ảo, mở cổng 80/443, cron giữ máy + sao lưu).

Thay đổi code duy nhất cho deploy: biến môi trường `HOST` cho server (`apps/server/src/index.ts` + `server.ts`, mặc định `127.0.0.1` như cũ; compose đặt `0.0.0.0` để Caddy tới được). Không đổi luật chơi, giao thức hay giao diện.

Đã kiểm chứng trên máy làm gói deploy (2026-12-05): test 181/181, build/lint/typecheck exit 0; build web với `VITE_SERVER_URL` thử nghiệm cho thấy URL được nhúng đúng vào bundle JS; server chạy với `HOST=0.0.0.0` lắng nghe đúng 0.0.0.0:3001 và `/health` trả `{"ok":true}`; trang build chạy qua proxy cùng-origin (mô phỏng Caddy) trả 200. **Chưa kiểm chứng:** Docker image và compose chưa từng chạy bằng Docker thật (máy làm gói không có Docker); lần chạy đầu trên máy Oracle mới là kiểm chứng thật. Còn chờ user: tạo tài khoản Oracle (cần email, số điện thoại, thẻ để xác minh) + tạo máy ảo ARM ở Singapore + mở cổng 80/443, rồi chạy `deploy.sh`.

**Hướng thay thế không cần thẻ (2026-12-05, user báo không có Visa):** Render free (Web Service, vùng Singapore, 512 MB RAM/0.1 CPU, 750 giờ/tháng, không cần thẻ) + Neon free (Postgres, Singapore, vĩnh viễn, không cần thẻ). Một service Render duy nhất phục vụ cả web lẫn server game trên cùng origin nên cookie `SameSite=Lax` chạy bình thường. Giới hạn thật: service ngủ sau 15 phút không có traffic (lần mở đầu sau lúc vắng chờ khoảng 15 giây–1 phút để tỉnh; đang đánh ván thì Socket.IO giữ máy thức; ván đã lưu DB nên không mất), 5 GB băng thông/tháng, Postgres free của Render hết hạn sau 30 ngày nên không dùng. Gói ở `deploy/render.yaml` (Blueprint) + `deploy/README-RENDER.md`. Thay đổi code để phục vụ hướng này (cũng giúp hướng Oracle khỏi cần `VITE_SERVER_URL`): `apps/web/src/lib/online.ts` — `SERVER_URL` mặc định lấy `window.location.origin` khi không chạy localhost (dev vẫn `http://127.0.0.1:3001`); `apps/server/src/static.ts` (mới) + `server.ts` — server tự phục vụ file tĩnh trong `apps/web/dist` khi thư mục đó tồn tại, kèm fallback về `index.html` cho SPA, không đụng `/api/*`, `/health`, `/socket.io/*`; `package.json` gốc thêm `engines: node >= 20`. Test mới `apps/server/tests/static.test.ts` (7 test). Kiểm chứng 2026-12-05: test 188/188 (shared 73, server 67, web 48), build/lint/typecheck exit 0; server chạy thật phục vụ được trang build (curl `/` trả HTML, `/assets/*.js` đúng content-type, đường SPA fallback về index.html, `/socket.io/?EIO=4&transport=polling` vẫn trả gói mở kết nối). **Chưa kiểm chứng:** deploy lên Render thật (cần tài khoản Render + Neon của user, chưa tạo).

## 6. Realtime — Socket.IO
- Room theo ván: `game:{gameId}`. Event chính: `createGame`, `joinGame`, `inviteLink`, `findMatch`, `cancelMatch`, `move` (kèm `ply`), `gameState`, `offerDraw`, `acceptDraw`, `resign`, `abort`, `rematch`, `chat`, `reconnect`, `opponentDisconnected`, `clockUpdate`, `gameEnd`.
- Mỗi `gameState` gồm FEN, danh sách SAN, lượt đi, đồng hồ hai bên tính tới thời điểm server, trạng thái, ply hiện tại. Client không tự tính kết quả.
- Mọi sự kiện socket đều kiểm tra: socket đã xác thực chưa, người gửi có phải người chơi của ván không, ván có đang ở trạng thái cho phép hành động đó không. Sự kiện không hợp lệ bị từ chối và ghi log, không âm thầm bỏ qua.

## 7. Luật cờ và chấm điểm

### 7.1 Luật cờ (theo cách chess.com xử lý, Giai đoạn 1 kiểm bằng test)
- Đủ luật đi quân. Không được đi nước để vua mình bị chiếu (chess.js đã chặn nước đi bất hợp pháp, kể cả nước làm lộ vua).
- Nhập thành: vua và xe chưa di chuyển, giữa chúng trống, vua không đang bị chiếu, vua không đi qua ô bị tấn công và không đến ô bị tấn công. Test cả bốn trường hợp vi phạm.
- Bắt tốt qua đường: chỉ ngay ở nước kế tiếp sau khi tốt đối thủ đi hai ô. Sau đó quyền này mất.
- Phong cấp: Hậu, Xe, Tượng, Mã. Người chơi chọn quân; không mặc định thành Hậu mà không hỏi.
- Chiếu hết thắng. Hết nước đi mà không bị chiếu là hòa.
- Tự hòa khi cùng thế cờ xuất hiện lần 3: cùng vị trí quân, cùng lượt đi, cùng quyền nhập thành, cùng quyền bắt qua đường. So sánh theo lịch sử trong instance `Chess`, không chỉ so FEN hiện tại.
- Tự hòa sau 50 nước mỗi bên không ăn quân, không đi tốt. Chiếu hết ở đúng nước đó thì tính chiếu hết, không tính hòa 50 nước.
- Hòa khi không đủ quân chiếu hết: vua đấu vua, vua + tượng đấu vua, vua + mã đấu vua, vua + tượng đấu vua + tượng cùng màu ô. Kiểm tra theo luật FIDE, không chỉ đếm quân.
- Xin hòa, đầu hàng, hủy ván. Hủy ván chỉ trước khi cả hai bên đã đi nước đầu đúng hạn; sau đó chỉ còn xin hòa hoặc đầu hàng.

### 7.2 Hết giờ — hàm riêng
- `decideTimeoutResult(position, playerWhoFlagged)`: trả về thắng cho đối thủ nếu đối thủ còn khả năng chiếu hết, hòa nếu đối thủ không còn cách nào chiếu hết (kể cả khi trên bàn còn nhiều quân nhưng không thể tạo thế chiếu hết, ví dụ vua + tượng đấu vua + tượng cùng màu ô, hoặc các trường hợp FIDE tương đương).
- Hàm này tách riêng khỏi hàm kiểm tra hòa trên bàn `isInsufficientMaterialDraw()`. Lý do: hai hàm trả lời hai câu hỏi khác nhau, hòa trên bàn xét cả hai bên, hết giờ chỉ xét bên còn lại có chiếu hết được không.
- Mất mạng không dừng đồng hồ. Nếu một bên mất mạng quá cửa sổ cho phép thì xử thua theo luật hết giờ / bỏ ván, không chờ vô hạn.

### 7.3 Chấm điểm — điểm engine và mate
- Stockfish trả điểm theo bên đến lượt (`cp` hoặc `mate`). Trước khi so sánh, quy mọi điểm về góc nhìn người vừa đi: nếu bên đến lượt sau nước đi là đối thủ, đổi dấu điểm.
- Mate thắng = win% 1.0, mate thua = win% 0.0, lưu riêng `mateIn`. Không đổi mate sang centipawn tương đương.
- Các trường hợp riêng:
  - Thế đã chiếu hết: win% của bên chiếu hết là 1.0, bên bị chiếu hết là 0.0, không cần chạy engine thêm cho ply cuối.
  - Hòa (hết nước đi, lặp 3 lần, 50 nước, không đủ quân): win% 0.5 cho cả hai, loss = 0 cho nước dẫn tới hòa nếu đó là nước tốt nhất có thể.
  - Bỏ lỡ mate: nước tốt nhất là mate, nước đã đi không phải mate. Nhãn chính là Bỏ lỡ (xem 7.4), loss tính theo win%: `1.0 - winPct(played)`.
  - Tự đi vào mate: nước đã đi để đối thủ chiếu hết ở nước sau. Win% sau nước đi là 0.0, loss lớn, phân loại Blunder trừ khi mọi nước hợp lệ đều dẫn tới mate (khi đó là Bắt buộc).
  - Mate chậm hơn: nước tốt nhất và nước đã đi đều là mate cho cùng bên, nhưng `mateIn(played) > mateIn(best)`. Loss theo win% bằng 0, nhãn chính là Xuất sắc, kèm ghi chú `mateSlowerBy = mateIn(played) - mateIn(best)`. Không còn quy tắc Sai lầm hay Blunder theo số nước chậm hơn.

### 7.4 Nhãn — một nhãn chính cho mỗi nước
Thứ tự ưu tiên: Bắt buộc > Lý thuyết > Thiên tài > Tuyệt vời > Xuất sắc (mate chậm hơn) > Tốt nhất > Bỏ lỡ > nhãn theo loss.

- **Bắt buộc:** chỉ có đúng 1 nước hợp lệ. Thế chiếu hết có 0 nước hợp lệ nên không phải Bắt buộc, và không gắn Bắt buộc chỉ vì mọi nước đều dẫn tới bị chiếu hết.
- **Xuất sắc (mate chậm hơn):** nước tốt nhất và nước đã đi đều là mate cho cùng bên, `mateSlowerBy > 0`. Loss = 0.
- **Lý thuyết:** EPD của vị trí trước nước đi nằm trong bộ dữ liệu khai cuộc, và nước đi trùng với nước trong bộ dữ liệu. Chỉ xét trong 20 ply đầu.
- **Thiên tài:** thí quân ròng >= 2 điểm (không tính thí tốt), tính bằng đánh giá trao đổi quân và biến chính của engine; `loss <= 0.02`; sau nước đi eval không kém quá 0.5 tốt theo góc nhìn người đi; win% trước nước < 0.90. Loại trừ ăn lại, đổi quân ngang, quân vốn đã không cứu được.
- **Tuyệt vời:** là nước tốt nhất và thỏa một trong ba: (a) nước thứ hai kém >= 0.10 win% và không phải ăn lại hiển nhiên; (b) đổi thua thành cân: win% trước < 0.45 và sau trong [0.45, 0.55]; (c) đổi cân thành thắng: win% trước trong [0.45, 0.55] và sau > 0.55.
- **Tốt nhất:** trùng nước số 1 của engine, hoặc `loss = 0`.
- **Bỏ lỡ:** thỏa một trong hai: (a) nước trước của đối thủ là Sai lầm hoặc Blunder, mà nước hiện tại lấy lại được dưới một nửa win% đã mất; (b) nước tốt nhất là mate mà nước đã đi không phải mate.
- **Nhãn theo loss** (khi không rơi vào các nhãn trên): Xuất sắc `loss <= 0.02`, Tốt `(0.02, 0.05]`, Thiếu chính xác `(0.05, 0.10]`, Sai lầm `(0.10, 0.20]`, Blunder `> 0.20`.
- Ghi rõ trong giao diện: kết quả phân tích là ước tính, không phải điểm của chess.com.

### 7.5 Độ chính xác
- Mỗi nước: `accuracy = 103.1668 * exp(-0.04354 * (loss * 100)) - 3.1669`, giới hạn 0-100, với loss là phân số 0-1 (`packages/shared/src/analysis.ts`, hàm `moveAccuracy(loss)`; `accuracyFromLoss(bestWinPct, playedWinPct)` thay cho hàm cũ đã bỏ). Khi loss = 0 thì accuracy = 100 (tính ra 99.9999 theo công thức, làm tròn hiển thị 100); loss 0.10 cho khoảng 63.6.
- Độ chính xác cả ván = trung bình của trung bình cộng và trung bình điều hòa của accuracy từng nước. Mỗi accuracy đặt sàn 1 trước khi tính trung bình điều hòa để tránh chia cho 0.
- Công thức win%: `winPct(cp, elo?) = 0.5 + 0.5 * (2 / (1 + exp(-0.00368208 * cp)) - 1)`. Tham số `elo` có trong chữ ký hàm để dùng sau; ở cấu hình v2 hệ số hiệu chỉnh theo Elo = 0, tức chưa hiệu chỉnh.

## 8. Hệ thống thiết kế (Giai đoạn 1)
- Hướng thẩm mỹ: bàn cờ gỗ sẫm và giấy kẻ ô, lấy cảm hứng từ bàn cờ gỗ thật và sổ ghi ván đấu, không phải giao diện SaaS. Một màu nhấn duy nhất là xanh lá đậm của quân cờ và ô sáng.
- Màu (sáng / tối): nền giấy `#F7F3EA` / nền đêm `#1B1A17`, chữ chính `#211D16` / `#F2EEE3`, màu nhấn `#2F6B3A`, ô bàn cờ sáng `#EADFC6` và tối `#8A6B4A`, màu chiếu `#C0392B`, màu nước đi được gợi ý là chấm tròn cùng màu nhấn. Tương phản chữ/nền >= 4.5:1.
- Chữ: tiêu đề Be Vietnam Pro SemiBold, thân bài Be Vietnam Pro Regular, tự host file woff2, có subset tiếng Việt. Không dùng Inter, Roboto, Arial.
- Thang khoảng cách: 4 / 8 / 16 / 24 / 32 / 48. Lưới: bàn cờ chiếm cột chính, cột phụ 320px cho danh sách nước và đồng hồ, không đổi chiều cao khi danh sách dài ra. Cỡ bàn cờ: `min(760px, calc(100dvh - 260px))` để vừa 1440x900 và 1366x768 không cuộn dọc (từ Giai đoạn 2 nút điều khiển chuyển sang cột phải nên phần ngoài bàn còn khoảng 252px, trừ 260px để còn dự phòng 8px); ở màn hình thấp, header, đồng hồ, nút điều khiển và cột phụ siết padding, cột phụ cuộn trong khung riêng nếu vẫn cao hơn màn hình.
- Nút, hộp thoại, trạng thái tải / trống / lỗi / mất kết nối dùng chung một bộ component trong `apps/web/src/components/ui/`.
- Quân cờ: hiện vẫn dùng SVG vẽ riêng, phong cách nét đậm, đầu quân rõ, không sao chép bộ quân của chess.com; ba bộ ứng viên từ lila (chessnut, cburnett, rhosgfx) đã tải về và chờ user chọn, xem mục 0.4. Âm thanh: tổng hợp bằng Web Audio cho đi quân, ăn quân, chiếu, hết giờ.

## 8.1. Thiết kế lại — Bước 2 (2026-12-05, đã áp vào ứng dụng thật, thay thế mục 8)

Mẫu tĩnh duyệt ở `design-redesign/` (home/board/waiting/end.html, mẫu đã sửa vòng 2) đã áp vào `apps/web/src` — chỉ đổi giao diện, luật/server/giao thức không đổi. Token trong `apps/web/src/styles/tokens.css`, hai theme qua `data-theme` trên `html`, tối là mặc định (lưu lựa chọn vào localStorage `co-vua-theme`).

- Màu: tối nền `#15171A`, bề mặt `#1D2024`, chữ `#E8E9EB`, chữ phụ `#9BA1A9`; sáng nền `#F4F5F6`, bề mặt `#FFFFFF`, chữ `#17191C`, chữ phụ `#5B6068`. Nhấn duy nhất hổ phách `#E0A32E` (lượt đi, hành động chính); đỏ nguy cấp chỉ làm chữ `#F0666B` (tối) / `#C92A2A` (sáng), token gốc `#E5484D` chỉ dùng cho viền/nền; chữ hổ phách bản sáng `#8A6100`. Bàn cờ: ô sáng `#D9DEE3`, ô tối `#6C8196`; ô nước cuối sáng `#DCC392`, tối `#A09067`. Bo góc 4–6px, phân vùng bằng khoảng trắng và đường kẻ, không gradient, không đổ bóng trang trí.
- Chữ: Be Vietnam Pro (đã có qua `@fontsource/be-vietnam-pro`); số đồng hồ IBM Plex Mono weight 700 qua `@fontsource/ibm-plex-mono` (latin 500/600/700 woff2 tự host, OFL 1.1), kiểm chứng bằng `document.fonts.load` + `check` trong `scripts/verify-redesign-v2.mjs`.
- Icon: 18 SVG Lucide (ISC) copy từ `design-redesign/icons/` vào `apps/web/src/assets/icons/`, component `components/ui/Icon.tsx` (stroke `currentColor`); không emoji, không ký tự làm biểu tượng (quét codepoint trong `apps/web/src` không còn ký tự nào).
- Logo: ô vuông hổ phách + Vua Đen cburnett (`bk.svg`), dùng chung cả hai theme; favicon vẫn là bản sao Vua Trắng cburnett (`wk.svg`). Logo là phái sinh từ cburnett GPLv2+, ghi trong `apps/web/ASSETS.md`.
- Bố cục: trang chủ 3 ô thể thức (Bullet 1+0; Blitz 3+2, 5+0; Rapid 10+0, 15+10) + chọn màu Trắng/Ngẫu nhiên/Đen + MỘT nút chính "Tạo phòng" + nút phụ "Chơi tại chỗ". Bàn đấu: bàn cờ cao gần hết màn hình (`min(720px, calc(100dvh - 201px))`), cột phải một khối liền (đồng hồ đối thủ, tab Nước đi/Chat, hàng nút Hòa/Đầu hàng/Lật bàn/Âm thanh, đồng hồ mình); chat là tab cạnh danh sách nước (desktop), tấm trượt từ dưới (mobile). Mobile: header 1 hàng, bàn cờ rộng hết màn hình, đồng hồ sát trên/dưới, dải nước đi ngang 1 hàng tự cuộn tới nước mới nhất, thanh nút dính đáy. Chờ đối thủ: link mời thật + nút sao chép nổi bật. Kết thúc ván: bảng gọn, "Đấu lại" là chính, đóng được để xem bàn cờ. Đồng hồ dưới 20 giây đỏ.
- Hủy ván chỉ hiện khi ply < 2 (cả online và tại chỗ); sau đó chỉ còn Xin hòa và Đầu hàng. Hàng quân đã ăn chỉ hiện khi có quân bị ăn, bao trong chip nền bề mặt phụ + viền mỏng (cả hai theme, cả online và tại chỗ); khung trống "Chưa ăn quân nào" đã bỏ.
- Tương phản đã đo lại trên ứng dụng thật (ghi trong `design-redesign/DELIVERY.md`): tất cả các cặp chữ/nền mới đều ≥ 4.5:1 (thấp nhất: chữ đỏ bản sáng `#C92A2A` trên nền `#F4F5F6` 5.00:1; chữ hổ phách bản sáng `#8A6100` 5.08:1; chữ phụ trên chip quân đã ăn 5.44:1 sáng / 5.75:1 tối).
- Kiểm chứng Bước 2: test 129/129 (shared 62, server 34, web 33 — web tăng từ 31 lên 33 nhờ 2 test mới cho hàng quân đã ăn trong `GamePanels.test.tsx`, không xóa test nào); build/lint/typecheck exit 0; `scripts/verify-v2.mjs` 11/11, `verify-phase2.mjs` 10/10, `verify-hardening.mjs` 18/18, `verify-cburnett.mjs` 4/4, `scripts/verify-redesign-v2.mjs` 14/14 (mới, 34 ảnh trong `apps/web/review/redesign-v2/`, đã xem trực tiếp từng ảnh). design-lint-vi 0 lỗi 0 cảnh báo trên tất cả file style đã sửa, NGOẠI TRỪ 1 lỗi E16 cố ý giữ lại: `text-overflow: ellipsis` trên `.invite-input` — xung đột trực tiếp với điều kiện 4 của user (link mời cắt bằng ellipsis khi cần); input chỉ đọc, link đầy đủ vẫn chọn được khi focus và sao chép được bằng nút, nên không mất thông tin. Cần user xác nhận giữ E16 này.
- Git: commit TRƯỚC `91360dc` "Trước khi áp thiết kế mới Bước 2", commit SAU (ghi hash vào báo cáo Bước 2). Chỉ commit file nguồn, không commit node_modules/dist/.env (`.gitignore` đã có).

## 9. Đồng hồ và kết nối lại (đã làm ở Giai đoạn 2)
- Server lưu `remainingMs` mỗi bên và `lastTickAt` bằng thời gian server. Khi nhận nước đi hợp lệ, trừ thời gian đã trôi, cộng increment cho người vừa đi, đổi lượt.
- **Bù trễ mạng tối đa 300 ms mỗi nước.** Server gửi `ping` mỗi 5 giây kèm timestamp server, client trả `pong` ngay; RTT = lúc nhận pong trừ lúc gửi ping, one-way = RTT/2, lưu theo từng người chơi (`GameManager.recordLatency`). Nước đi có hiệu lực lúc `now - min(oneWay, 300ms)` (`effectiveMoveTimeMs` trong `clock.ts`), đồng hồ tính tới thời điểm đó thay vì lúc server nhận. Không tin số client gửi, không cộng dồn vô hạn.
- **Xử thua khi mất mạng quá hạn.** Một bên mất kết nối trong ván đang chơi thì đếm ngược 30 giây ở 1+0, 60 giây ở các thể thức khác (`disconnectTimeoutFor`, test truyền số nhỏ qua `disconnectTimeoutMs`). Đối thủ thấy đếm ngược theo từng giây trong `gameState.disconnected` và sự kiện `opponentDisconnected`. Hết hạn thì xử thua cho bên mất mạng, dùng hàm `decideTimeoutResult` để xét hòa (lý do `disconnect` hoặc `disconnect-insufficient`). Không xử oan: cả hai cùng mất mạng thì không xử ai, ván chờ cả hai kết nối lại (bên kết nối lại sau được đặt lại đếm ngược cho bên còn mất mạng); server restart thì đặt lại đếm ngược từ lúc server lên, trạng thái mất mạng lưu ở DB. Kết nối lại trước hạn thì hủy đếm ngược. Đồng hồ vẫn chạy trong lúc mất mạng, chỉ thời gian server chết là không trừ.
- **Giới hạn tần suất socket** (`server.ts`): move 20/phút, createGame/joinGame 10/phút, chat 30/phút, offerDraw/respondDraw/resign/abort/offerRematch/acceptRematch 5/phút cho mỗi kết nối; vượt quá thì ack lỗi `rate-limited`. Chat còn có giới hạn 1 tin/2 giây ở `GameManager` và lọc ở `chatFilter.ts`.
- **Đồng hồ chỉ chạy sau khi mỗi bên đã đi nước đầu (ply >= 2 mới trừ đồng hồ; trước đó đồng hồ đứng yên ở mức ban đầu).** Không đi nước đầu trong 30 giây thì hủy ván: Trắng quá 30 giây từ lúc ván bắt đầu (đủ 2 người) thì hủy, Đen quá 30 giây từ sau nước đầu của Trắng thì hủy. Hạn nước đầu cấu hình được bằng `FIRST_MOVE_TIMEOUT_MS` (mặc định 30000, test rút ngắn xuống 2500).
- Server sweep mỗi 500 ms để phát hiện hết giờ / quá hạn, lưu snapshot đồng hồ mỗi 2 giây, broadcast trạng thái mỗi 1 giây để client thấy đồng hồ chạy ngay cả khi không có nước đi mới. Server không tin đồng hồ client; client chỉ trừ tại chỗ để hiển thị.
- Hết giờ: thua, trừ khi đối thủ không còn cách nào chiếu hết thì hòa — quyết định bằng hàm riêng `decideTimeoutResult` (mục 7.2). Mất mạng không dừng đồng hồ.
- Kết nối lại: client tự reconnect bằng Socket.IO, vào lại bằng `guestId` + playerToken lưu localStorage; server gửi lại snapshot đầy đủ FEN + đồng hồ + lịch sử SAN + ply + trạng thái + chat. Client hiện "Đang kết nối lại..." khi mất kết nối.
- Server khởi động lại: nạp ván `waiting`/`playing` từ DB, chơi lại toàn bộ nước đi vào instance `Chess` mới, khôi phục đồng hồ từ snapshot, đặt `lastTickAt` = thời điểm khởi động lại (thời gian ngừng không trừ vào đồng hồ) và dời `firstMoveDeadlineAt` đúng bằng thời gian ngừng.
- Hủy ván nếu không đi nước đầu đúng hạn: ván bị hủy, không tính Elo.

## 10. Ghép trận và Elo
- Hàng đợi theo thể thức 1+0, 3+2, 5+0, 10+0, 15+10 và theo rating. Khoảng Elo mở rộng dần theo thời gian chờ của người chờ lâu hơn: ±100 dưới 15 giây, ±200 dưới 30 giây, ±400 sau đó. Cùng một tài khoản không tự ghép với chính mình. Có nút Hủy tìm trận; ghép được thì tự vào phòng.
- Tạo phòng riêng bằng link `/play/{gameId}`, chủ phòng chọn màu và thể thức. Ván mời link luôn unrated, kể cả khi đã đăng nhập.
- Glicko-2, tính riêng theo thể thức (`packages/shared/src/rating.ts`, tau 0.5). Người mới bắt đầu 1500, RD 350, vol 0.06. Chỉ tính ván rated đã hoàn thành (ply >= 2); ván hủy trước nước đi thứ 2 không tính; ván đấu lại không tính. Cập nhật trong 1 transaction (`SELECT ... FOR UPDATE` trên 2 dòng `Rating`); xem mục 0.6 về lưu ý transaction riêng với lúc lưu kết quả ván.

## 11. Test và chất lượng theo từng giai đoạn
- Giai đoạn 1: test luật nhập thành, en passant, phong cấp, chiếu hết, stalemate, lặp 3 lần, 50 nước, không đủ quân, hàm hết giờ riêng, hàm chấm điểm thuần túy.
- Giai đoạn 2: test đồng hồ, hết giờ, reconnect, khôi phục FEN và đồng hồ sau restart, xử thua quá hạn, chống gửi trùng ply.
- Giai đoạn 3: test Glicko-2 (bộ chuẩn Glickman), xác thực, điều kiện tính/không tính điểm, logic ghép trận; test tích hợp PostgreSQL thật + Playwright 2 trình duyệt (đăng ký 2 tài khoản → ghép trận → chơi hết ván → Elo đổi đúng hướng → có trong lịch sử). Đã xong 2026-12-05: test 181/181, verify-phase3 12/12.
- Giai đoạn 4: test chuyển cp và mate sang win%, phân loại ở các biên 0.02 / 0.05 / 0.10 / 0.20, nhãn Thiên tài và Tuyệt vời, bộ PGN mẫu có nhãn mong đợi.
- Giai đoạn 5: Playwright chạy 2 trình duyệt thật đấu một ván hoàn chỉnh, kiểm tra mobile 360px, 390px, 768px và desktop 1440px.

## 12. Lộ trình làm việc
1. Bàn cờ và đủ luật + hệ thống thiết kế — xong (2026-12-04, kiểm chứng độc lập)
2. Phòng online, đồng hồ, kết nối lại — xong (2026-12-04, kiểm chứng 10/10 Playwright + 19 test tích hợp), premove có ở giai đoạn này. Hoàn thiện thêm cùng ngày 2026-12-04 (migration đánh số, transaction nước đi + snapshot, bù trễ 300ms, xử thua mất mạng, rate limit, bố cục cột phải/mobile). **DỪNG sau Giai đoạn 2.**
3. Tài khoản, ghép trận, Elo, lịch sử — xong (2026-12-05, kiểm chứng độc lập: test 181/181, verify-phase3 12/12, 5 script verify cũ vẫn pass). **DỪNG sau Giai đoạn 3.**
4. Phân tích sau ván — chưa làm
5. Giao diện, âm thanh, mobile, deploy — chưa làm

## 13. Ghi chú GPL và license
- Stockfish: GPLv3. Kèm giấy phép, mã nguồn hoặc link mã nguồn, ghi rõ thay đổi nếu có.
- Dữ liệu khai cuộc: chỉ dùng bộ có giấy phép mở đã kiểm tra, ghi license vào ASSETS.md.
- Quân cờ, logo: cburnett của Colin M.L. Burnett, GPLv2+ (ghi rõ nguồn trong ASSETS.md, kèm LICENSE-GPLv2.txt). Âm thanh: tự thiết kế.
