"""Which AI modules are installed in tools/ai-venv and the fastest device torch can use. Prints one JSON line."""
import importlib.util
import json
import os

mods = {m: importlib.util.find_spec(m) is not None for m in
        ["torch", "torchaudio", "transformers", "timm", "kornia", "einops", "onnxruntime", "demucs", "deface", "parler_tts", "cv2"]}
device, detail = "cpu", ""
if mods["torch"]:
    import torch
    if torch.cuda.is_available():
        device, detail = "cuda", torch.cuda.get_device_name(0)
    elif hasattr(torch, "xpu") and torch.xpu.is_available():
        device, detail = "xpu", "Intel graphics"
    detail = detail or f"processor, {os.cpu_count()} threads"
token = os.environ.get("HF_TOKEN") or os.path.exists(os.path.join(os.path.expanduser("~"), ".cache", "huggingface", "token"))
print(json.dumps({"device": device, "detail": detail, "modules": mods, "hfToken": bool(token)}))
