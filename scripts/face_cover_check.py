"""Does anything the edit draws cover a person's face? (owner, 12 Dec 2026: the "4 ANSWERS" stepper card sat on the
main character's face: "factory should be sure nothing is covering any character's face in reels").

Usage: python -I scripts/face_cover_check.py <reel dir> [--draft]

Reads the render's own intermediates (render.json or render_draft.json, shots/ or shots_draft/):
  - faces: MediaPipe BlazeFace on the edited shot files (the picture before any overlay), 4 samples a second
  - what is drawn on top: the house overlay (shots/house.mov: cards, callouts, captions, logo, ring) by its alpha, and
    the libass texts (shots/texts.ass: captions, labels, the save / comment asks) rendered on black, and the motion
    cards and 3D items in front (shots/motion.json + their PNG frames, scripts/motion_cards.mjs, scripts/three_layer.mjs)
Light leaks (a soft wash over the whole frame), the first / last 0.3 s around a cut (transitions) and the end card are
left out. A face counts as covered when more than COVER of its box is under an overlay for 2+ samples in a row.
Writes face-cover.json (or face-cover_draft.json) in the reel folder and, for every hit, a frame of the render with the
face boxed in red (final-check/face_NN.jpg, or stills/face_NN.jpg for the draft).
"""
import json
import os
import subprocess
import sys
from pathlib import Path

import cv2
import numpy as np

ROOT = Path(__file__).resolve().parents[1]
MODEL = ROOT / "tools" / "effects" / "models" / "blaze_face_short_range.tflite"
FONTS = Path(os.environ.get("FACE_CHECK_FONTS") or ROOT / "motion-as-code" / "app" / "public" / "fonts" / "extra")
STEP = 0.25        # seconds between samples
MW, MH = 270, 480  # the overlay masks are compared at quarter size of 1080x1920
COVER = 0.10       # more than 10 % of the face box under an overlay = covered
MIN_FACE = 0.04    # faces shorter than 4 % of the frame height are far-away people: left out
MIN_SCORE = 0.6
CUT_PAD = 0.3


def detector():
    from mediapipe.tasks.python import BaseOptions, vision
    return vision.FaceDetector.create_from_options(vision.FaceDetectorOptions(
        base_options=BaseOptions(model_asset_path=str(MODEL)), min_detection_confidence=0.5))


