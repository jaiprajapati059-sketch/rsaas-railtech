import { SensorFrame } from "./types";

export interface ScenarioDefinition {
  id: string;
  index: number;
  title: string;
  shortTitle: string;
  speedBadge: string;
  description: string;
  durationSec: number;
  tickMs: number;
  buildFrame: (tick: number, timestampMs: number, prevHeartbeatMs: number) => {
    frame: SensorFrame;
    phaseLabel: string;
    heartbeatAlive: boolean;
  };
}

function baseFrame(ts: number): SensorFrame {
  return {
    timestamp_ms: ts,
    speed_kmph: 160,
    ai_heartbeat_ms: ts,
    gnss_valid: true,
    fogpass_cue_active: false,
    fogpass_distance_m: 1800,
    detected_signal: "NONE",
    signal_confidence: 0,
    optical_obstacle_detected: false,
    thermal_obstacle_detected: false,
    obstacle_distance_m: 0,
    obstacle_lateral_offset_m: 0,
    optical_confidence: 0,
    thermal_confidence: 0,
    obstacle_occlusion_pct: 0,
    corridor_continuity: true,
    obstacle_class: "NONE",
    fog_density: 0.05,
    headlight_bloom: 0.0,
    optical_blocked: false,
    thermal_blocked: false,
    processing_latency_ms: 68,
    track_curvature: 0.0,
    ack_fault: false,
    maintenance_test_mode: false,
    active_end: true,
  };
}

