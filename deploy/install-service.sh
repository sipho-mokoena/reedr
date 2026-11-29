#!/usr/bin/env bash
# Compiles the server to one binary and installs it as a systemd *user* service (listens on 127.0.0.1:18026).
set -euo pipefail
repo="$(cd "$(dirname "$0")/.." && pwd)"
cd "$repo/apps/server"
bun run compile
mkdir -p "$HOME/.local/bin" "$HOME/.config/reedr" "$HOME/.config/systemd/user"
install -m 755 dist/reedr-server "$HOME/.local/bin/reedr-server.new"
mv -f "$HOME/.local/bin/reedr-server.new" "$HOME/.local/bin/reedr-server"
sed "s#@WORKERS@#$repo/workers/kitten#" "$repo/deploy/reedr-server.service" > "$HOME/.config/systemd/user/reedr-server.service"
systemctl --user daemon-reload
systemctl --user enable reedr-server
systemctl --user restart reedr-server
echo "installed. token: $HOME/.config/reedr/config.json   logs: journalctl --user -u reedr-server -f"
