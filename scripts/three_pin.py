"""Pin a 3D item's see-through frames onto the footage and keep it there while the camera moves (owner, 18 Dec 2026:
"3D objects in the footage"). Used by scripts/three_layer.mjs pinThree for shot "3d" items of kind "install" (a grill
drawn in true 3D with the camera solved from the footage: "solve") and "arrow" with "pin": true (warped).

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


def quat_of(m):
    """Unit quaternion [x, y, z, w] of a rotation matrix."""
    t = np.trace(m)
    if t > 0:
        s = np.sqrt(t + 1.0) * 2
        return [(m[2, 1] - m[1, 2]) / s, (m[0, 2] - m[2, 0]) / s, (m[1, 0] - m[0, 1]) / s, 0.25 * s]
    i = int(np.argmax([m[0, 0], m[1, 1], m[2, 2]]))
    j, k = (i + 1) % 3, (i + 2) % 3
    s = np.sqrt(1.0 + m[i, i] - m[j, j] - m[k, k]) * 2
    q = [0.0, 0.0, 0.0, 0.0]
    q[i] = 0.25 * s
    q[j] = (m[j, i] + m[i, j]) / s
    q[k] = (m[k, i] + m[i, k]) / s
    q[3] = (m[k, j] - m[j, k]) / s
    return q


def solve(spec):
    """The real camera of every frame, for a grill built in true 3D (owner, 18 Dec 2026: "real animation of grill
    assembling, not this cheap animation"): the opening's corners are tracked, the opening's height comes from its
    shape at the phone's field of view, and solvePnP (IPPE, planar) gives the camera pose per frame. World: the
    opening is the plane z = 0, x right 0..width cm, y up 0 (parapet top) .. height (slab), the camera on the +z
    side; poses are written for three.js (y up, looking down -z)."""
    W, H = spec["size"]
    n = int(spec["frames"])
    quad = np.array([[x * W, y * H] for x, y in spec["quad"]], np.float64)
    grays = frames_from(spec["clip"], float(spec.get("at", 0)), float(spec["fps"]), n, (W, H))
    Hs, weak = track(grays, quad.tolist())
    # the opening's corners in every frame, smoothed a little over time (no jitter, no lag)
    pts = np.array([cv2.perspectiveTransform(quad.reshape(-1, 1, 2), Hk).reshape(4, 2) for Hk in Hs])
    if n >= 5:
        k = np.array([1, 4, 6, 4, 1], np.float64) / 16
        pad = np.concatenate([pts[:1].repeat(2, 0), pts, pts[-1:].repeat(2, 0)])
        pts = sum(k[i] * pad[i:i + n] for i in range(5))
    # a unit square mapped onto the quad is K [a r1, b r2, t]: r1 ⟂ r2 gives the focal length (the opening is a
    # rectangle), |K⁻¹h1| / |K⁻¹h2| its width / height
    unit = np.float64([[0, 0], [1, 0], [1, 1], [0, 1]])
    Hu = cv2.getPerspectiveTransform(np.float32(unit), np.float32(pts[0])).astype(np.float64)
    C = np.array([[1, 0, -W / 2], [0, 1, -H / 2], [0, 0, 1]], np.float64)
    c1, c2 = C @ Hu[:, 0], C @ Hu[:, 1]
    f2 = -(c1[0] * c2[0] + c1[1] * c2[1]) / (c1[2] * c2[2]) if abs(c1[2] * c2[2]) > 1e-12 else -1
    vfov = float(spec["fov"]) if spec.get("fov") else 66.0
    if not spec.get("fov") and f2 > 0:
        est = float(np.degrees(2 * np.arctan((H / 2) / np.sqrt(f2))))
        if 50.0 <= est <= 80.0:  # a hand-picked quad often gives nonsense: then a phone's main camera
            vfov = est
    fy = (H / 2) / np.tan(np.radians(vfov) / 2)
    K = np.array([[fy, 0, W / 2], [0, fy, H / 2], [0, 0, 1]], np.float64)
    Ki = np.linalg.inv(K)
    a, b = np.linalg.norm(Ki @ Hu[:, 0]), np.linalg.norm(Ki @ Hu[:, 1])
    # the scale: a balcony opening is about 2.1 m from the parapet top to the slab ("height" / "width" in cm to set it)
    if spec.get("width"):
        Wc = float(spec["width"]); Hc = float(spec.get("height") or Wc * b / a)
    else:
        Hc = float(spec.get("height", 210.0)); Wc = Hc * a / b
    obj = np.float64([[0, Hc, 0], [Wc, Hc, 0], [Wc, 0, 0], [0, 0, 0]])
    D = np.diag([1.0, -1.0, -1.0])
    poses, prev, errs = [], None, []
    for k in range(n):
        img = pts[k].reshape(-1, 1, 2)
        ok, rvecs, tvecs, rep = cv2.solvePnPGeneric(obj, img, K, None, flags=cv2.SOLVEPNP_IPPE)
        best = None
        for r, t, e in zip(rvecs, tvecs, np.ravel(rep) if rep is not None else [0] * len(rvecs)):
            R, _ = cv2.Rodrigues(r)
            cam = -R.T @ t.reshape(3)
            if cam[2] <= 0:  # the camera must be on the room side of the opening
                continue
            score = float(e) + (0.0 if prev is None else float(np.linalg.norm(cam - prev)) * 0.05)
            if best is None or score < best[0]:
                best = (score, R, t.reshape(3), cam, float(e))
        if best is None:
            raise SystemExit(f"frame {k}: no camera in front of the opening (check the quad's corner order)")
        _, R, t, cam, e = best
        prev = cam
        errs.append(e)
        R3 = D @ R
        M = R3.T  # camera to world
        proj, _ = cv2.projectPoints(obj, cv2.Rodrigues(R)[0], t, K, None)
        # the 3D opening's corners as the camera sees them, and where the tracker says they are: the rendered grill is
        # nudged from the one onto the other (a few px), so it sits exactly in the opening
        poses.append({"p": [round(float(v), 3) for v in cam], "q": [round(float(v), 6) for v in quat_of(M)],
                      "proj": np.round(proj.reshape(4, 2), 2).tolist(), "track": np.round(pts[k], 2).tolist()})
    if spec.get("bg_out"):  # the footage at "at": the scene's reflections and colours
        cap = cv2.VideoCapture(spec["clip"])
        cap.set(cv2.CAP_PROP_POS_MSEC, float(spec.get("at", 0)) * 1000.0)
        ok, img = cap.read()
        cap.release()
        if ok:
            cv2.imwrite(spec["bg_out"], cv2.resize(img, (512, round(512 * img.shape[0] / img.shape[1])), interpolation=cv2.INTER_AREA))
    out = {"fps": float(spec["fps"]), "fov": vfov, "width": round(Wc, 1), "height": round(Hc, 1), "poses": poses,
           "frames": n, "tracked": n - weak, "weak": weak, "reprojection": round(float(np.max(errs)), 2)}
    json.dump(out, open(spec["poses_out"], "w", encoding="utf-8"))
    print(json.dumps({k: v for k, v in out.items() if k != "poses"}))


def main():
    spec = json.load(open(sys.argv[1], encoding="utf-8"))
    if spec.get("solve"):
        return solve(spec)
    W, H = spec["size"]
    names = sorted(f for f in os.listdir(spec["frames_in"]) if f.startswith("f_") and f.endswith(".png"))
    n = len(names)
    if not n:
        raise SystemExit("no frames to pin")
    quad = spec.get("quad")
    quad_px = [[x * W, y * H] for x, y in quad] if quad else None
    M0 = np.eye(3)
    Ms = None
    if spec.get("correct"):  # a grill drawn in 3D with the solved camera: nudge its corners onto the tracked ones
        P = json.load(open(spec["correct"], encoding="utf-8"))["poses"]
        Ms = [cv2.getPerspectiveTransform(np.float32(P[min(k, len(P) - 1)]["proj"]), np.float32(P[min(k, len(P) - 1)]["track"])).astype(np.float64) for k in range(n)]
    if spec.get("rect") and quad_px:
        x0, y0, x1, y1 = spec["rect"]
        r = np.float32([[x0 * W, y0 * H], [x1 * W, y0 * H], [x1 * W, y1 * H], [x0 * W, y1 * H]])
        M0 = cv2.getPerspectiveTransform(r, np.float32(quad_px)).astype(np.float64)
    if Ms is None:
        grays = frames_from(spec["clip"], float(spec.get("at", 0)), float(spec["fps"]), n, (W, H))
        Hs, weak = track(grays, quad_px)
        Ms = [Hk @ M0 for Hk in Hs]
    else:
        weak = 0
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
        g = cv2.warpPerspective(f, Ms[k], (W, H), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_CONSTANT, borderValue=(0, 0, 0, 0))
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
