#!/usr/bin/env bash
# Builds the release artifacts into release/:  reedr-extension-<v>.zip, reedr-server-<v>-linux-x64.tar.gz, SHA256SUMS
#   ./deploy/release.sh 0.1.0
set -euo pipefail
version="${1:?usage: release.sh <version>}"
repo="$(cd "$(dirname "$0")/.." && pwd)"
out="$repo/release"
rm -rf "$out" && mkdir -p "$out"
cd "$repo"

vp install --frozen-lockfile >/dev/null
vp run -r build >/dev/null
(cd apps/extension/dist && python3 -c "
import sys, zipfile, os
z = zipfile.ZipFile('$out/reedr-extension-$version.zip', 'w', zipfile.ZIP_DEFLATED)
for base, _, files in os.walk('.'):
    for f in sorted(files):
        p = os.path.join(base, f); z.write(p, os.path.relpath(p, '.'))
z.close()")

(cd apps/server && bun run compile >/dev/null)
stage="$out/reedr-server"
mkdir -p "$stage/workers/kitten"
cp apps/server/dist/reedr-server "$stage/"
cp deploy/install.sh deploy/reedr-server.service "$stage/"
cp pins.json "$stage/"
cp -r workers/kitten/reedr_worker workers/kitten/pyproject.toml workers/kitten/uv.lock workers/kitten/.python-version "$stage/workers/kitten/"
find "$stage" -name __pycache__ -prune -exec rm -rf {} +
tar -C "$out" -czf "$out/reedr-server-$version-linux-x64.tar.gz" reedr-server
rm -rf "$stage"
(cd "$out" && sha256sum *.zip *.tar.gz > SHA256SUMS)
ls -lh "$out"
