import type {
  AlertItem,
  GnssState,
  HealthState,
  OpticalState,
  PrimaryAudio,
  SafetyOutput,
  SensorFrame,
  SignalOutputState,
  ThermalState,
  TonePattern,
} from "./types";

/**
 * Browser Demo Safety Engine
 * Deterministic TypeScript mirror of `cpp_core/src/safety_wrapper.cpp` used
 * automatically when the local C++17 HTTP bridge is unreachable (e.g. Vercel).
 *
 * When the local bridge IS running (`C++17 LIVE`), `App.tsx` sends every frame
 * straight to `rsaas_cli.exe` instead.
 */

const DANGER_ZONE_HALF_WIDTH_M = 2.5;
const VOTE_WINDOW_SIZE = 5;
const VOTE_THRESHOLD = 3;
const STOP_SPEED_THRESHOLD_KMPH = 1.0;
const STOP_DWELL_MS = 3000;
const WATCHDOG_TIMEOUT_MS = 500;
const MAX_LATENCY_BUDGET_MS = 500.0;
const FOG_DEGRADE_THRESHOLD = 0.55;
const GLARE_DEGRADE_THRESHOLD = 0.65;
const MAX_OCCLUSION_HOLD_PCT = 40.0;
const MIN_DETECTION_CONFIDENCE = 0.45;
const HOLD_DETECTION_CONFIDENCE = 0.3;
const MIN_SIGNAL_CONFIDENCE = 0.55;
const ACTIVE_BITRATE_MBPS = 25.5;
const IDLE_BITRATE_MBPS = 0.85;
const RAID1_USABLE_GB = 4800.0;
const RETENTION_DAYS_TARGET = 15.0;

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

export class BrowserDemoSafetyEngine {
  private frameSeq = 0;
  private hasPrevTimestamp = false;
  private prevTimestampMs = 0;

  // 3/5 temporal voting ring buffer
  private voteRing: number[] = [0, 0, 0, 0, 0];
  private voteWriteIdx = 0;
  private obstacleConfirmed = false;
  private lastConfirmedClass = "NONE";
  private lastConfirmedDistanceM = 0;
  private lastConfirmedOffsetM = 0;

  // Speed-gate dwell timer
  private stopDwellMs = 0;
  private stoppedGateActive = false;

  // Watchdog & fault latch
  private faultLatched = false;
  private faultAcknowledged = false;
  private latchedFaultReason = "NONE";
  private prevFaultCondition = false;
  private prevAckInput = false;

  // Transition trackers
  private prevSignalState: SignalOutputState = "NONE";
  private prevHealthState: HealthState = "NOMINAL";
  private prevObstacleConfirmed = false;
  private prevStoppedGate = false;
  private prevMaintenanceMode = false;

  // SSD RAID1 accumulator
  private usedStorageGb = 1284.0;

  public reset(): void {
    this.frameSeq = 0;
    this.hasPrevTimestamp = false;
    this.prevTimestampMs = 0;
    this.voteRing = [0, 0, 0, 0, 0];
    this.voteWriteIdx = 0;
    this.obstacleConfirmed = false;
    this.lastConfirmedClass = "NONE";
    this.lastConfirmedDistanceM = 0;
    this.lastConfirmedOffsetM = 0;
    this.stopDwellMs = 0;
    this.stoppedGateActive = false;
    this.faultLatched = false;
    this.faultAcknowledged = false;
    this.latchedFaultReason = "NONE";
    this.prevFaultCondition = false;
    this.prevAckInput = false;
    this.prevSignalState = "NONE";
    this.prevHealthState = "NOMINAL";
    this.prevObstacleConfirmed = false;
    this.prevStoppedGate = false;
    this.prevMaintenanceMode = false;
    this.usedStorageGb = 1284.0;
  }

