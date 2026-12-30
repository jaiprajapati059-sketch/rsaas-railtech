Set-Location "C:\Users\JAI PRAJAPATI\OneDrive\Desktop\projects\RailTech\rsaas-railtech"
git rebase --abort 2>$null

@'
<div align="center">

<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 360 104" width="360" height="104" role="img" aria-label="RSAAS Rail Safety Advisory">
  <rect width="360" height="104" rx="8" fill="#0B0C0E" stroke="#252930" stroke-width="1.5" />
  <g transform="translate(22, 22)">
    <rect x="0" y="0" width="60" height="60" rx="6" fill="#131518" stroke="#E59A24" stroke-width="2" />
    <circle cx="21" cy="30" r="8.5" fill="none" stroke="#ECEEF1" stroke-width="2.4" />
    <circle cx="39" cy="30" r="8.5" fill="none" stroke="#E59A24" stroke-width="2.4" />
    <line x1="29.5" y1="30" x2="30.5" y2="30" stroke="#ECEEF1" stroke-width="2" />
  </g>
  <text x="102" y="56" fill="#ECEEF1" font-family="Inter, Segoe UI, Arial, sans-serif" font-size="32" font-weight="700" letter-spacing="5">RSAAS</text>
  <text x="104" y="79" fill="#9AA2AC" font-family="JetBrains Mono, Consolas, monospace" font-size="10.5" letter-spacing="2.2">RAIL SAFETY ADVISORY · C++17</text>
</svg>

# RSAAS · Railway Safety Audio Alert System

**Deterministic, Non-Vital Driver-Advisory Console for High-Speed Rail Operations**  
*Dual-sensor perception architecture (Optical RGB + LWIR Thermal) backed by a C++17 invariant core, GitHub Actions verification, and a zero-backend browser simulation engine.*

