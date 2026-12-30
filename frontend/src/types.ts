export type HealthState = "NOMINAL" | "DEGRADED" | "FAULT";
export type OpticalState = "OK" | "FOG_DEGRADED" | "GLARE_DEGRADED" | "BLOCKED";
export type ThermalState = "OK" | "BLOCKED";
export type GnssState = "LOCKED" | "LOST";
export type SignalAspect = "NONE" | "GREEN" | "DOUBLE_YELLOW" | "YELLOW" | "RED" | "UNCONFIRMED";
export type SignalOutputState =
  | "NONE"
  | "GREEN"
  | "DOUBLE_YELLOW"
  | "YELLOW"
  | "RED"
  | "SIGNAL_NOT_SEEN";

export type TonePattern =
  | "NONE"
  | "P1_OBSTACLE_ALT_1800_2400_4HZ"
  | "P1_RED_ALT_800_1000_2HZ"
  | "P2_FAULT_500_TRIPLE_3S"
  | "P3_YELLOW_1000_1HZ"
  | "P4_DOUBLE_YELLOW_1000_DBL_2S"
  | "P5_GREEN_600_ONCE";

export interface SensorFrame {
  timestamp_ms: number;
  speed_kmph: number;
  ai_heartbeat_ms: number;
  gnss_valid: boolean;
  fogpass_cue_active: boolean;
  fogpass_distance_m: number;
  detected_signal: SignalAspect;
  signal_confidence: number;
  optical_obstacle_detected: boolean;
  thermal_obstacle_detected: boolean;
  obstacle_distance_m: number;
  obstacle_lateral_offset_m: number;
  optical_confidence: number;
  thermal_confidence: number;
  obstacle_occlusion_pct: number;
  corridor_continuity: boolean;
  obstacle_class: string;
  fog_density: number;
  headlight_bloom: number;
  optical_blocked: boolean;
  thermal_blocked: boolean;
  processing_latency_ms: number;
  track_curvature: number;
  ack_fault: boolean;
  maintenance_test_mode: boolean;
  active_end: boolean;
}

export interface AlertItem {
  id: string;
  priority_tag: string;
  priority_rank: number;
  code: string;
  label: string;
  message: string;
  tone_pattern: TonePattern;
  audio_active: boolean;
  trigger_once: boolean;
  suppressed: boolean;
  acknowledged: boolean;
  latched: boolean;
  source: string;
  distance_m: number;
}

export interface PrimaryAudio {
  code: string;
  priority_tag: string;
  label: string;
  tone_pattern: TonePattern;
  trigger_once: boolean;
  message: string;
}

export interface StorageTelemetry {
  active_end: boolean;
  mode_label: string;
  bitrate_mbps: number;
  fps: number;
  raid1_usable_gb: number;
  used_gb: number;
  retention_days_target: number;
  estimated_days_remaining: number;
  logging_active: boolean;
}

export interface SafetyOutput {
  timestamp_ms: number;
  frame_seq: number;
  health_state: HealthState;
  optical_state: OpticalState;
  thermal_state: ThermalState;
  gnss_state: GnssState;
  speed_kmph: number;
  stopped_gate_active: boolean;
  stop_dwell_ms: number;
  corridor_half_width_m: number;
  in_danger_zone: boolean;
  obstacle_distance_m: number;
  obstacle_lateral_offset_m: number;
  obstacle_class: string;
  obstacle_occlusion_pct: number;
  corridor_continuity: boolean;
  track_curvature: number;
  obstacle_vote_count: number;
  obstacle_vote_window: number;
  obstacle_vote_threshold: number;
  obstacle_confirmed: boolean;
  obstacle_hold_reason: string;
  vote_history: number[];
  signal_state: SignalOutputState;
  signal_label: string;
  signal_confidence: number;
  fogpass_cue_active: boolean;
  fogpass_distance_m: number;
  watchdog_tripped: boolean;
  heartbeat_age_ms: number;
  fault_latched: boolean;
  fault_acknowledged: boolean;
  fault_reason: string;
  maintenance_test_mode: boolean;
  fog_density: number;
  headlight_bloom: number;
  optical_blocked: boolean;
  thermal_blocked: boolean;
  e2e_latency_ms: number;
  latency_within_budget: boolean;
  storage: StorageTelemetry;
  primary_audio: PrimaryAudio;
  active_alerts: AlertItem[];
  event_log: string[];
  invariant_flags: {
    ack_cannot_mute_p1: boolean;
    danger_zone_m: number;
    logging_always_active_when_stopped: boolean;
    red_fallback_on_unconfirmed: boolean;
    watchdog_limit_ms: number;
  };
}

export interface FaultInjections {
  blockOpticalLens: boolean;
  blockThermalLens: boolean;
  dropGnssFogpass: boolean;
  injectHeadlightGlare: boolean;
  freezeAiHeartbeat: boolean;
  forceZeroSpeed: boolean;
  maintenanceTestMode: boolean;
  activeEnd: boolean;
}

export interface BridgeHealth {
  ok: boolean;
  engine?: string;
  connected: boolean;
  pid?: number | null;
  binaryPath?: string | null;
  testBinaryPath?: string | null;
  totalFramesProcessed?: number;
  error?: string;
}

export interface TestRunResult {
  ok: boolean;
  exitCode?: number;
  binaryPath?: string;
  stdout?: string;
  stderr?: string;
  error?: string;
}

export interface LogEntry {
  id: number;
  seq: number;
  timeLabel: string;
  text: string;
  severity: "info" | "warn" | "critical" | "ok";
}
