"""Usage: python scripts/loudnorm.py <in.mp4> <out.mp4> [target_lufs=-14]
Two-pass EBU R128 loudness normalisation of the audio track (video stream copied)."""
import json, re, subprocess, sys

src, dst = sys.argv[1], sys.argv[2]
I = float(sys.argv[3]) if len(sys.argv) > 3 else -14.0
FF = ["npx", "remotion", "ffmpeg", "-hide_banner", "-nostats"]

def measure(path):
    r = subprocess.run(FF + ["-loglevel", "info", "-i", path, "-vn", "-af", f"loudnorm=I={I}:TP=-1:LRA=11:print_format=json", "-f", "null", "-"],
                       capture_output=True, text=True, shell=True)
    blob = re.findall(r"\{[^{}]*\"input_i\"[^{}]*\}", r.stderr + r.stdout)
    return json.loads(blob[-1])

m = measure(src)
print("before: I", m["input_i"], "TP", m["input_tp"], "LRA", m["input_lra"])
af = (f"loudnorm=I={I}:TP=-1:LRA=11:measured_I={m['input_i']}:measured_TP={m['input_tp']}:"
      f"measured_LRA={m['input_lra']}:measured_thresh={m['input_thresh']}:offset={m['target_offset']}:linear=true,"
      "aresample=48000")
subprocess.run(FF + ["-y", "-loglevel", "error", "-i", src, "-c:v", "copy", "-af", af, "-c:a", "aac", "-b:a", "320k",
                     "-movflags", "+faststart", dst], check=True, shell=True)
a = measure(dst)
print("after:  I", a["input_i"], "TP", a["input_tp"])
