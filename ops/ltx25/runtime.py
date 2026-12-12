#!/usr/bin/env python3
"""Pinned LTX runtime preflight and CLI construction. No service mutations."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import re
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
# Local Spark add-ons. Stock jobs never read these paths.
ADDON_ROOT = Path("/mnt/nas-ssd/ltx25-addons")
ADDON_FILES = {
    "encoder": {
        "relative": "text_encoders/gemma4-12b-heretic-with-proj-ltx-2.5-bf16.safetensors",
        "sha256": "3879fe2fce5b71e41204870b8950c8e1c3318ce63e3a31dee8f563f9ec29bd4f",
        "label": "Abliterated encoder",
    },
    "lora": {
        "relative": "loras/nsfw-helper-multi-concept-experimental-ltx-2.3.safetensors",
        "sha256": "73f3d7786d2e2d8ecf5cd474da2694d2731424be29b0bd6c98f2d0c8acb898c2",
        "label": "NSFW LoRA",
    },
}
ADDON_LABELS = {
    "off": "Stock encoder",
    "encoder": "Abliterated encoder only",
    "lora": "NSFW LoRA only",
    "both": "Abliterated encoder + NSFW LoRA",
}


SMOOTH_MOTION_SUFFIX = "Slow, smooth movement. Static camera."
# Skip the canned line when the prompt already chooses a pace or a camera move,
# so we do not stack "static camera" on top of a pan or a slow turn.
_PACE_OR_CAMERA = re.compile(
    r"(?:"
    r"\bslow(?:ly|[\s-]+motion|[\s-]+movement)?\b|"
    r"\bsmooth(?:ly|[\s-]+movement|[\s-]+motion)\b|"
    r"\b(?:unhurried|leisurely|gradually|rapidly|quickly|frantic|fast-paced|rapid)\b|"
    r"static\s+camera|locked(?:-off)?\s+camera|fixed\s+camera|still\s+camera|"
    r"camera\s+(?:stays|remains|holds|is\s+still)|"
    r"no\s+camera\s+movement|"
    r"\b(?:tripod|handheld|dolly|steadicam)\b|"
    r"\b(?:pan|pans|panning|tilt|tilts|tilting|zoom|zooms|zooming)\b|"
    r"tracking\s+shot|push(?:es)?[\s-]in\b|pull(?:s)?[\s-]back\b|crane\s+shot|whip\s+pan"
    r")",
    re.IGNORECASE,
)


def addon_label(mode):
    return ADDON_LABELS.get(mode, "Unknown LTX setup")


def render_prompt(prompt, smooth_motion=False):
    """Prompt text for the pipeline. The stored card keeps the user's words."""
    text = str(prompt).strip()
    if smooth_motion is not True or _PACE_OR_CAMERA.search(text):
        return text
    return f"{text} {SMOOTH_MOTION_SUFFIX}"


def _format_strength(number):
    text = f"{float(number):.2f}".rstrip("0").rstrip(".")
    if "." not in text:
        text += ".0"
    return text


def _bounded_strength(value, low, high, fallback):
    """Missing uses fallback (1.0 for LoRA, 0.8 for the image). Numbers clamp."""
    if value is None:
        return _format_strength(fallback)
    if isinstance(value, bool) or not isinstance(value, (int, float, str)):
        raise ValueError(f"Invalid strength: {value!r}")
    try:
        number = float(value)
    except (TypeError, ValueError) as error:
        raise ValueError(f"Invalid strength: {value!r}") from error
    if number != number or number in (float("inf"), float("-inf")):
        raise ValueError(f"Invalid strength: {value!r}")
    return _format_strength(min(high, max(low, number)))


def addon_root(override=None):
    if override is not None:
        return Path(override)
    env = os.environ.get("LTX25_ADDONS_ROOT", "").strip()
    return Path(env) if env else ADDON_ROOT


def _addon_selection(mode):
    if mode in (None, "", "off"):
        return set()
    if mode == "encoder":
        return {"encoder"}
    if mode == "lora":
        return {"lora"}
    if mode == "both":
        return {"encoder", "lora"}
    raise ValueError(
        f"Unknown LTX add-on setup: {mode!r}. The job was not rendered and the stock pipeline was not used."
    )


