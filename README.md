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

---

## Executive Overview

**RSAAS (Railway Safety Audio Alert System)** is a cab-side decision-support and alerting architecture built for **RailTech** around the CRIS Functional Requirements Specification (FRS) for non-vital driver advisories. In real-world rail operations—especially dense fog, oncoming locomotive headlight bloom, and partial corridor occlusion—raw perception models cannot be trusted without deterministic guardrails.

This repository pairs:
1. **A C++17 Deterministic Safety Core (`cpp_core/`)** that enforces temporal voting, asymmetric signal fallback, speed-gated audio suppression, and hardware-style watchdog latching.
2. **An ETCS / Alstom-Inspired Cab Console (`frontend/`)** styled in matte carbon (`#0B0C0E`) and signal amber (`#E59A24`), featuring a scroll-driven `IntroPortal`, dual-camera corridor telemetry (`CAM-A` Optical 1080p + `CAM-B` LWIR Thermal `8–14 µm`), fault injection controls, and Web Audio alert synthesis.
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
