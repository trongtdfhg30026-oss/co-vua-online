# Triển khai web cờ vua online — Oracle Always Free (Singapore)

> **Không có thẻ ngân hàng?** Oracle bắt buộc phải có thẻ để xác minh
> nên hướng này không dùng được. Dùng hướng thay thế không cần thẻ:
> **Render free + Neon free**, xem `deploy/README-RENDER.md` (server tự
> phục vụ cả web lẫn API trên cùng origin, database Neon).

## Kiến trúc khi lên online

```
Người chơi (Việt Nam)
  → https://<IP>.sslip.io            (Caddy: HTTPS tự động, Let's Encrypt)
    ├─ file tĩnh: web đã build (apps/web/dist)
    └─ /api/*, /socket.io/*, /health → server game Node (container app:3001)
        └─ Postgres 16 (container db, volume pgdata)
```

- **Một máy ảo, một origin.** Web và server cùng tên miền nên cookie đăng
  nhập `SameSite=Lax` chạy bình thường, không cần sửa CORS hay code thêm.
- **Chi phí: 0 đồng/tháng, vĩnh viễn** (gói Always Free của Oracle).
  Tên miền dùng `<IP công khai>.sslip.io` nên cũng không cần mua tên miền.
  Sau này muốn tên miền riêng thì đổi biến `DOMAIN` rồi chạy lại deploy.sh.
- **Độ trễ:** máy đặt ở Singapore, từ Việt Nam khoảng 30–50ms.

## 1. Tạo tài khoản Oracle (chỉ bạn làm được — cần email, số điện thoại, thẻ)

1. Mở https://cloud.oracle.com/free → **Start for free**.
2. Điền tên, email, mật khẩu, chọn quốc gia. **Home Region: Singapore**
   (`ap-singapore-1`) — chọn rồi không đổi được, nhất định chọn Singapore.
3. Xác minh số điện thoại bằng mã SMS.
4. Thêm thẻ ngân hàng để xác minh danh tính. Oracle chỉ giữ tạm khoảng
   1–3 đô rồi trả lại, không trừ tiền cho tài nguyên Always Free.
5. Chờ email xác nhận (thường 5–30 phút) rồi đăng nhập console.

## 2. Tạo máy ảo ARM miễn phí

1. Console → **Compute → Instances → Create instance**.
2. **Image:** Ubuntu 24.04 (Canonical). **Shape:** `VM.Standard.A1.Flex`
   (ARM), đặt **2 OCPU, 12 GB RAM** — đúng mức Always Free hiện tại
   (Oracle đã cắt từ 4/24 GB xuống 2/12 GB từ 18/08/2026).
3. **Add SSH key:** dán public key của bạn (tạo bằng `ssh-keygen` trên máy
   tính nếu chưa có). Giữ private key cẩn thận, đừng gửi cho ai.
4. **Boot volume:** mặc định 50 GB là đủ (giới hạn free là 200 GB).
5. Bấm **Create**. Nếu báo `Out of host capacity`: thử lại giờ thấp điểm
   (sáng sớm), hoặc đổi Availability Domain trong cùng region, hoặc tạm
   chọn Tokyo rồi quay lại Singapore sau — Tokyo xa hơn, độ trễ cao hơn.
6. Mở cổng web: **Networking → Virtual Cloud Networks → <VCN> → Security
   Lists → Default Security List → Add Ingress Rules**, thêm 2 luật:
   `0.0.0.0/0, TCP, port 80` và `0.0.0.0/0, TCP, port 443`.

## 3. Đưa code lên máy ảo

Cách khuyên dùng: đẩy code lên một repo GitHub **riêng tư** rồi clone:

```bash
ssh -i <key> ubuntu@<IP máy ảo>
git clone https://github.com/<ban>/co-vua-online.git ~/co-vua-online
```

Cách khác: `scp -r` thư mục project từ máy tính lên (nhớ bỏ `node_modules`,
`dist`, `.env` khi copy).

