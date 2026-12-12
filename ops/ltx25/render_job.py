#!/usr/bin/env python3
"""Execute one private staged job. Caller owns admission and GPU scheduling."""
import json
import os
from pathlib import Path
import signal
import subprocess
import sys
import threading
from runtime import addon_label, crop_dimensions, job_arguments, memory_too_low, preflight
from prompt_check import validate_prompt


def _watch_memory(stop, floor):
    while not stop.wait(5):
        try:
            meminfo = Path("/proc/meminfo").read_text()
        except OSError:
            continue
        if memory_too_low(meminfo, floor):
            os.kill(os.getpid(), signal.SIGTERM)
            return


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
        floor = os.environ.get("LTX25_MEM_FLOOR_KIB", "").strip()
        stop = threading.Event()
        watchdog = None
        if floor.isdigit():
            watchdog = threading.Thread(target=_watch_memory, args=(stop, int(floor)), daemon=True)
            watchdog.start()
        try:
            subprocess.run(args, check=True)
        finally:
            stop.set()
        resolution = card.get('resolution', '720p')
        width, height = crop_dimensions(resolution, card['aspect'])
        filters = f'crop={width}:{height}'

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
