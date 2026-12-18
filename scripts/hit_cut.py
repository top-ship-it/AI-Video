"""Usage: python scripts/hit_cut.py <music> <out.wav> --hits 0,8.03,14.21,22.23 --dur 33.73
                                  [--silence 7.47-8.03,...] [--big 22.23] [--ending tail|strong]

Cuts a music track to a film so that a strong downbeat lands exactly on every hit time
(the "launch film build spec" step 9: the drop on the reveal, the biggest hit on the big moment).

How: finds the beat grid and the bar downbeats (onset envelope + autocorrelation, numpy only), then places one
piece of music per hit. Each piece starts on a downbeat; it continues the music from where the last piece stopped
when it can (so most joins can't be heard), the --big hit gets the strongest downbeat in the track, and the last
piece is the track's own ending (--ending tail) or its strongest bar (--ending strong). 6 ms fade-in and 20 ms
fade-out on every piece (no clicks), the --silence ranges are silent, then -14 LUFS integrated / -1 dBTP,
48 kHz stereo. Prints which part of the song went where, and writes <out>.json with the same table.
Use only music the owner has the rights to (factory music packs list their licences)."""
import argparse, json, re, subprocess, sys, tempfile, os, wave
import numpy as np

SR = 48000


def decode(path):
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", path, "-ac", "2", "-ar", str(SR), "-f", "f32le", "-"],
                         capture_output=True, check=True).stdout
    return np.frombuffer(raw, dtype=np.float32).reshape(-1, 2).copy()


def analyse(x):
    mono = x.mean(axis=1)
    hop, win = 512, 2048
    frames = np.lib.stride_tricks.sliding_window_view(mono, win)[::hop] * np.hanning(win)
    spec = np.abs(np.fft.rfft(frames, axis=1))
    flux = np.maximum(0, np.diff(np.log1p(spec * 10), axis=0)).sum(axis=1)
    flux = np.concatenate([[0], flux])
    flux = (flux - flux.mean()) / (flux.std() + 1e-9)
    fr = SR / hop
    ac = np.correlate(flux, flux, mode="full")[len(flux) - 1:]
    lags = np.arange(len(ac))
    ok = (lags > fr * 60 / 180) & (lags < fr * 60 / 70)
    lag = lags[ok][np.argmax(ac[ok])]
    period = lag / fr
    best, phase = -1e9, 0.0
    for p in np.linspace(0, period, 64, endpoint=False):
        idx = (np.arange(p, len(flux) / fr, period) * fr).astype(int)
        v = flux[idx[idx < len(flux)]].sum()
        if v > best:
            best, phase = v, p
    beats = np.arange(phase, len(mono) / SR - .05, period)
    rms = np.sqrt(np.convolve(mono ** 2, np.ones(int(.05 * SR)) / int(.05 * SR), mode="same") + 1e-12)

    def strength(t):
        i = int(t * fr)
        peak = flux[max(0, i - 3): i + 4].max() if i < len(flux) else 0
        a = rms[int(max(0, t - .25) * SR): int(t * SR)].mean() if t > .05 else 1e-6
        b = rms[int(t * SR): int(min(len(mono) / SR, t + .25) * SR)].mean()
        return float(peak + 2.5 * np.log10((b + 1e-6) / (a + 1e-6)) + 2 * np.log10(b + 1e-6))

    st = np.array([strength(t) for t in beats])
    # bars of 4: the downbeat phase is the one whose beats are strongest
    bar = max(range(4), key=lambda k: st[k::4].mean() if len(st[k::4]) else -1e9)
    down = beats[bar::4]
    dst = st[bar::4]
    return 60 / period, beats, down, dst


def fade(seg, a_ms, b_ms):
    n = len(seg)
    a, b = min(n, int(a_ms * SR / 1000)), min(n, int(b_ms * SR / 1000))
    if a:
        seg[:a] *= np.linspace(0, 1, a)[:, None]
    if b:
        seg[n - b:] *= np.linspace(1, 0, b)[:, None]
    return seg


