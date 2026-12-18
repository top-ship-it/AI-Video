"""A person matte video with BiRefNet lite (ZhengPeng7, MIT): white = person, black = background, same frames as the
input. Sharper hair and hand edges than the small MediaPipe selfie model.
Used by scripts/behind_text.py on final renders ("behindMatte": "auto" | "birefnet" | "selfie" on a shot, in edit.json or in settings ai.behindMatte).
usage: cutout.py <in.mp4> <out.mkv> [--size 0 (auto) | 512 | 1024]   (out is lossless grey FFV1)
Speed: about 1-3 s a frame on a laptop processor, a fraction of that on an NVIDIA card."""
import json
import subprocess
import sys
import time

import numpy as np
import torch
from transformers import AutoModelForImageSegmentation

REPO, REV = "ZhengPeng7/BiRefNet_lite", "aa62cd87eafb9cc43056d08ef3615a14628b831d"
MEAN = np.array([0.485, 0.456, 0.406], np.float32)
STD = np.array([0.229, 0.224, 0.225], np.float32)


def probe(path):
    out = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height,r_frame_rate",
                          "-of", "csv=p=0", path], capture_output=True, text=True).stdout.strip().split(",")
    a, b = out[2].split("/")
    return int(out[0]), int(out[1]), float(a) / float(b or 1), out[2]


def main(src, dst, size=1024):
    import cv2
    W, H, fps, rate = probe(src)
    dev = "cuda" if torch.cuda.is_available() else "cpu"
    torch.set_num_threads(max(1, torch.get_num_threads()))
    size = size or (1024 if dev == "cuda" else 512)  # 0 = auto: full size on an NVIDIA card, 512 on a processor (1.2 s a frame)
    model = AutoModelForImageSegmentation.from_pretrained(REPO, revision=REV, trust_remote_code=True).to(dev).eval()
    half = dev == "cuda"
    if half:
        model = model.half()
    # keep the picture's shape: the long side at `size`, both sides a multiple of 32
    if H >= W:
        ih, iw = size, max(32, int(round(size * W / H / 32)) * 32)
    else:
        iw, ih = size, max(32, int(round(size * H / W / 32)) * 32)
    dec = subprocess.Popen(["ffmpeg", "-v", "error", "-i", src, "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], stdout=subprocess.PIPE, bufsize=1 << 26)
    enc = subprocess.Popen(["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "gray", "-s", f"{W}x{H}", "-r", rate, "-i", "-",
                            "-c:v", "ffv1", "-pix_fmt", "gray", dst], stdin=subprocess.PIPE, bufsize=1 << 26)
    n, t0, prev = 0, time.time(), None
    with torch.inference_mode():
        while True:
            buf = dec.stdout.read(W * H * 3)
            if len(buf) < W * H * 3:
                break
            img = np.frombuffer(buf, np.uint8).reshape(H, W, 3)
            x = (cv2.resize(img, (iw, ih), interpolation=cv2.INTER_AREA).astype(np.float32) / 255 - MEAN) / STD
            x = torch.from_numpy(x.transpose(2, 0, 1)[None]).to(dev)
            if half:
                x = x.half()
            m = model(x)[-1].sigmoid()[0, 0].float().cpu().numpy()
            m = cv2.resize(m, (W, H), interpolation=cv2.INTER_LINEAR)
            if prev is not None:
                m = 0.85 * m + 0.15 * prev  # calms edge shimmer without lagging a moving hand
            prev = m
            enc.stdin.write((np.clip(m, 0, 1) * 255).astype(np.uint8).tobytes())
            n += 1
    dec.wait()
    enc.stdin.close()
    enc.wait()
    if enc.returncode or not n:
        sys.exit(f"cutout: failed after {n} frames")
    print(json.dumps({"file": dst, "frames": n, "fps": fps, "device": dev, "secondsPerFrame": round((time.time() - t0) / n, 2)}))


if __name__ == "__main__":
    a = sys.argv[1:]
    size = int(a[a.index("--size") + 1]) if "--size" in a else 0
    main(a[0], a[1], size)
