"""Render one Top Grills animated end card to a clip (no sound), once; clip_render.mjs then uses it as the reel's outro.
usage: python -I scripts/endcards/render.py <id> <out.mp4>
The ids, their order (the factory rotates through them) and their lengths are in factory/house/endcards.json."""
import json, os, subprocess, sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
ROOT = os.path.dirname(os.path.dirname(HERE))
man = json.load(open(os.path.join(ROOT, "factory", "house", "endcards.json"), encoding="utf-8"))
cid, out = sys.argv[1], sys.argv[2]
card = next((c for c in man["cards"] if c["id"] == cid), None)
if not card:
    sys.exit(f"unknown end card {cid!r} (factory/house/endcards.json)")
os.environ["ENDCARD"] = card["variant"]
if card.get("slow"):
    os.environ["ENDCARD_SLOW"] = str(card["slow"])
mod = __import__(card["module"])
import common as E

secs = float(card.get("seconds", man.get("seconds", 6.5)))
tmp = out + ".part.mp4"
ff = subprocess.Popen(["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{E.W}x{E.H}", "-r", str(E.FPS), "-i", "-",
                       "-c:v", "libx264", "-preset", "medium", "-crf", "16", "-pix_fmt", "yuv420p", "-an", tmp], stdin=subprocess.PIPE)
for k in range(int(round(secs * E.FPS))):
    ff.stdin.write(mod.card(k / E.FPS).convert("RGB").tobytes())
ff.stdin.close()
if ff.wait() != 0:
    sys.exit("ffmpeg failed")
os.replace(tmp, out)
print(json.dumps({"card": cid, "file": out, "seconds": secs}))
