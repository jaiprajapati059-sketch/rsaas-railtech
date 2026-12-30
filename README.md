<div align="center">

<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 96" width="320" height="96">
  <rect width="320" height="96" rx="6" fill="#0B0C0E" stroke="#23262B" stroke-width="1.5" />
  <g transform="translate(20, 18)">
    <rect x="0" y="0" width="60" height="60" rx="4" fill="#131518" stroke="#E59A24" stroke-width="2" />
    <circle cx="21" cy="30" r="8" fill="none" stroke="#ECEEF1" stroke-width="2.5" />
    <circle cx="39" cy="30" r="8" fill="none" stroke="#E59A24" stroke-width="2.5" />
    <line x1="29" y1="30" x2="31" y2="30" stroke="#ECEEF1" stroke-width="2" />
  </g>
  <text x="98" y="55" fill="#ECEEF1" font-family="Inter, Arial, sans-serif" font-size="30" font-weight="700" letter-spacing="4">RSAAS</text>
  <text x="100" y="75" fill="#8B929B" font-family="JetBrains Mono, monospace" font-size="10" letter-spacing="2">RAIL SAFETY ADVISORY</text>
</svg>

# RSAAS · RailTech
**Non-Vital Railway Safety Audio Alert System**  
Optical RGB + LWIR Thermal perception wrapper with a deterministic **C++17 safety core**, **ETCS/Alstom-inspired cab console**, and **zero-backend live simulation fallback**.

[![Live Demo](https://img.shields.io/badge/LIVE_DEMO-VERCEL-E59A24?style=for-the-badge&logo=vercel&logoColor=0B0C0E)](https://rsaas-railtech.vercel.app)
[![C++17 CI](https://github.com/jaiprajapati059-sketch/rsaas-railtech/actions/workflows/cpp-tests.yml/badge.svg?style=for-the-badge)](https://github.com/jaiprajapati059-sketch/rsaas-railtech/actions)
[![Frontend](https://img.shields.io/badge/UI-REACT_·_FRAMER_MOTION-131518?style=for-the-badge&logo=react&logoColor=E59A24)](./frontend)
[![Safety Core](https://img.shields.io/badge/CORE-C%2B%2B17-131518?style=for-the-badge&logo=cplusplus&logoColor=2EB67D)](./cpp_core)

</div>

---

## Live Console Preview

### Dual-Sensor Corridor Detection (CAM-A Optical + CAM-B LWIR Thermal)
Multi-sensor confirmation inside the `±2.5 m` danger corridor with `5/5` temporal voting, FogPASS signal ROI (`GREEN 919M`), and active `0 / 500 ms` AI watchdog monitoring:

![RSAAS Dual-Sensor Optical and LWIR Thermal Console](<img width="1422" height="566" alt="image" src="https://github.com/user-attachments/assets/2deeeebe-ea9f-44ce-8095-6dd1e14184e3" />
)

### Scenario Players & Deterministic Demo Engine
Built-in scenario runner supporting live C++17 bridge execution locally and an automatic client-side `DEMO ENGINE` fallback on Vercel:

![RSAAS Scenario Players Strip](<img width="1402" height="280" alt="image" src="https://github.com/user-attachments/assets/9969935a-ce0a-4242-b40e-cb41d405b1d9" />
)

---

## Core Safety Invariants

RSAAS is designed strictly as a **non-vital driver-advisory** system governed by deterministic C++17 wrapper rules rather than raw ML output:

| Invariant | Specification | Fail-Safe Behavior |
| :--- | :--- | :--- |
| **Temporal Obstacle Voting** | `3-of-5` frame window inside `±2.5 m` corridor | Suppresses single-frame jitter; confirms persistent hazards (`MULTI_SENSOR` hold) |
| **Signal Red Fallback** | Asymmetric confidence thresholds + FogPASS ROI | Unconfirmed signals immediately report **`Signal not seen` (Red-equivalent)** |
| **Speed-Gated Audio** | Dwell `< 1 km/h` for `3 s` | Mutes obstacle audio while stationary; resumes immediately upon movement |
| **AI Heartbeat Watchdog** | `500 ms` timeout window | Latches independent **P2 Fault**; **Loco Pilot Acknowledge** silences P2 *only* (never mutes active P1 Obstacle / Red) |
| **Edge-to-Cab Continuity** | Optical `1080p` + LWIR `8–14 µm` | Thermal corridor continuity preserves tracking through headlight bloom and fog |

---

## Interactive Scenarios

1. **`SCN 01` · Clear 160 km/h** — FogPASS cue → human detected at `1000 m` → `3/5` voting → P1 audio alert.
2. **`SCN 02` · Dense Fog (75 km/h)** — Optical degraded, thermal holding obstacle alert, unconfirmed signal → `"Signal not seen"` Red-equivalent fallback.
3. **`SCN 03` · Headlight Bloom + 25% Occlusion** — Oncoming headlight glare spikes with occlusion; thermal + corridor continuity keeps alert alive.
4. **`SCN 04` · 0 km/h Stop & Restart** — Dwells below `1 km/h` for `3 s` → obstacle audio suppressed while logging stays active → instant alert on restart.
5. **`SCN 05` · Watchdog Trip + Fault Ack** — AI heartbeat freezes `> 500 ms` → independent P2 fault latches → Loco Pilot Ack must **not** mute active P1 obstacle/Red.

---

## Architecture & Tech Stack

- **Deterministic Safety Core (`cpp_core/`):** C++17 state machine implementing temporal voting, speed gating, signal fallback, watchdog latching, and invariant unit tests verified via **GitHub Actions CI**.
- **Cab Console (`frontend/`):** React, TypeScript, Vite, Tailwind CSS, and **Framer Motion** (`IntroPortal` scroll-to-zoom transition, matte `#0B0C0E` carbon & `#E59A24` signal-amber instrument palette).
- **Audio Taxonomy:** Browser Web Audio synthesizer matching C++17 alert priorities (`P1 Obstacle`, `P1 Red`, `P2 Fault`, `P3 Yellow`, `P4 D-Yel`, `P5 Green`).
- **Dual-Mode Execution:** Connects to the local C++17 bridge when running locally (`C++17 LIVE`) and automatically falls back to `frontend/src/demoSafetyEngine.ts` (`DEMO ENGINE`) on static deployments like Vercel.

---

## Quick Start

### Frontend (Vercel / Local Dev)
```bash
cd frontend
npm install
npm run dev
