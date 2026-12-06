# Đo pixel icon trước/sau sửa lỗi icon vô hình (2026-12-06).
# Đọc bounding box từ icon-fix-boxes.json, lấy mẫu trên ảnh chụp thật
# (trước: icon-fix-before-*.png, sau: icon-fix-after-*.png).
# Mỗi vị trí: nền = màu phổ biến nhất trong hộp nút (trừ vùng icon);
# mực icon = màu phổ biến nhất trong hộp icon mà khác nền rõ rệt;
# tương phản tính theo WCAG. Ngưỡng đạt: >= 4.5:1.
# Chạy: python3 scripts/measure-icons.py (từ thư mục gốc)
import json
from collections import Counter

from PIL import Image

OUT = "apps/web/review/redesign-chesscom/"
with open(OUT + "icon-fix-boxes.json", encoding="utf-8") as f:
    boxes = json.load(f)

# (nhãn, khóa box, file ảnh tối, file ảnh sáng, đo kiểu nút xanh?)
CASES = [
    ("nav (nut 'Ve dau van')", "nav", "1440-dark-g4", "1440-light-moves", False),
    ("toggle theme (header)", "themeToggle", "1440-dark-g4", "1440-light-moves", False),
    ("nut xanh 'Tiep theo'", "nextGreen", "1440-dark-g4", "1440-light-g4", True),
]


def lum(rgb):
    def f(c):
        c /= 255
        return c / 12.92 if c <= 0.03928 else ((c + 0.055) / 1.055) ** 2.4

    r, g, b = rgb
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b)


def contrast(a, b):
    l1, l2 = lum(a), lum(b)
    return (max(l1, l2) + 0.05) / (min(l1, l2) + 0.05)


