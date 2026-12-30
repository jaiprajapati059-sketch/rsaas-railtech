#include "safety_wrapper.hpp"

#include <cstdlib>
#include <iostream>
#include <string>

using namespace rsaas;

namespace {

int g_passed = 0;
int g_failed = 0;

void check(bool cond, const std::string& name) {
    if (cond) {
        ++g_passed;
        std::cout << "[PASS] " << name << "\n";
    } else {
        ++g_failed;
        std::cerr << "[FAIL] " << name << "\n";
    }
}

SensorFrame make_clear_frame(uint64_t ts_ms, double speed_kmph = 160.0) {
    SensorFrame f;
    f.timestamp_ms = ts_ms;
    f.ai_heartbeat_ms = ts_ms;
    f.speed_kmph = speed_kmph;
    f.gnss_valid = true;
    f.processing_latency_ms = 55.0;
    f.active_end = true;
    return f;
}

void test_danger_zone_and_3of5_voting() {
    SafetyWrapper w;

    // Object OUTSIDE 2.5 m corridor (3.1 m offset) must NEVER trigger obstacle alert
    for (int i = 0; i < 6; ++i) {
        auto f = make_clear_frame(static_cast<uint64_t>(i * 200));
        f.optical_obstacle_detected = true;
        f.thermal_obstacle_detected = true;
        f.obstacle_distance_m = 600.0;
        f.obstacle_lateral_offset_m = 3.1;
        f.optical_confidence = 0.95;
        f.thermal_confidence = 0.95;
        f.obstacle_class = "HUMAN";
        auto o = w.process_frame(f);
        check(!o.obstacle_confirmed, "Outside 2.5m corridor ignored frame " + std::to_string(i));
    }

    // Object INSIDE 2.5 m corridor triggers on exact 3rd vote
    w.reset();
    for (int i = 0; i < 3; ++i) {
        auto f = make_clear_frame(static_cast<uint64_t>(i * 200));
        f.optical_obstacle_detected = true;
        f.thermal_obstacle_detected = true;
        f.obstacle_distance_m = 1000.0;
        f.obstacle_lateral_offset_m = 0.8;
        f.optical_confidence = 0.9;
        f.thermal_confidence = 0.9;
        f.obstacle_class = "HUMAN";
        auto o = w.process_frame(f);
        if (i < 2) {
            check(!o.obstacle_confirmed, "3/5 vote does not fire early at vote " + std::to_string(i + 1));
        } else {
            check(o.obstacle_confirmed, "3/5 vote confirms obstacle at vote 3");
            check(o.primary_audio.tone_pattern == TonePattern::P1_OBSTACLE_ALT_1800_2400_4HZ,
                  "P1 obstacle tone pattern selected");
        }
    }
}

void test_dense_fog_thermal_hold_and_red_fallback() {
    SafetyWrapper w;
    SafetyOutput o;
    for (int i = 0; i < 4; ++i) {
        auto f = make_clear_frame(static_cast<uint64_t>(i * 200), 75.0);
        f.fog_density = 0.85;
        f.fogpass_cue_active = true;
        f.fogpass_distance_m = 450.0;
        f.detected_signal = SignalAspect::UNCONFIRMED;
        f.signal_confidence = 0.20;
        f.optical_obstacle_detected = false;
        f.optical_confidence = 0.15;
        f.thermal_obstacle_detected = true;
        f.thermal_confidence = 0.88;
        f.obstacle_distance_m = 320.0;
        f.obstacle_lateral_offset_m = -1.2;
        f.obstacle_class = "HUMAN";
        o = w.process_frame(f);
    }

    check(o.health_state == HealthState::DEGRADED, "Dense fog sets health DEGRADED");
    check(o.optical_state == OpticalState::FOG_DEGRADED, "Optical flagged FOG_DEGRADED");
    check(o.obstacle_confirmed && o.obstacle_hold_reason == "THERMAL_HOLD",
          "Thermal holds P1 obstacle alert through dense fog");
    check(o.signal_state == SignalOutputState::SIGNAL_NOT_SEEN,
          "Unconfirmed FogPASS cue emits Signal not seen (Red-equivalent)");
    check(o.active_alerts.size() >= 2 &&
              o.active_alerts[0].code == "OBSTACLE_IN_CORRIDOR" &&
              o.active_alerts[1].code == "SIGNAL_NOT_SEEN",
          "Priority queue orders P1 obstacle ahead of P1 Signal not seen");
}

void test_headlight_bloom_and_25pct_occlusion() {
    SafetyWrapper w;
    // Establish alert in clear conditions
    for (int i = 0; i < 3; ++i) {
        auto f = make_clear_frame(static_cast<uint64_t>(i * 200), 110.0);
        f.optical_obstacle_detected = true;
        f.thermal_obstacle_detected = true;
        f.obstacle_distance_m = 520.0;
        f.obstacle_lateral_offset_m = 0.4;
        f.optical_confidence = 0.9;
        f.thermal_confidence = 0.9;
        f.obstacle_class = "CATTLE";
        w.process_frame(f);
    }

    // Spike headlight bloom + 25% occlusion while keeping corridor continuity
    SafetyOutput o;
    for (int i = 3; i < 8; ++i) {
        auto f = make_clear_frame(static_cast<uint64_t>(i * 200), 110.0);
        f.headlight_bloom = 0.92;
        f.obstacle_occlusion_pct = 25.0;
        f.corridor_continuity = true;
        f.optical_obstacle_detected = true;
        f.optical_confidence = 0.25;
        f.thermal_obstacle_detected = true;
        f.thermal_confidence = 0.38; // lowered confidence under partial occlusion
        f.obstacle_distance_m = 410.0;
        f.obstacle_lateral_offset_m = 0.5;
        f.obstacle_class = "CATTLE";
        o = w.process_frame(f);
    }
    check(o.optical_state == OpticalState::GLARE_DEGRADED, "Headlight bloom flags GLARE_DEGRADED");
    check(o.obstacle_confirmed, "Obstacle alert stays alive under headlight bloom + 25% occlusion");
    check(o.obstacle_hold_reason == "OCCLUSION_CONTINUITY",
          "Hold reason records OCCLUSION_CONTINUITY");
}

void test_stopped_speed_gate_and_instant_restart() {
    SafetyWrapper w;
    // Build obstacle confirmation while slowing
    SafetyOutput o;
    for (int i = 0; i < 4; ++i) {
        auto f = make_clear_frame(static_cast<uint64_t>(i * 1000), 0.2);
        f.optical_obstacle_detected = true;
        f.thermal_obstacle_detected = true;
        f.obstacle_distance_m = 180.0;
        f.obstacle_lateral_offset_m = 0.0;
        f.optical_confidence = 0.92;
        f.thermal_confidence = 0.92;
        f.obstacle_class = "HUMAN";
        o = w.process_frame(f);
    }
    // Dwell at ts=3000 is exactly 3000 ms (< 1 km/h)
    check(o.stopped_gate_active, "STOPPED gate engages after 3s dwell below 1 km/h");
    check(o.obstacle_confirmed, "Obstacle stays confirmed/tracked while STOPPED");
    check(o.primary_audio.code == "SILENT", "Obstacle audio suppressed while STOPPED");
    check(o.storage.logging_active, "SSD RAID1 logging stays active while STOPPED");

    // Restart above 1 km/h -> instant audio alert!
    auto restart = make_clear_frame(4000, 3.5);
    restart.optical_obstacle_detected = true;
    restart.thermal_obstacle_detected = true;
    restart.obstacle_distance_m = 175.0;
    restart.obstacle_lateral_offset_m = 0.0;
    restart.optical_confidence = 0.92;
    restart.thermal_confidence = 0.92;
    restart.obstacle_class = "HUMAN";
    auto ro = w.process_frame(restart);
    check(!ro.stopped_gate_active, "STOPPED gate releases immediately above 1 km/h");
    check(ro.primary_audio.code == "OBSTACLE_IN_CORRIDOR",
          "Obstacle audio resumes instantly on restart");
}

void test_watchdog_trip_and_ack_does_not_mute_p1() {
    SafetyWrapper w;
    // Establish P1 Obstacle AND P1 Red signal while freezing AI heartbeat > 500 ms
    SafetyOutput o;
    for (int i = 0; i < 4; ++i) {
        auto f = make_clear_frame(static_cast<uint64_t>(1000 + i * 250), 90.0);
        f.ai_heartbeat_ms = 900; // age reaches 850 ms (> 500 ms)
        f.optical_obstacle_detected = true;
        f.thermal_obstacle_detected = true;
        f.obstacle_distance_m = 450.0;
        f.obstacle_lateral_offset_m = 0.2;
        f.optical_confidence = 0.9;
        f.thermal_confidence = 0.9;
        f.obstacle_class = "VEHICLE";
        f.detected_signal = SignalAspect::RED;
        f.signal_confidence = 0.95;
        o = w.process_frame(f);
    }
    check(o.watchdog_tripped && o.fault_latched, "Watchdog trips and latches fault > 500ms");
    check(o.health_state == HealthState::FAULT, "Health becomes FAULT on watchdog trip");

    // Pilot presses Acknowledge while P1 obstacle & Red remain active
    auto ack = make_clear_frame(2000, 90.0);
    ack.ai_heartbeat_ms = 900;
    ack.ack_fault = true;
    ack.optical_obstacle_detected = true;
    ack.thermal_obstacle_detected = true;
    ack.obstacle_distance_m = 420.0;
    ack.obstacle_lateral_offset_m = 0.2;
    ack.optical_confidence = 0.9;
    ack.thermal_confidence = 0.9;
    ack.obstacle_class = "VEHICLE";
    ack.detected_signal = SignalAspect::RED;
    ack.signal_confidence = 0.95;
    auto ao = w.process_frame(ack);

    check(ao.fault_acknowledged, "P2 fault acknowledged");
    check(ao.primary_audio.code == "OBSTACLE_IN_CORRIDOR",
          "CRITICAL: Fault ack MUST NOT mute active P1 obstacle alert");

    bool red_audio_still_active = false;
    bool p2_audio_muted = false;
    for (const auto& a : ao.active_alerts) {
        if (a.code == "RED_SIGNAL") red_audio_still_active = a.audio_active;
        if (a.code == "SYSTEM_FAULT") p2_audio_muted = !a.audio_active && a.acknowledged;
    }
    check(red_audio_still_active, "CRITICAL: Fault ack MUST NOT mute active P1 Red alert");
    check(p2_audio_muted, "P2 fault audio silenced after Pilot Acknowledge");
}

void test_signal_taxonomy_and_green_oneshot() {
    SafetyWrapper w;
    auto fy = make_clear_frame(100, 80.0);
    fy.detected_signal = SignalAspect::YELLOW;
    fy.signal_confidence = 0.9;
    auto oy = w.process_frame(fy);
    check(oy.primary_audio.tone_pattern == TonePattern::P3_YELLOW_1000_1HZ, "P3 Yellow tone");

    auto fdy = make_clear_frame(300, 100.0);
    fdy.detected_signal = SignalAspect::DOUBLE_YELLOW;
    fdy.signal_confidence = 0.9;
    auto ody = w.process_frame(fdy);
    check(ody.primary_audio.tone_pattern == TonePattern::P4_DOUBLE_YELLOW_1000_DBL_2S,
          "P4 Double Yellow tone");

    auto fg1 = make_clear_frame(500, 120.0);
    fg1.detected_signal = SignalAspect::GREEN;
    fg1.signal_confidence = 0.95;
    auto og1 = w.process_frame(fg1);
    check(og1.primary_audio.tone_pattern == TonePattern::P5_GREEN_600_ONCE &&
              og1.primary_audio.trigger_once,
          "P5 Green chimes once on entry");

    auto fg2 = make_clear_frame(700, 120.0);
    fg2.detected_signal = SignalAspect::GREEN;
    fg2.signal_confidence = 0.95;
    auto og2 = w.process_frame(fg2);
    check(og2.primary_audio.code == "SILENT", "P5 Green does not repeat continuously");
}

void test_storage_and_latency_budget() {
    SafetyWrapper w;
    auto f_act = make_clear_frame(100, 120.0);
    f_act.active_end = true;
    f_act.processing_latency_ms = 120.0;
    auto o_act = w.process_frame(f_act);
    check(o_act.storage.bitrate_mbps == 25.5, "Active cab records at 25.5 Mbps");
    check(o_act.latency_within_budget && o_act.e2e_latency_ms < 500.0,
          "Latency within < 0.5 s budget");

    auto f_idle = make_clear_frame(300, 0.0);
    f_idle.active_end = false;
    auto o_idle = w.process_frame(f_idle);
    check(o_idle.storage.fps == 1.0 && o_idle.storage.bitrate_mbps < 2.0,
          "Idle cab records at 1 fps");
}

} // namespace

int main() {
    test_danger_zone_and_3of5_voting();
    test_dense_fog_thermal_hold_and_red_fallback();
    test_headlight_bloom_and_25pct_occlusion();
    test_stopped_speed_gate_and_instant_restart();
    test_watchdog_trip_and_ack_does_not_mute_p1();
    test_signal_taxonomy_and_green_oneshot();
    test_storage_and_latency_budget();

    std::cout << "\nSummary: " << g_passed << " passed, " << g_failed << " failed.\n";
    return g_failed == 0 ? EXIT_SUCCESS : EXIT_FAILURE;
}