def _sha256(path):
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def _cached_sha256(path, expected, receipt_dir):
    stat = path.stat()
    receipt = Path(receipt_dir) / f"{expected}.json"
    try:
        saved = json.loads(receipt.read_text())
        if (
            saved.get("path") == str(path)
            and saved.get("size") == stat.st_size
            and saved.get("mtime_ns") == stat.st_mtime_ns
            and saved.get("sha256") == expected
        ):
            return expected
    except (OSError, ValueError):
        pass
    try:
        digest = _sha256(path)
    except OSError as error:
        raise RuntimeError(
            f"LTX add-on could not be read: {path}. {error}. The stock pipeline was not used."
        ) from error
    if digest == expected:
        try:
            receipt.parent.mkdir(parents=True, exist_ok=True)
            pending = receipt.with_suffix(".json.tmp")
            pending.write_text(json.dumps({
                "path": str(path),
                "size": stat.st_size,
                "mtime_ns": stat.st_mtime_ns,
                "sha256": digest,
            }))
            pending.replace(receipt)
        except OSError:
            pass
    return digest


def verify_addon(kind, root, receipt_dir):
    spec = ADDON_FILES[kind]
    path = (Path(root) / spec["relative"]).resolve()
    if path.name == "gemma4-12b-with-proj-ltx-2.5-bf16.safetensors" or not path.is_file():
        raise RuntimeError(
            f"LTX add-on is missing ({spec['label']}): {path}. "
            "The job was not rendered. The stock encoder and no-LoRA pipeline were not used."
        )
    digest = _cached_sha256(path, spec["sha256"], receipt_dir)
    if digest != spec["sha256"]:
        raise RuntimeError(
            f"LTX add-on checksum mismatch ({spec['label']}): {path} is {path.stat().st_size} bytes. "
            f"Expected sha256 {spec['sha256']}, got {digest}. "
            "The job was not rendered. The stock pipeline was not used."
        )
    return path


def resolve_addons(mode, root=None, receipt_dir=None):
    """Return (encoder_path, lora_path). Off returns (None, None) and does not touch disk."""
    selected = _addon_selection(mode)
    if not selected:
        return None, None
    root = addon_root(root)
    receipt = Path(receipt_dir) if receipt_dir is not None else Path.home() / "ltx25-validation"
    encoder = verify_addon("encoder", root, receipt) if "encoder" in selected else None
    lora = verify_addon("lora", root, receipt) if "lora" in selected else None
    return encoder, lora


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


# Render sizes are multiples of 64. The file is cropped to the named frame.
# Landscape is listed; portrait swaps the pair. 720p and 1080p offer both.
# 2K is portrait only: 1472×2560 cropped to 1440×2560. Wide 2K is refused.
RENDER_DIMENSIONS = {"720p": (1280, 768), "1080p": (1920, 1088), "2k": (2560, 1472)}
CROP_DIMENSIONS = {"720p": (1280, 720), "1080p": (1920, 1080), "2k": (2560, 1440)}
ALLOWED_SECONDS = {"720p": (5, 10, 15, 20), "1080p": (5, 10), "2k": (5, 10)}


def oriented(dimensions, aspect):
    width, height = dimensions
    if aspect == "9:16":
        return height, width
    return width, height


def aspect_allowed(resolution, aspect):
    if aspect not in ("16:9", "9:16"):
        return False
    # Wide 2K was not accepted on this Spark. Portrait 2K still renders.
    return not (resolution == "2k" and aspect == "16:9")


def render_dimensions(resolution, aspect):
    if resolution not in RENDER_DIMENSIONS or not aspect_allowed(resolution, aspect):
        raise ValueError("Unsupported LTX resolution or aspect")
    return oriented(RENDER_DIMENSIONS[resolution], aspect)


def crop_dimensions(resolution, aspect):
    if resolution not in CROP_DIMENSIONS or not aspect_allowed(resolution, aspect):
        raise ValueError("Unsupported LTX resolution or aspect")
    return oriented(CROP_DIMENSIONS[resolution], aspect)


def lineup_allowed(resolution, seconds):
    return seconds in ALLOWED_SECONDS.get(resolution, ())


