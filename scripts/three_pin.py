"""Pin a 3D item's see-through frames onto the footage and keep it there while the camera moves (owner, 18 Dec 2026:
"3D objects in the footage"). Used by scripts/three_layer.mjs pinThree for shot "3d" items of kind "install" (a grill
drawn flat in INSTALL_RECT, mapped onto the balcony opening "quad") and "arrow" with "pin": true.

Tracking: corners on the first frame (inside the opening and a margin round it when there are enough, else the whole
frame), Lucas-Kanade optical flow frame to frame and a RANSAC homography for each step, chained; worked out on a
small copy of the picture and scaled back up. Free (OpenCV), runs on a processor.

    python three_pin.py <spec.json>
    spec: { clip, at, fps, frames_in, frames_out, size: [W, H], rect: [x0, y0, x1, y1] | null, quad: [[x, y] x4] | null }
    rect / quad are shares of the frame; with both, the rect of the drawing is mapped onto the quad.
Prints { frames, tracked, weak, box: [x, y, w, h] } (box: where the item drew, shares of the frame).
"""
import json
import os
import sys

import cv2
import numpy as np


def frames_from(clip, at, fps, n, size):
    """The clip's pictures at at + f / fps for f < n, at the render size, grey."""
    cap = cv2.VideoCapture(clip)
    if not cap.isOpened():
        raise SystemExit(f"cannot open {clip}")
    cap.set(cv2.CAP_PROP_POS_MSEC, at * 1000.0)
    src_fps = cap.get(cv2.CAP_PROP_FPS) or fps
    out, last = [], None
    pos = cap.get(cv2.CAP_PROP_POS_MSEC) / 1000.0
    for f in range(n):
        want = at + f / fps
        while last is None or pos + 0.5 / src_fps < want:
            ok, img = cap.read()
            if not ok:
                break
            last = img
            pos = cap.get(cv2.CAP_PROP_POS_MSEC) / 1000.0
        if last is None:
            raise SystemExit(f"no picture in {clip} at {at:.2f} s")
        out.append(cv2.cvtColor(cv2.resize(last, size, interpolation=cv2.INTER_AREA), cv2.COLOR_BGR2GRAY))
    cap.release()
    return out


def track(grays, quad_px, small_w=540):
    """Homographies (render pixels) taking frame 0 to every frame; plus how many steps were weak."""
    h, w = grays[0].shape
    s = min(1.0, small_w / w)
    small = [cv2.resize(g, (round(w * s), round(h * s)), interpolation=cv2.INTER_AREA) for g in grays]
    S = np.diag([s, s, 1.0])
    Si = np.linalg.inv(S)
    mask = None
    if quad_px is not None:
        # the opening and a margin round it: the wall moves with the opening, the person in it does not
        q = np.array(quad_px, np.float32) * s
        c = q.mean(axis=0)
        big = (q - c) * 1.6 + c
        mask = np.zeros(small[0].shape, np.uint8)
        cv2.fillConvexPoly(mask, big.astype(np.int32), 255)
    params = dict(maxCorners=500, qualityLevel=0.01, minDistance=7, blockSize=7)
    out, weak = [np.eye(3)], 0
    total = np.eye(3)
    for k in range(1, len(small)):
        a, b = small[k - 1], small[k]
        p0 = cv2.goodFeaturesToTrack(a, mask=mask, **params) if mask is not None else None
        if p0 is None or len(p0) < 40:
            p0 = cv2.goodFeaturesToTrack(a, **params)
        step = np.eye(3)
        if p0 is not None and len(p0) >= 8:
            p1, st, _ = cv2.calcOpticalFlowPyrLK(a, b, p0, None, winSize=(21, 21), maxLevel=3)
            ok = st.reshape(-1) == 1
            if ok.sum() >= 8:
                H, inl = cv2.findHomography(p0[ok], p1[ok], cv2.RANSAC, 2.0)
                if H is not None and inl is not None and inl.sum() >= 8:
                    step = H
                else:
                    weak += 1
            else:
                weak += 1
        else:
            weak += 1
        if mask is not None:  # the opening moves with the picture
            mask = cv2.warpPerspective(mask, step, (mask.shape[1], mask.shape[0]))
            if mask.sum() < 255 * 400:
                mask = None
        total = step @ total
        out.append(Si @ total @ S)
    return out, weak


def main():
    spec = json.load(open(sys.argv[1], encoding="utf-8"))
    W, H = spec["size"]
    names = sorted(f for f in os.listdir(spec["frames_in"]) if f.startswith("f_") and f.endswith(".png"))
    n = len(names)
    if not n:
        raise SystemExit("no frames to pin")
    quad = spec.get("quad")
    quad_px = [[x * W, y * H] for x, y in quad] if quad else None
    M0 = np.eye(3)
    if spec.get("rect") and quad_px:
        x0, y0, x1, y1 = spec["rect"]
        r = np.float32([[x0 * W, y0 * H], [x1 * W, y0 * H], [x1 * W, y1 * H], [x0 * W, y1 * H]])
        M0 = cv2.getPerspectiveTransform(r, np.float32(quad_px)).astype(np.float64)
    grays = frames_from(spec["clip"], float(spec.get("at", 0)), float(spec["fps"]), n, (W, H))
    Hs, weak = track(grays, quad_px)
    os.makedirs(spec["frames_out"], exist_ok=True)
    box = None
    for k, name in enumerate(names):
        img = cv2.imread(os.path.join(spec["frames_in"], name), cv2.IMREAD_UNCHANGED)
        if img is None:
            raise SystemExit(f"cannot read {name}")
        if img.shape[1] != W or img.shape[0] != H:
            img = cv2.resize(img, (W, H), interpolation=cv2.INTER_AREA)
        if img.shape[2] == 3:
            img = cv2.cvtColor(img, cv2.COLOR_BGR2BGRA)
        # warp with premultiplied alpha (no dark fringes), then back to straight alpha for the PNG
        f = img.astype(np.float32) / 255.0
        f[..., :3] *= f[..., 3:4]
        g = cv2.warpPerspective(f, Hs[k] @ M0, (W, H), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_CONSTANT, borderValue=(0, 0, 0, 0))
        a = g[..., 3:4]
        g[..., :3] = np.where(a > 1e-4, g[..., :3] / np.maximum(a, 1e-4), 0)
        out = np.clip(g * 255.0 + 0.5, 0, 255).astype(np.uint8)
        cv2.imwrite(os.path.join(spec["frames_out"], name), out)
        ys, xs = np.nonzero(out[..., 3] > 24)
        if len(xs):
            b = [xs.min(), ys.min(), xs.max(), ys.max()]
            box = b if box is None else [min(box[0], b[0]), min(box[1], b[1]), max(box[2], b[2]), max(box[3], b[3])]
    share = None if box is None else [box[0] / W, box[1] / H, (box[2] - box[0] + 1) / W, (box[3] - box[1] + 1) / H]
    print(json.dumps({"frames": n, "tracked": n - weak, "weak": weak, "box": share}))


if __name__ == "__main__":
    main()