def loudnorm(src, dst):
    ff = ["ffmpeg", "-hide_banner", "-nostats", "-i", src]
    r = subprocess.run(ff + ["-af", "loudnorm=I=-14:TP=-1:LRA=11:print_format=json", "-f", "null", "-"],
                       capture_output=True, text=True)
    m = json.loads(re.findall(r"\{[^{}]*\"input_i\"[^{}]*\}", r.stderr)[-1])
    af = (f"loudnorm=I=-14:TP=-1:LRA=11:measured_I={m['input_i']}:measured_TP={m['input_tp']}:"
          f"measured_LRA={m['input_lra']}:measured_thresh={m['input_thresh']}:offset={m['target_offset']}:linear=true,"
          f"aresample={SR}")
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", src, "-af", af, "-ar", str(SR), "-ac", "2", "-c:a", "pcm_s16le", dst], check=True)
    return m


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("music"); ap.add_argument("out")
    ap.add_argument("--hits", required=True); ap.add_argument("--dur", type=float, required=True)
    ap.add_argument("--silence", default=""); ap.add_argument("--big", type=float)
    ap.add_argument("--ending", default="tail", choices=["tail", "strong"])
    a = ap.parse_args()
    hits = sorted(float(h) for h in a.hits.split(","))
    if hits[0] != 0:
        hits = [0.0] + hits
    x = decode(a.music)
    total = len(x) / SR
    bpm, beats, down, dst = analyse(x)
    print(f"{os.path.basename(a.music)}: {total:.1f} s, {bpm:.1f} BPM, {len(down)} bars")
    lens = [(hits[k + 1] if k + 1 < len(hits) else a.dur) - hits[k] for k in range(len(hits))]
    big_k = min(range(len(hits)), key=lambda k: abs(hits[k] - a.big)) if a.big is not None else None
    med = float(np.median(dst))
    picks, prev_end = [], None
    for k, L in enumerate(lens):
        room = [i for i, s in enumerate(down) if s + L <= total - .02]
        if not room:
            sys.exit(f"the track ({total:.1f} s) is too short for a {L:.2f} s piece")
        last = k == len(lens) - 1
        if last and a.ending == "tail":
            # the latest strong bar that still fits: the song's own ending, not its fade-out
            later = [i for i in room if (prev_end is None or down[i] >= prev_end - .3) and dst[i] >= med]
            if later:
                i = max(later, key=lambda i: down[i])
                why = "the song's ending"
            else:  # only the fade-out is left: take a strong bar not used yet instead of near-silence
                used = {p["from"] for p in picks}
                i = max([i for i in room if round(float(down[i]), 3) not in used] or room, key=lambda i: dst[i])
                why = "strong bar (the song's end is a fade-out)"
        elif k == big_k or (last and a.ending == "strong"):
            i = max(room, key=lambda i: dst[i])
            why = "strongest bar"
        elif prev_end is None:
            strong = [i for i in room if dst[i] >= med] or room
            i = strong[0]
            why = "first strong bar"
        else:
            nxt = [i for i in room if down[i] >= prev_end - .3]
            if nxt:
                i = min(nxt, key=lambda i: (abs(down[i] - prev_end) > .08, abs(down[i] - prev_end), -dst[i]))
                why = "continues" if abs(down[i] - prev_end) <= .08 else "next bar"
            else:
                i = max(room, key=lambda i: dst[i])
                why = "strongest bar (track used up)"
        picks.append({"film": round(hits[k], 3), "len": round(L, 3), "from": round(float(down[i]), 3),
                      "strength": round(float(dst[i]), 2), "why": why})
        prev_end = down[i] + L
    out = np.zeros((int(round(a.dur * SR)), 2), dtype=np.float32)
    for p in picks:
        s, f, n = int(round(p["from"] * SR)), int(round(p["film"] * SR)), int(round(p["len"] * SR))
        n = min(n, len(out) - f, len(x) - s)
        seg = fade(x[s:s + n].copy(), 6, 20 if p is not picks[-1] else 300)
        out[f:f + n] += seg
    for rng in filter(None, a.silence.split(",")):
        lo, hi = (float(v) for v in rng.split("-"))
        i, j = int(lo * SR), int(hi * SR)
        out[i:j] = 0
        b = min(int(.02 * SR), i)
        out[i - b:i] *= np.linspace(1, 0, b)[:, None]
    tmp = tempfile.NamedTemporaryFile(suffix=".wav", delete=False).name
    with wave.open(tmp, "wb") as w:
        w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR)
        w.writeframes((np.clip(out, -1, 1) * 32767).astype(np.int16).tobytes())
    m = loudnorm(tmp, a.out)
    os.unlink(tmp)
    for p in picks:
        print(f"  film {p['film']:7.3f}s  <- song {p['from']:7.3f}s  ({p['len']:.2f} s, {p['why']}, strength {p['strength']})")
    print(f"{a.out}: {a.dur:.2f} s, was {m['input_i']} LUFS -> -14 LUFS, -1 dBTP")
    json.dump({"music": a.music, "bpm": round(bpm, 1), "pieces": picks}, open(a.out + ".json", "w"), indent=1)


if __name__ == "__main__":
    main()
