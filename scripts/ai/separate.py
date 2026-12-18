"""Split a wav into the voice and everything else with Demucs (htdemucs, MIT).
usage: separate.py <in.wav> <outDir>  -> outDir/vocals.wav, outDir/music.wav"""
import os
import shutil
import subprocess
import sys
import tempfile

src, out = sys.argv[1], sys.argv[2]
os.makedirs(out, exist_ok=True)
tmp = tempfile.mkdtemp(prefix="demucs-")
import torch
dev = "cuda" if torch.cuda.is_available() else "cpu"
r = subprocess.run([sys.executable, "-m", "demucs", "--two-stems=vocals", "-n", "htdemucs", "-d", dev, "-o", tmp, src])
if r.returncode:
    sys.exit("demucs failed")
stem = os.path.join(tmp, "htdemucs", os.path.splitext(os.path.basename(src))[0])
shutil.move(os.path.join(stem, "vocals.wav"), os.path.join(out, "vocals.wav"))
shutil.move(os.path.join(stem, "no_vocals.wav"), os.path.join(out, "music.wav"))
shutil.rmtree(tmp, ignore_errors=True)
print('{"ok": true}')