def dist(a, b):
    return ((a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2) ** 0.5


def quant(p):
    return (p[0] // 8 * 8, p[1] // 8 * 8, p[2] // 8 * 8)


def measure(img_path, entry):
    im = Image.open(img_path).convert("RGB")
    bb, ib = entry["button"], entry["icon"]
    # Nền: màu phổ biến nhất trong hộp nút, loại vùng icon.
    cnt = Counter()
    for x in range(bb["x"], bb["x"] + bb["w"]):
        for y in range(bb["y"], bb["y"] + bb["h"]):
            if ib["x"] <= x < ib["x"] + ib["w"] and ib["y"] <= y < ib["y"] + ib["h"]:
                continue
            cnt[quant(im.getpixel((x, y)))] += 1
    bg = cnt.most_common(1)[0][0]
    # Mực icon: pixel trong hộp icon khác nền rõ (>40), lấy màu phổ biến nhất.
    ink_cnt = Counter()
    n_ink = 0
    n_tot = 0
    for x in range(ib["x"], ib["x"] + ib["w"]):
        for y in range(ib["y"], ib["y"] + ib["h"]):
            p = im.getpixel((x, y))
            n_tot += 1
            if dist(p, bg) > 40:
                ink_cnt[quant(p)] += 1
                n_ink += 1
    ink = ink_cnt.most_common(1)[0][0] if ink_cnt else None
    ratio = contrast(ink, bg) if ink else 0.0
    return bg, ink, ratio, n_ink, n_tot


def measure_green(img_path, entry):
    """Nút xanh 'Tiếp theo': nền là gradient nên màu mực phải đo bằng màu
    LÕI (tối nhất, >=3 pixel) thay vì màu phổ biến nhất (pixel viền
    chống răng cưa chiếm đa số). So sánh mực icon với màu chữ của nút:
    icon đúng khi trùng màu chữ (cùng currentColor)."""
    im = Image.open(img_path).convert("RGB")
    bb, ib = entry["button"], entry["icon"]
    cnt = Counter()
    for x in range(bb["x"], bb["x"] + bb["w"]):
        for y in range(bb["y"], bb["y"] + bb["h"]):
            if ib["x"] <= x < ib["x"] + ib["w"] and ib["y"] <= y < ib["y"] + ib["h"]:
                continue
            cnt[quant(im.getpixel((x, y)))] += 1
    bg = cnt.most_common(1)[0][0]
    ink_cnt = Counter()
    for x in range(ib["x"], ib["x"] + ib["w"]):
        for y in range(ib["y"], ib["y"] + ib["h"]):
            p = im.getpixel((x, y))
            if dist(p, bg) > 40:
                ink_cnt[quant(p)] += 1
    core = None
    for color, n in sorted(ink_cnt.items(), key=lambda kv: lum(kv[0])):
        if n >= 3:
            core = color
            break
    if core is None and ink_cnt:
        core = ink_cnt.most_common(1)[0][0]
    # Màu chữ: vùng chữ nằm bên trái icon trong cùng nút.
    txt_cnt = Counter()
    for x in range(bb["x"] + 8, ib["x"] - 8):
        for y in range(bb["y"], bb["y"] + bb["h"]):
            p = im.getpixel((x, y))
            if dist(p, bg) > 40:
                txt_cnt[quant(p)] += 1
    text = None
    for color, n in sorted(txt_cnt.items(), key=lambda kv: lum(kv[0])):
        if n >= 3:
            text = color
            break
    if text is None and txt_cnt:
        text = txt_cnt.most_common(1)[0][0]
    ratio = contrast(core, bg) if core else 0.0
    d = dist(core, text) if (core and text) else 999
    return bg, core, text, ratio, d


print(f"{'vi tri':32s} {'theme':6s} {'nen':18s} {'muc icon':18s} {'tuong phan':>10s}  {'% pixel muc':>9s}  ket qua")
results = {}
green_rows = []
for label, key, dark_sfx, light_sfx, is_green in CASES:
    for theme, sfx, entry in [
        ("toi", dark_sfx, boxes["measure"][key]),
        ("sang", light_sfx, boxes["measureLight"][key]),
    ]:
        for when, prefix in [("truoc", "icon-fix-before-"), ("sau", "icon-fix-after-")]:
            path = f"{OUT}{prefix}{sfx}.png"
            if is_green:
                bg, ink, text, ratio, d = measure_green(path, entry)
                ok = ratio >= 4.5 and d < 40
                print(f"{label:32s} {theme:6s} {str(bg):18s} {str(ink):18s} {ratio:9.2f}:1  {'':9s}  {'DAT' if ok else 'KHONG DAT'} [{when}] (mau chu {text}, lech icon-chu {d:.0f})")
                green_rows.append((label, theme, when, ratio, d))
            else:
                bg, ink, ratio, n_ink, n_tot = measure(path, entry)
                pct = 100.0 * n_ink / max(n_tot, 1)
                ok = "DAT (>=4.5)" if ratio >= 4.5 else "KHONG DAT"
                print(f"{label:32s} {theme:6s} {str(bg):18s} {str(ink):18s} {ratio:9.2f}:1  {pct:8.1f}%  {ok} [{when}]")
            results[(label, theme, when)] = ratio

print()
print("Tom tat (tuong phan truoc -> sau):")
all_ok = True
for label, key, _, _, is_green in CASES:
    for theme in ["toi", "sang"]:
        before = results[(label, theme, "truoc")]
        after = results[(label, theme, "sau")]
        ok = after >= 4.5
        all_ok = all_ok and ok
        print(f"  {label} [{theme}]: {before:.2f}:1 -> {after:.2f}:1  {'DAT' if ok else 'KHONG DAT'}")
print("Nut xanh: icon phai trung mau chu nut (lech < 40) + tuong phan >= 4.5:1:")
for label, theme, when, ratio, d in green_rows:
    print(f"  {label} [{theme}] [{when}]: tuong phan {ratio:.2f}:1, lech icon-chu {d:.0f}")
print("KET LUAN:", "TAT CA >= 4.5:1" if all_ok else "CO VI TRI CHUA DAT")

# Ảnh so sánh cạnh nhau: trước (trái) + sau (phải), thu nhỏ 1/2.
for sfx in ["1440-dark-g4", "1440-light-g4", "1440-light-moves"]:
    before = Image.open(f"{OUT}icon-fix-before-{sfx}.png").convert("RGB")
    after = Image.open(f"{OUT}icon-fix-after-{sfx}.png").convert("RGB")
    w, h = before.size
    small = (w // 2, h // 2)
    sheet = Image.new("RGB", (small[0] * 2 + 8, small[1]), (255, 255, 255))
    sheet.paste(before.resize(small), (0, 0))
    sheet.paste(after.resize(small), (small[0] + 8, 0))
    sheet.save(f"{OUT}icon-fix-compare-{sfx}.png")
    print(f"da ghi {OUT}icon-fix-compare-{sfx}.png")
