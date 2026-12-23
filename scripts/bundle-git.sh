#!/usr/bin/env bash
# Vercel's functions have no Git, but its build machine runs the same Linux and does.
# Copies that Git, its HTTPS helper and their libraries into vendor/git, which
# next.config.mjs ships with the API routes. Run by "buildCommand" in vercel.json.
set -euo pipefail

out="$(cd "$(dirname "$0")/.." && pwd)/vendor/git"
rm -rf "$out"
mkdir -p "$out/bin" "$out/lib"

cp -L "$(command -v git)" "$out/bin/git"
cp -L "$(git --exec-path)/git-remote-https" "$out/bin/git-remote-https"

# glibc must come from the machine that runs the code; everything else travels along.
ldd "$out/bin/git" "$out/bin/git-remote-https" | awk '$2 == "=>" && $3 ~ /^\// { print $3 }' | sort -u |
  grep -vE '/(libc|libm|libdl|librt|libpthread|libresolv)\.so' | while read -r lib; do cp -L "$lib" "$out/lib/"; done

for ca in /etc/pki/tls/certs/ca-bundle.crt /etc/ssl/certs/ca-certificates.crt; do
  if [ -f "$ca" ]; then cp -L "$ca" "$out/ca.pem"; break; fi
done

# Fail the build, not a customer's scan, when the copy cannot reach GitHub by itself.
env -i HOME=/tmp PATH="$out/bin" LD_LIBRARY_PATH="$out/lib" GIT_SSL_CAINFO="$out/ca.pem" \
  "$out/bin/git" ls-remote --exit-code https://github.com/git/git.git HEAD > /dev/null
echo "Bundled $("$out/bin/git" --version) ($(du -sh "$out" | cut -f1))"