def faces_in(det, frame):
    """Face boxes as (x, y, w, h) shares of the frame. BlazeFace short-range wants big faces: the whole frame, its
    halves and the mirrored crops are all looked at, boxes mapped back and merged."""
    import mediapipe as mp
    h, w = frame.shape[:2]
    crops = [(0, h), (0, h // 2), (h // 4, 3 * h // 4), (h // 2, h)]
    boxes = []
    for y0, y1 in crops:
        c = frame[y0:y1]
        for flip in (False, True):
            im = cv2.flip(c, 1) if flip else c
            img = mp.Image(image_format=mp.ImageFormat.SRGB, data=np.ascontiguousarray(cv2.cvtColor(im, cv2.COLOR_BGR2RGB)))
            for d in det.detect(img).detections:
                if d.categories[0].score < MIN_SCORE:
                    continue
                b = d.bounding_box
                bx = (w - b.origin_x - b.width) if flip else b.origin_x
                box = (bx / w, (y0 + b.origin_y) / h, b.width / w, b.height / h)
                if box[3] >= MIN_FACE:
                    boxes.append(box)
    out = []  # merge the same face found in several crops
    for b in sorted(boxes, key=lambda b: -b[2] * b[3]):
        cx, cy = b[0] + b[2] / 2, b[1] + b[3] / 2
        if not any(abs(cx - (o[0] + o[2] / 2)) < o[2] / 2 and abs(cy - (o[1] + o[3] / 2)) < o[3] / 2 for o in out):
            out.append(b)
    return out


def raw_frames(args, w, h, ch):
    p = subprocess.run(["ffmpeg", "-v", "error", *args, "-f", "rawvideo", "-"], capture_output=True)
    if p.returncode != 0:
        raise RuntimeError(p.stderr.decode("utf8", "replace").strip().splitlines()[-1:])
    a = np.frombuffer(p.stdout, np.uint8)
    n = a.size // (w * h * ch)
    return a[: n * w * h * ch].reshape(n, h, w, ch) if ch > 1 else a[: n * w * h].reshape(n, h, w)


def esc(p):
    return str(p).replace("\\", "/").replace(":", "\\:").replace("'", "\\'")


def main():
    reel = Path(sys.argv[1]).resolve()
    draft = "--draft" in sys.argv
    info = json.load(open(reel / ("render_draft.json" if draft else "render.json"), encoding="utf8"))
    shots_dir = reel / ("shots_draft" if draft else "shots")
    total = float(info["duration"])
    end = info.get("outroStart") or total
    times = [round(k * STEP, 2) for k in range(int(end / STEP) + 1) if k * STEP < end - 0.1]
    shots = info["shots"]
    cuts = [s["start"] for s in shots[1:]] + [end]

    # what is drawn on top, sampled at the same times (fps=4 → frame n is t = n / 4)
    house = shots_dir / "house.mov"
    hj = json.load(open(shots_dir / "house.json", encoding="utf8")) if (shots_dir / "house.json").exists() else {"events": []}
    fps = 1 / STEP
    alpha = raw_frames(["-i", str(house), "-vf", f"fps={fps},scale={MW}:{MH},format=rgba"], MW, MH, 4)[..., 3] if house.exists() else None
    ass = shots_dir / "texts.ass"
    W, H = int(hj.get("W") or 1080), int(hj.get("H") or 1920)
    text = None
    if ass.exists():
        text = raw_frames(["-f", "lavfi", "-i", f"color=c=black:s={W}x{H}:r={fps}:d={total:.2f}",
                           "-vf", f"ass=filename='{esc(ass)}':fontsdir='{esc(FONTS)}',scale={MW}:{MH},format=gray"], MW, MH, 1)
    leaks = [(float(e["t"]) - (13 if e.get("long") else 3) / 30, float(e["t"]) + 6 / 30) for e in hj["events"] if e.get("type") == "leak"]
    # motion cards (scripts/motion_cards.mjs): PNG frames per card, placed as shares of the frame (shots/motion.json)
    mj = json.load(open(shots_dir / "motion.json", encoding="utf8")) if (shots_dir / "motion.json").exists() else {"cards": []}
    motion = mj.get("cards", [])
    mfps = float(mj.get("fps") or 30)

    def motion_mask(t):
        m = np.zeros((MH, MW), bool)
        for c in motion:
            if not (c["a"] <= t <= c["b"]):
                continue
            f = min(int(c["frames"]), max(1, int((t - c["a"]) * mfps) + 1))
            im = cv2.imread(str(shots_dir / c["dir"] / f"f_{f:04d}.png"), cv2.IMREAD_UNCHANGED)
            if im is None or im.ndim < 3 or im.shape[2] < 4:
                continue
            x0, y0 = int(round(c["x"] * MW)), int(round(c["y"] * MH))
            w, h = max(1, int(round(c["w"] * MW))), max(1, int(round(c["h"] * MH)))
            a = cv2.resize(im[..., 3], (w, h), interpolation=cv2.INTER_AREA) > 90
            xa, ya, xb, yb = max(0, x0), max(0, y0), min(MW, x0 + w), min(MH, y0 + h)
            if xb > xa and yb > ya:
                m[ya:yb, xa:xb] |= a[ya - y0:yb - y0, xa - x0:xb - x0]
        return m

    def drawn(t):
        n = int(round(t / STEP))
        m = np.zeros((MH, MW), bool)
        if alpha is not None and n < len(alpha):
            m |= alpha[n] > 90
        if text is not None and n < len(text):
            m |= text[n] > 60
        if motion:
            m |= motion_mask(t)
        return m

    def active(t, box):
        names = []
        near_logo = box[0] + box[2] > 0.72 and box[1] < 0.16  # the lion sits in the top-right corner
        for e in hj["events"]:
            a, b = e.get("a"), e.get("b")
            if a is None or not (a <= t <= b):
                continue
            ty = e["type"]
            if ty == "card":
                names.append(f'{e.get("kind", "card")} card "{e.get("title", "")}"')
            elif ty == "callout":
                names.append(f'callout "{e.get("label", "")}"')
            elif ty in ("cap", "word"):
                names.append("caption")
            elif ty == "logo" and near_logo:
                names.append("logo")
            elif ty == "ring":
                names.append("face bubble")
        for c in motion:  # motion cards, and 3D items in front (their "box" is where they drew)
            bx = c.get("box") or [c["x"], c["y"], c["w"], c["h"]]
            if c["a"] <= t <= c["b"] and box[1] < bx[1] + bx[3] and bx[1] < box[1] + box[3]:
                names.append(c.get("label") or f'motion card {c["design"]} (move it: "zone" / "y")')
        return names

    det = detector()
    samples = []  # (t, face box, covered share, by)
    for i, s in enumerate(shots):
        f = shots_dir / f"{i + 1:02d}.mp4"
        want = [t for t in times if s["start"] + (CUT_PAD if i else 0) <= t < min(s["end"], cuts[i]) - CUT_PAD
                and not any(a <= t <= b for a, b in leaks)]
        if not want or not f.exists():
            continue
        cap = cv2.VideoCapture(str(f))
        sfps = cap.get(cv2.CAP_PROP_FPS) or 30
        for t in want:
            cap.set(cv2.CAP_PROP_POS_FRAMES, int(round((t - s["start"]) * sfps)))
            ok, frame = cap.read()
            if not ok:
                continue
            small = cv2.resize(frame, (540, int(540 * frame.shape[0] / frame.shape[1])))
            m = drawn(t)
            for b in faces_in(det, small):
                x0, y0 = int(b[0] * MW), int(b[1] * MH)
                x1, y1 = max(x0 + 1, int((b[0] + b[2]) * MW)), max(y0 + 1, int((b[1] + b[3]) * MH))
                share = float(m[max(0, y0):y1, max(0, x0):x1].mean()) if x1 > 0 and y1 > 0 else 0.0
                samples.append({"t": t, "box": [round(v, 3) for v in b], "share": round(share, 2), "shot": i + 1})
        cap.release()

    # covered for 2+ samples in a row → one hit per window
    bad = sorted((x for x in samples if x["share"] > COVER), key=lambda x: x["t"])
    hits, cur = [], []
    for x in bad:
        if cur and x["t"] - cur[-1]["t"] > STEP + 0.01:
            hits.append(cur); cur = []
        if not cur or x["t"] != cur[-1]["t"]:
            cur.append(x)
        elif x["share"] > cur[-1]["share"]:
            cur[-1] = x
    if cur:
        hits.append(cur)
    hits = [h for h in hits if len(h) >= 2]
    out, video = [], reel / ("draft.mp4" if draft else "master.mp4")
    pics = reel / ("stills" if draft else "final-check")
    pics.mkdir(exist_ok=True)
    for k, h in enumerate(hits):
        top = max(h, key=lambda x: x["share"])
        mid = top["t"]
        by = active(mid, top["box"])
        n = int(round(mid / STEP))
        if text is not None and n < len(text):
            b = top["box"]
            if (text[n][int(b[1] * MH):int((b[1] + b[3]) * MH), int(b[0] * MW):int((b[0] + b[2]) * MW)] > 60).mean() > 0.02:
                by.append("text label / caption (texts.ass)")
        pic = pics / f"face_{k + 1:02d}.jpg"
        cap = cv2.VideoCapture(str(video))
        cap.set(cv2.CAP_PROP_POS_MSEC, mid * 1000)
        ok, fr = cap.read()
        cap.release()
        if ok:
            fh, fw = fr.shape[:2]
            b = top["box"]
            cv2.rectangle(fr, (int(b[0] * fw), int(b[1] * fh)), (int((b[0] + b[2]) * fw), int((b[1] + b[3]) * fh)), (40, 40, 230), max(3, fw // 200))
            cv2.imwrite(str(pic), cv2.resize(fr, (540, int(540 * fh / fw))), [cv2.IMWRITE_JPEG_QUALITY, 85])
        out.append({"from": h[0]["t"], "to": round(h[-1]["t"] + STEP, 2), "shot": top["shot"], "share": top["share"],
                    "box": top["box"], "by": by or ["an overlay"], "picture": str(pic.relative_to(reel)).replace("\\", "/") if ok else None})
    res = {"tool": "face_cover_check", "draft": draft, "cover": COVER, "samples": len(samples), "hits": out}
    json.dump(res, open(reel / ("face-cover_draft.json" if draft else "face-cover.json"), "w", encoding="utf8"), indent=1)
    print(json.dumps({"faces": len(samples), "hits": out}, ensure_ascii=False))


if __name__ == "__main__":
    main()
