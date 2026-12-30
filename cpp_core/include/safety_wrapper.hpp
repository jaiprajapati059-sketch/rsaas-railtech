#pragma once

#include <array>
#include <cstdint>
#include <string>
#include <vector>

namespace rsaas {

// ============================================================================
// RSAAS Safety Wrapper Constants (Single Source of Truth)
// ============================================================================
inline constexpr double kDangerZoneHalfWidthM = 2.5;     // +/- 2.5 m rail corridor
inline constexpr std::size_t kVoteWindowSize = 5;        // 3/5 temporal voting window
inline constexpr int kVoteThreshold = 3;                 // minimum votes to confirm obstacle
inline constexpr double kStopSpeedThresholdKmph = 1.0;   // below 1 km/h starts dwell timer
inline constexpr uint64_t kStopDwellMs = 3000;           // 3 s dwell enables STOPPED gate
inline constexpr uint64_t kWatchdogTimeoutMs = 500;      // AI heartbeat timeout > 500 ms
inline constexpr double kMaxLatencyBudgetMs = 500.0;     // < 0.5 s end-to-end target
inline constexpr double kFogDegradeThreshold = 0.55;     // dense fog optical degradation
inline constexpr double kGlareDegradeThreshold = 0.65;   // headlight bloom optical degradation
inline constexpr double kMaxOcclusionHoldPct = 40.0;     // occlusion hold limit (supports 25%)
inline constexpr double kMinDetectionConfidence = 0.45;  // standard per-sensor threshold
inline constexpr double kHoldDetectionConfidence = 0.30; // lowered threshold while holding
inline constexpr double kMinSignalConfidence = 0.55;     // signal aspect confirmation floor
inline constexpr double kActiveBitrateMbps = 25.5;       // active cab recording bitrate
inline constexpr double kIdleBitrateMbps = 0.85;         // idle 1 fps equivalent bitrate
inline constexpr double kRaid1UsableGb = 4800.0;         // 2 x 4.8 TB SSD RAID1 usable capacity
inline constexpr double kRetentionDaysTarget = 15.0;     // 15-day retention target

// ============================================================================
// Enumerations
// ============================================================================
enum class HealthState {
    NOMINAL,
    DEGRADED,
    FAULT
};

enum class OpticalState {
    OK,
    FOG_DEGRADED,
    GLARE_DEGRADED,
    BLOCKED
};

enum class ThermalState {
    OK,
    BLOCKED
};

enum class GnssState {
    LOCKED,
    LOST
};

enum class SignalAspect {
    NONE,
    GREEN,
    DOUBLE_YELLOW,
    YELLOW,
    RED,
    UNCONFIRMED
};

enum class SignalOutputState {
    NONE,
    GREEN,
    DOUBLE_YELLOW,
    YELLOW,
    RED,
    SIGNAL_NOT_SEEN
};

enum class AlertPriority {
    P1_OBSTACLE = 1,
    P1_RED_SIGNAL = 2,
    P2_SYSTEM_FAULT = 3,
    P3_YELLOW = 4,
    P4_DOUBLE_YELLOW = 5,
    P5_GREEN = 6,
    NONE = 99
};

enum class TonePattern {
    NONE,
    P1_OBSTACLE_ALT_1800_2400_4HZ,
    P1_RED_ALT_800_1000_2HZ,
    P2_FAULT_500_TRIPLE_3S,
    P3_YELLOW_1000_1HZ,
    P4_DOUBLE_YELLOW_1000_DBL_2S,
    P5_GREEN_600_ONCE
};

// ============================================================================
// Data Structures
// ============================================================================
struct SensorFrame {
    uint64_t timestamp_ms = 0;
    double speed_kmph = 0.0;
    uint64_t ai_heartbeat_ms = 0;

    // GNSS / FogPASS signal cueing
    bool gnss_valid = true;
    bool fogpass_cue_active = false;
    double fogpass_distance_m = 2000.0;
    SignalAspect detected_signal = SignalAspect::NONE;
    double signal_confidence = 0.0;

    // Dual-sensor obstacle perception
    bool optical_obstacle_detected = false;
    bool thermal_obstacle_detected = false;
    double obstacle_distance_m = 0.0;
    double obstacle_lateral_offset_m = 0.0;
    double optical_confidence = 0.0;
    double thermal_confidence = 0.0;
    double obstacle_occlusion_pct = 0.0;
    bool corridor_continuity = true;
    std::string obstacle_class = "NONE";

    // Environment & sensor health
    double fog_density = 0.0;
    double headlight_bloom = 0.0;
    bool optical_blocked = false;
    bool thermal_blocked = false;
    double processing_latency_ms = 65.0;
    double track_curvature = 0.0;

