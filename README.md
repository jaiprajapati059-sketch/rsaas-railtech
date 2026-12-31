<div align="center">

# 🚆 RSAAS

### Railway Safety Audio Alert System

**A deterministic, non-vital driver-advisory console for high-speed rail**

*Eyes on the track when fog takes yours away.*

![C++17](https://img.shields.io/badge/C%2B%2B-17-00599C?style=for-the-badge&logo=cplusplus&logoColor=white)
![CI](https://img.shields.io/badge/CI-GitHub_Actions-2088FF?style=for-the-badge&logo=githubactions&logoColor=white)
![Sensors](https://img.shields.io/badge/Sensors-RGB_%2B_LWIR_Thermal-FF6F00?style=for-the-badge)
![Advisory](https://img.shields.io/badge/Safety-Non--Vital_Advisory-C62828?style=for-the-badge)

[**🖥️ Live Demo**](https://rsaas-railtech.vercel.app) · [**🏗️ Architecture**](#️-architecture) · [**⚠️ Safety Scope**](#️-safety-scope)

</div>

---

## 🌫️ The Problem

In dense fog, a Loco Pilot may see signals and track obstacles far too late. RSAAS is a cab-side decision-support concept that adds a second set of eyes and speaks up through audio alerts.

Built for the **RailTech** challenge around the CRIS Functional Requirements Specification (FRS) for non-vital driver advisories.

## ✨ Highlights

| | Feature | What it means |
|---|---|---|
| 👁️ | **Dual-sensor perception** | Optical RGB paired with LWIR thermal |
| 🔒 | **C++17 invariant core** | Deterministic advisory logic |
| 🔊 | **Audio alerts** | The pilot can keep looking ahead |
| ✅ | **Automated verification** | Checks run through GitHub Actions |
| 🌐 | **Browser simulation** | Zero backend, nothing to install |

### Dual-Sensor Corridor View (CAM-A Optical + CAM-B LWIR Thermal)

<img width="1422" height="566" alt="00bdd33b-ff73-4fa6-921e-dc196a586822" src="https://github.com/user-attachments/assets/1f88cfb6-aef7-4093-841b-7484e46b5c6f" />



### Scenario Players & Demo Engine

<img width="1402" height="280" alt="4579b640-f47a-4155-bc8b-58e758e04f3b" src="https://github.com/user-attachments/assets/866cf904-4781-40d4-920b-4944aadc561c" />


## 🏗️ Architecture

```mermaid
flowchart LR
    A[📷 Optical RGB] --> C[🧠 Perception]
    B[🌡️ LWIR Thermal] --> C
    C --> D[🔒 C++17 Invariant Core]
    D --> E[🔊 Audio Alert]
    D --> F[🖥️ Driver Console]
    E --> G((👨‍✈️ Loco Pilot))
    F --> G
```

## 🎯 Design Targets

| Parameter | Target |
|---|---|
| Visibility | Clear weather to extreme fog |
| Speed | Up to 160 km/h |
| Detects | Track obstacles and signal aspects |
| Output | Audio advisory to the Loco Pilot |

> These are design goals, not field-validated performance figures.

## 🚀 Quick Start

**Try it in the browser:** open the [live demo](https://rsaas-railtech.vercel.app).

**Get the source:**

```bash
git clone https://github.com/jaiprajapati059-sketch/rsaas-railtech.git
cd rsaas-railtech
```

## ⚠️ Safety Scope

> [!IMPORTANT]
> RSAAS is **advisory only**. It does **not** replace signalling interlocking, ATP/Kavach braking authority, or the Loco Pilot's judgment.

## 🗺️ Roadmap

- [ ] Evaluate detection on real fog and night footage
- [ ] Measure end-to-end alert latency
- [ ] Test on embedded edge hardware
- [ ] Run supervised field trials

## 👨‍💻 Author

**Jai Ketan Prajapati**
B.Tech Computer Engineering, Mumbai

[![GitHub](https://img.shields.io/badge/GitHub-181717?style=flat-square&logo=github)](https://github.com/jaiprajapati059-sketch)
[![LinkedIn](https://img.shields.io/badge/LinkedIn-0A66C2?style=flat-square&logo=linkedin)](https://www.linkedin.com/in/jai-prajapati-1a061132a/)

---

<div align="center">

⭐ **If this project interests you, give it a star!** ⭐

</div>