  public processFrame(frame: SensorFrame): SafetyOutput {
    const eventLog: string[] = [];
    const frameSeq = ++this.frameSeq;

    let dtMs = 0;
    if (this.hasPrevTimestamp && frame.timestamp_ms >= this.prevTimestampMs) {
      dtMs = frame.timestamp_ms - this.prevTimestampMs;
    }
    const clampedDtMs = Math.min(dtMs, 10000);
    this.hasPrevTimestamp = true;
    this.prevTimestampMs = frame.timestamp_ms;

    const speedKmph = Math.max(0, frame.speed_kmph);
    const fog = clamp(frame.fog_density, 0, 1);
    const bloom = clamp(frame.headlight_bloom, 0, 1);
    const occlusion = clamp(frame.obstacle_occlusion_pct, 0, 100);
    const optConf = clamp(frame.optical_confidence, 0, 1);
    const thmConf = clamp(frame.thermal_confidence, 0, 1);
    const sigConf = clamp(frame.signal_confidence, 0, 1);

    // 1. Sensor & link health
    let opticalState: OpticalState = "OK";
    if (frame.optical_blocked) {
      opticalState = "BLOCKED";
    } else if (bloom >= GLARE_DEGRADE_THRESHOLD) {
      opticalState = "GLARE_DEGRADED";
    } else if (fog >= FOG_DEGRADE_THRESHOLD) {
      opticalState = "FOG_DEGRADED";
    }
    const thermalState: ThermalState = frame.thermal_blocked ? "BLOCKED" : "OK";
    const gnssState: GnssState = frame.gnss_valid ? "LOCKED" : "LOST";

    const opticalUsable = opticalState === "OK";
    const thermalUsable = thermalState === "OK";
    const opticalDegraded = opticalState !== "OK";
    const dualLensBlocked = frame.optical_blocked && frame.thermal_blocked;

    // 2. AI Heartbeat Watchdog (> 500 ms) & Fault Latch / Pilot Acknowledge
    const hbAge =
      frame.timestamp_ms >= frame.ai_heartbeat_ms
        ? frame.timestamp_ms - frame.ai_heartbeat_ms
        : 0;
    const watchdogTripped = hbAge > WATCHDOG_TIMEOUT_MS;
    const activeFaultCondition = watchdogTripped || dualLensBlocked;

    let activeFaultReason = "NONE";
    if (watchdogTripped && dualLensBlocked) {
      activeFaultReason = "WATCHDOG_TIMEOUT_AND_DUAL_BLOCKAGE";
    } else if (watchdogTripped) {
      activeFaultReason = "AI_WATCHDOG_TIMEOUT";
    } else if (dualLensBlocked) {
      activeFaultReason = "DUAL_LENS_BLOCKAGE";
    }

    if (activeFaultCondition) {
      if (!this.prevFaultCondition) {
        this.faultAcknowledged = false;
        eventLog.push(`FAULT LATCHED: ${activeFaultReason}`);
      }
      this.faultLatched = true;
      this.latchedFaultReason = activeFaultReason;
    }

    const ackRising = frame.ack_fault && !this.prevAckInput;
    if (ackRising && this.faultLatched) {
      this.faultAcknowledged = true;
      eventLog.push("P2 Fault acknowledged by Loco Pilot (P1 alerts remain unmuted)");
    }
    this.prevAckInput = frame.ack_fault;

    if (!activeFaultCondition && this.faultLatched && this.faultAcknowledged) {
      eventLog.push("FAULT CLEARED after recovery + pilot acknowledgement");
      this.faultLatched = false;
      this.faultAcknowledged = false;
      this.latchedFaultReason = "NONE";
    }
    this.prevFaultCondition = activeFaultCondition;

    const healthState: HealthState = this.faultLatched
      ? "FAULT"
      : opticalDegraded || !thermalUsable || !frame.gnss_valid
      ? "DEGRADED"
      : "NOMINAL";

    if (healthState !== this.prevHealthState) {
      eventLog.push(`HEALTH -> ${healthState}`);
      this.prevHealthState = healthState;
    }

    if (frame.maintenance_test_mode !== this.prevMaintenanceMode) {
      eventLog.push(
        frame.maintenance_test_mode
          ? "Maintenance Test Mode ENABLED (P1 safety remains active)"
          : "Maintenance Test Mode DISABLED"
      );
      this.prevMaintenanceMode = frame.maintenance_test_mode;
    }

    // 3. Speed-gate / STOPPED dwell timer (< 1 km/h for 3 s)
    if (speedKmph < STOP_SPEED_THRESHOLD_KMPH) {
      this.stopDwellMs += clampedDtMs;
      if (this.stopDwellMs >= STOP_DWELL_MS) {
        this.stoppedGateActive = true;
      }
    } else {
      this.stopDwellMs = 0;
      this.stoppedGateActive = false;
    }

    if (this.stoppedGateActive !== this.prevStoppedGate) {
      eventLog.push(
        this.stoppedGateActive
          ? "STOPPED speed-gate ENGAGED (3 s < 1 km/h): obstacle audio suppressed, SSD logging active"
          : "Speed-gate RELEASED (>= 1 km/h): obstacle audio armed immediately"
      );
      this.prevStoppedGate = this.stoppedGateActive;
    }

    // 4. Obstacle corridor check (±2.5 m) & 3/5 temporal voting
    const inDangerZone = Math.abs(frame.obstacle_lateral_offset_m) <= DANGER_ZONE_HALF_WIDTH_M;
    const hasCandidate = frame.obstacle_distance_m > 0 && inDangerZone;

    const optHitStrong =
      opticalUsable && frame.optical_obstacle_detected && optConf >= MIN_DETECTION_CONFIDENCE;
    const thmHitStrong =
      thermalUsable && frame.thermal_obstacle_detected && thmConf >= MIN_DETECTION_CONFIDENCE;

    const occlusionWithinHold = occlusion <= MAX_OCCLUSION_HOLD_PCT;
    const optHitHold =
      opticalState !== "BLOCKED" &&
      frame.optical_obstacle_detected &&
      optConf >= HOLD_DETECTION_CONFIDENCE;
    const thmHitHold =
      thermalUsable && frame.thermal_obstacle_detected && thmConf >= HOLD_DETECTION_CONFIDENCE;

    let frameVote = 0;
    let holdReason = "NONE";

    if (hasCandidate && !dualLensBlocked) {
      if (optHitStrong && thmHitStrong) {
        frameVote = 1;
        holdReason = "MULTI_SENSOR";
      } else if (thmHitStrong) {
        frameVote = 1;
        holdReason = opticalDegraded ? "THERMAL_HOLD" : "THERMAL_ONLY";
      } else if (optHitStrong) {
        frameVote = 1;
        holdReason = "OPTICAL_ONLY";
      } else if (
        this.obstacleConfirmed &&
        frame.corridor_continuity &&
        occlusionWithinHold &&
        (thmHitHold || optHitHold)
      ) {
        frameVote = 1;
        holdReason = "OCCLUSION_CONTINUITY";
      }
    } else if (
      this.obstacleConfirmed &&
      frame.corridor_continuity &&
      occlusionWithinHold &&
      inDangerZone &&
      !dualLensBlocked &&
      (thmHitHold || optHitHold)
    ) {
      frameVote = 1;
      holdReason = "OCCLUSION_CONTINUITY";
    }

    this.voteRing[this.voteWriteIdx] = frameVote;
    this.voteWriteIdx = (this.voteWriteIdx + 1) % VOTE_WINDOW_SIZE;

    const voteHistory: number[] = [];
    let voteSum = 0;
    for (let i = 0; i < VOTE_WINDOW_SIZE; i++) {
      const idx = (this.voteWriteIdx + i) % VOTE_WINDOW_SIZE;
      const v = this.voteRing[idx];
      voteHistory.push(v);
      voteSum += v;
    }

    this.obstacleConfirmed = voteSum >= VOTE_THRESHOLD;

    if (frameVote === 1) {
      this.lastConfirmedClass =
        !frame.obstacle_class || frame.obstacle_class === "NONE"
          ? "OBSTACLE"
          : frame.obstacle_class;
      this.lastConfirmedDistanceM = frame.obstacle_distance_m;
      this.lastConfirmedOffsetM = frame.obstacle_lateral_offset_m;
    }

    const outObstacleClass = this.obstacleConfirmed
      ? frame.obstacle_class && frame.obstacle_class !== "NONE"
        ? frame.obstacle_class
        : this.lastConfirmedClass
      : frame.obstacle_class;

    const outObstacleDist = this.obstacleConfirmed
      ? frame.obstacle_distance_m > 0
        ? frame.obstacle_distance_m
        : this.lastConfirmedDistanceM
      : frame.obstacle_distance_m;

    const outObstacleOffset = this.obstacleConfirmed
      ? inDangerZone
        ? frame.obstacle_lateral_offset_m
        : this.lastConfirmedOffsetM
      : frame.obstacle_lateral_offset_m;

    const outHoldReason = this.obstacleConfirmed
      ? this.stoppedGateActive
        ? "STOPPED_GATE_LOGGED"
        : holdReason === "NONE"
        ? "CORRIDOR_PERSIST"
        : holdReason
      : holdReason;

    if (this.obstacleConfirmed && !this.prevObstacleConfirmed) {
      eventLog.push(
        `P1 OBSTACLE CONFIRMED (${voteSum}/5 votes): ${outObstacleClass} at ${Math.round(
          outObstacleDist
        )} m (offset ${outObstacleOffset.toFixed(1)} m)`
      );
    } else if (!this.obstacleConfirmed && this.prevObstacleConfirmed) {
      eventLog.push("Obstacle cleared from 3/5 voting window");
    }
    this.prevObstacleConfirmed = this.obstacleConfirmed;

    // 5. Signal Aspect & FogPASS Red-equivalent fallback
    let sigOut: SignalOutputState = "NONE";
    let sigLabel = "NO CUE";
    let effectiveSigConf = sigConf;
    const fogpassActive = frame.gnss_valid && frame.fogpass_cue_active;

    if (frame.detected_signal === "RED" && sigConf >= 0.45 && !frame.optical_blocked) {
      sigOut = "RED";
      sigLabel = "RED SIGNAL";
    } else if (
      fogpassActive &&
      (frame.detected_signal === "UNCONFIRMED" ||
        (frame.detected_signal === "NONE" && frame.fogpass_distance_m <= 650) ||
        ((opticalDegraded || sigConf < MIN_SIGNAL_CONFIDENCE) &&
          frame.detected_signal !== "GREEN"))
    ) {
      sigOut = "SIGNAL_NOT_SEEN";
      sigLabel = "Signal not seen";
      effectiveSigConf = opticalDegraded ? Math.min(sigConf, 0.35) : sigConf;
    } else if (
      frame.detected_signal === "YELLOW" &&
      !frame.optical_blocked &&
      sigConf >= MIN_SIGNAL_CONFIDENCE
    ) {
      sigOut = "YELLOW";
      sigLabel = "YELLOW (CAUTION)";
    } else if (
      frame.detected_signal === "DOUBLE_YELLOW" &&
      !frame.optical_blocked &&
      sigConf >= MIN_SIGNAL_CONFIDENCE
    ) {
      sigOut = "DOUBLE_YELLOW";
      sigLabel = "DOUBLE YELLOW";
    } else if (
      frame.detected_signal === "GREEN" &&
      !frame.optical_blocked &&
      sigConf >= MIN_SIGNAL_CONFIDENCE
    ) {
      sigOut = "GREEN";
      sigLabel = "GREEN (CLEAR)";
    } else if (fogpassActive && frame.fogpass_distance_m <= 650) {
      sigOut = "SIGNAL_NOT_SEEN";
      sigLabel = "Signal not seen";
    }

    const greenEdge = sigOut === "GREEN" && this.prevSignalState !== "GREEN";

    if (sigOut !== this.prevSignalState) {
      if (sigOut === "SIGNAL_NOT_SEEN") {
        eventLog.push(
          'P1 FALLBACK: FogPASS signal unconfirmed -> "Signal not seen" (Red-equivalent)'
        );
      } else if (sigOut !== "NONE") {
        eventLog.push(`SIGNAL -> ${sigLabel}`);
      }
      this.prevSignalState = sigOut;
    }

    // 6. Alert Priority Queue (Invariant: ACK never mutes P1!)
    const activeAlerts: AlertItem[] = [];

    if (this.obstacleConfirmed) {
      let msg = `${outObstacleClass} at ${Math.round(outObstacleDist)} m inside ±2.5 m corridor`;
      if (this.stoppedGateActive) msg += " [AUDIO SUPPRESSED - STOPPED]";
      else if (outHoldReason === "THERMAL_HOLD") msg += " [THERMAL HOLD]";
      else if (outHoldReason === "OCCLUSION_CONTINUITY") msg += " [CORRIDOR CONTINUITY]";

      activeAlerts.push({
        id: "p1_obstacle",
        priority_tag: "P1",
        priority_rank: 1,
        code: "OBSTACLE_IN_CORRIDOR",
        label: "P1 OBSTACLE",
        message: msg,
        tone_pattern: "P1_OBSTACLE_ALT_1800_2400_4HZ" as TonePattern,
        audio_active: !this.stoppedGateActive,
        trigger_once: false,
        suppressed: this.stoppedGateActive,
        acknowledged: false,
        latched: false,
        source: outHoldReason,
        distance_m: outObstacleDist,
      });
    }

    if (sigOut === "RED" || sigOut === "SIGNAL_NOT_SEEN") {
      activeAlerts.push({
        id: "p1_red_signal",
        priority_tag: "P1",
        priority_rank: 2,
        code: sigOut === "SIGNAL_NOT_SEEN" ? "SIGNAL_NOT_SEEN" : "RED_SIGNAL",
        label: sigOut === "SIGNAL_NOT_SEEN" ? "P1 SIGNAL NOT SEEN" : "P1 RED SIGNAL",
        message:
          sigOut === "SIGNAL_NOT_SEEN"
            ? "Signal not seen — Red-equivalent advisory (FogPASS fallback)"
            : "Red signal detected ahead — Prepare to stop",
        tone_pattern: "P1_RED_ALT_800_1000_2HZ",
        audio_active: true,
        trigger_once: false,
        suppressed: false,
        acknowledged: false,
        latched: false,
        source: sigOut === "SIGNAL_NOT_SEEN" ? "FOGPASS_FALLBACK" : "SIGNAL_DETECTOR",
        distance_m: frame.fogpass_cue_active ? frame.fogpass_distance_m : -1,
      });
    }

    if (this.faultLatched) {
      activeAlerts.push({
        id: "p2_system_fault",
        priority_tag: "P2",
        priority_rank: 3,
        code: "SYSTEM_FAULT",
        label: this.faultAcknowledged ? "P2 FAULT (ACKED)" : "P2 SYSTEM FAULT",
        message: `Fault: ${this.latchedFaultReason}${
          this.faultAcknowledged
            ? " — Acknowledged by Loco Pilot"
            : " — Pilot Acknowledge Required"
        }`,
        tone_pattern: "P2_FAULT_500_TRIPLE_3S",
        audio_active: !this.faultAcknowledged,
        trigger_once: false,
        suppressed: false,
        acknowledged: this.faultAcknowledged,
        latched: true,
        source: watchdogTripped ? "WATCHDOG" : "HEALTH_MONITOR",
        distance_m: -1,
      });
    }

    if (sigOut === "YELLOW") {
      activeAlerts.push({
        id: "p3_yellow",
        priority_tag: "P3",
        priority_rank: 4,
        code: "YELLOW_SIGNAL",
        label: "P3 YELLOW",
        message: "Caution: Next signal at danger",
        tone_pattern: "P3_YELLOW_1000_1HZ",
        audio_active: true,
        trigger_once: false,
        suppressed: false,
        acknowledged: false,
        latched: false,
        source: "SIGNAL_DETECTOR",
        distance_m: frame.fogpass_cue_active ? frame.fogpass_distance_m : -1,
      });
    } else if (sigOut === "DOUBLE_YELLOW") {
      activeAlerts.push({
        id: "p4_double_yellow",
        priority_tag: "P4",
        priority_rank: 5,
        code: "DOUBLE_YELLOW_SIGNAL",
        label: "P4 DOUBLE YELLOW",
        message: "Attention: Proceed prepared to pass next signal at restricted speed",
        tone_pattern: "P4_DOUBLE_YELLOW_1000_DBL_2S",
        audio_active: true,
        trigger_once: false,
        suppressed: false,
        acknowledged: false,
        latched: false,
        source: "SIGNAL_DETECTOR",
        distance_m: frame.fogpass_cue_active ? frame.fogpass_distance_m : -1,
      });
    } else if (sigOut === "GREEN") {
      activeAlerts.push({
        id: "p5_green",
        priority_tag: "P5",
        priority_rank: 6,
        code: "GREEN_SIGNAL",
        label: "P5 GREEN",
        message: "Clear aspect confirmed",
        tone_pattern: "P5_GREEN_600_ONCE",
        audio_active: greenEdge,
        trigger_once: greenEdge,
        suppressed: false,
        acknowledged: false,
        latched: false,
        source: "SIGNAL_DETECTOR",
        distance_m: frame.fogpass_cue_active ? frame.fogpass_distance_m : -1,
      });
    }

    activeAlerts.sort((a, b) => a.priority_rank - b.priority_rank);

    let primaryAudio: PrimaryAudio = {
      code: "SILENT",
      priority_tag: "NONE",
      label: "Silent",
      tone_pattern: "NONE",
      trigger_once: false,
      message: "All clear",
    };

    for (const a of activeAlerts) {
      if (a.audio_active) {
        primaryAudio = {
          code: a.code,
          priority_tag: a.priority_tag,
          label: a.label,
          tone_pattern: a.tone_pattern,
          trigger_once: a.trigger_once,
          message: a.message,
        };
        break;
      }
    }

    // 7. Latency & 15-day SSD RAID1 storage readout
    const e2eLatencyMs = Math.max(0, frame.processing_latency_ms) + 2.4;
    const bitrateMbps = frame.active_end ? ACTIVE_BITRATE_MBPS : IDLE_BITRATE_MBPS;
    const gbPerSec = bitrateMbps / 8.0 / 1000.0;
    this.usedStorageGb += gbPerSec * (clampedDtMs / 1000.0);
    if (this.usedStorageGb > RAID1_USABLE_GB) {
      this.usedStorageGb = RAID1_USABLE_GB * 0.2;
    }
    const remainingGb = Math.max(0, RAID1_USABLE_GB - this.usedStorageGb);
    const gbPerDay = gbPerSec * 86400.0;
    const estDays = Math.min(gbPerDay > 0 ? remainingGb / gbPerDay : 999, 180);

    return {
      timestamp_ms: frame.timestamp_ms,
      frame_seq: frameSeq,
      health_state: healthState,
      optical_state: opticalState,
      thermal_state: thermalState,
      gnss_state: gnssState,
      speed_kmph: speedKmph,
      stopped_gate_active: this.stoppedGateActive,
      stop_dwell_ms: this.stopDwellMs,
      corridor_half_width_m: DANGER_ZONE_HALF_WIDTH_M,
      in_danger_zone: inDangerZone,
      obstacle_distance_m: outObstacleDist,
      obstacle_lateral_offset_m: outObstacleOffset,
      obstacle_class: outObstacleClass,
      obstacle_occlusion_pct: occlusion,
      corridor_continuity: frame.corridor_continuity,
      track_curvature: frame.track_curvature,
      obstacle_vote_count: voteSum,
      obstacle_vote_window: VOTE_WINDOW_SIZE,
      obstacle_vote_threshold: VOTE_THRESHOLD,
      obstacle_confirmed: this.obstacleConfirmed,
      obstacle_hold_reason: outHoldReason,
      vote_history: voteHistory,
      signal_state: sigOut,
      signal_label: sigLabel,
      signal_confidence: effectiveSigConf,
      fogpass_cue_active: frame.fogpass_cue_active,
      fogpass_distance_m: Math.max(0, frame.fogpass_distance_m),
      watchdog_tripped: watchdogTripped,
      heartbeat_age_ms: hbAge,
      fault_latched: this.faultLatched,
      fault_acknowledged: this.faultAcknowledged,
      fault_reason: this.faultLatched ? this.latchedFaultReason : "NONE",
      maintenance_test_mode: frame.maintenance_test_mode,
      fog_density: fog,
      headlight_bloom: bloom,
      optical_blocked: frame.optical_blocked,
      thermal_blocked: frame.thermal_blocked,
      e2e_latency_ms: e2eLatencyMs,
      latency_within_budget: e2eLatencyMs < MAX_LATENCY_BUDGET_MS,
      storage: {
        active_end: frame.active_end,
        mode_label: frame.active_end ? "ACTIVE_25.5_MBPS" : "IDLE_1_FPS",
        bitrate_mbps: bitrateMbps,
        fps: frame.active_end ? 25.0 : 1.0,
        raid1_usable_gb: RAID1_USABLE_GB,
        used_gb: this.usedStorageGb,
        retention_days_target: RETENTION_DAYS_TARGET,
        estimated_days_remaining: estDays,
        logging_active: true,
      },
      primary_audio: primaryAudio,
      active_alerts: activeAlerts,
      event_log: eventLog,
      invariant_flags: {
        ack_cannot_mute_p1: true,
        danger_zone_m: DANGER_ZONE_HALF_WIDTH_M,
        logging_always_active_when_stopped: true,
        red_fallback_on_unconfirmed: true,
        watchdog_limit_ms: WATCHDOG_TIMEOUT_MS,
      },
    };
  }
}
