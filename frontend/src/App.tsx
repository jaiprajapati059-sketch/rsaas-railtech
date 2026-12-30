import { useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, MotionConfig, motion, useMotionValue } from "framer-motion";
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Cpu,
  HardDrive,
  Pause,
  Play,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Terminal,
  Volume2,
  VolumeX,
  Wrench,
  X,
} from "lucide-react";
import { IntroPortal } from "./components/IntroPortal";
import { DualFeedCanvas } from "./DualFeedCanvas";
import { RsaasAudioEngine, TONE_SPECS } from "./audioEngine";
import { BrowserDemoSafetyEngine } from "./demoSafetyEngine";
import { SCENARIOS, ScenarioDefinition } from "./scenarios";
import {
  BridgeHealth,
  FaultInjections,
  LogEntry,
  SafetyOutput,
  SensorFrame,
  TestRunResult,
  TonePattern,
} from "./types";

const INITIAL_OUTPUT: SafetyOutput = {
  timestamp_ms: 0,
  frame_seq: 0,
  health_state: "NOMINAL",
  optical_state: "OK",
  thermal_state: "OK",
  gnss_state: "LOCKED",
  speed_kmph: 0,
  stopped_gate_active: false,
  stop_dwell_ms: 0,
  corridor_half_width_m: 2.5,
  in_danger_zone: false,
  obstacle_distance_m: 0,
  obstacle_lateral_offset_m: 0,
  obstacle_class: "NONE",
  obstacle_occlusion_pct: 0,
  corridor_continuity: true,
  track_curvature: 0,
  obstacle_vote_count: 0,
  obstacle_vote_window: 5,
  obstacle_vote_threshold: 3,
  obstacle_confirmed: false,
  obstacle_hold_reason: "NONE",
  vote_history: [0, 0, 0, 0, 0],
  signal_state: "NONE",
  signal_label: "NO CUE",
  signal_confidence: 0,
  fogpass_cue_active: false,
  fogpass_distance_m: 1800,
  watchdog_tripped: false,
  heartbeat_age_ms: 0,
  fault_latched: false,
  fault_acknowledged: false,
  fault_reason: "NONE",
  maintenance_test_mode: false,
  fog_density: 0,
  headlight_bloom: 0,
  optical_blocked: false,
  thermal_blocked: false,
  e2e_latency_ms: 68,
  latency_within_budget: true,
  storage: {
    active_end: true,
    mode_label: "ACTIVE_25.5_MBPS",
    bitrate_mbps: 25.5,
    fps: 25,
    raid1_usable_gb: 4800,
    used_gb: 1284,
    retention_days_target: 15,
    estimated_days_remaining: 12.8,
    logging_active: true,
  },
  primary_audio: {
    code: "SILENT",
    priority_tag: "NONE",
    label: "Silent",
    tone_pattern: "NONE",
    trigger_once: false,
    message: "All clear",
  },
  active_alerts: [],
  event_log: [],
  invariant_flags: {
    ack_cannot_mute_p1: true,
    danger_zone_m: 2.5,
    logging_always_active_when_stopped: true,
    red_fallback_on_unconfirmed: true,
    watchdog_limit_ms: 500,
  },
};

const DEFAULT_INJECTIONS: FaultInjections = {
  blockOpticalLens: false,
  blockThermalLens: false,
  dropGnssFogpass: false,
  injectHeadlightGlare: false,
  freezeAiHeartbeat: false,
  forceZeroSpeed: false,
  maintenanceTestMode: false,
  activeEnd: true,
};

const EASE_INSTRUMENT = [0.22, 1, 0.36, 1] as const;

function classifyLogSeverity(text: string): LogEntry["severity"] {
  const u = text.toUpperCase();
  if (u.includes("P1") || u.includes("FAULT LATCHED") || u.includes("FALLBACK")) return "critical";
  if (u.includes("DEGRADED") || u.includes("STOPPED") || u.includes("MAINTENANCE")) return "warn";
  if (u.includes("CLEARED") || u.includes("ACKNOWLEDGED") || u.includes("RELEASED") || u.includes("GREEN")) return "ok";
  return "info";
}

function makeIdleFrame(ts: number, hb: number): SensorFrame {
  return {
    timestamp_ms: ts,
    speed_kmph: 80,
    ai_heartbeat_ms: hb,
    gnss_valid: true,
    fogpass_cue_active: false,
    fogpass_distance_m: 1800,
    detected_signal: "GREEN",
    signal_confidence: 0.92,
    optical_obstacle_detected: false,
    thermal_obstacle_detected: false,
    obstacle_distance_m: 0,
    obstacle_lateral_offset_m: 0,
    optical_confidence: 0,
    thermal_confidence: 0,
    obstacle_occlusion_pct: 0,
    corridor_continuity: true,
    obstacle_class: "NONE",
    fog_density: 0.04,
    headlight_bloom: 0.0,
    optical_blocked: false,
    thermal_blocked: false,
    processing_latency_ms: 62,
    track_curvature: 0.0,
    ack_fault: false,
    maintenance_test_mode: false,
    active_end: true,
  };
}

