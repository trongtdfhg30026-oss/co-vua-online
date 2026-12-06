# Đo pixel + làm ảnh so sánh cạnh nhau cho vòng 3 (chạy sau shot-analysis-v3).
# Đọc layout từ analysis-v3-measurements.json (boardX/boardY/boardW).
import json
from PIL import Image

OUT = "apps/web/review/redesign-chesscom/"
with open(OUT + "analysis-v3-measurements.json", encoding="utf-8") as f:
    m = json.load(f)
bx, by, bw = m["layout"]["boardX"], m["layout"]["boardY"], m["layout"]["boardW"]
sq = bw / 8.0
print(f"board origin=({bx},{by}) square={sq:.1f}px")


def sq_xy(square):
    fi = "abcdefgh".index(square[0])
    rk = int(square[1])
    return bx + fi * sq, by + (8 - rk) * sq


def sample(img_path, x, y, label):
    im = Image.open(img_path).convert("RGB")
    print(f"{label}: pixel ({int(x)},{int(y)}) = {im.getpixel((int(x), int(y)))}")
    return im.getpixel((int(x), int(y)))


# 1. Huy hiệu blunder đỏ trên ô g4 (ảnh g4): tâm huy hiệu ~ (0.80, 0.20) ô.
g4x, g4y = sq_xy("g4")
sample(OUT + "analysis-v3-1440-dark-g4.png", g4x + 0.80 * sq, g4y + 0.20 * sq,
       "badge blunder g4 (ky vong ~ (250,65,45) #fa412d)")
# 2. Mũi tên xanh Nc3 (b1->c3): lấy điểm xanh nhất trong vùng giữa thân.
im = Image.open(OUT + "analysis-v3-1440-dark-g4.png").convert("RGB")
b1x, b1y = sq_xy("b1")
c3x, c3y = sq_xy("c3")
mx, my = (b1x + c3x) / 2 + sq / 2, (b1y + c3y) / 2 + sq / 2
best = None
for dx in range(-14, 15, 2):
    for dy in range(-14, 15, 2):
        p = im.getpixel((int(mx + dx), int(my + dy)))
        score = p[1] - p[0]  # xanh la co G cao hon R
        if best is None or score > best[0]:
            best = (score, (int(mx + dx), int(my + dy)), p)
print(f"mui ten Nc3: diem xanh nhat {best[1]} = {best[2]} (ky vong gan (133,172,92), blend #81b64c 0.75 tren o sang)")
# 3. Sao xanh la tren o h4 (anh qh4): lay mau xanh la pho bien nhat trong hop huy hieu.
im2 = Image.open(OUT + "analysis-v3-1440-dark-qh4.png").convert("RGB")
h4x, h4y = sq_xy("h4")
from collections import Counter
c = Counter()
# Huy hieu o goc TREN-PHAI o: dx tu 0.60*o den 1.0*o, dy 0..0.38*o.
for dx in range(int(0.60 * sq), int(sq)):
    for dy in range(0, int(0.38 * sq)):
        p = im2.getpixel((int(h4x + dx), int(h4y + dy)))
        if p[1] > 150 and p[0] < 170 and p[1] - p[0] > 30:
            c[p] += 1
print(f"sao xanh h4: mau xanh la pho bien nhat trong hop huy hieu = {c.most_common(3)} (ky vong gan (129,182,76) #81b64c)")

# 4. Anh so sanh canh nhau: app (trai) vs frame-360 (phai), cung chieu cao.
frame = Image.open(OUT + "frame-360.png").convert("RGB")
for name in ["analysis-v3-1440-dark-overview", "analysis-v3-1440-dark-moves",
             "analysis-v3-390-dark-overview", "analysis-v3-390-dark-moves"]:
    app = Image.open(OUT + name + ".png").convert("RGB")
    h = 900 if app.height >= 900 else app.height
    app_r = app.resize((int(app.width * h / app.height), h))
    fr_r = frame.resize((int(frame.width * h / frame.height), h))
    canvas = Image.new("RGB", (app_r.width + 4 + fr_r.width, h), (0, 0, 0))
    canvas.paste(app_r, (0, 0))
    canvas.paste(fr_r, (app_r.width + 4, 0))
    out = OUT + "compare-v3-" + name.split("analysis-v3-")[-1] + ".png"
    canvas.save(out)
    print(f"compare: {out} {canvas.size}")
