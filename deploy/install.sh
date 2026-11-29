#!/usr/bin/env bash
# Installs the reedr server from a release tarball: the worker + its Python env (via uv), the server binary,
# and a systemd user service. Run from the extracted folder:  ./install.sh
# Set REEDR_NO_SERVICE=1 to skip the systemd part.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
root="$HOME/.local/share/reedr/server"

command -v uv >/dev/null || { echo "uv is required: https://docs.astral.sh/uv/getting-started/installation/" >&2; exit 1; }

mkdir -p "$root/workers/kitten" "$HOME/.local/bin" "$HOME/.config/reedr"
rm -rf "$root/workers/kitten/reedr_worker"
cp -r "$here/workers/kitten/reedr_worker" "$here/workers/kitten/pyproject.toml" "$here/workers/kitten/uv.lock" \
  "$here/workers/kitten/.python-version" "$root/workers/kitten/"
cp "$here/pins.json" "$root/pins.json"

echo "Setting up the worker's Python environment (first time downloads CUDA PyTorch, a few GB)..."
(cd "$root/workers/kitten" && UV_PROJECT_ENVIRONMENT=.venv uv sync --frozen)

install -m 755 "$here/reedr-server" "$HOME/.local/bin/reedr-server.new"
mv -f "$HOME/.local/bin/reedr-server.new" "$HOME/.local/bin/reedr-server"

if [ "${REEDR_NO_SERVICE:-}" = "1" ]; then
  echo "Installed. Start it with: REEDR_WORKER_DIR=$root/workers/kitten $HOME/.local/bin/reedr-server"
  exit 0
fi
mkdir -p "$HOME/.config/systemd/user"
sed "s#@WORKERS@#$root/workers/kitten#" "$here/reedr-server.service" > "$HOME/.config/systemd/user/reedr-server.service"
systemctl --user daemon-reload
systemctl --user enable reedr-server
systemctl --user restart reedr-server
sleep 2
echo
echo "Server running on 127.0.0.1:18026."
echo "Token: $(grep -o '"token": *"[^"]*"' "$HOME/.config/reedr/config.json" 2>/dev/null | cut -d'"' -f4 || echo '(created on first start)')"
echo "Logs:  journalctl --user -u reedr-server -f"