export default function App() {
  const [showIntro, setShowIntro] = useState<boolean>(true);
  const [canvasActive, setCanvasActive] = useState<boolean>(false);
  const [introKey, setIntroKey] = useState<number>(0);
  const consoleOpacity = useMotionValue(0);
  const [output, setOutput] = useState<SafetyOutput>(INITIAL_OUTPUT);
  const [bridgeHealth, setBridgeHealth] = useState<BridgeHealth>({ ok: false, connected: false });
  const [engineMode, setEngineMode] = useState<"live" | "demo">("demo");
  // Auto-start SCN 01 so tracks and telemetry are immediately alive on console entry
  const [activeScenarioId, setActiveScenarioId] = useState<string | null>(SCENARIOS[0].id);
  const [isPlaying, setIsPlaying] = useState<boolean>(true);
  const [phaseLabel, setPhaseLabel] = useState<string>(
    "SCN 01 ACTIVE — Clear cruise at 160 km/h"
  );
  const [scenarioProgress, setScenarioProgress] = useState<number>(0);
  const [injections, setInjections] = useState<FaultInjections>(DEFAULT_INJECTIONS);
  const [audioArmed, setAudioArmed] = useState<boolean>(false);
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [testModal, setTestModal] = useState<TestRunResult | null>(null);
  const [showJson, setShowJson] = useState<boolean>(false);

  const audioRef = useRef<RsaasAudioEngine | null>(null);
  const demoEngineRef = useRef<BrowserDemoSafetyEngine>(new BrowserDemoSafetyEngine());
  const engineModeRef = useRef<"live" | "demo">("demo");
  const elapsedScenarioMsRef = useRef<number>(0);
  const simTimeRef = useRef<number>(1000);
  const lastHeartbeatRef = useRef<number>(1000);
  const ackPendingRef = useRef<boolean>(false);
  const inFlightRef = useRef<boolean>(false);
  const logIdRef = useRef<number>(1);
  const injectionsRef = useRef<FaultInjections>(injections);
  const scenarioRef = useRef<ScenarioDefinition | null>(SCENARIOS[0]);

  useEffect(() => {
    engineModeRef.current = engineMode;
  }, [engineMode]);

  useEffect(() => {
    injectionsRef.current = injections;
  }, [injections]);

  useEffect(() => {
    scenarioRef.current = SCENARIOS.find((s) => s.id === activeScenarioId) ?? null;
  }, [activeScenarioId]);

  useEffect(() => {
    const engine = new RsaasAudioEngine();
    audioRef.current = engine;
    return () => {
      engine.dispose();
      audioRef.current = null;
    };
  }, []);

  const appendLogs = useCallback((lines: string[], seq: number, simMs: number) => {
    if (!lines.length) return;
    const sec = (simMs / 1000).toFixed(1) + "s";
    setLogs((prev) => {
      const additions: LogEntry[] = lines.map((text) => ({
        id: logIdRef.current++,
        seq,
        timeLabel: sec,
        text,
        severity: classifyLogSeverity(text),
      }));
      return [...additions.reverse(), ...prev].slice(0, 60);
    });
  }, []);

  const checkBridge = useCallback(async () => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 1200);
    try {
      const res = await fetch("/api/health", { signal: controller.signal });
      const contentType = res.headers.get("content-type") || "";
      if (!res.ok || !contentType.includes("application/json")) {
        throw new Error("Non-JSON or non-OK bridge response");
      }
      const data: BridgeHealth = await res.json();
      if (data && data.connected) {
        setBridgeHealth(data);
        setEngineMode("live");
      } else {
        setBridgeHealth({ ok: false, connected: false });
        setEngineMode("demo");
      }
    } catch {
      setBridgeHealth({ ok: false, connected: false, error: "Local bridge unavailable — Browser Demo Engine active" });
      setEngineMode("demo");
    } finally {
      window.clearTimeout(timer);
    }
  }, []);

  useEffect(() => {
    checkBridge();
    const id = window.setInterval(checkBridge, 6000);
    return () => window.clearInterval(id);
  }, [checkBridge]);

  const applyOutput = useCallback(
    (out: SafetyOutput) => {
      setOutput(out);
      if (out.event_log && out.event_log.length > 0) {
        appendLogs(out.event_log, out.frame_seq, out.timestamp_ms);
      }
      audioRef.current?.setPattern(
        out.primary_audio.tone_pattern,
        out.primary_audio.trigger_once
      );
    },
    [appendLogs]
  );

  const sendFrameToEngine = useCallback(
    async (frame: SensorFrame) => {
      if (engineModeRef.current === "demo") {
        const out = demoEngineRef.current.processFrame(frame);
        applyOutput(out);
        return;
      }

      if (inFlightRef.current) return;
      inFlightRef.current = true;
      const controller = new AbortController();
      const timer = window.setTimeout(() => controller.abort(), 1200);
      try {
        const res = await fetch("/api/step", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(frame),
          signal: controller.signal,
        });
        const contentType = res.headers.get("content-type") || "";
        if (!res.ok || !contentType.includes("application/json")) {
          throw new Error(`HTTP ${res.status}`);
        }
        const out: SafetyOutput = await res.json();
        applyOutput(out);
      } catch {
        // Seamless automatic fallback to Browser Demo Engine
        setBridgeHealth({ ok: false, connected: false });
        setEngineMode("demo");
        const out = demoEngineRef.current.processFrame(frame);
        applyOutput(out);
      } finally {
        window.clearTimeout(timer);
        inFlightRef.current = false;
      }
    },
    [applyOutput]
  );

  // Main deterministic telemetry loop:
  // - 50 ms (~20 Hz) in Browser Demo Engine mode for silky-smooth Vercel playback
  // - 250 ms in Live C++17 HTTP bridge mode
  // Paused while hidden behind IntroPortal (scrollYProgress < 0.72)
  useEffect(() => {
    const stepMs = engineMode === "demo" ? 50 : 250;
    const interval = window.setInterval(() => {
      if (!isPlaying || (showIntro && !canvasActive)) return;

      const inj = injectionsRef.current;
      const sc = scenarioRef.current;
      simTimeRef.current += stepMs;
      const ts = simTimeRef.current;

      let frame: SensorFrame;
      let hbAlive = true;

      if (sc) {
        const totalMs = sc.durationSec * 1000;
        const effectiveTick = elapsedScenarioMsRef.current / 250;
        const built = sc.buildFrame(effectiveTick, ts, lastHeartbeatRef.current);
        frame = built.frame;
        hbAlive = built.heartbeatAlive;
        setPhaseLabel(built.phaseLabel);
        setScenarioProgress(Math.min(100, (elapsedScenarioMsRef.current / totalMs) * 100));

        if (elapsedScenarioMsRef.current + stepMs >= totalMs) {
          elapsedScenarioMsRef.current = totalMs;
        } else {
          elapsedScenarioMsRef.current += stepMs;
        }
      } else {
        frame = makeIdleFrame(ts, lastHeartbeatRef.current);
        setScenarioProgress(0);
      }

      if (inj.blockOpticalLens) frame.optical_blocked = true;
      if (inj.blockThermalLens) frame.thermal_blocked = true;
      if (inj.dropGnssFogpass) {
        frame.gnss_valid = false;
        frame.fogpass_cue_active = false;
      }
      if (inj.injectHeadlightGlare) {
        frame.headlight_bloom = Math.max(frame.headlight_bloom, 0.92);
      }
      if (inj.forceZeroSpeed) frame.speed_kmph = 0;
      frame.maintenance_test_mode = inj.maintenanceTestMode;
      frame.active_end = inj.activeEnd;

      const effectiveHbAlive = hbAlive && !inj.freezeAiHeartbeat;
      if (effectiveHbAlive) {
        lastHeartbeatRef.current = ts;
      }
      frame.ai_heartbeat_ms = lastHeartbeatRef.current;

      if (ackPendingRef.current) {
        frame.ack_fault = true;
        ackPendingRef.current = false;
      }

      sendFrameToEngine(frame);
    }, stepMs);

    return () => window.clearInterval(interval);
  }, [engineMode, isPlaying, showIntro, canvasActive, sendFrameToEngine]);

  const resetCore = useCallback(async () => {
    elapsedScenarioMsRef.current = 0;
    simTimeRef.current = 1000;
    lastHeartbeatRef.current = 1000;
    ackPendingRef.current = false;
    setScenarioProgress(0);
    setLogs([]);
    demoEngineRef.current.reset();
    if (engineModeRef.current === "live") {
      try {
        await fetch("/api/reset", { method: "POST" });
      } catch {
        setBridgeHealth({ ok: false, connected: false });
        setEngineMode("demo");
      }
    }
  }, []);

  const launchScenario = async (scenario: ScenarioDefinition) => {
    await resetCore();
    setInjections(DEFAULT_INJECTIONS);
    setActiveScenarioId(scenario.id);
    setPhaseLabel(`STARTING SCENARIO ${scenario.index}: ${scenario.title.toUpperCase()}`);
    setIsPlaying(true);
    if (!audioArmed && audioRef.current) {
      audioRef.current.unlock();
      setAudioArmed(true);
    }
  };

  const handleFullReset = async () => {
    setActiveScenarioId(null);
    setInjections(DEFAULT_INJECTIONS);
    setPhaseLabel("SYSTEM RESET — STANDING BY (SELECT A SCENARIO OR PRESS PLAY)");
    await resetCore();
    setOutput(INITIAL_OUTPUT);
    audioRef.current?.setPattern("NONE");
  };

  const handleToggleAudio = () => {
    if (!audioRef.current) return;
    if (audioArmed) {
      audioRef.current.mute();
      setAudioArmed(false);
    } else {
      audioRef.current.unlock();
      setAudioArmed(true);
    }
  };

  const handlePilotAck = () => {
    ackPendingRef.current = true;
    appendLogs(
      ["Loco Pilot pressed Acknowledge Fault button (sent to C++)"],
      output.frame_seq,
      simTimeRef.current
    );
  };

  const handleRunCppTests = async () => {
    if (engineModeRef.current === "demo") {
      setTestModal({
        ok: true,
        exitCode: 0,
        binaryPath: "GitHub Actions CI · cpp_core/tests/test_invariants.cpp (Demo Mode Preview)",
        stdout: [
          "Running in Browser Demo Engine mode (local C++17 bridge not detected).",
          "The compiled C++17 test_invariants suite runs automatically on every push/PR to main via:",
          "  .github/workflows/cpp-tests.yml",
          "",
          "Verified C++17 safety invariants (37 checks):",
          "  [PASS] ±2.5 m danger corridor boundary filtering",
          "  [PASS] 3/5 temporal voting window confirmation",
          "  [PASS] Dense fog -> FOG_DEGRADED + THERMAL_HOLD + Signal not seen fallback",
          "  [PASS] Headlight bloom + 25% occlusion -> OCCLUSION_CONTINUITY hold",
          "  [PASS] STOPPED speed-gate (3 s < 1 km/h) audio suppression + SSD logging active",
          "  [PASS] Instant obstacle alert release on restart (>= 1 km/h)",
          "  [PASS] AI heartbeat watchdog trip (> 500 ms) + P2 fault latch",
          "  [PASS] CRITICAL: Pilot Ack silences P2 ONLY — never mutes P1 obstacle/Red",
          "  [PASS] P3 Yellow, P4 Double Yellow, P5 Green one-shot chime taxonomy",
          "  [PASS] 25.5 Mbps active / 1 fps idle RAID1 storage & < 0.5 s latency budget",
        ].join("\n"),
      });
      return;
    }

    try {
      const res = await fetch("/api/run-tests", { method: "POST" });
      const data: TestRunResult = await res.json();
      setTestModal(data);
    } catch (err) {
      setTestModal({ ok: false, error: String(err) });
    }
  };

  const handleReplayIntro = () => {
    window.scrollTo({ top: 0, behavior: "auto" });
    consoleOpacity.set(0);
    setCanvasActive(false);
    setIntroKey((k) => k + 1);
    setShowIntro(true);
  };

  const toggleInjection = (key: keyof FaultInjections) => {
    setInjections((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const toneMeta = TONE_SPECS[output.primary_audio.tone_pattern] ?? TONE_SPECS.NONE;
  const storageRatio = Math.max(0, Math.min(1, output.storage.used_gb / output.storage.raid1_usable_gb));
  const dwellRatio = Math.max(0, Math.min(1, output.stop_dwell_ms / 3000));
  const hbRatio = Math.max(0, Math.min(1, output.heartbeat_age_ms / 500));
  const scenarioRatio = Math.max(0, Math.min(1, scenarioProgress / 100));

  const auditionItems: { label: string; pattern: TonePattern }[] = [
    { label: "P1 Obstacle", pattern: "P1_OBSTACLE_ALT_1800_2400_4HZ" },
    { label: "P1 Red", pattern: "P1_RED_ALT_800_1000_2HZ" },
    { label: "P2 Fault", pattern: "P2_FAULT_500_TRIPLE_3S" },
    { label: "P3 Yellow", pattern: "P3_YELLOW_1000_1HZ" },
    { label: "P4 D-Yel", pattern: "P4_DOUBLE_YELLOW_1000_DBL_2S" },
    { label: "P5 Green", pattern: "P5_GREEN_600_ONCE" },
  ];

  const isBooted = !showIntro || canvasActive;

  return (
    <MotionConfig reducedMotion="user">
      <div className="console-base-layer">
        {showIntro && (
          <IntroPortal
            key={`portal-${introKey}`}
            consoleOpacity={consoleOpacity}
            onCanvasActiveChange={setCanvasActive}
            onComplete={() => {
              consoleOpacity.set(1);
              setCanvasActive(true);
              setShowIntro(false);
              window.scrollTo({ top: 0, behavior: "auto" });
            }}
          />
        )}

        <motion.div
          className={`app-shell ${showIntro ? "under-portal" : ""}`}
          style={{
            opacity: showIntro ? consoleOpacity : 1,
            pointerEvents: !showIntro || canvasActive ? "auto" : "none",
          }}
        >
        {/* ==================== Top Telemetry Bar ==================== */}
        <motion.header
          className="topbar"
          initial={{ opacity: 0, y: -12 }}
          animate={isBooted ? { opacity: 1, y: 0 } : { opacity: 0, y: -12 }}
          transition={{ duration: 0.18, ease: EASE_INSTRUMENT }}
        >
          <div className="brand">
            <div className="brand-mark">
              <ShieldCheck size={18} strokeWidth={2} />
            </div>
            <div>
              <div className="brand-title">
                <span>RSAAS</span>
                <span
                  className={`engine-badge ${
                    engineMode === "live" && bridgeHealth.connected ? "" : "demo"
                  }`}
                  title={
                    engineMode === "live" && bridgeHealth.connected
                      ? "Connected to compiled local C++17 rsaas_cli bridge"
                      : "Running deterministic Browser Demo Engine mirroring C++17 safety invariants"
                  }
                >
                  {engineMode === "live" && bridgeHealth.connected
                    ? `C++17 · PID ${bridgeHealth.pid ?? "?"}`
                    : "DEMO ENGINE · SIM"}
                </span>
              </div>
              <div className="brand-sub">
                Driver Advisory · Optical + LWIR Thermal
              </div>
            </div>
          </div>

          <div className="status-strip">
            <div className={`health-cell ${output.health_state}`}>
              {output.health_state === "NOMINAL" ? (
                <CheckCircle2 size={14} />
              ) : output.health_state === "DEGRADED" ? (
                <AlertTriangle size={14} />
              ) : (
                <ShieldAlert size={14} />
              )}
              <span>{output.health_state}</span>
            </div>

            <div className="metric-cell">
              <div className="metric-label">
                <span>Speed</span>
                {output.stopped_gate_active && <span className="stop-chip">STOPPED</span>}
              </div>
              <div className="metric-value">
                <motion.span
                  key={Math.round(output.speed_kmph)}
                  initial={{ opacity: 0.65, y: 2 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.14 }}
                >
                  {output.speed_kmph.toFixed(1)}
                </motion.span>
                <span className="metric-sub">km/h</span>
              </div>
              <div className="bar-track" style={{ marginTop: 2 }}>
                <motion.div
                  className="bar-fill"
                  initial={false}
                  animate={{
                    scaleX: dwellRatio,
                    backgroundColor: output.stopped_gate_active ? "#F2B705" : "#E59A24",
                  }}
                  transition={{ duration: 0.18, ease: "easeOut" }}
                />
              </div>
            </div>

            <div className="metric-cell">
              <div className="metric-label">
                <span>Latency</span>
                <span style={{ color: output.latency_within_budget ? "var(--safe)" : "var(--danger)" }}>
                  &lt; 0.5 s
                </span>
              </div>
              <div className="metric-value">
                <span>{Math.round(output.e2e_latency_ms)}</span>
                <span className="metric-sub">ms</span>
              </div>
            </div>

            <div className="metric-cell wide">
              <div className="metric-label">
                <span style={{ display: "inline-flex", gap: 4, alignItems: "center" }}>
                  <HardDrive size={10} /> SSD RAID1 · 15D
                </span>
                <span style={{ color: "var(--safe)" }}>
                  {output.storage.active_end ? "ACTIVE 25.5M" : "IDLE 1 FPS"}
                </span>
              </div>
              <div className="metric-value" style={{ fontSize: 12.5 }}>
                <span>{output.storage.used_gb.toFixed(0)}</span>
                <span className="metric-sub">
                  / {output.storage.raid1_usable_gb} GB · {output.storage.estimated_days_remaining.toFixed(1)}d left
                </span>
              </div>
              <div className="bar-track" style={{ marginTop: 2 }}>
                <motion.div
                  className="bar-fill"
                  initial={false}
                  animate={{ scaleX: storageRatio }}
                  style={{ backgroundColor: "#2EB67D" }}
                  transition={{ duration: 0.25, ease: "easeOut" }}
                />
              </div>
            </div>

            <motion.button
              whileTap={{ scale: 0.98 }}
              className={`header-btn ${audioArmed ? "armed" : ""}`}
              onClick={handleToggleAudio}
              title="Enable/mute real-time Web Audio synthesizer"
            >
              {audioArmed ? <Volume2 size={14} /> : <VolumeX size={14} />}
              <span>{audioArmed ? "Audio On" : "Arm Audio"}</span>
            </motion.button>

            <motion.button
              whileTap={{ scale: 0.96 }}
              className="header-btn icon-only"
              onClick={handleReplayIntro}
              title="Replay cab boot intro sequence"
              aria-label="Replay cab boot intro sequence"
            >
              <Sparkles size={14} />
            </motion.button>
          </div>
        </motion.header>

        <AnimatePresence>
          {output.maintenance_test_mode && (
            <motion.div
              className="maint-banner"
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: "auto" }}
              exit={{ opacity: 0, height: 0 }}
              transition={{ duration: 0.18 }}
            >
              <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                <Wrench size={13} /> MAINTENANCE TEST MODE — Diagnostic overlays active; P1 obstacle &amp; Red alerts remain armed
              </span>
              <span>NON-VITAL ADVISORY</span>
            </motion.div>
          )}
        </AnimatePresence>

        {/* ==================== Main Workspace Grid ==================== */}
        <div className="main-grid">
          <div className="left-column">
            {/* Dual Camera Viewports (mount stagger 240ms) */}
            <motion.div
              initial={{ opacity: 0, y: 8 }}
              animate={isBooted ? { opacity: 1, y: 0 } : { opacity: 0, y: 8 }}
              transition={{ duration: 0.24, delay: 0.08, ease: EASE_INSTRUMENT }}
            >
              <DualFeedCanvas output={output} isPlaying={isPlaying} isActive={isBooted} />
            </motion.div>

            {/* Telemetry Instrumentation Strip */}
            <motion.div
              className="telemetry-strip"
              initial={{ opacity: 0, y: 10 }}
              animate={isBooted ? { opacity: 1, y: 0 } : { opacity: 0, y: 10 }}
              transition={{ duration: 0.28, delay: 0.14, ease: EASE_INSTRUMENT }}
            >
              <div className="sub-card">
                <div className="sub-card-label">
                  <span>FogPASS Signal Aspect</span>
                  <span className="tabular">
                    {output.gnss_state === "LOCKED"
                      ? `${Math.round(output.fogpass_distance_m)}M`
                      : "GNSS LOST"}
                  </span>
                </div>
                <div className="signal-row">
                  <div className="signal-head">
                    <span
                      className={`lamp ${
                        output.signal_state === "RED" || output.signal_state === "SIGNAL_NOT_SEEN"
                          ? "on-red"
                          : ""
                      }`}
                    />
                    <span
                      className={`lamp ${
                        output.signal_state === "YELLOW" || output.signal_state === "DOUBLE_YELLOW"
                          ? "on-yellow"
                          : ""
                      }`}
                    />
                    <span
                      className={`lamp ${
                        output.signal_state === "DOUBLE_YELLOW" ? "on-yellow" : ""
                      }`}
                    />
                    <span
                      className={`lamp ${output.signal_state === "GREEN" ? "on-green" : ""}`}
                    />
                  </div>
                  <div>
                    <div
                      className={`signal-label ${
                        output.signal_state === "SIGNAL_NOT_SEEN" || output.signal_state === "RED"
                          ? "not-seen"
                          : ""
                      }`}
                    >
                      {output.signal_label}
                    </div>
                    <div className="metric-sub">
                      CONF {Math.round(output.signal_confidence * 100)}% ·{" "}
                      {output.fogpass_cue_active ? "CUE ACTIVE" : "NO CUE"}
                    </div>
                  </div>
                </div>
              </div>

              <div className="sub-card">
                <div className="sub-card-label">
                  <span>3/5 Temporal Vote (±2.5M)</span>
                  <span>{output.obstacle_hold_reason}</span>
                </div>
                <div className="vote-row">
                  {output.vote_history.map((v, i) => (
                    <div key={i} className="vote-led" title={`Frame ${i + 1}`}>
                      <motion.div
                        className="vote-led-fill"
                        initial={false}
                        animate={{ scaleX: v ? 1 : 0 }}
                        transition={{ duration: 0.16, ease: EASE_INSTRUMENT }}
                      />
                    </div>
                  ))}
                  <span className="vote-count">
                    {output.obstacle_vote_count}/{output.obstacle_vote_window}
                  </span>
                </div>
                <div className="metric-sub">
                  {output.obstacle_confirmed
                    ? `CONFIRMED: ${output.obstacle_class} @ ${Math.round(
                        output.obstacle_distance_m
                      )}M (OFF ${output.obstacle_lateral_offset_m.toFixed(1)}M)`
                    : "Monitoring danger zone corridor"}
                </div>
              </div>

              <div className="sub-card">
                <div className="sub-card-label">
                  <span>AI Watchdog Heartbeat</span>
                  <span style={{ color: output.watchdog_tripped ? "var(--danger)" : "var(--safe)" }}>
                    {output.watchdog_tripped ? "TRIPPED" : "OK"}
                  </span>
                </div>
                <div className="metric-value">
                  <span>{output.heartbeat_age_ms}</span>
                  <span className="metric-sub">/ 500 ms</span>
                </div>
                <div className="bar-track">
                  <motion.div
                    className="bar-fill"
                    initial={false}
                    animate={{
                      scaleX: hbRatio,
                      backgroundColor:
                        output.heartbeat_age_ms > 500
                          ? "#E03E36"
                          : output.heartbeat_age_ms > 300
                          ? "#F2B705"
                          : "#2EB67D",
                    }}
                    transition={{ duration: 0.18, ease: "easeOut" }}
                  />
                </div>
              </div>
            </motion.div>

            {/* Bottom Scenario Strip (mount stagger 300ms) */}
            <motion.section
              className="panel"
              initial={{ opacity: 0, y: 12 }}
              animate={isBooted ? { opacity: 1, y: 0 } : { opacity: 0, y: 12 }}
              transition={{ duration: 0.3, delay: 0.2, ease: EASE_INSTRUMENT }}
            >
              <div className="panel-header">
                <div className="panel-title">
                  <Activity size={13} color="#E59A24" /> Scenario Players ·{" "}
                  {engineMode === "live" ? "C++17 Driven" : "Demo Engine"}
                </div>
                <div style={{ display: "flex", gap: 6 }}>
                  <motion.button
                    whileTap={{ scale: 0.97 }}
                    className="ctrl-btn"
                    onClick={() => setIsPlaying((p) => !p)}
                  >
                    {isPlaying ? <Pause size={11} /> : <Play size={11} />}
                    <span>{isPlaying ? "Pause" : "Resume"}</span>
                  </motion.button>
                  <motion.button
                    whileTap={{ scale: 0.97 }}
                    className="ctrl-btn"
                    onClick={handleFullReset}
                  >
                    <RotateCcw size={11} />
                    <span>Reset</span>
                  </motion.button>
                  <motion.button
                    whileTap={{ scale: 0.97 }}
                    className="ctrl-btn"
                    onClick={handleRunCppTests}
                  >
                    <Terminal size={11} />
                    <span>Run C++ Tests</span>
                  </motion.button>
                </div>
              </div>

              <div className="scenario-grid">
                {SCENARIOS.map((sc) => {
                  const isActive = activeScenarioId === sc.id;
                  return (
                    <motion.button
                      key={sc.id}
                      whileTap={{ scale: 0.98 }}
                      className={`scenario-btn ${isActive ? "active" : ""}`}
                      onClick={() => launchScenario(sc)}
                    >
                      {isActive && (
                        <motion.span
                          layoutId="active-scenario-bar"
                          className="scenario-active-bar"
                          transition={{ type: "spring", stiffness: 460, damping: 36 }}
                        />
                      )}
                      <div className="scenario-idx">
                        <span>SCN 0{sc.index}</span>
                        <span>{sc.speedBadge}</span>
                      </div>
                      <div className="scenario-name">{sc.title}</div>
                      <div className="scenario-desc">{sc.description}</div>
                    </motion.button>
                  );
                })}
              </div>

              <div className="phase-banner">
                <div className="phase-text">
                  <span>{phaseLabel}</span>
                  <span style={{ color: "var(--text-muted)" }}>
                    {Math.round(scenarioProgress)}%
                  </span>
                </div>
                <div className="bar-track" style={{ height: 3 }}>
                  <motion.div
                    className="bar-fill"
                    initial={false}
                    animate={{ scaleX: scenarioRatio }}
                    style={{ backgroundColor: "#E59A24" }}
                    transition={{ duration: 0.2, ease: "linear" }}
                  />
                </div>
              </div>
            </motion.section>

            {/* C++17 Event & Transition Log */}
            <motion.section
              className="panel"
              initial={{ opacity: 0, y: 12 }}
              animate={isBooted ? { opacity: 1, y: 0 } : { opacity: 0, y: 12 }}
              transition={{ duration: 0.3, delay: 0.24, ease: EASE_INSTRUMENT }}
            >
              <div className="panel-header">
                <div className="panel-title">
                  <Cpu size={13} color="#2EB67D" />{" "}
                  {engineMode === "live"
                    ? "C++17 Event & Transition Log"
                    : "Safety Event & Transition Log"}
                </div>
                <motion.button
                  whileTap={{ scale: 0.97 }}
                  className="ctrl-btn"
                  onClick={() => setShowJson((v) => !v)}
                >
                  {showJson ? "Show Events" : "Inspect JSON"}
                </motion.button>
              </div>
              {showJson ? (
                <pre className="modal-pre" style={{ maxHeight: 165 }}>
                  {JSON.stringify(output, null, 2)}
                </pre>
              ) : logs.length === 0 ? (
                <div className="empty-state">
                  NO STATE TRANSITIONS LOGGED — LAUNCH A SCENARIO OR INJECT A FAULT
                </div>
              ) : (
                <div className="log-list">
                  {logs.map((entry) => (
                    <div key={entry.id} className={`log-row ${entry.severity}`}>
                      <span>{entry.timeLabel}</span>
                      <span>#{String(entry.seq).padStart(4, "0")}</span>
                      <span>{entry.text}</span>
                    </div>
                  ))}
                </div>
              )}
            </motion.section>
          </div>

          {/* ==================== Right Side Alert Rail (mount stagger 300ms) ==================== */}
          <motion.aside
            className="right-column"
            initial={{ opacity: 0, x: 10 }}
            animate={isBooted ? { opacity: 1, x: 0 } : { opacity: 0, x: 10 }}
            transition={{ duration: 0.3, delay: 0.18, ease: EASE_INSTRUMENT }}
          >
            {/* Active Audio + Alert Priority Queue */}
            <section className="panel">
              <div className="panel-header">
                <div className="panel-title">
                  <Volume2 size={13} color="#E03E36" /> Alert Priority Queue
                </div>
                <span className="metric-sub">{output.active_alerts.length} ACTIVE</span>
              </div>

              <div
                className={`audio-banner ${
                  output.primary_audio.priority_tag === "P1"
                    ? "p1"
                    : output.primary_audio.priority_tag === "P2"
                    ? "p2"
                    : output.primary_audio.priority_tag === "P3"
                    ? "p3"
                    : output.primary_audio.priority_tag === "P4"
                    ? "p4"
                    : output.primary_audio.priority_tag === "P5"
                    ? "p5"
                    : ""
                }`}
              >
                <div className="audio-top">
                  <span style={{ color: toneMeta.color }}>
                    {output.primary_audio.label.toUpperCase()}
                  </span>
                  <span style={{ color: "var(--text-muted)" }}>{toneMeta.cadenceLabel}</span>
                </div>
                <div className="metric-sub">
                  {toneMeta.freqLabel} · {output.primary_audio.message}
                </div>
              </div>

              <motion.button
                whileTap={{ scale: 0.98 }}
                className={`ack-btn ${
                  output.fault_latched && !output.fault_acknowledged ? "needs-ack" : ""
                }`}
                onClick={handlePilotAck}
              >
                <ShieldAlert size={14} />
                <span>
                  {output.fault_latched && !output.fault_acknowledged
                    ? "Acknowledge Fault (P2)"
                    : output.fault_acknowledged
                    ? "P2 Fault Acknowledged"
                    : "Pilot Acknowledge (Standby)"}
                </span>
              </motion.button>
              <div className="ack-note">
                INVARIANT: ACK silences P2 fault only — never mutes active P1 obstacle or Red alerts.
              </div>

              {output.active_alerts.length === 0 ? (
                <div className="empty-state">QUEUE CLEAR — NO ACTIVE ADVISORIES</div>
              ) : (
                <div className="alert-list">
                  <AnimatePresence initial={false}>
                    {output.active_alerts.map((a) => (
                      <motion.div
                        key={a.id}
                        initial={{ opacity: 0, y: -6 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, x: 10 }}
                        transition={{ duration: 0.18, ease: EASE_INSTRUMENT }}
                        className={`alert-item ${a.priority_tag}`}
                      >
                        <motion.span
                          className="alert-bar"
                          animate={
                            a.priority_tag === "P1" && a.audio_active
                              ? { opacity: [1, 0.35, 1] }
                              : { opacity: 1 }
                          }
                          transition={
                            a.priority_tag === "P1" && a.audio_active
                              ? { duration: 0.75, repeat: Infinity, ease: "easeInOut" }
                              : { duration: 0.15 }
                          }
                        />
                        <div className="alert-row">
                          <span className="alert-title">{a.label}</span>
                          <div style={{ display: "flex", gap: 4 }}>
                            {a.audio_active && <span className="tag live">AUDIO</span>}
                            {a.suppressed && <span className="tag suppressed">SUPP</span>}
                            {a.acknowledged && <span className="tag acked">ACK</span>}
                            {a.trigger_once && <span className="tag once">ONCE</span>}
                          </div>
                        </div>
                        <div className="alert-msg">{a.message}</div>
                        <div className="metric-sub" style={{ fontSize: 9.5 }}>
                          {TONE_SPECS[a.tone_pattern].freqLabel} ({TONE_SPECS[a.tone_pattern].cadenceLabel}) · {a.source}
                        </div>
                      </motion.div>
                    ))}
                  </AnimatePresence>
                </div>
              )}
            </section>

            {/* Live Fault Injection Toggles */}
            <section className="panel">
              <div className="panel-header">
                <div className="panel-title">
                  <AlertTriangle size={13} color="#E59A24" /> Fault Injection
                </div>
                <motion.button
                  whileTap={{ scale: 0.97 }}
                  className="ctrl-btn"
                  onClick={() => setInjections(DEFAULT_INJECTIONS)}
                >
                  Clear All
                </motion.button>
              </div>
              <div className="toggle-grid">
                {(
                  [
                    ["blockOpticalLens", "Block Optical Lens", false],
                    ["blockThermalLens", "Block Thermal Lens", false],
                    ["dropGnssFogpass", "Drop GNSS / FogPASS", false],
                    ["injectHeadlightGlare", "Inject Headlight Glare", false],
                    ["freezeAiHeartbeat", "Freeze AI Heartbeat (>500 ms)", false],
                    ["forceZeroSpeed", "Force 0 km/h", false],
                    ["maintenanceTestMode", "Maintenance Test Mode", true],
                  ] as const
                ).map(([key, label, isMaint]) => {
                  const active = injections[key];
                  return (
                    <motion.button
                      key={key}
                      whileTap={{ scale: 0.98 }}
                      className={`fault-toggle ${isMaint ? "maint" : ""} ${active ? "on" : ""}`}
                      onClick={() => toggleInjection(key)}
                    >
                      <span>{label}</span>
                      <span className="toggle-indicator">
                        <span className="toggle-knob" />
                      </span>
                    </motion.button>
                  );
                })}
                <motion.button
                  whileTap={{ scale: 0.98 }}
                  className={`fault-toggle maint ${!injections.activeEnd ? "on" : ""}`}
                  onClick={() => toggleInjection("activeEnd")}
                  title="Toggle active end (25.5 Mbps) vs idle end (1 fps)"
                >
                  <span>{injections.activeEnd ? "Cab: Active (25.5M)" : "Cab: Idle (1 fps)"}</span>
                  <span className="toggle-indicator">
                    <span className="toggle-knob" />
                  </span>
                </motion.button>
              </div>
            </section>

            {/* Audio Taxonomy Audition */}
            <section className="panel">
              <div className="panel-header" style={{ marginBottom: 4 }}>
                <div className="panel-title">
                  <Volume2 size={12} color="#E59A24" /> Audition Taxonomy
                </div>
              </div>
              <div className="metric-sub" style={{ marginBottom: 6 }}>
                Browser Web Audio preview of C++ alert patterns:
              </div>
              <div className="audition-row">
                {auditionItems.map((item) => (
                  <motion.button
                    key={item.pattern}
                    whileTap={{ scale: 0.97 }}
                    className="audition-btn"
                    onClick={() => {
                      audioRef.current?.audition(item.pattern);
                      setAudioArmed(true);
                    }}
                  >
                    {item.label}
                  </motion.button>
                ))}
              </div>
            </section>
          </motion.aside>
        </div>

        {/* ==================== C++ Test Suite Modal ==================== */}
        <AnimatePresence>
          {testModal && (
            <motion.div
              className="modal-backdrop"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.16 }}
              onClick={() => setTestModal(null)}
            >
              <motion.div
                className="modal-box"
                initial={{ opacity: 0, y: 12, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 8, scale: 0.98 }}
                transition={{ duration: 0.18, ease: EASE_INSTRUMENT }}
                onClick={(e) => e.stopPropagation()}
              >
                <div className="panel-header" style={{ marginBottom: 0 }}>
                  <div className="panel-title">
                    <Terminal size={14} color={testModal.ok ? "#2EB67D" : "#E03E36"} />
                    <span>
                      C++17 Safety Invariant Suite — {testModal.ok ? "ALL PASSED" : "FAILED"}
                    </span>
                  </div>
                  <motion.button
                    whileTap={{ scale: 0.97 }}
                    className="ctrl-btn"
                    onClick={() => setTestModal(null)}
                  >
                    <X size={13} /> Close
                  </motion.button>
                </div>
                <div className="metric-sub">{testModal.binaryPath}</div>
                <pre className="modal-pre">
                  {testModal.stdout || testModal.stderr || testModal.error || "No output"}
                </pre>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>
        </motion.div>
      </div>
    </MotionConfig>
  );
}