MEM_FLOOR_KIB = 10 * 1024 * 1024


def memory_available_kib(meminfo):
    match = re.search(r"^MemAvailable:\s+(\d+)", meminfo, re.MULTILINE)
    return int(match.group(1)) if match else 0


def memory_too_low(meminfo, floor=MEM_FLOOR_KIB):
    return memory_available_kib(meminfo) < floor


def command(runtime, models, *, prompt, output, aspect="16:9", seed=42, image=None, smoke=False, resolution="720p", seconds=5, addons="off", encoder_path=None, lora_path=None, lora_strength=None, image_strength=None):
    if not aspect_allowed(resolution, aspect):
        raise ValueError("LTX supports portrait or landscape presets only" if aspect not in ("16:9", "9:16") else "2K is portrait only")
    if not isinstance(seed, int) or not 0 <= seed <= 2147483647:
        raise ValueError("Invalid seed")
    if not prompt.strip() or len(prompt) > 8000:
        raise ValueError("Prompt must contain 1–8000 characters")
    if not lineup_allowed(resolution, seconds):
        raise ValueError("Unsupported LTX resolution or duration")
    width, height = (512, 768) if smoke and aspect == "9:16" else (768, 512) if smoke else render_dimensions(resolution, aspect)
    args = [str(runtime / ".venv/bin/python"), "-m", "ltx_pipelines.distilled"]
    for flag, (name, _) in COMPONENTS.items():
        args.extend([f"--{flag}-path", str(models / name)])
    args.extend(["--prompt", prompt, "--output-path", str(output), "--seed", str(seed),
                 "--width", str(width), "--height", str(height), "--num-frames", "9" if smoke else str(seconds * 24 + 1),
                 "--frame-rate", "24", "--offload", "disk", "--quantization", "fp8-cast"])
    selected = _addon_selection(addons)
    if "encoder" in selected:
        if encoder_path is None:
            raise ValueError("Abliterated encoder was requested, but no verified file was provided. Refusing to use the stock encoder.")
        chosen = Path(encoder_path).resolve()
        stock = (Path(models) / COMPONENTS["text-encoder"][0]).resolve()
        if chosen == stock:
            raise ValueError("Refusing to use the stock text encoder for an add-on job.")
        index = args.index("--text-encoder-path")
        args[index + 1] = str(chosen)
    elif encoder_path is not None:
        raise ValueError("An encoder path was provided for a job that does not use the abliterated encoder.")
    if image is not None:
        args.extend(["--image", str(image), "0", _bounded_strength(image_strength, 0.5, 1.0, 0.8)])
    if "lora" in selected:
        if lora_path is None:
            raise ValueError("NSFW LoRA was requested, but no verified file was provided. Refusing to render without it.")
        args.extend(["--lora", str(Path(lora_path)), _bounded_strength(lora_strength, 0.0, 1.0, 1.0)])
    elif lora_path is not None:
        raise ValueError("A LoRA path was provided for a job that does not use the NSFW LoRA.")
    return args


def job_arguments(runtime, models, folder, card, root=None, receipt_dir=None):
    """Build the distilled-pipeline argv for one staged card. Verifies add-on files first."""
    mode = card.get("addons") or "off"
    encoder_path, lora_path = resolve_addons(mode, root=root, receipt_dir=receipt_dir)
    image = Path(folder) / "source.png" if card.get("source_image_url") else None
    return command(
        runtime, models,
        prompt=render_prompt(card["prompt"], card.get("smooth_motion") is True),
        output=Path(folder) / "raw.mp4",
        aspect=card["aspect"], seed=card["seed"], image=image,
        resolution=card.get("resolution", "720p"), seconds=card.get("seconds", 5),
        addons=mode, encoder_path=encoder_path, lora_path=lora_path,
        lora_strength=card.get("lora_strength", None),
        image_strength=card.get("image_strength", None) if image is not None else None,
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--runtime", type=Path, default=Path.home() / "ltx25-runtime")
    parser.add_argument("--models", type=Path, default=Path.home() / "ltx25-models")
    args = parser.parse_args()
    result = preflight(args.runtime, args.models)
    print(json.dumps(result, indent=2))
    raise SystemExit(0 if result["ready_for_import_test"] else 1)
