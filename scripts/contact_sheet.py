"""Usage: python scripts/contact_sheet.py <thumb_dir> <out_prefix> [per_sheet=48] [cols=8]
Tiles labelled thumbnails into contact-sheet PNGs (for picking footage)."""
import sys
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

src = Path(sys.argv[1])
out = sys.argv[2]
per = int(sys.argv[3]) if len(sys.argv) > 3 else 48
cols = int(sys.argv[4]) if len(sys.argv) > 4 else 8
W, H = 150, 267
files = sorted(src.glob("*.jpg"))
try:
    font = ImageFont.truetype("arialbd.ttf", 22)
except OSError:
    font = ImageFont.load_default()
for s in range(0, len(files), per):
    chunk = files[s : s + per]
    rows = (len(chunk) + cols - 1) // cols
    sheet = Image.new("RGB", (cols * (W + 4), rows * (H + 4)), (17, 17, 17))
    for i, f in enumerate(chunk):
        im = Image.open(f).convert("RGB")
        im.thumbnail((W, H))
        x, y = (i % cols) * (W + 4), (i // cols) * (H + 4)
        sheet.paste(im, (x + (W - im.width) // 2, y + (H - im.height) // 2))
        d = ImageDraw.Draw(sheet)
        d.rectangle([x, y, x + 62, y + 26], fill=(0, 0, 0))
        d.text((x + 3, y + 1), f.stem, fill=(255, 230, 0), font=font)
    p = f"{out}{s // per + 1}.png"
    sheet.save(p)
    print("saved", p, len(chunk))
