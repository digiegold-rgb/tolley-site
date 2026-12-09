#!/usr/bin/env python3
"""Bounded diagnostic render; never stops or restarts another workload."""
import json
from pathlib import Path
import subprocess
from runtime import command, preflight


def main():
    runtime = Path.home() / 'ltx25-runtime'
    models = Path.home() / 'ltx25-models'
    status = preflight(runtime, models)
    if not status['ready_for_import_test']:
        raise SystemExit(json.dumps(status))
    out = Path.home() / 'ltx25-validation'
    out.mkdir(mode=0o700, exist_ok=True)
    args = command(runtime, models, prompt='A red wooden toy boat floats slowly on a calm pond in daylight. Static camera.',
                   output=out / 'smoke.mp4', smoke=True)
    # A failed diagnostic cannot consume all host memory or spill into swap.
    cmd = ['systemd-run', '--user', '--wait', '--pipe', '--collect',
           '--unit=ltx25-smoke', '-p', 'MemoryMax=20G', '-p', 'MemorySwapMax=0',
           '-p', 'RuntimeMaxSec=900', '-p', 'Nice=10', '-p', 'UMask=0077', *args]
    with (out / 'smoke.log').open('w') as log:
        result = subprocess.run(cmd, stdout=log, stderr=subprocess.STDOUT)
    print(f'Render exit: {result.returncode}; log: {out / "smoke.log"}')
    raise SystemExit(result.returncode)


if __name__ == '__main__':
    main()
