#!/bin/bash
# GoofyTrack launcher for macOS: double-click it (it opens in Terminal) to install, update, rebuild or start the
# game. The menu itself is sources/launcher/menu.js.
cd "$(dirname "$0")" || exit 1
# Node.js installed from nodejs.org or with Homebrew, even when the shell profile does not say so
export PATH="$PATH:/usr/local/bin:/opt/homebrew/bin"

# Node.js 18 or later: the one of this Mac, or else a copy of our own that this script downloads from nodejs.org into
# sources/runtime, checked against the release's SHA-256 sums (2.29: no need to install Node.js)
NODE_VERSION="v22.23.5"
RUNTIME="sources/runtime/node"
node_ok() { "$1" -e 'process.exit(Number(process.versions.node.split(".")[0]) >= 18 ? 0 : 1)' >/dev/null 2>&1; }
NODE=""
if node_ok node; then NODE="node"
elif node_ok "$RUNTIME/bin/node"; then NODE="$RUNTIME/bin/node"
else
  if [ "$(uname -m)" = "arm64" ]; then arch="arm64"; else arch="x64"; fi
  name="node-$NODE_VERSION-darwin-$arch"
  url="https://nodejs.org/dist/$NODE_VERSION"
  echo "Téléchargement de Node.js $NODE_VERSION ($name), utilisé seulement par GoofyTrack…"
  tmp="$(mktemp -d)"
  expected="$(curl -fsSL "$url/SHASUMS256.txt" | awk -v f="$name.tar.gz" '$2 == f { print $1 }')"
  if [ -n "$expected" ] && curl -fL --progress-bar "$url/$name.tar.gz" -o "$tmp/node.tar.gz" \
    && [ "$(shasum -a 256 "$tmp/node.tar.gz" | awk '{ print $1 }')" = "$expected" ] \
    && tar -xzf "$tmp/node.tar.gz" -C "$tmp"; then
    rm -rf "$RUNTIME"
    mkdir -p "$(dirname "$RUNTIME")"
    mv "$tmp/$name" "$RUNTIME"
    node_ok "$RUNTIME/bin/node" && NODE="$RUNTIME/bin/node"
  fi
  rm -rf "$tmp"
fi
if [ -z "$NODE" ]; then
  echo "Node.js n'a pas pu être téléchargé. Vérifiez la connexion puis relancez (ou installez Node.js depuis https://nodejs.org)."
  read -r -p "Appuyez sur Entrée pour fermer."
  exit 1
fi
"$NODE" sources/launcher/menu.js "$@"
