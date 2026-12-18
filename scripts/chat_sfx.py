"""Usage: python scripts/chat_sfx.py <events.json> <out.wav> [duration_s]

Sound for a phone chat shot, made here from numbers (no sample files, so no licence questions):
  type  a soft key click for every letter that appears (4 clicks in rotation, pitch +-3 %, level +-2 dB,
        fixed seed, high-passed at 800 Hz, about 8 dB under the music)
  send  a click with a small shimmer, 3 dB over the typing
  pop   a soft bubble pop when a message arrives
  ding  a two-note notification bell
Nothing else: no whooshes on cuts, no risers (the launch-film spec's sound rule).
events.json is a list of { "t": seconds, "kind": "type|send|pop|ding" } (chat_phone.mjs writes it).
Writes 48 kHz stereo 16-bit wav."""
import json, sys, wave
import numpy as np

SR = 48000
rng = np.random.default_rng(7)  # fixed seed: the same chat always sounds the same


def env(n, attack, decay):
    t = np.arange(n) / SR
    a = np.clip(t / max(attack, 1e-4), 0, 1)
    return a * np.exp(-t / decay)


def highpass(x, hz):
    # first-order high-pass
    rc = 1 / (2 * np.pi * hz)
    k = rc / (rc + 1 / SR)
    y = np.zeros_like(x)
    for i in range(1, len(x)):
        y[i] = k * (y[i - 1] + x[i] - x[i - 1])
    return y


def click(seed):
    r = np.random.default_rng(seed)
    n = int(.035 * SR)
    noise = r.standard_normal(n) * env(n, .0004, .0045)
    t = np.arange(n) / SR
    body = np.sin(2 * np.pi * (1800 + 400 * seed) * t) * env(n, .0003, .006) * .35
    thump = np.sin(2 * np.pi * 190 * t) * env(n, .001, .01) * .25
    return highpass(noise * .6 + body + thump, 800)


def pop():
    n = int(.11 * SR)
    t = np.arange(n) / SR
    f = 520 * np.exp(-t * 14) + 210
    ph = 2 * np.pi * np.cumsum(f) / SR
    return np.sin(ph) * env(n, .002, .03)


def send():
    n = int(.32 * SR)
    t = np.arange(n) / SR
    c = np.zeros(n)
    c[: int(.035 * SR)] = click(11)[: int(.035 * SR)] * 1.1
    f = 900 + 1400 * np.clip(t / .09, 0, 1)
    chirp = np.sin(2 * np.pi * np.cumsum(f) / SR) * env(n, .004, .05) * .45
    shimmer = sum(np.sin(2 * np.pi * h * t + i) for i, h in enumerate((2637, 3136, 3951))) * env(n, .01, .09) * .09
    return c + chirp + shimmer


def ding():
    n = int(1.1 * SR)
    t = np.arange(n) / SR
    a = np.sin(2 * np.pi * 1318.5 * t) * env(n, .002, .32)
    b = np.zeros(n)
    s = int(.12 * SR)
    b[s:] = np.sin(2 * np.pi * 1975.5 * t[: n - s]) * env(n - s, .002, .38)
    return (a * .55 + b * .5) * (1 + .02 * np.sin(2 * np.pi * 5 * t))


def repitch(x, ratio):
    idx = np.arange(0, len(x) - 1, ratio)
    return np.interp(idx, np.arange(len(x)), x)


def norm(x, peak_db):
    return x / (np.abs(x).max() + 1e-9) * 10 ** (peak_db / 20)


CLICKS = [norm(click(s), -20) for s in range(4)]
SOUNDS = {"pop": norm(pop(), -22), "send": norm(send(), -17), "ding": norm(ding(), -12)}


def main():
    events = json.load(open(sys.argv[1], encoding="utf8"))
    out = sys.argv[2]
    dur = float(sys.argv[3]) if len(sys.argv) > 3 else max([e["t"] for e in events] + [0]) + 1.5
    mix = np.zeros(int(dur * SR) + SR)
    n_type = 0
    for e in events:
        if e["kind"] == "type":
            x = CLICKS[n_type % 4]
            n_type += 1
            x = repitch(x, 1 + rng.uniform(-.03, .03)) * 10 ** (rng.uniform(-2, 2) / 20)
        else:
            x = SOUNDS.get(e["kind"])
            if x is None:
                continue
        i = int(round(e["t"] * SR))
        if i < 0 or i >= len(mix):
            continue
        j = min(len(mix), i + len(x))
        mix[i:j] += x[: j - i]
    mix = mix[: int(dur * SR)]
    peak = np.abs(mix).max()
    if peak > .89:  # keep true peak under about -1 dBFS
        mix *= .89 / peak
    st = np.repeat((mix * 32767).astype(np.int16)[:, None], 2, axis=1)
    with wave.open(out, "wb") as w:
        w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes(st.tobytes())
    kinds = {}
    for e in events:
        kinds[e["kind"]] = kinds.get(e["kind"], 0) + 1
    print(f"{out}: {dur:.2f} s, " + ", ".join(f"{v} {k}" for k, v in kinds.items()))


if __name__ == "__main__":
    main()
