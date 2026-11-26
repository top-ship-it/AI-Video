"""Usage: python scripts/beats.py <audio.wav (mono 22050)> [start_s] [end_s]
Estimates tempo and beat times from an onset-strength envelope (numpy only).
Prints BPM, the beat phase, and per-second RMS so you can find the drop."""
import sys, wave
import numpy as np

path = sys.argv[1]
t0 = float(sys.argv[2]) if len(sys.argv) > 2 else 0.0
t1 = float(sys.argv[3]) if len(sys.argv) > 3 else 60.0
with wave.open(path) as w:
    sr = w.getframerate()
    x = np.frombuffer(w.readframes(w.getnframes()), dtype=np.int16).astype(np.float32) / 32768
x = x[int(t0 * sr) : int(t1 * sr)]
hop, win = 512, 1024
frames = np.lib.stride_tricks.sliding_window_view(x, win)[::hop] * np.hanning(win)
spec = np.abs(np.fft.rfft(frames, axis=1))
flux = np.maximum(0, np.diff(np.log1p(spec), axis=0)).sum(axis=1)
flux = (flux - flux.mean()) / (flux.std() + 1e-9)
fps = sr / hop
# tempo by autocorrelation over 70-180 BPM
ac = np.correlate(flux, flux, mode="full")[len(flux) - 1 :]
lags = np.arange(len(ac))
bpm_range = (lags > fps * 60 / 180) & (lags < fps * 60 / 70)
lag = lags[bpm_range][np.argmax(ac[bpm_range])]
bpm = 60 * fps / lag
period = lag / fps
# phase: offset maximizing summed flux on the beat grid
best, phase = -1, 0.0
for p in np.linspace(0, period, 48, endpoint=False):
    idx = ((np.arange(p, len(flux) / fps, period)) * fps).astype(int)
    idx = idx[idx < len(flux)]
    s = flux[idx].sum()
    if s > best:
        best, phase = s, p
# refine period + phase jointly on a fine grid (autocorrelation lag is quantized to one hop)
def score(per, ph):
    idx = (np.arange(ph, len(flux) / fps, per) * fps).round().astype(int)
    idx = idx[idx < len(flux)]
    return flux[idx].mean()
best = -1
for per in np.linspace(period * 0.97, period * 1.03, 241):
    for ph in np.linspace(0, per, 40, endpoint=False):
        s = score(per, ph)
        if s > best:
            best, period, phase = s, per, ph
bpm = 60 / period
print(f"BPM ~ {bpm:.1f}  beat period {period:.4f}s  first beat at {t0 + phase:.3f}s")
rms = [float(np.sqrt(np.mean(x[i * sr : (i + 1) * sr] ** 2))) for i in range(int(len(x) / sr))]
print("RMS per second from t0:", " ".join(f"{t0 + i:.0f}:{r:.3f}" for i, r in enumerate(rms)))
