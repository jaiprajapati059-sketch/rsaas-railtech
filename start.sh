#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "$0")" && pwd)"

if [[ ! -x "$ROOT/cpp_core/build/rsaas_cli" ]]; then
  echo "[1/3] Building C++17 safety core..."
  cmake -S "$ROOT/cpp_core" -B "$ROOT/cpp_core/build" -DCMAKE_BUILD_TYPE=Release
  cmake --build "$ROOT/cpp_core/build"
  ctest --test-dir "$ROOT/cpp_core/build" --output-on-failure
fi

echo "[2/3] Starting Node -> C++17 bridge on http://127.0.0.1:8787..."
node "$ROOT/bridge/server.js" &
BRIDGE_PID=$!
trap 'kill $BRIDGE_PID 2>/dev/null || true' EXIT

echo "[3/3] Starting React + Vite console on http://localhost:5173..."
cd "$ROOT/frontend"
npm run dev