export const SCENARIOS: ScenarioDefinition[] = [
  {
    id: "clear-160",
    index: 1,
    title: "Clear 160 km/h",
    shortTitle: "Clear 160",
    speedBadge: "160 km/h",
    description: "FogPASS cue → human detected at 1000 m → 3/5 voting → P1 audio alert",
    durationSec: 12,
    tickMs: 250,
    buildFrame: (tick, ts) => {
      const t = tick * 0.25;
      const f = baseFrame(ts);
      f.speed_kmph = 160;
      f.track_curvature = Math.sin(t * 0.35) * 0.14;
      f.processing_latency_ms = 58 + (tick % 4) * 3;
      f.fogpass_cue_active = true;
      f.fogpass_distance_m = Math.max(180, 1450 - t * 44.4);
      f.detected_signal = t < 2.0 ? "GREEN" : t < 3.5 ? "DOUBLE_YELLOW" : "GREEN";
      f.signal_confidence = 0.94;

      let phaseLabel = "Clear cruise at 160 km/h — FogPASS signal cue active";
      if (t >= 1.5 && t < 3.0) {
        // Object at 1000 m approaching; outside 2.5m first or early detection
        f.optical_obstacle_detected = true;
        f.thermal_obstacle_detected = true;
        f.obstacle_class = "HUMAN";
        f.obstacle_distance_m = Math.max(760, 1020 - (t - 1.5) * 44.4);
        f.obstacle_lateral_offset_m = 0.6;
        f.optical_confidence = 0.91;
        f.thermal_confidence = 0.89;
        phaseLabel = "Human spotted at ~1000 m — building 3/5 temporal vote window";
      } else if (t >= 3.0) {
        f.optical_obstacle_detected = true;
        f.thermal_obstacle_detected = true;
        f.obstacle_class = "HUMAN";
        f.obstacle_distance_m = Math.max(180, 950 - (t - 3.0) * 44.4);
        f.obstacle_lateral_offset_m = 0.5;
        f.optical_confidence = 0.95;
        f.thermal_confidence = 0.94;
        phaseLabel = "3/5 votes confirmed inside ±2.5 m corridor → P1 audio alert active";
      }

      return { frame: f, phaseLabel, heartbeatAlive: true };
    },
  },
  {
    id: "dense-fog",
    index: 2,
    title: "Dense Fog (75 km/h)",
    shortTitle: "Dense Fog",
    speedBadge: "75 km/h",
    description:
      "Optical degraded, thermal holding obstacle alert, unconfirmed signal → \"Signal not seen\" Red-equivalent fallback",
    durationSec: 12,
    tickMs: 250,
    buildFrame: (tick, ts) => {
      const t = tick * 0.25;
      const f = baseFrame(ts);
      f.speed_kmph = 75;
      f.fog_density = Math.min(0.92, 0.35 + t * 0.22);
      f.track_curvature = 0.18;
      f.processing_latency_ms = 94 + (tick % 5) * 4;
      f.fogpass_cue_active = true;
      f.fogpass_distance_m = Math.max(120, 620 - t * 20.8);

      let phaseLabel = "Entering dense fog bank — optical visibility dropping";
      if (t >= 1.0) {
        f.detected_signal = "UNCONFIRMED";
        f.signal_confidence = 0.18;
        f.optical_obstacle_detected = false;
        f.optical_confidence = 0.14;
        f.thermal_obstacle_detected = true;
        f.thermal_confidence = 0.9;
        f.obstacle_class = "HUMAN";
        f.obstacle_distance_m = Math.max(95, 380 - (t - 1.0) * 20.8);
        f.obstacle_lateral_offset_m = -0.9;
        phaseLabel =
          "Optical FOG_DEGRADED — LWIR thermal holding P1 obstacle; FogPASS emits \"Signal not seen\"";
      }

      return { frame: f, phaseLabel, heartbeatAlive: true };
    },
  },
  {
    id: "headlight-bloom",
    index: 3,
    title: "Headlight Bloom + 25% Occlusion",
    shortTitle: "Bloom + Occl.",
    speedBadge: "110 km/h",
    description:
      "Oncoming headlight glare spikes with 25% occlusion — thermal + corridor continuity keeps alert alive",
    durationSec: 12,
    tickMs: 250,
    buildFrame: (tick, ts) => {
      const t = tick * 0.25;
      const f = baseFrame(ts);
      f.speed_kmph = 110;
      f.fog_density = 0.18;
      f.track_curvature = -0.15;
      f.processing_latency_ms = 82 + (tick % 3) * 5;
      f.fogpass_cue_active = true;
      f.fogpass_distance_m = Math.max(300, 1100 - t * 30.5);
      f.detected_signal = "DOUBLE_YELLOW";
      f.signal_confidence = t >= 2.2 && t < 8.0 ? 0.62 : 0.9;

      // Obstacle inside corridor throughout
      f.obstacle_class = "CATTLE";
      f.obstacle_distance_m = Math.max(150, 560 - t * 30.5);
      f.obstacle_lateral_offset_m = 0.35;
      f.corridor_continuity = true;

      let phaseLabel = "Cattle detected ahead inside ±2.5 m corridor (dual sensor lock)";
      if (t < 2.2) {
        f.headlight_bloom = 0.15;
        f.obstacle_occlusion_pct = 0;
        f.optical_obstacle_detected = true;
        f.thermal_obstacle_detected = true;
        f.optical_confidence = 0.9;
        f.thermal_confidence = 0.92;
      } else {
        // Glare spike + 25% occlusion
        f.headlight_bloom = Math.min(0.96, 0.72 + Math.sin(t * 1.4) * 0.18);
        f.obstacle_occlusion_pct = 25;
        f.optical_obstacle_detected = true;
        f.optical_confidence = 0.22;
        f.thermal_obstacle_detected = true;
        f.thermal_confidence = 0.39; // partial occlusion lowers raw score, continuity holds!
        phaseLabel =
          "Oncoming glare spike + 25% occlusion — OCCLUSION_CONTINUITY keeps P1 alert locked";
      }

      return { frame: f, phaseLabel, heartbeatAlive: true };
    },
  },
  {
    id: "stop-restart",
    index: 4,
    title: "0 km/h Stop & Restart",
    shortTitle: "Stop & Restart",
    speedBadge: "0 km/h Gate",
    description:
      "Dwells below 1 km/h for 3 s → obstacle audio suppressed while logging stays active → instant alert on restart",
    durationSec: 12,
    tickMs: 250,
    buildFrame: (tick, ts) => {
      const t = tick * 0.25;
      const f = baseFrame(ts);
      f.processing_latency_ms = 61;
      f.obstacle_class = "HUMAN";
      f.obstacle_distance_m = 140;
      f.obstacle_lateral_offset_m = 0.0;
      f.optical_obstacle_detected = true;
      f.thermal_obstacle_detected = true;
      f.optical_confidence = 0.92;
      f.thermal_confidence = 0.93;
      f.fogpass_cue_active = false;
      f.detected_signal = "NONE";

      let phaseLabel = "";
      if (t < 1.5) {
        f.speed_kmph = Math.max(0, 14 - t * 9.5);
        phaseLabel = "Braking to halt in front of track trespasser — P1 audio sounding";
      } else if (t < 4.75) {
        f.speed_kmph = 0.2;
        phaseLabel = "Dwelling below 1 km/h (< 3.0 s timer) — audio still armed";
      } else if (t < 7.75) {
        f.speed_kmph = 0.0;
        phaseLabel =
          "STOPPED speed-gate engaged (≥3 s): obstacle audio SUPPRESSED, SSD RAID1 logging ACTIVE";
      } else {
        f.speed_kmph = Math.min(28, 3.5 + (t - 7.75) * 6.5);
        f.obstacle_distance_m = Math.max(80, 140 - (t - 7.75) * 8);
        phaseLabel = "Restart ≥ 1 km/h — speed-gate released, P1 audio alert RESUMED INSTANTLY";
      }

      return { frame: f, phaseLabel, heartbeatAlive: true };
    },
  },
  {
    id: "watchdog-ack",
    index: 5,
    title: "Watchdog Trip + Fault Ack",
    shortTitle: "Watchdog + Ack",
    speedBadge: "FAULT >500ms",
    description:
      "AI heartbeat freezes > 500 ms → independent P2 fault latches → Loco Pilot Ack must NOT mute active P1 obstacle/Red",
    durationSec: 16,
    tickMs: 250,
    buildFrame: (tick, ts, prevHb) => {
      const t = tick * 0.25;
      const f = baseFrame(ts);
      f.speed_kmph = 95;
      f.track_curvature = 0.08;
      f.processing_latency_ms = 118;
      f.fogpass_cue_active = true;
      f.fogpass_distance_m = Math.max(200, 680 - t * 22);
      f.detected_signal = "RED";
      f.signal_confidence = 0.96;

      // Active P1 obstacle stays present to prove Pilot Ack NEVER mutes P1!
      f.obstacle_class = "VEHICLE";
      f.obstacle_distance_m = Math.max(190, 480 - t * 18);
      f.obstacle_lateral_offset_m = 0.25;
      f.optical_obstacle_detected = true;
      f.thermal_obstacle_detected = true;
      f.optical_confidence = 0.91;
      f.thermal_confidence = 0.93;

      const freezeHeartbeat = t >= 1.5;
      f.ai_heartbeat_ms = freezeHeartbeat ? prevHb : ts;

      let phaseLabel = "Active P1 Obstacle + P1 Red Signal — AI heartbeat healthy";
      if (freezeHeartbeat) {
        phaseLabel =
          "AI heartbeat FROZEN > 500 ms → P2 Fault latched! Click Loco Pilot Acknowledge — P1 stays unmuted";
      }

      return { frame: f, phaseLabel, heartbeatAlive: !freezeHeartbeat };
    },
  },
];