[![Live Deployment](https://img.shields.io/badge/LIVE_CONSOLE-VERCEL-E59A24?style=for-the-badge&logo=vercel&logoColor=0B0C0E)](https://rsaas-railtech.vercel.app)
[![C++17 CI](https://img.shields.io/badge/SAFETY_CORE-C%2B%2B17_CI-131518?style=for-the-badge&logo=cplusplus&logoColor=2EB67D)](https://github.com/jaiprajapati059-sketch/rsaas-railtech/actions)
[![Frontend](https://img.shields.io/badge/UI-REACT_·_TYPESCRIPT_·_MOTION-131518?style=for-the-badge&logo=react&logoColor=E59A24)](./frontend)
[![Scope](https://img.shields.io/badge/COMPLIANCE-NON--VITAL_DRIVER_ADVISORY-1E2229?style=for-the-badge)](#scope--compliance)

</div>



### Dual-Sensor Corridor View (CAM-A Optical + CAM-B LWIR Thermal)
> Paste your drag-and-dropped GitHub image link here:
![RSAAS Dual-Sensor Optical and LWIR Thermal Console](<img width="1422" height="566" alt="00bdd33b-ff73-4fa6-921e-dc196a586822" src="https://github.com/user-attachments/assets/1f88cfb6-aef7-4093-841b-7484e46b5c6f" />

)

### Scenario Players & Demo Engine
> Paste your drag-and-dropped GitHub image link here:
![RSAAS Scenario Players Strip](<img width="1402" height="280" alt="4579b640-f47a-4155-bc8b-58e758e04f3b" src="https://github.com/user-attachments/assets/378ed67e-ea0f-4344-b60b-ab2e55efb749" />
)
---

## Executive Overview

**RSAAS (Railway Safety Audio Alert System)** is a cab-side decision-support and alerting architecture built for **RailTech** around the CRIS Functional Requirements Specification (FRS) for non-vital driver advisories. In real-world rail operations—especially dense fog, oncoming locomotive headlight bloom, and partial corridor occlusion—raw perception models cannot be trusted without deterministic guardrails.

This repository pairs:

1. **A C++17 Deterministic Safety Core (`cpp_core/`)** that enforces temporal voting, asymmetric signal fallback, speed-gated audio suppression, and hardware-style watchdog latching.
2. **An ETCS / Alstom-Inspired Cab Console (`frontend/`)** styled in matte carbon (`#0B0C0E`) and signal amber (`#E59A24`), featuring a scroll-driven `IntroPortal`, dual-camera corridor telemetry (`CAM-A` Optical 1080p + `CAM-B` LWIR Thermal `8-14 um`), fault injection controls, and Web Audio alert synthesis.
3. **Zero-Backend Vercel Continuity (`DEMO ENGINE · SIM`)** so judges and reviewers can experience live telemetry, scenario playback, and safety invariants immediately on the deployed URL without a local C++ bridge.

---

## Scope & Compliance

* **Explicitly Non-Vital Advisory:** RSAAS **does not** replace signaling interlocking, ATP/Kavach braking authority, or Loco Pilot judgment.
* **Operational Alignment:** Respects General & Subsidiary Rules (G&SR) fog speed discipline and keeps human-in-the-loop accountability clear.
* **Fail-Closed / Fail-Safe Separation:** Fault acknowledgment (`P2`) never silently suppresses active hazard advisories (`P1` obstacle or Red-equivalent signal states).

---

## System Architecture

```text
+-------------------------------------------------------------------------+
|                    CAB CONSOLE (React + Vite + Motion)                  |
|  IntroPortal  |  CAM-A Optical  |  CAM-B LWIR Thermal  |  Web Audio UI  |
+-------------------+-----------------------------------+-----------------+
                    |                                   |
        [Local Bridge / Dev]                [Vercel / Zero-Backend]
                    v                                   v
+-------------------------------+     +-----------------------------------+
|      C++17 Safety Core        |     |   Browser Demo Safety Engine      |
|  - 3-of-5 temporal voting     |     |  - Deterministic client loop      |
|  - Red-equivalent fallback    |     |  - Mirrors C++17 safety rules     |
|  - 0 km/h speed-gated audio   |     |  - Instant scenario & fault demo  |
|  - 500 ms watchdog latch      |     |  - Badge: DEMO ENGINE · SIM       |
+-------------------------------+     +-----------------------------------+
                    |
                    v
         GitHub Actions CI
    (ubuntu-latest g++ -std=c++17)

    ## Deterministic Safety Invariants

| Safety Rule | Contract / Threshold | Operational Behavior | Failure / Edge Guarantee |
| :--- | :--- | :--- | :--- |
| **Temporal Obstacle Voting** | `3-of-5` detections inside `+/-2.5 m` corridor | Confirms persistent track hazards with multi-sensor hold | Filters single-frame detection flicker |
| **Signal Red Fallback** | Asymmetric confidence + FogPASS ROI | Unconfirmed aspects map to `Signal not seen` (Red-equivalent) | Prevents optimistic false-clear cues in fog |
| **Speed-Gated Audio** | Dwell `< 1 km/h` for `3 s` | Suppresses repetitive obstacle audio while stopped | Logging stays active; alerts resume on restart |
| **AI Watchdog Heartbeat** | `500 ms` timeout window | Latches independent `P2 Fault` state | Flags stalled perception pipelines deterministically |
| **Non-Muting Fault Ack** | Loco Pilot Acknowledge on `P2` | Clears/silences `P2` fault indication only | **Never** mutes active `P1` obstacle or Red alerts |

---

## Audition Taxonomy & Alert Priority

The browser Web Audio engine mirrors the priority hierarchy of the advisory specification:

| Priority | Code | Trigger Context | Operator Intent |
| :---: | :--- | :--- | :--- |
| **P1** | `OBSTACLE` | Confirmed corridor intrusion (`3/5` vote / thermal hold) | Immediate high-urgency hazard awareness |
| **P1** | `RED` | Unconfirmed or Red-equivalent signal fallback | Strict caution / braking-readiness posture |
| **P2** | `FAULT` | Watchdog timeout (`> 500 ms`) or sensor degradation | Subsystem fault notice (acknowledgeable independently) |
| **P3** | `YELLOW` | Caution aspect / transitional corridor cue | Advance speed/route awareness |
| **P4** | `D-YEL` | Double-yellow / progressive approach cue | Prepared deceleration cue |
| **P5** | `GREEN` | Confirmed clear aspect & nominal telemetry | Baseline nominal confirmation |

---

## Interactive Hackathon Scenarios

| ID | Scenario | Profile | Primary Invariant Demonstrated |
| :---: | :--- | :--- | :--- |
| **SCN 01** | **Clear Cruise** | `160 km/h` | FogPASS cue -> human at `1000 m` -> `3/5` vote -> `P1` alert |
| **SCN 02** | **Dense Fog** | `75 km/h` | Optical degradation, thermal hold, `"Signal not seen"` fallback |
| **SCN 03** | **Headlight Bloom + 25% Occlusion** | `110 km/h` | Glare spikes + occlusion -> thermal corridor continuity |
| **SCN 04** | **0 km/h Stop & Restart** | `0 km/h Gate` | `3 s` dwell mutes obstacle audio -> instant alert on departure |
| **SCN 05** | **Watchdog Trip + Fault Ack** | `FAULT > 500 ms` | Heartbeat freeze -> `P2` latch -> Ack leaves `P1` unmuted |

---

## Fault Injection Matrix

Use the right-hand Fault Injection rail inside the console to stress-test state transitions live:

* **Block Optical Lens / Block Thermal Lens** — Simulates single-modality blindness and cross-sensor hold behavior.
* **Drop GNSS / FogPASS** — Tests signal-aspect degradation and fallback handling.
* **Inject Headlight Glare** — Models oncoming beam bloom across `CAM-A`.
* **Freeze AI Heartbeat (`> 500 ms`)** — Trips the watchdog and latches a `P2` fault.
* **Force `0 km/h`** — Exercises stationary audio gating without erasing active corridor state.
* **Maintenance Test Mode / Cab Active (`25.5M`)** — Verifies operator mode separation.

---

## Repository Structure

```text
rsaas-railtech/
├── .github/
│   └── workflows/
│       └── cpp-tests.yml          # Automated C++17 invariant verification on ubuntu-latest
├── cpp_core/                      # Deterministic C++17 safety core & invariant tests
├── frontend/                      # React + Vite + TypeScript + Framer Motion cab console
│   ├── src/
│   │   ├── App.tsx                # Console orchestration, live/demo mode & scenario state
│   │   ├── demoSafetyEngine.ts    # Client-side simulation fallback for Vercel
│   │   └── index.css              # Carbon/amber industrial design tokens
│   └── vercel.json                # SPA rewrite configuration
└── README.md

## Author

**Jai Ketan Prajapati** — B.Tech Computer Engineering (SVKM's Shri Bhagubhai Mafatlal Polytechnic and College of Engineering, Class of 2028)  
[GitHub](https://github.com/jaiprajapati059-sketch) · [LinkedIn](https://www.linkedin.com/in/jai-prajapati-1a061132a) · [Portfolio](https://jaiportfolio-one.vercel.app/)
