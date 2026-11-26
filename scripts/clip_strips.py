"""Usage: python scripts/clip_strips.py <clips_dir> <out.png> [n=6]
For each .mp4 in clips_dir, grab n frames evenly across the clip (via `npx remotion ffmpeg`)
and lay them out one row per clip, labelled with clip name and timestamp."""
import subprocess, sys, tempfile, json
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

clips = sorted(Path(sys.argv[1]).glob("*.mp4"))
out = sys.argv[2]
n = int(sys.argv[3]) if len(sys.argv) > 3 else 6
W, H = 135, 240
try:
    font = ImageFont.truetype("arialbd.ttf", 18)
except OSError:
    font = ImageFont.load_default()

def dur(p):
    r = subprocess.run(["npx", "remotion", "ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "json", str(p)],
                       capture_output=True, text=True, shell=True)
    return float(json.loads(r.stdout)["format"]["duration"])

tmp = Path(tempfile.mkdtemp())
sheet = Image.new("RGB", (n * (W + 3) + 70, len(clips) * (H + 3)), (17, 17, 17))
d = ImageDraw.Draw(sheet)
for row, c in enumerate(clips):
    D = dur(c)
    y = row * (H + 3)
    d.text((4, y + H // 2 - 10), c.stem, fill=(255, 230, 0), font=font)
    for i in range(n):
        t = D * (i + 0.5) / n
        f = tmp / f"{c.stem}_{i}.png"
        subprocess.run(["npx", "remotion", "ffmpeg", "-y", "-loglevel", "error", "-ss", f"{t:.2f}", "-i", str(c),
                        "-frames:v", "1", "-vf", f"scale={W}:{H}", str(f)], shell=True)
        x = 70 + i * (W + 3)
        if f.exists():
            sheet.paste(Image.open(f).convert("RGB"), (x, y))
        d.rectangle([x, y, x + 52, y + 22], fill=(0, 0, 0))
        d.text((x + 3, y + 1), f"{t:.1f}s", fill=(255, 255, 255), font=font)
sheet.save(out)
print("saved", out, len(clips), "clips")
