#!/bin/sh
set -eu
cd "$(dirname "$0")"
mkdir -p dist
CGO_ENABLED=0 GOOS=windows GOARCH=amd64 go build -ldflags "-H=windowsgui -s -w" -o dist/SiteDesk.exe .
echo "dist/SiteDesk.exe"
