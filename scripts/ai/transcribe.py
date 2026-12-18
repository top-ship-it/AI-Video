"""Gujarati / Hindi speech to text, free and offline, with IndicConformer 600M (AI4Bharat, MIT): the free stand-in for
ElevenLabs speech-to-text in scripts/voice_check.mjs (Whisper cannot read Gujarati).
usage: transcribe.py <voice.wav (16 kHz mono)> <gu|hi|...>   -> one JSON line {text, words, timing, model}
The model is gated on Hugging Face (free account, accept its terms once): HF_TOKEN in .env.local.
Long voices are cut into pieces of at most ~20 s at their quietest moment, so a word is never split.
Word times: the model returns text only, so each piece's words are spread over its voiced stretches by length
("timing": "estimated"). Good enough for the claims check (it reads the text); captions keep their own timings."""
import json
import os
import sys

import numpy as np
import torch
import torchaudio

REPO, REV = "ai4bharat/indic-conformer-600m-multilingual", "2a77d305038dfc502fd9464e7d028b90381976cb"
SR = 16000


def pieces(wav, most=20.0, least=8.0):
    """Cut points (samples) at the quietest 50 ms between `least` and `most` seconds into each piece."""
    x = wav.numpy()[0]
    hop = SR // 20
    energy = np.array([np.sqrt(np.mean(x[i:i + hop] ** 2) + 1e-12) for i in range(0, len(x), hop)])
    cuts, start = [0], 0
    while (len(x) - start) / SR > most:
        lo, hi = (start + int(least * SR)) // hop, (start + int(most * SR)) // hop
        k = lo + int(np.argmin(energy[lo:hi]))
        start = k * hop + hop // 2
        cuts.append(start)
    cuts.append(len(x))
    return list(zip(cuts[:-1], cuts[1:])), energy, hop


def spread(text, a, b, energy, hop):
    """Word times inside [a, b) samples: over the voiced frames, by each word's length."""
    words = text.split()
    if not words:
        return []
    fr = np.arange(a // hop, min(len(energy), b // hop + 1))
    if not len(fr):
        fr = np.array([a // hop])
    thr = max(1e-4, 0.15 * float(np.percentile(energy[fr], 90)))
    voiced = fr[energy[fr] > thr]
    if not len(voiced):
        voiced = fr
    weights = np.array([max(1, len(w)) for w in words], float)
    edges = np.concatenate([[0], np.cumsum(weights) / weights.sum()])
    out = []
    for k, w in enumerate(words):
        i0 = voiced[min(len(voiced) - 1, int(edges[k] * len(voiced)))]
        i1 = voiced[min(len(voiced) - 1, max(0, int(edges[k + 1] * len(voiced)) - 1))]
        out.append({"text": w, "start": round(i0 * hop / SR, 3), "end": round((i1 + 1) * hop / SR, 3)})
    return out


def main(path, lang):
    from transformers import AutoModel
    token = os.environ.get("HF_TOKEN") or None
    model = AutoModel.from_pretrained(REPO, revision=REV, trust_remote_code=True, token=token)
    wav, sr = torchaudio.load(path)
    wav = torch.mean(wav, dim=0, keepdim=True)
    if sr != SR:
        wav = torchaudio.functional.resample(wav, sr, SR)
    parts, energy, hop = pieces(wav)
    texts, words = [], []
    with torch.inference_mode():
        for a, b in parts:
            t = str(model(wav[:, a:b], lang, "rnnt")).strip()
            texts.append(t)
            words += spread(t, a, b, energy, hop)
    print(json.dumps({"text": " ".join(x for x in texts if x), "words": words, "timing": "estimated", "model": f"{REPO}@{REV[:7]}"}, ensure_ascii=False))


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2] if len(sys.argv) > 2 else "gu")
