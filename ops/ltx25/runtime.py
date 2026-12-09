#!/usr/bin/env python3
"""Pinned LTX runtime preflight and CLI construction. No service mutations."""
import argparse
import json
from pathlib import Path
import shutil
import subprocess

CODE_REVISION = "c3a7efb18256cba2d76cc32f5b47811d7c9ad642"
MODEL_REVISION = "69ecadd4932572caf956135d41cbcdbd697aa442"
COMPONENTS = {
    "transformer": ("diffusion_models/ltx-2.5-22b-distilled-transformer-bf16.safetensors", 42018190584),
    "text-encoder": ("text_encoders/gemma4-12b-with-proj-ltx-2.5-bf16.safetensors", 26263858182),
    "video-vae": ("vae/ltx-2.5-video-vae-bf16.safetensors", 1472223346),
    "audio-vae": ("vae/ltx-2.5-audio-vae-bf16.safetensors", 364866540),
    "duration-head": ("model_patches/ltx-2.5-duration-head-bf16.safetensors", 3843690),
    "spatial-upsampler": ("latent_upscale_models/ltx-2.5-latent-spatial-upscaler-x2-bf16-1.0.safetensors", 995778752),
}


def preflight(runtime, models):
    errors = []
    for name, size in COMPONENTS.values():
        file = models / name
        if not file.is_file() or file.stat().st_size != size:
            errors.append(f"Missing or incomplete component: {name}")
    try:
        manifest = json.loads((models / 'verified.json').read_text())
        if manifest.get('revision') != MODEL_REVISION or any(
            manifest.get('files', {}).get(name, {}).get('size') != size
            for name, size in COMPONENTS.values()
        ):
            errors.append('Component verification manifest does not match the pinned pack')
    except (OSError, ValueError):
        errors.append('Run download.py to verify component checksums')
    if not (runtime / ".venv/bin/python").is_file():
        errors.append("Python environment is not installed")
    if shutil.disk_usage(models if models.exists() else models.parent).free < 50 * 1024**3:
        errors.append("Less than 50 GiB disk reserve")
    result = subprocess.run(["git", "-C", str(runtime), "rev-parse", "HEAD"], capture_output=True, text=True)
    if result.stdout.strip() != CODE_REVISION:
        errors.append("Runtime code revision differs from validated pin")
    return {"ready_for_import_test": not errors, "errors": errors,
            "code_revision": CODE_REVISION, "model_revision": MODEL_REVISION,
            "render_validated": False}


def command(runtime, models, *, prompt, output, aspect="16:9", seed=42, image=None, smoke=False, resolution="720p", seconds=5):
    if aspect not in ("16:9", "9:16"):
        raise ValueError("LTX supports portrait or landscape presets only")
    if not isinstance(seed, int) or not 0 <= seed <= 2147483647:
        raise ValueError("Invalid seed")
    if not prompt.strip() or len(prompt) > 8000:
        raise ValueError("Prompt must contain 1–8000 characters")
    if resolution not in ("720p", "1080p", "4k", "4k-upscaled") or seconds not in (5, 10, 15, 20):
        raise ValueError("Unsupported LTX resolution or duration")
    # Native dimensions are multiples of 64; final output crops to exact 16:9.
    dimensions = {"720p": (1280, 768), "1080p": (1920, 1088), "4k": (3840, 2176), "4k-upscaled": (1920, 1088)}
    width, height = (768, 512) if smoke else dimensions[resolution]
    if aspect == "9:16":
        width, height = height, width
    args = [str(runtime / ".venv/bin/python"), "-m", "ltx_pipelines.distilled"]
    for flag, (name, _) in COMPONENTS.items():
        args.extend([f"--{flag}-path", str(models / name)])
    args.extend(["--prompt", prompt, "--output-path", str(output), "--seed", str(seed),
                 "--width", str(width), "--height", str(height), "--num-frames", "9" if smoke else str(seconds * 24 + 1),
                 "--frame-rate", "24", "--offload", "disk", "--quantization", "fp8-cast"])
    if image is not None:
        args.extend(["--image", str(image), "0", "0.8"])
    return args


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--runtime", type=Path, default=Path.home() / "ltx25-runtime")
    parser.add_argument("--models", type=Path, default=Path.home() / "ltx25-models")
    args = parser.parse_args()
    result = preflight(args.runtime, args.models)
    print(json.dumps(result, indent=2))
    raise SystemExit(0 if result["ready_for_import_test"] else 1)
