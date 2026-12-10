#!/usr/bin/env bash
# Install the full-delete store routes on the live QuickGen service. NOT run automatically.
# Restarts quickgen-api.service (about 2-10 seconds of downtime on quickgen.tolley.io).
set -euo pipefail
SRC="$(cd "$(dirname "$0")" && pwd)/quickgen_routes.py"
DEST=/home/jelly/quickgen/generate_store_routes.py
BACKUP="/home/jelly/quickgen/generate_store_routes.before-full-delete.$(date +%Y%m%d-%H%M%S).py"
python3 -m py_compile "$SRC"
cp -p "$DEST" "$BACKUP"
echo "backup: $BACKUP"
install -m 644 "$SRC" "$DEST"
( cd /home/jelly/quickgen && python3 -c "import generate_store_routes as g; assert hasattr(g, 'erase_job')" )
systemctl --user restart quickgen-api.service
sleep 4
systemctl --user is-active quickgen-api.service
curl -fsS http://127.0.0.1:8098/health && echo
echo "rollback: cp -p $BACKUP $DEST && systemctl --user restart quickgen-api.service"
