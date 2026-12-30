#include "safety_wrapper.hpp"

#include <algorithm>
#include <cctype>
#include <cmath>
#include <sstream>

namespace rsaas {

const char* to_string(HealthState s) {
    switch (s) {
        case HealthState::NOMINAL:  return "NOMINAL";
        case HealthState::DEGRADED: return "DEGRADED";
        case HealthState::FAULT:    return "FAULT";
    }
    return "FAULT";
}

const char* to_string(OpticalState s) {
    switch (s) {
        case OpticalState::OK:             return "OK";
        case OpticalState::FOG_DEGRADED:   return "FOG_DEGRADED";
        case OpticalState::GLARE_DEGRADED: return "GLARE_DEGRADED";
        case OpticalState::BLOCKED:        return "BLOCKED";
    }
    return "BLOCKED";
}

const char* to_string(ThermalState s) {
    switch (s) {
        case ThermalState::OK:      return "OK";
        case ThermalState::BLOCKED: return "BLOCKED";
    }
    return "BLOCKED";
}

const char* to_string(GnssState s) {
    switch (s) {
        case GnssState::LOCKED: return "LOCKED";
        case GnssState::LOST:   return "LOST";
    }
    return "LOST";
}

const char* to_string(SignalAspect s) {
    switch (s) {
        case SignalAspect::NONE:          return "NONE";
        case SignalAspect::GREEN:         return "GREEN";
        case SignalAspect::DOUBLE_YELLOW: return "DOUBLE_YELLOW";
        case SignalAspect::YELLOW:        return "YELLOW";
        case SignalAspect::RED:           return "RED";
        case SignalAspect::UNCONFIRMED:   return "UNCONFIRMED";
    }
    return "UNCONFIRMED";
}

const char* to_string(SignalOutputState s) {
    switch (s) {
        case SignalOutputState::NONE:            return "NONE";
        case SignalOutputState::GREEN:           return "GREEN";
        case SignalOutputState::DOUBLE_YELLOW:   return "DOUBLE_YELLOW";
        case SignalOutputState::YELLOW:          return "YELLOW";
        case SignalOutputState::RED:             return "RED";
        case SignalOutputState::SIGNAL_NOT_SEEN: return "SIGNAL_NOT_SEEN";
    }
    return "SIGNAL_NOT_SEEN";
}

const char* to_string(TonePattern p) {
    switch (p) {
        case TonePattern::NONE:                        return "NONE";
        case TonePattern::P1_OBSTACLE_ALT_1800_2400_4HZ: return "P1_OBSTACLE_ALT_1800_2400_4HZ";
        case TonePattern::P1_RED_ALT_800_1000_2HZ:     return "P1_RED_ALT_800_1000_2HZ";
        case TonePattern::P2_FAULT_500_TRIPLE_3S:      return "P2_FAULT_500_TRIPLE_3S";
        case TonePattern::P3_YELLOW_1000_1HZ:          return "P3_YELLOW_1000_1HZ";
        case TonePattern::P4_DOUBLE_YELLOW_1000_DBL_2S:return "P4_DOUBLE_YELLOW_1000_DBL_2S";
        case TonePattern::P5_GREEN_600_ONCE:           return "P5_GREEN_600_ONCE";
    }
    return "NONE";
}

SignalAspect parse_signal_aspect(const std::string& raw) {
    std::string u;
    u.reserve(raw.size());
    for (unsigned char c : raw) {
        u.push_back(static_cast<char>(std::toupper(c)));
    }
    if (u == "GREEN") return SignalAspect::GREEN;
    if (u == "DOUBLE_YELLOW" || u == "DOUBLEYELLOW" || u == "DY") return SignalAspect::DOUBLE_YELLOW;
    if (u == "YELLOW" || u == "AMBER") return SignalAspect::YELLOW;
    if (u == "RED" || u == "DANGER") return SignalAspect::RED;
    if (u == "UNCONFIRMED" || u == "UNKNOWN" || u == "NOT_SEEN" || u == "SIGNAL_NOT_SEEN") {
        return SignalAspect::UNCONFIRMED;
    }
    return SignalAspect::NONE;
}

SafetyWrapper::SafetyWrapper() {
    reset();
}

void SafetyWrapper::reset() {
    frame_seq_ = 0;
    has_prev_timestamp_ = false;
    prev_timestamp_ms_ = 0;
    vote_ring_.fill(0);
    vote_write_idx_ = 0;
    vote_fill_count_ = 0;
    obstacle_confirmed_ = false;
    last_confirmed_class_ = "NONE";
    last_confirmed_distance_m_ = 0.0;
    last_confirmed_offset_m_ = 0.0;
    stop_dwell_ms_ = 0;
    stopped_gate_active_ = false;
    fault_latched_ = false;
    fault_acknowledged_ = false;
    latched_fault_reason_ = "NONE";
    prev_fault_condition_ = false;
    prev_ack_input_ = false;
    prev_signal_state_ = SignalOutputState::NONE;
    prev_health_state_ = HealthState::NOMINAL;
    prev_obstacle_confirmed_ = false;
    prev_stopped_gate_ = false;
    prev_maintenance_mode_ = false;
    used_storage_gb_ = 1284.0;
}

SafetyOutput SafetyWrapper::process_frame(const SensorFrame& frame) {
    SafetyOutput out;
    out.timestamp_ms = frame.timestamp_ms;
    out.frame_seq = ++frame_seq_;

    uint64_t dt_ms = 0;
    if (has_prev_timestamp_ && frame.timestamp_ms >= prev_timestamp_ms_) {
        dt_ms = frame.timestamp_ms - prev_timestamp_ms_;
    } else if (has_prev_timestamp_) {
        dt_ms = 0; // guard against non-monotonic timestamps
    }
    // Cap dt to prevent giant synthetic jumps from distorting dwell math accidentally
    // while still honoring real scenario steps up to 10s.
    const uint64_t clamped_dt_ms = std::min<uint64_t>(dt_ms, 10000);
    has_prev_timestamp_ = true;
    prev_timestamp_ms_ = frame.timestamp_ms;

    // Sanitize basic continuous values
    const double speed_kmph = std::max(0.0, frame.speed_kmph);
    const double fog = std::clamp(frame.fog_density, 0.0, 1.0);
    const double bloom = std::clamp(frame.headlight_bloom, 0.0, 1.0);
    const double occlusion = std::clamp(frame.obstacle_occlusion_pct, 0.0, 100.0);
    const double opt_conf = std::clamp(frame.optical_confidence, 0.0, 1.0);
    const double thm_conf = std::clamp(frame.thermal_confidence, 0.0, 1.0);
    const double sig_conf = std::clamp(frame.signal_confidence, 0.0, 1.0);

    out.speed_kmph = speed_kmph;
    out.fog_density = fog;
    out.headlight_bloom = bloom;
    out.optical_blocked = frame.optical_blocked;
    out.thermal_blocked = frame.thermal_blocked;
    out.obstacle_occlusion_pct = occlusion;
    out.corridor_continuity = frame.corridor_continuity;
    out.track_curvature = frame.track_curvature;
    out.maintenance_test_mode = frame.maintenance_test_mode;
    out.fogpass_cue_active = frame.fogpass_cue_active;
    out.fogpass_distance_m = std::max(0.0, frame.fogpass_distance_m);

    // ------------------------------------------------------------------------
    // 1. Sensor & Link Health Evaluation
    // ------------------------------------------------------------------------
    OpticalState optical_state = OpticalState::OK;
    if (frame.optical_blocked) {
        optical_state = OpticalState::BLOCKED;
    } else if (bloom >= kGlareDegradeThreshold) {
        optical_state = OpticalState::GLARE_DEGRADED;
    } else if (fog >= kFogDegradeThreshold) {
        optical_state = OpticalState::FOG_DEGRADED;
    }

    const ThermalState thermal_state = frame.thermal_blocked ? ThermalState::BLOCKED : ThermalState::OK;
    const GnssState gnss_state = frame.gnss_valid ? GnssState::LOCKED : GnssState::LOST;

    out.optical_state = optical_state;
    out.thermal_state = thermal_state;
    out.gnss_state = gnss_state;

    const bool optical_usable = (optical_state == OpticalState::OK);
    const bool thermal_usable = (thermal_state == ThermalState::OK);
    const bool optical_degraded = (optical_state != OpticalState::OK);
    const bool dual_lens_blocked = (frame.optical_blocked && frame.thermal_blocked);

    // ------------------------------------------------------------------------
    // 2. AI Heartbeat Watchdog (> 500 ms) & Fault Latch / Acknowledge Logic
    // ------------------------------------------------------------------------
    const uint64_t hb_age = (frame.timestamp_ms >= frame.ai_heartbeat_ms)
                                ? (frame.timestamp_ms - frame.ai_heartbeat_ms)
                                : 0;
    const bool watchdog_tripped = (hb_age > kWatchdogTimeoutMs);
    out.heartbeat_age_ms = hb_age;
    out.watchdog_tripped = watchdog_tripped;

    const bool active_fault_condition = watchdog_tripped || dual_lens_blocked;
    std::string active_fault_reason = "NONE";
    if (watchdog_tripped && dual_lens_blocked) {
        active_fault_reason = "WATCHDOG_TIMEOUT_AND_DUAL_BLOCKAGE";
    } else if (watchdog_tripped) {
        active_fault_reason = "AI_WATCHDOG_TIMEOUT";
    } else if (dual_lens_blocked) {
        active_fault_reason = "DUAL_LENS_BLOCKAGE";
    }

    // Latch fault whenever a fault condition arises; reset ack on fresh fault edge
    if (active_fault_condition) {
        if (!prev_fault_condition_) {
            fault_acknowledged_ = false;
            out.event_log.push_back("FAULT LATCHED: " + active_fault_reason);
        }
        fault_latched_ = true;
        latched_fault_reason_ = active_fault_reason;
    }

    // Pilot Acknowledge handling (rising edge OR held ack while fault is latched)
    const bool ack_rising = frame.ack_fault && !prev_ack_input_;
    if (ack_rising && fault_latched_) {
        fault_acknowledged_ = true;
        out.event_log.push_back("P2 Fault acknowledged by Loco Pilot (P1 alerts remain unmuted)");
    }
    prev_ack_input_ = frame.ack_fault;

    // Clear latch only once fault condition has recovered AND pilot has acknowledged
    if (!active_fault_condition && fault_latched_ && fault_acknowledged_) {
        out.event_log.push_back("FAULT CLEARED after recovery + pilot acknowledgement");
        fault_latched_ = false;
        fault_acknowledged_ = false;
        latched_fault_reason_ = "NONE";
    }
    prev_fault_condition_ = active_fault_condition;

    out.fault_latched = fault_latched_;
    out.fault_acknowledged = fault_acknowledged_;
    out.fault_reason = fault_latched_ ? latched_fault_reason_ : "NONE";

    // Overall Health State
    if (fault_latched_) {
        out.health_state = HealthState::FAULT;
    } else if (optical_degraded || !thermal_usable || !frame.gnss_valid) {
        out.health_state = HealthState::DEGRADED;
    } else {
        out.health_state = HealthState::NOMINAL;
    }

    if (out.health_state != prev_health_state_) {
        out.event_log.push_back(std::string("HEALTH -> ") + to_string(out.health_state));
        prev_health_state_ = out.health_state;
    }

    if (frame.maintenance_test_mode != prev_maintenance_mode_) {
        out.event_log.push_back(frame.maintenance_test_mode
                                    ? "Maintenance Test Mode ENABLED (P1 safety remains active)"
                                    : "Maintenance Test Mode DISABLED");
        prev_maintenance_mode_ = frame.maintenance_test_mode;
    }

    // ------------------------------------------------------------------------
    // 3. Speed-Gate / STOPPED Dwell Timer (< 1 km/h for 3 s)
    // ------------------------------------------------------------------------
    if (speed_kmph < kStopSpeedThresholdKmph) {
        stop_dwell_ms_ += clamped_dt_ms;
        if (stop_dwell_ms_ >= kStopDwellMs) {
            stopped_gate_active_ = true;
        }
    } else {
        // Instant release on restart (>= 1 km/h)
        stop_dwell_ms_ = 0;
        stopped_gate_active_ = false;
    }
    out.stop_dwell_ms = stop_dwell_ms_;
    out.stopped_gate_active = stopped_gate_active_;

    if (stopped_gate_active_ != prev_stopped_gate_) {
        out.event_log.push_back(stopped_gate_active_
                                    ? "STOPPED speed-gate ENGAGED (3 s < 1 km/h): obstacle audio suppressed, SSD logging active"
                                    : "Speed-gate RELEASED (>= 1 km/h): obstacle audio armed immediately");
        prev_stopped_gate_ = stopped_gate_active_;
    }

    // ------------------------------------------------------------------------
    // 4. Obstacle Corridor Check (+/- 2.5 m) & 3/5 Temporal Voting
    // ------------------------------------------------------------------------
    const bool in_danger_zone = (std::abs(frame.obstacle_lateral_offset_m) <= kDangerZoneHalfWidthM);
    const bool has_candidate = (frame.obstacle_distance_m > 0.0) && in_danger_zone;

    const bool opt_hit_strong = optical_usable && frame.optical_obstacle_detected &&
                                (opt_conf >= kMinDetectionConfidence);
    const bool thm_hit_strong = thermal_usable && frame.thermal_obstacle_detected &&
                                (thm_conf >= kMinDetectionConfidence);

    // Continuity / occlusion hold: keeps valid alert alive during glare or 25% occlusion
    const bool occlusion_within_hold = (occlusion <= kMaxOcclusionHoldPct);
    const bool opt_hit_hold = (optical_state != OpticalState::BLOCKED) &&
                              frame.optical_obstacle_detected &&
                              (opt_conf >= kHoldDetectionConfidence);
    const bool thm_hit_hold = thermal_usable && frame.thermal_obstacle_detected &&
                              (thm_conf >= kHoldDetectionConfidence);

    int frame_vote = 0;
    std::string hold_reason = "NONE";

    if (has_candidate && !dual_lens_blocked) {
        if (opt_hit_strong && thm_hit_strong) {
            frame_vote = 1;
            hold_reason = "MULTI_SENSOR";
        } else if (thm_hit_strong) {
            frame_vote = 1;
            hold_reason = optical_degraded ? "THERMAL_HOLD" : "THERMAL_ONLY";
        } else if (opt_hit_strong) {
            frame_vote = 1;
            hold_reason = "OPTICAL_ONLY";
        } else if (obstacle_confirmed_ && frame.corridor_continuity && occlusion_within_hold &&
                   (thm_hit_hold || opt_hit_hold)) {
            frame_vote = 1;
            hold_reason = "OCCLUSION_CONTINUITY";
        }
    } else if (obstacle_confirmed_ && frame.corridor_continuity && occlusion_within_hold &&
               in_danger_zone && !dual_lens_blocked && (thm_hit_hold || opt_hit_hold)) {
        frame_vote = 1;
        hold_reason = "OCCLUSION_CONTINUITY";
    }

    // Push vote into 5-frame ring buffer
    vote_ring_[vote_write_idx_] = frame_vote;
    vote_write_idx_ = (vote_write_idx_ + 1) % kVoteWindowSize;
    if (vote_fill_count_ < kVoteWindowSize) {
        ++vote_fill_count_;
    }

    int vote_sum = 0;
    for (std::size_t i = 0; i < kVoteWindowSize; ++i) {
        // Export oldest -> newest for intuitive UI rendering
        const std::size_t idx = (vote_write_idx_ + i) % kVoteWindowSize;
        out.vote_history[i] = vote_ring_[idx];
        vote_sum += vote_ring_[idx];
    }

    out.obstacle_vote_count = vote_sum;
    obstacle_confirmed_ = (vote_sum >= kVoteThreshold);
    out.obstacle_confirmed = obstacle_confirmed_;
    out.in_danger_zone = in_danger_zone;

    if (frame_vote == 1) {
        last_confirmed_class_ = (frame.obstacle_class.empty() || frame.obstacle_class == "NONE")
                                    ? "OBSTACLE"
                                    : frame.obstacle_class;
        last_confirmed_distance_m_ = frame.obstacle_distance_m;
        last_confirmed_offset_m_ = frame.obstacle_lateral_offset_m;
    }

    if (obstacle_confirmed_) {
        out.obstacle_class = (frame.obstacle_class != "NONE" && !frame.obstacle_class.empty())
                                 ? frame.obstacle_class
                                 : last_confirmed_class_;
        out.obstacle_distance_m = (frame.obstacle_distance_m > 0.0)
                                      ? frame.obstacle_distance_m
                                      : last_confirmed_distance_m_;
        out.obstacle_lateral_offset_m = in_danger_zone ? frame.obstacle_lateral_offset_m
                                                       : last_confirmed_offset_m_;
        out.obstacle_hold_reason = stopped_gate_active_
                                       ? "STOPPED_GATE_LOGGED"
                                       : (hold_reason == "NONE" ? "CORRIDOR_PERSIST" : hold_reason);
    } else {
        out.obstacle_class = frame.obstacle_class;
        out.obstacle_distance_m = frame.obstacle_distance_m;
        out.obstacle_lateral_offset_m = frame.obstacle_lateral_offset_m;
        out.obstacle_hold_reason = hold_reason;
    }

    if (obstacle_confirmed_ && !prev_obstacle_confirmed_) {
        std::ostringstream oss;
        oss << "P1 OBSTACLE CONFIRMED (" << vote_sum << "/5 votes): "
            << out.obstacle_class << " at " << static_cast<int>(std::round(out.obstacle_distance_m))
            << " m (offset " << out.obstacle_lateral_offset_m << " m)";
        out.event_log.push_back(oss.str());
    } else if (!obstacle_confirmed_ && prev_obstacle_confirmed_) {
        out.event_log.push_back("Obstacle cleared from 3/5 voting window");
    }
    prev_obstacle_confirmed_ = obstacle_confirmed_;

    // ------------------------------------------------------------------------
    // 5. Signal Aspect & FogPASS "Signal not seen" Red-Equivalent Fallback
    // ------------------------------------------------------------------------
    SignalOutputState sig_out = SignalOutputState::NONE;
    std::string sig_label = "NO CUE";
    double effective_sig_conf = sig_conf;

    const bool fogpass_active = frame.gnss_valid && frame.fogpass_cue_active;

    if (frame.detected_signal == SignalAspect::RED && sig_conf >= 0.45 && !frame.optical_blocked) {
        sig_out = SignalOutputState::RED;
        sig_label = "RED SIGNAL";
    } else if (fogpass_active &&
               (frame.detected_signal == SignalAspect::UNCONFIRMED ||
                (frame.detected_signal == SignalAspect::NONE && frame.fogpass_distance_m <= 650.0) ||
                ((optical_degraded || sig_conf < kMinSignalConfidence) &&
                 frame.detected_signal != SignalAspect::GREEN))) {
        // Conservative fail-safe advisory: unconfirmed signal inside FogPASS cue -> Red equivalent
        sig_out = SignalOutputState::SIGNAL_NOT_SEEN;
        sig_label = "Signal not seen";
        effective_sig_conf = optical_degraded ? std::min(sig_conf, 0.35) : sig_conf;
    } else if (frame.detected_signal == SignalAspect::YELLOW &&
               !frame.optical_blocked && sig_conf >= kMinSignalConfidence) {
        sig_out = SignalOutputState::YELLOW;
        sig_label = "YELLOW (CAUTION)";
    } else if (frame.detected_signal == SignalAspect::DOUBLE_YELLOW &&
               !frame.optical_blocked && sig_conf >= kMinSignalConfidence) {
        sig_out = SignalOutputState::DOUBLE_YELLOW;
        sig_label = "DOUBLE YELLOW";
    } else if (frame.detected_signal == SignalAspect::GREEN &&
               !frame.optical_blocked && sig_conf >= kMinSignalConfidence) {
        sig_out = SignalOutputState::GREEN;
        sig_label = "GREEN (CLEAR)";
    } else if (fogpass_active) {
        // FogPASS cue active at distance, aspect not yet confirmed
        if (frame.fogpass_distance_m <= 650.0) {
            sig_out = SignalOutputState::SIGNAL_NOT_SEEN;
            sig_label = "Signal not seen";
        }
    }

    const bool green_edge = (sig_out == SignalOutputState::GREEN &&
                             prev_signal_state_ != SignalOutputState::GREEN);

    if (sig_out != prev_signal_state_) {
        if (sig_out == SignalOutputState::SIGNAL_NOT_SEEN) {
            out.event_log.push_back("P1 FALLBACK: FogPASS signal unconfirmed -> \"Signal not seen\" (Red-equivalent)");
        } else if (sig_out != SignalOutputState::NONE) {
            out.event_log.push_back(std::string("SIGNAL -> ") + sig_label);
        }
        prev_signal_state_ = sig_out;
    }

    out.signal_state = sig_out;
    out.signal_label = sig_label;
    out.signal_confidence = effective_sig_conf;

    // ------------------------------------------------------------------------
    // 6. Build Deterministic Alert Priority Queue
    //    INVARIANT: ack_fault ONLY affects P2 System Fault, NEVER P1 alerts!
    // ------------------------------------------------------------------------
    if (obstacle_confirmed_) {
        AlertItem a;
        a.id = "p1_obstacle";
        a.priority_tag = "P1";
        a.priority_rank = static_cast<int>(AlertPriority::P1_OBSTACLE);
        a.code = "OBSTACLE_IN_CORRIDOR";
        a.label = "P1 OBSTACLE";
        std::ostringstream msg;
        msg << out.obstacle_class << " at " << static_cast<int>(std::round(out.obstacle_distance_m))
            << " m inside ±2.5 m corridor";
        if (stopped_gate_active_) {
            msg << " [AUDIO SUPPRESSED - STOPPED]";
        } else if (out.obstacle_hold_reason == "THERMAL_HOLD") {
            msg << " [THERMAL HOLD]";
        } else if (out.obstacle_hold_reason == "OCCLUSION_CONTINUITY") {
            msg << " [CORRIDOR CONTINUITY]";
        }
        a.message = msg.str();
        a.tone_pattern = TonePattern::P1_OBSTACLE_ALT_1800_2400_4HZ;
        a.suppressed = stopped_gate_active_;
        a.audio_active = !stopped_gate_active_; // NEVER gated by fault_acknowledged_!
        a.acknowledged = false;
        a.latched = false;
        a.source = out.obstacle_hold_reason;
        a.distance_m = out.obstacle_distance_m;
        out.active_alerts.push_back(a);
    }

    if (sig_out == SignalOutputState::RED || sig_out == SignalOutputState::SIGNAL_NOT_SEEN) {
        AlertItem a;
        a.id = "p1_red_signal";
        a.priority_tag = "P1";
        a.priority_rank = static_cast<int>(AlertPriority::P1_RED_SIGNAL);
        a.code = (sig_out == SignalOutputState::SIGNAL_NOT_SEEN) ? "SIGNAL_NOT_SEEN" : "RED_SIGNAL";
        a.label = (sig_out == SignalOutputState::SIGNAL_NOT_SEEN) ? "P1 SIGNAL NOT SEEN" : "P1 RED SIGNAL";
        a.message = (sig_out == SignalOutputState::SIGNAL_NOT_SEEN)
                        ? "Signal not seen — Red-equivalent advisory (FogPASS fallback)"
                        : "Red signal detected ahead — Prepare to stop";
        a.tone_pattern = TonePattern::P1_RED_ALT_800_1000_2HZ;
        a.audio_active = true; // NEVER muted by fault_acknowledged_ or stopped gate!
        a.suppressed = false;
        a.acknowledged = false;
        a.latched = false;
        a.source = (sig_out == SignalOutputState::SIGNAL_NOT_SEEN) ? "FOGPASS_FALLBACK" : "SIGNAL_DETECTOR";
        a.distance_m = out.fogpass_cue_active ? out.fogpass_distance_m : -1.0;
        out.active_alerts.push_back(a);
    }

    if (fault_latched_) {
        AlertItem a;
        a.id = "p2_system_fault";
        a.priority_tag = "P2";
        a.priority_rank = static_cast<int>(AlertPriority::P2_SYSTEM_FAULT);
        a.code = "SYSTEM_FAULT";
        a.label = fault_acknowledged_ ? "P2 FAULT (ACKED)" : "P2 SYSTEM FAULT";
        a.message = "Fault: " + latched_fault_reason_ +
                    (fault_acknowledged_ ? " — Acknowledged by Loco Pilot" : " — Pilot Acknowledge Required");
        a.tone_pattern = TonePattern::P2_FAULT_500_TRIPLE_3S;
        a.audio_active = !fault_acknowledged_;
        a.suppressed = false;
        a.acknowledged = fault_acknowledged_;
        a.latched = true;
        a.source = watchdog_tripped ? "WATCHDOG" : "HEALTH_MONITOR";
        a.distance_m = -1.0;
        out.active_alerts.push_back(a);
    }

    if (sig_out == SignalOutputState::YELLOW) {
        AlertItem a;
        a.id = "p3_yellow";
        a.priority_tag = "P3";
        a.priority_rank = static_cast<int>(AlertPriority::P3_YELLOW);
        a.code = "YELLOW_SIGNAL";
        a.label = "P3 YELLOW";
        a.message = "Caution: Next signal at danger";
        a.tone_pattern = TonePattern::P3_YELLOW_1000_1HZ;
        a.audio_active = true;
        a.source = "SIGNAL_DETECTOR";
        a.distance_m = out.fogpass_cue_active ? out.fogpass_distance_m : -1.0;
        out.active_alerts.push_back(a);
    } else if (sig_out == SignalOutputState::DOUBLE_YELLOW) {
        AlertItem a;
        a.id = "p4_double_yellow";
        a.priority_tag = "P4";
        a.priority_rank = static_cast<int>(AlertPriority::P4_DOUBLE_YELLOW);
        a.code = "DOUBLE_YELLOW_SIGNAL";
        a.label = "P4 DOUBLE YELLOW";
        a.message = "Attention: Proceed prepared to pass next signal at restricted speed";
        a.tone_pattern = TonePattern::P4_DOUBLE_YELLOW_1000_DBL_2S;
        a.audio_active = true;
        a.source = "SIGNAL_DETECTOR";
        a.distance_m = out.fogpass_cue_active ? out.fogpass_distance_m : -1.0;
        out.active_alerts.push_back(a);
    } else if (sig_out == SignalOutputState::GREEN) {
        AlertItem a;
        a.id = "p5_green";
        a.priority_tag = "P5";
        a.priority_rank = static_cast<int>(AlertPriority::P5_GREEN);
        a.code = "GREEN_SIGNAL";
        a.label = "P5 GREEN";
        a.message = "Clear aspect confirmed";
        a.tone_pattern = TonePattern::P5_GREEN_600_ONCE;
        a.audio_active = green_edge;
        a.trigger_once = green_edge;
        a.source = "SIGNAL_DETECTOR";
        a.distance_m = out.fogpass_cue_active ? out.fogpass_distance_m : -1.0;
        out.active_alerts.push_back(a);
    }

    // Sort deterministically by priority_rank ascending
    std::sort(out.active_alerts.begin(), out.active_alerts.end(),
              [](const AlertItem& lhs, const AlertItem& rhs) {
                  return lhs.priority_rank < rhs.priority_rank;
              });

    // Select highest-priority alert with audio_active == true
    for (const auto& a : out.active_alerts) {
        if (a.audio_active) {
            out.primary_audio.code = a.code;
            out.primary_audio.priority_tag = a.priority_tag;
            out.primary_audio.label = a.label;
            out.primary_audio.tone_pattern = a.tone_pattern;
            out.primary_audio.trigger_once = a.trigger_once;
            out.primary_audio.message = a.message;
            break;
        }
    }

    // ------------------------------------------------------------------------
    // 7. End-to-End Latency Budget & 15-Day SSD RAID1 Storage Telemetry
    // ------------------------------------------------------------------------
    constexpr double kWrapperOverheadMs = 2.4;
    out.e2e_latency_ms = std::max(0.0, frame.processing_latency_ms) + kWrapperOverheadMs;
    out.latency_within_budget = (out.e2e_latency_ms < kMaxLatencyBudgetMs);

    const double bitrate_mbps = frame.active_end ? kActiveBitrateMbps : kIdleBitrateMbps;
    const double gb_per_sec = (bitrate_mbps / 8.0) / 1000.0; // decimal GB/s
    const double delta_sec = static_cast<double>(clamped_dt_ms) / 1000.0;
    used_storage_gb_ += gb_per_sec * delta_sec;
    // Wrap ring buffer once full (circular SSD RAID1 logging)
    if (used_storage_gb_ > kRaid1UsableGb) {
        used_storage_gb_ = kRaid1UsableGb * 0.2;
    }

    const double remaining_gb = std::max(0.0, kRaid1UsableGb - used_storage_gb_);
    const double gb_per_day = gb_per_sec * 86400.0;
    const double est_days = (gb_per_day > 0.0) ? (remaining_gb / gb_per_day) : 999.0;

    out.storage.active_end = frame.active_end;
    out.storage.mode_label = frame.active_end ? "ACTIVE_25.5_MBPS" : "IDLE_1_FPS";
    out.storage.bitrate_mbps = bitrate_mbps;
    out.storage.fps = frame.active_end ? 25.0 : 1.0;
    out.storage.raid1_usable_gb = kRaid1UsableGb;
    out.storage.used_gb = used_storage_gb_;
    out.storage.retention_days_target = kRetentionDaysTarget;
    out.storage.estimated_days_remaining = std::min(est_days, 180.0);
    out.storage.logging_active = true; // invariant: logging stays active even while STOPPED

    return out;
}

} // namespace rsaas
