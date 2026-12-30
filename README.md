# RSAAS RailTech — Railway Safety Audio Alert System

A locally runnable hackathon demo repository for the **RSAAS (Railway Safety Audio Alert System)** RailTech challenge.

RSAAS is a **non-vital, driver-advisory locomotive front-camera system** (Optical RGB + LWIR Thermal) powered by a **deterministic C++17 safety wrapper** as the **single source of truth**, bridged via a lightweight zero-dependency Node.js HTTP/JSON-lines server to a dark-mode **React + Vite + TypeScript** operator console.

> **Architecture invariant:** Zero safety state machines live in JavaScript. Every health transition, 3/5 temporal vote, ±2.5 m corridor check, FogPASS Red-equivalent fallback, STOPPED dwell gate, watchdog trip, fault latch, acknowledge isolation rule, and priority audio decision is computed inside the compiled C++17 `rsaas_cli` binary.

## Repository Layout

```text
rsaas-railtech/
  cpp_core/
    CMakeLists.txt               # C++17 build: rsaas_safety, test_invariants, rsaas_cli
    include/safety_wrapper.hpp   # Constants, enums, SensorFrame / SafetyOutput, SafetyWrapper
    src/safety_wrapper.cpp       # Deterministic safety wrapper state machine
    src/cli_runner.cpp           # Zero-dep JSON/CSV lines stdin -> JSON stdout CLI runner
    tests/test_invariants.cpp    # Unit tests covering all safety invariants
  bridge/
    package.json
    server.js                    # Zero-dep Node HTTP bridge spawning rsaas_cli
  frontend/
    index.html
    package.json
    tsconfig.json
    vite.config.ts
    src/
      types.ts
      audioEngine.ts             # Web Audio synthesizer matching exact RSAAS taxonomy
      scenarios.ts               # 5 one-click SensorFrame scenario generators
      DualFeedCanvas.tsx         # Optical + LWIR Thermal live simulated HUD
      App.tsx                    # Operator console UI
      index.css                  # Dark railway control-room styling
  start.ps1                      # One-shot Windows launcher (builds if needed, starts bridge + UI)
  start.sh                       # One-shot Linux/macOS launcher
  README.md
```

## Quick Start

### 1. Build & Test the C++17 Core

```bash
cd cpp_core
cmake -S . -B build -DCMAKE_BUILD_TYPE=Release
cmake --build build
ctest --test-dir build --output-on-failure
```

You can also run `rsaas_cli` directly via JSON-lines or CSV on `stdin`.

### 2. Start the Node Bridge (spawns `rsaas_cli`)

```bash
node bridge/server.js
# Listening on http://127.0.0.1:8787
```

### 3. Start the Operator Console

```bash
cd frontend
npm install
npm run dev
# Open http://localhost:5173
```

Or on Windows PowerShell, simply run `./start.ps1` from `rsaas-railtech/`.

## Safety Taxonomy & Web Audio Synthesizer

| Priority | Alert | Tone Pattern |
|---|---|---|
| **P1** | Obstacle in ±2.5 m corridor | 1800 / 2400 Hz alternating, 4/s |
| **P1** | Red / `"Signal not seen"` fallback | 800 / 1000 Hz alternating, 2/s |
| **P2** | System Fault (Watchdog > 500 ms / Dual Blockage) | 500 Hz triple burst every 3 s until acknowledged |
| **P3** | Yellow Signal | 1000 Hz, 1/s |
| **P4** | Double Yellow Signal | 1000 Hz double beep every 2 s |
| **P5** | Green Signal | 600 Hz soft chime once |

## 5 One-Click Scenarios

1. **Clear 160 km/h** — FogPASS cue → human detected at ~1000 m → 3/5 voting → P1 audio alert
2. **Dense Fog (75 km/h)** — optical degraded (`FOG_DEGRADED`), LWIR thermal holding obstacle alert, unconfirmed signal → `"Signal not seen"` Red-equivalent fallback
3. **Headlight Bloom + 25% Occlusion** — oncoming optical glare spikes + 25% occlusion; thermal + corridor continuity keeps P1 alert locked
4. **0 km/h Stop & Restart** — dwells below 1 km/h for 3 s → obstacle audio suppressed while SSD RAID1 logging stays active → instant alert on restart ≥ 1 km/h
5. **Watchdog Trip + Fault Ack** — AI heartbeat freezes > 500 ms → independent P2 fault latches → Loco Pilot Acknowledge silences P2 only and **never mutes active P1 obstacle/Red alerts**

## Live Fault Injection Toggles

- Block Optical Lens
- Block Thermal Lens
- Drop GNSS / FogPASS
- Inject Headlight Glare
- Freeze AI Heartbeat (>500 ms)
- Force 0 km/h
- Maintenance Test Mode
- Active End (25.5 Mbps) / Idle End (1 fps) SSD RAID1 Toggle
