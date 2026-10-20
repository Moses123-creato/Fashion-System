#!/usr/bin/env bash
# Detached dev-server launcher.
# Uses setsid + full fd isolation so the caller can return immediately and the
# server survives the calling shell's process-group teardown.
cd "$(dirname "$0")/.." || exit 1
exec setsid nohup npx nuxt dev > /tmp/nuxt-dev.log 2>&1 < /dev/null