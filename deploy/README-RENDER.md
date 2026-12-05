# Triển khai web cờ vua online — Render free + Neon free (không cần thẻ)

Dành cho trường hợp **không có thẻ ngân hàng** (Oracle bắt buộc phải có
thẻ để xác minh nên không dùng được). Toàn bộ gói này đều miễn phí và
không hỏi thẻ ở bất cứ bước nào.

## Kiến trúc

```
Người chơi (Việt Nam)
  → https://co-vua-online.onrender.com   (Render, vùng Singapore)
    ├─ web tĩnh: server game tự phục vụ file đã build (apps/web/dist)
    ├─ /api/*, /socket.io/*: server game Node (cùng service, cùng origin)
    └─ Postgres: Neon free (Singapore, ap-southeast-1)
```

Một service duy nhất phục vụ cả web lẫn server nên cookie đăng nhập
`SameSite=Lax` chạy bình thường, không cần sửa CORS.

## 1. Tạo database Neon (miễn phí vĩnh viễn, không cần thẻ)

1. Mở https://neon.com → đăng nhập bằng GitHub hoặc Google.
2. **Create project** → tên tùy ý (ví dụ `co-vua-online`) → vùng
   **AWS Singapore (ap-southeast-1)** → Create.
3. Copy **chuỗi kết nối** (dạng
   `postgresql://...@...neon.tech/co_vua_online?sslmode=require`).
   Giữ kín chuỗi này, nó là mật khẩu database.
4. Không cần tạo bảng tay: server tự chạy migration khi khởi động.

## 2. Đẩy code lên GitHub

Đẩy repo này lên một repo GitHub **riêng tư** (repo công khai cũng được,
nhưng code có file `.env` mẫu — tuyệt đối không commit file `.env` thật
chứa mật khẩu).

## 3. Tạo Web Service trên Render (không cần thẻ)

1. Mở https://render.com → đăng ký bằng email hoặc GitHub.
2. **New → Web Service** → chọn repo GitHub vừa đẩy.
3. Render tự nhận file `deploy/render.yaml` trong repo (Blueprint). Nếu
   nó không tự nhận, điền tay:
   - **Region:** Singapore — **Instance Type:** Free
   - **Build Command:** `npm ci && npm run build`
   - **Start Command:** `node apps/server/dist/index.js`
   - **Environment Variables:** `DATABASE_URL` = chuỗi Neon ở bước 1,
     `HOST` = `0.0.0.0`
4. Bấm **Create Web Service**, chờ build lần đầu khoảng 2–3 phút.
5. Mở link `https://co-vua-online.onrender.com` (tên service của bạn có
   thể khác). Kiểm tra: đăng ký 2 tài khoản, tìm trận ngẫu nhiên, đánh
   thử một ván.

## 4. Giới hạn thật của gói free (nói thẳng)

- **Ngủ sau 15 phút không có traffic.** Lần mở đầu tiên sau lúc không ai
  chơi sẽ chờ server tỉnh dậy, khoảng 15 giây đến 1 phút (Render hiện
  trang chờ trong lúc đó). Đang có ván đấu thì Socket.IO liên tục có
  traffic nên server không ngủ giữa ván; ván đã lưu trong database nên
  không mất ván khi server ngủ rồi tỉnh lại.
- **750 giờ chạy/tháng cho cả workspace.** Một service chạy liên tục
  24/7 tốn khoảng 720–744 giờ/tháng — vừa đủ. Đừng tạo thêm service free
  khác trong cùng workspace kẻo hết giờ.
- **5 GB băng thông/tháng, 500 phút build/tháng.** Đủ cho site nhỏ.
- **Không dùng Postgres free của Render:** nó hết hạn sau 30 ngày
  (xóa sau 14 ngày ân hạn) — vì vậy database mới đặt ở Neon, gói free
  của Neon là vĩnh viễn.
- **Không có thẻ nên không bị trừ tiền bất ngờ:** hết hạn mức thì
  service tạm dừng đến tháng sau, không phát sinh hóa đơn.
- Muốn hết ngủ hẳn: nâng service lên Starter khoảng $7/tháng (lúc đó mới
  cần thẻ).

## 5. Cập nhật code mới

Push code lên GitHub → Render tự build và deploy lại. Không cần làm gì
thêm trên dashboard.

## 6. Giữ máy tỉnh (tùy chọn, không bắt buộc)

Ping `https://<tên miền>/health` mỗi 10 phút (dùng cron-job.org miễn phí
hoặc bất cứ dịch vụ cron online nào) để server ít ngủ hơn. Lưu ý: ping
giữ máy chạy liên tục sẽ tiêu gần hết 750 giờ/tháng — vẫn vừa cho 1
service, nhưng không còn dư cho service khác.

## 7. Thay đổi code để phục vụ hướng này

- `apps/web/src/lib/online.ts`: `SERVER_URL` mặc định lấy
  `window.location.origin` khi không chạy localhost — web deploy ở đâu
  thì tự nói chuyện với server cùng origin đó, khỏi cần build lại với
  `VITE_SERVER_URL` cho từng tên miền. Chạy dev trên máy cá nhân vẫn
  mặc định `http://127.0.0.1:3001` như cũ.
- `apps/server/src/static.ts` (mới) + `server.ts`: server tự phục vụ
  file tĩnh trong `apps/web/dist` khi thư mục đó tồn tại (có `index.html`),
  kèm fallback về `index.html` cho các đường của SPA. Chỉ phục vụ khi
  build có sẵn; `/api/*`, `/health` và `/socket.io/*` không bị ảnh hưởng.
  Deploy Oracle dùng Caddy phục vụ web nên tính năng này không bật ở đó.
- `deploy/render.yaml`: Blueprint cho Render (vùng Singapore, gói Free).
- Test mới `apps/server/tests/static.test.ts` (7 test: trang chủ, file JS,
  fallback SPA, 404 file tĩnh, chống thoát thư mục, /health + /api còn
  nguyên, Socket.IO polling còn chạy).
