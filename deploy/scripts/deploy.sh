#!/usr/bin/env bash
# Kept for whoever types it from habit. Releasing is `sudo maraton update`.
exec bash "$(dirname "${BASH_SOURCE[0]}")/../maraton" update "$@"
