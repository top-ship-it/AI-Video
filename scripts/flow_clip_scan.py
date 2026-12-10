"""Machine pre-check of Flow clips, before Claude's look (FLOW.md section 6).

Usage: tools/effects-venv/Scripts/python.exe -I scripts/flow_clip_scan.py <clips dir> <out.json>

Per clip:
- faces: the seconds where a face is detected (MediaPipe BlazeFace, also on the mirrored frame so a profile
  turned either way is found), with the face height as a share of the frame height. Owner + team reject any
  readable face, and in the 9 Dec 2026 Flow reel 5 of 9 clips had a face turning to the camera.
- cuts: hidden cuts inside the clip (PySceneDetect hash + threshold detectors, as scripts/scene_cuts.py).
- jumps: big sudden frame changes that are not full cuts (a hand jumping across the frame, a morph).
The result is a list of flagged windows. flow-qc refuses an edit window ("use") that overlaps a flag unless the
check explains it in "machine" (e.g. "false alarm: the round pot at 2.5 s is not a face").
"""
import json
import os
import sys
from pathlib import Path

import cv2
import numpy as np

ROOT = Path(__file__).resolve().parent.parent
MODEL = ROOT / "tools" / "effects" / "models" / "blaze_face_short_range.tflite"
FPS = 4.0          # frames looked at per second
MIN_FACE = 0.045   # a face shorter than 4.5 % of the frame height is a far-away person: allowed
# tuned 10 Dec 2026 on the 9 clips of 2026-12-08-flow-gu-child-head-fit-test against the clip check by eye: a face is
# flagged when 2 samples in a row (0.5 s) reach 0.66. That finds all 5 clips with a face; fingers, buildings and
# the back of a head stay below it (single samples up to 0.67)
MIN_SCORE = 0.66
VIDEO_EXT = {".mp4", ".mov", ".m4v", ".mkv", ".webm", ".avi"}


def face_detector():
    from mediapipe.tasks.python import BaseOptions, vision
    return vision.FaceDetector.create_from_options(vision.FaceDetectorOptions(
        base_options=BaseOptions(model_asset_path=str(MODEL)), min_detection_confidence=0.5))


def faces_in(det, frame):
    import mediapipe as mp
    h, w = frame.shape[:2]
    best = (0.0, 0.0)
    # BlazeFace short-range wants faces filling a good part of the picture: look at the whole frame, its two halves
    # and the mirrored frame, so medium and side-turned faces are found too
    crops = [frame, frame[: h // 2], frame[h // 4: 3 * h // 4], frame[h // 2:]]
    for c in crops + [cv2.flip(c, 1) for c in crops]:
        img = mp.Image(image_format=mp.ImageFormat.SRGB, data=np.ascontiguousarray(cv2.cvtColor(c, cv2.COLOR_BGR2RGB)))
        for d in det.detect(img).detections:
            sc = d.categories[0].score
            if sc > best[0]:
                best = (sc, d.bounding_box.height / h)
    return best


def hidden_cuts(path):
    from scenedetect import HashDetector, SceneManager, ThresholdDetector, open_video
    video = open_video(str(path))
    sm = SceneManager()
    sm.add_detector(HashDetector(threshold=0.3, min_scene_len=4))
    sm.add_detector(ThresholdDetector(threshold=10, min_scene_len=4))
    sm.detect_scenes(video)
    out = []
    for t in sorted({round(s[0].seconds, 2) for s in sm.get_scene_list()[1:]}):
        if not out or t - out[-1] > 0.25:
            out.append(t)
    return out


def scan(path, det):
    cap = cv2.VideoCapture(str(path))
    fps = cap.get(cv2.CAP_PROP_FPS) or 24.0
    n = int(cap.get(cv2.CAP_PROP_FRAME_COUNT) or 0)
    dur = n / fps if n else 0.0
    step = max(1, int(round(fps / FPS)))
    samples, diffs, prev, i = [], [], None, 0
    while True:
        ok, frame = cap.read()
        if not ok:
            break
        if i % step == 0:
            t = round(i / fps, 2)
            small = cv2.resize(frame, (360, int(360 * frame.shape[0] / frame.shape[1])))
            sc, fh = faces_in(det, small)
            samples.append((t, sc, fh))
            g = cv2.cvtColor(cv2.resize(frame, (96, 170)), cv2.COLOR_BGR2GRAY).astype(np.float32)
            if prev is not None:
                diffs.append((t, float(np.mean(np.abs(g - prev)))))
            prev = g
        i += 1
    cap.release()
    hit = [sc >= MIN_SCORE and fh >= MIN_FACE for _, sc, fh in samples]
    faces = [{"t": t, "height": round(fh, 3), "score": round(sc, 2)} for k, (t, sc, fh) in enumerate(samples)
             if hit[k] and ((k > 0 and hit[k - 1]) or (k + 1 < len(hit) and hit[k + 1]))]
    # a jump: one frame-to-frame change far above the clip's usual motion
    jumps = []
    if len(diffs) > 4:
        vals = np.array([d for _, d in diffs])
        med = float(np.median(vals))
        for t, d in diffs:
            if d > max(12.0, 3.0 * med):
                jumps.append(t)
    return {"duration": round(dur, 2), "faces": faces, "jumps": jumps}


def windows(times, pad):
    """Seconds → merged [from, to] windows."""
    out = []
    for t in sorted(times):
        a, b = max(0.0, t - pad), t + pad
        if out and a <= out[-1][1]:
            out[-1][1] = round(b, 2)
        else:
            out.append([round(a, 2), round(b, 2)])
    return out


def main():
    cdir, out = Path(sys.argv[1]), Path(sys.argv[2])
    det = face_detector()
    res = {"tool": "flow_clip_scan", "minFace": MIN_FACE, "clips": []}
    for f in sorted(p for p in cdir.iterdir() if p.suffix.lower() in VIDEO_EXT):
        s = scan(f, det)
        cuts = hidden_cuts(f)
        flags = []
        for w in windows([x["t"] for x in s["faces"]], 0.3):
            top = max(x["height"] for x in s["faces"] if w[0] - 0.01 <= x["t"] <= w[1] + 0.01)
            flags.append({"kind": "face", "from": w[0], "to": w[1], "note": f"a face {round(top * 100)}% of the frame height"})
        for t in cuts:
            flags.append({"kind": "cut", "from": round(max(0, t - 0.25), 2), "to": round(t + 0.25, 2), "note": f"hidden cut at {t} s"})
        for t in s["jumps"]:
            if not any(abs(t - c) < 0.4 for c in cuts):
                flags.append({"kind": "jump", "from": round(max(0, t - 0.3), 2), "to": round(t + 0.05, 2), "note": f"sudden jump at {t} s"})
        res["clips"].append({"file": f"clips/{f.name}", "duration": s["duration"], "flags": sorted(flags, key=lambda x: x["from"])})
        print(f"{f.name}: {len(flags)} flag(s)", file=sys.stderr)
    out.write_text(json.dumps(res, indent=1), encoding="utf-8")


if __name__ == "__main__":
    main()
