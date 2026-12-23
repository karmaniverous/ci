#!/usr/bin/env bash
# Runs the command it is given, with $TOKEN as npm's token for GitHub Packages
# when it isn't empty and the repo's .npmrc names npm.pkg.github.com. The
# command never sees TOKEN.
set -euo pipefail

token=$TOKEN
unset TOKEN
if [ -n "$token" ] && [ -f .npmrc ] && grep -qF npm.pkg.github.com .npmrc; then
  # npm puts a setting from the environment before an .npmrc, which may hold a
  # token line of its own for local use. On Linux, sh drops a variable with
  # such a name: an npm command inside an install script gets no token, and the
  # command here must not go through sh.
  exec env "npm_config_//npm.pkg.github.com/:_authToken=$token" "$@"
fi
exec "$@"