## 4. Chạy triển khai

```bash
cd ~/co-vua-online
bash deploy/deploy.sh
```

Script tự làm: cài Node 22 + Docker (nếu thiếu), sinh mật khẩu Postgres
ngẫu nhiên vào `deploy/.env`, build web với `VITE_SERVER_URL` bằng tên miền
công khai, build image server, chạy Postgres + server + Caddy, chờ HTTPS
lên rồi in link. Kết thúc kiểm tra bằng cách mở link trên trình duyệt:
đăng ký 2 tài khoản, tìm trận, đánh thử một ván.

## 5. Sau khi chạy

- **Cập nhật code mới:** `git pull` rồi chạy lại `bash deploy/deploy.sh`
  (nó build lại web + image server và khởi động lại).
- **Xem log:** `docker compose -f deploy/docker-compose.prod.yml logs -f app`
  (thêm `sudo` trước `docker` nếu máy báo thiếu quyền).
- **Kiểm tra sức khỏe:** `curl https://<tên miền>/health` phải trả
  `{"ok":true}`.

## 6. Giữ máy sống + sao lưu (quan trọng)

Oracle có thể **thu hồi máy bỏ không 7 ngày** (CPU/mạng/RAM đều dưới 20%).
Thêm 2 cron này trên máy ảo (`crontab -e`):

```
*/5 * * * * curl -fsS https://<tên miền>/health >/dev/null 2>&1
0 3 * * * /home/ubuntu/co-vua-online/deploy/backup.sh >> /home/ubuntu/co-vua-online/deploy/backups/cron.log 2>&1
```

Dòng đầu ping giữ máy có hoạt động mạng và phát hiện sập sớm; dòng hai
sao lưu database mỗi đêm, giữ 7 bản. **Sao lưu chỉ nằm trên máy ảo là chưa
đủ:** thỉnh thoảng copy file `deploy/backups/*.sql.gz` ra máy tính của bạn
(`scp`), hoặc trỏ database sang Neon free (đã có sẵn project ở Singapore)
khi cần.

## 7. Thay đổi duy nhất ở code để phục vụ triển khai

- `apps/server/src/server.ts` + `index.ts`: thêm biến môi trường `HOST`
  (mặc định `127.0.0.1` như cũ). Trong Docker, compose đặt `HOST=0.0.0.0`
  để Caddy tới được server. Không đổi luật chơi, giao thức hay giao diện.
- Web build lúc triển khai với `VITE_SERVER_URL=https://<tên miền>`.
  Chạy dev trên máy cá nhân vẫn như cũ, không cần đặt biến này.

## 8. Giới hạn đã biết (nói thẳng)

- **Docker chưa được kiểm bằng Docker thật trên máy làm gói này** (máy đó
  không có Docker): cú pháp compose đã kiểm bằng parser YAML, Dockerfile
  viết theo chuẩn Node 22 + Postgres 16, lần chạy đầu trên máy Oracle mới
  là kiểm chứng thật. Nếu build lỗi ở bước argon2 (native module), builder
  đã cài sẵn gcc/python3 để biên dịch từ source.
- **Máy ARM Singapore đôi khi hết chỗ** (mục 2, bước 5).
- **Nguy cơ bị thu hồi khi bỏ không** (mục 6) — cron + backup là bắt buộc,
  không phải tùy chọn.
- **sslip.io là tên miền tạm** (dạng IP + hậu tố, không đẹp, phụ thuộc dịch
  vụ miễn phí của bên thứ ba). Muốn tên miền riêng: mua tên miền, trỏ bản
  ghi A về IP máy ảo, đặt `DOMAIN=<tên miền>` trong `deploy/.env`, chạy lại
  deploy.sh.
- **Không có SLA hay hỗ trợ:** máy free Oracle không cam kết uptime.
  Đây là host cho site cá nhân/quy mô nhỏ, đúng với yêu cầu "free".
