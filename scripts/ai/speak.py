"""A free Gujarati / Hindi / English voice with Indic Parler-TTS (AI4Bharat, Apache-2.0). The voice is described in
words, so the factory gets voices it has no ElevenLabs voice for: a woman, an older man, a child-like light voice.
usage: speak.py <in.json {"text", "describe"}> <out.wav>
Runs in its own setup, tools/parler-venv (parler-tts pins an older transformers than tools/ai-venv needs).
The model is gated on Hugging Face (free account, accept its terms once): HF_TOKEN in .env.local.
Example describe: "Divya speaks warmly and clearly at a moderate pace, close to the microphone, very clear audio."
(The model card lists named speakers per language, e.g. Gujarati: Yash, Neha; Hindi: Rohit, Divya.)"""
import json
import os
import sys

import soundfile as sf
import torch

REPO, REV = "ai4bharat/indic-parler-tts", "660bc53c64ae83150613264111708a0465211237"


def main(src, dst):
    from parler_tts import ParlerTTSForConditionalGeneration
    from transformers import AutoTokenizer
    job = json.load(open(src, encoding="utf8"))
    token = os.environ.get("HF_TOKEN") or None
    dev = "cuda" if torch.cuda.is_available() else "cpu"
    model = ParlerTTSForConditionalGeneration.from_pretrained(REPO, revision=REV, token=token).to(dev)
    tok = AutoTokenizer.from_pretrained(REPO, revision=REV, token=token)
    desc_tok = AutoTokenizer.from_pretrained(model.config.text_encoder._name_or_path, token=token)
    d = desc_tok(job["describe"], return_tensors="pt").to(dev)
    p = tok(job["text"], return_tensors="pt").to(dev)
    torch.manual_seed(int(job.get("seed", 7)))  # the same text + description gives the same take
    with torch.inference_mode():
        audio = model.generate(input_ids=d.input_ids, attention_mask=d.attention_mask,
                               prompt_input_ids=p.input_ids, prompt_attention_mask=p.attention_mask)
    sf.write(dst, audio.cpu().numpy().squeeze(), model.config.sampling_rate)
    print(json.dumps({"file": dst, "device": dev, "model": f"{REPO}@{REV[:7]}"}))


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
