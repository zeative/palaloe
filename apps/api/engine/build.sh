#!/bin/sh
# Builds the engine: build.sh <where it goes>. Runs in the golang image, or
# anywhere with Go and git.
set -eu

GOWA=cc9fb54a997902514c3cbfd9b6b0332e3a919100 # v10.9.0
MEOWCALLER=c1b157f253b1b185f6e4e8a0f1ddfeeebb2c610f # 2026-12-29

here=$(cd "$(dirname "$0")" && pwd)
out=$1
work=$(mktemp -d)
trap 'chmod -R u+w "$work" && rm -rf "$work"' EXIT

# A commit is the checksum of everything in it.
fetch() {
  git init -q "$work/$1"
  git -C "$work/$1" fetch -q --depth 1 "https://github.com/$2.git" "$3"
  git -C "$work/$1" checkout -q FETCH_HEAD
}
fetch gowa aldinokemal/go-whatsapp-web-multidevice "$GOWA"
fetch meowcaller purpshell/meowcaller "$MEOWCALLER"

# It is written against a fork of whatsmeow; both halves have to use the same one,
# and the original does.
cd "$work/meowcaller"
# Fixes of others it has not taken in yet, by the number of their pull request.
git apply "$here"/meowcaller/patches/*.patch
rm -rf examples e2e cmd scripts
find . -name '*_test.go' -delete
find . -name '*.go' -exec sed -i \
  -e 's#github.com/polymorfa/hypermeow#go.mau.fi/whatsmeow#g' \
  -e 's#github.com/polymorfa/libsignal-protocol-go#go.mau.fi/libsignal#g' {} +
cp "$here"/meowcaller/*.go .

cd "$work/gowa/src"
rm -rf infrastructure/voip/cmd infrastructure/voip/*.go infrastructure/whatsapp/voice_plugin.go
find . -name '*_test.go' -delete
cp -R "$here"/gowa/. .
go mod edit -go=1.27.5 \
  -require=github.com/purpshell/meowcaller@v0.0.0 \
  -replace=github.com/purpshell/meowcaller="$work/meowcaller"
# Only what the calls need on top; everything GOWA asked for stays where it was.
(cd "$work/meowcaller" && go mod edit \
  -droprequire=github.com/polymorfa/hypermeow \
  -droprequire=github.com/polymorfa/libsignal-protocol-go)
go mod tidy -e >/dev/null 2>&1
CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o "$out" .
# Says that this one can call: the API looks for it.
: >"$out.calls"
