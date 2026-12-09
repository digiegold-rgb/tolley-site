#!/usr/bin/env python3
"""Resume the exact official component pack without downloading unused models."""
import argparse
import hashlib
import json
from pathlib import Path
import shutil
from huggingface_hub import HfApi, snapshot_download
from runtime import COMPONENTS, MODEL_REVISION


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--models', type=Path, default=Path.home() / 'ltx25-models')
    args = parser.parse_args()
    args.models.mkdir(parents=True, exist_ok=True)
    missing = sum(size for name, size in COMPONENTS.values()
                  if not (args.models / name).is_file() or (args.models / name).stat().st_size != size)
    if shutil.disk_usage(args.models).free < missing + 50 * 1024**3:
        raise SystemExit('Insufficient space for remaining components plus 50 GiB reserve')
    snapshot_download('Lightricks/LTX-2.5', revision=MODEL_REVISION,
                      allow_patterns=[name for name, _ in COMPONENTS.values()],
                      local_dir=args.models, max_workers=2)
    info = HfApi().model_info('Lightricks/LTX-2.5', revision=MODEL_REVISION, files_metadata=True)
    remote = {f.rfilename: f for f in info.siblings}
    verified = {}
    for name, size in COMPONENTS.values():
        file = args.models / name
        if file.stat().st_size != size:
            raise SystemExit(f'Wrong size: {name}')
        with file.open('rb') as handle:
            digest = hashlib.file_digest(handle, 'sha256').hexdigest()
        expected = remote[name].lfs.sha256
        if digest != expected:
            raise SystemExit(f'Checksum mismatch: {name}')
        verified[name] = {'size': size, 'sha256': digest}
        print(f'Verified {name}', flush=True)
    manifest = {'revision': MODEL_REVISION, 'files': verified}
    pending = args.models / 'verified.json.tmp'
    pending.write_text(json.dumps(manifest, indent=2) + '\n')
    pending.replace(args.models / 'verified.json')


if __name__ == '__main__':
    main()
