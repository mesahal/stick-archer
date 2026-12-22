#!/usr/bin/env bash
# Builds the Cloud Functions and starts the Auth/Firestore/Functions/Hosting emulators for the
# emulator E2E (needs the Firebase CLI and Java 21+). The demo- project id can never reach production.
set -euo pipefail
cd "$(dirname "$0")/../.."  # the repo root (this file is phaser-game/e2e-emulator/start-emulators.sh)
if JH=$(/usr/libexec/java_home -v 21 2>/dev/null); then export PATH="$JH/bin:$PATH"; fi
npm --prefix functions run build
FB=(npx --yes firebase-tools@14)
if command -v firebase >/dev/null 2>&1; then FB=(firebase); fi # an installed CLI first (the pinned one needs Node 20-24)
exec "${FB[@]}" emulators:start --only auth,firestore,functions,hosting --project demo-stick-archer