    // Operator & cab control
    bool ack_fault = false;
    bool maintenance_test_mode = false;
    bool active_end = true;
};

struct AlertItem {
    std::string id;
    std::string priority_tag; // "P1", "P2", "P3", "P4", "P5"
    int priority_rank = 99;
    std::string code;
    std::string label;
    std::string message;
    TonePattern tone_pattern = TonePattern::NONE;
    bool audio_active = false;
    bool trigger_once = false;
    bool suppressed = false;
    bool acknowledged = false;
    bool latched = false;
    std::string source;
    double distance_m = -1.0;
};

struct PrimaryAudio {
    std::string code = "SILENT";
    std::string priority_tag = "NONE";
    std::string label = "Silent";
    TonePattern tone_pattern = TonePattern::NONE;
    bool trigger_once = false;
    std::string message = "All clear";
};

struct StorageTelemetry {
    bool active_end = true;
    std::string mode_label = "ACTIVE_25.5_MBPS";
    double bitrate_mbps = kActiveBitrateMbps;
    double fps = 25.0;
    double raid1_usable_gb = kRaid1UsableGb;
    double used_gb = 1284.0;
    double retention_days_target = kRetentionDaysTarget;
    double estimated_days_remaining = 15.0;
    bool logging_active = true;
};

struct SafetyOutput {
    uint64_t timestamp_ms = 0;
    uint64_t frame_seq = 0;

    HealthState health_state = HealthState::NOMINAL;
    OpticalState optical_state = OpticalState::OK;
    ThermalState thermal_state = ThermalState::OK;
    GnssState gnss_state = GnssState::LOCKED;

    double speed_kmph = 0.0;
    bool stopped_gate_active = false;
    uint64_t stop_dwell_ms = 0;

    double corridor_half_width_m = kDangerZoneHalfWidthM;
    bool in_danger_zone = false;
    double obstacle_distance_m = 0.0;
    double obstacle_lateral_offset_m = 0.0;
    std::string obstacle_class = "NONE";
    double obstacle_occlusion_pct = 0.0;
    bool corridor_continuity = true;
    double track_curvature = 0.0;

    int obstacle_vote_count = 0;
    int obstacle_vote_window = static_cast<int>(kVoteWindowSize);
    int obstacle_vote_threshold = kVoteThreshold;
    bool obstacle_confirmed = false;
    std::string obstacle_hold_reason = "NONE";
    std::array<int, kVoteWindowSize> vote_history{};

    SignalOutputState signal_state = SignalOutputState::NONE;
    std::string signal_label = "NO CUE";
    double signal_confidence = 0.0;
    bool fogpass_cue_active = false;
    double fogpass_distance_m = 2000.0;

    bool watchdog_tripped = false;
    uint64_t heartbeat_age_ms = 0;
    bool fault_latched = false;
    bool fault_acknowledged = false;
    std::string fault_reason = "NONE";

    bool maintenance_test_mode = false;
    double fog_density = 0.0;
    double headlight_bloom = 0.0;
    bool optical_blocked = false;
    bool thermal_blocked = false;

    double e2e_latency_ms = 0.0;
    bool latency_within_budget = true;

    StorageTelemetry storage{};
    PrimaryAudio primary_audio{};
    std::vector<AlertItem> active_alerts{};
    std::vector<std::string> event_log{};

    // Safety-wrapper metadata echoed for auditability
    bool inv_ack_cannot_mute_p1 = true;
    bool inv_logging_always_active_when_stopped = true;
    bool inv_red_fallback_on_unconfirmed = true;
};

// ============================================================================
// String helpers
// ============================================================================
const char* to_string(HealthState s);
const char* to_string(OpticalState s);
const char* to_string(ThermalState s);
const char* to_string(GnssState s);
const char* to_string(SignalAspect s);
const char* to_string(SignalOutputState s);
const char* to_string(TonePattern p);
SignalAspect parse_signal_aspect(const std::string& raw);

// ============================================================================
// Deterministic Safety Wrapper State Machine
// ============================================================================
class SafetyWrapper {
public:
    SafetyWrapper();

    void reset();
    SafetyOutput process_frame(const SensorFrame& frame);

    // Inspection helpers for unit tests
    bool is_fault_latched() const { return fault_latched_; }
    bool is_fault_acknowledged() const { return fault_acknowledged_; }
    bool is_stopped_gate_active() const { return stopped_gate_active_; }
    bool is_obstacle_confirmed() const { return obstacle_confirmed_; }

private:
    uint64_t frame_seq_ = 0;
    bool has_prev_timestamp_ = false;
    uint64_t prev_timestamp_ms_ = 0;

    // 3/5 temporal voting ring buffer
    std::array<int, kVoteWindowSize> vote_ring_{};
    std::size_t vote_write_idx_ = 0;
    std::size_t vote_fill_count_ = 0;
    bool obstacle_confirmed_ = false;
    std::string last_confirmed_class_ = "NONE";
    double last_confirmed_distance_m_ = 0.0;
    double last_confirmed_offset_m_ = 0.0;

    // Speed-gate dwell state
    uint64_t stop_dwell_ms_ = 0;
    bool stopped_gate_active_ = false;

    // Watchdog & fault latch
    bool fault_latched_ = false;
    bool fault_acknowledged_ = false;
    std::string latched_fault_reason_ = "NONE";
    bool prev_fault_condition_ = false;
    bool prev_ack_input_ = false;

    // One-shot chime tracking for P5 Green & transition logs
    SignalOutputState prev_signal_state_ = SignalOutputState::NONE;
    HealthState prev_health_state_ = HealthState::NOMINAL;
    bool prev_obstacle_confirmed_ = false;
    bool prev_stopped_gate_ = false;
    bool prev_maintenance_mode_ = false;

    // Simulated SSD RAID1 write accumulator (GB)
    double used_storage_gb_ = 1284.0;
};

} // namespace rsaas
