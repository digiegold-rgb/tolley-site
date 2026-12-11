#!/usr/bin/env python3
"""Execute one private staged job. Caller owns admission and GPU scheduling."""
import json
from pathlib import Path
import subprocess
import sys
from runtime import addon_label, job_arguments, preflight
from prompt_check import validate_prompt


def main():
    folder = Path(sys.argv[1]).resolve()
    root = (Path.home() / 'ltx25-jobs').resolve()
    if folder.parent != root or not folder.name.isalnum():
        raise SystemExit('Invalid job directory')
    runtime, models = Path.home() / 'ltx25-runtime', Path.home() / 'ltx25-models'
    ready = preflight(runtime, models)
    if not ready['ready_for_import_test']:
        raise SystemExit(json.dumps(ready))
    card = json.loads((folder / 'input.json').read_text())
    mode = card.get('addons') or 'off'
    setup = addon_label(mode if isinstance(mode, str) else '')
    try:
        validate_prompt(card['prompt'], models)
        args = job_arguments(runtime, models, folder, card)
        subprocess.run(args, check=True)
        resolution = card.get('resolution', '720p')
        width, height = (1280, 720) if resolution == '720p' else (3840, 2160) if resolution == '4k' else (1920, 1080)
        if card['aspect'] == '9:16': width, height = height, width
        filters = f'crop={width}:{height}'
        if resolution == '4k-upscaled': filters += f',scale={width*2}:{height*2}:flags=lanczos'

        subprocess.run(['ffmpeg', '-nostdin', '-v', 'error', '-y', '-i', str(folder / 'raw.mp4'),
                        '-t', str(card.get('seconds', 5)), '-vf', filters, '-c:v', 'libx264', '-preset', 'fast', '-crf', '18', '-threads', '4',
                        *(['-c:a', 'aac'] if card['audio'] else ['-an']),
                        '-movflags', '+faststart', str(folder / 'output.mp4')], check=True)
        subprocess.run(['ffmpeg', '-nostdin', '-v', 'error', '-i', str(folder / 'output.mp4'), '-f', 'null', '-'], check=True)
        result = {'done': True, 'seconds': card.get('seconds', 5), 'resolution': resolution, 'addons': mode, 'setup': setup}
        if '--lora' in args:
            result['lora_strength'] = float(args[args.index('--lora') + 2])
        if '--image' in args:
            result['image_strength'] = float(args[args.index('--image') + 3])
        if card.get('smooth_motion') is True:
            result['smooth_motion'] = True
    except Exception as error:
        result = {'failed': True, 'error': str(error)[:1000], 'addons': mode, 'setup': setup}
    pending = folder / 'result.json.tmp'
    pending.write_text(json.dumps(result))
    pending.replace(folder / 'result.json')
    raise SystemExit(0 if result.get('done') else 1)


if __name__ == '__main__':
    main()
