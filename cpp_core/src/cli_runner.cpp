#include "safety_wrapper.hpp"

#include <cctype>
#include <cstdlib>
#include <iomanip>
#include <iostream>
#include <sstream>
#include <string>
#include <unordered_map>
#include <vector>

namespace {

// ============================================================================
// Minimal zero-dependency JSON helpers (sufficient for flat SensorFrame lines)
// ============================================================================
std::string trim(const std::string& s) {
    std::size_t a = 0;
    while (a < s.size() && std::isspace(static_cast<unsigned char>(s[a]))) ++a;
    std::size_t b = s.size();
    while (b > a && std::isspace(static_cast<unsigned char>(s[b - 1]))) --b;
    return s.substr(a, b - a);
}

std::string json_escape(const std::string& s) {
    std::string out;
    out.reserve(s.size() + 4);
    for (char c : s) {
        switch (c) {
            case '\"': out += "\\\""; break;
            case '\\': out += "\\\\"; break;
            case '\n': out += "\\n"; break;
            case '\r': out += "\\r"; break;
            case '\t': out += "\\t"; break;
            default:   out.push_back(c); break;
        }
    }
    return out;
}

std::unordered_map<std::string, std::string> parse_flat_json(const std::string& line) {
    std::unordered_map<std::string, std::string> kv;
    std::size_t i = 0;
    const std::size_t n = line.size();
    while (i < n) {
        while (i < n && line[i] != '\"') ++i;
        if (i >= n) break;
        ++i; // skip opening quote
        std::string key;
        while (i < n && line[i] != '\"') {
            if (line[i] == '\\' && i + 1 < n) ++i;
            key.push_back(line[i++]);
        }
        if (i >= n) break;
        ++i; // skip closing quote
        while (i < n && line[i] != ':') ++i;
        if (i >= n) break;
        ++i; // skip colon
        while (i < n && std::isspace(static_cast<unsigned char>(line[i]))) ++i;
        if (i >= n) break;

        std::string val;
        if (line[i] == '\"') {
            ++i;
            while (i < n && line[i] != '\"') {
                if (line[i] == '\\' && i + 1 < n) ++i;
                val.push_back(line[i++]);
            }
            if (i < n) ++i;
        } else {
            while (i < n && line[i] != ',' && line[i] != '}') {
                val.push_back(line[i++]);
            }
            val = trim(val);
        }
        kv[key] = val;
    }
    return kv;
}

bool to_bool(const std::string& s, bool fallback = false) {
    std::string l;
    l.reserve(s.size());
    for (unsigned char c : s) l.push_back(static_cast<char>(std::tolower(c)));
    if (l == "true" || l == "1" || l == "yes") return true;
    if (l == "false" || l == "0" || l == "no") return false;
    return fallback;
}

double to_double(const std::string& s, double fallback = 0.0) {
    try {
        return std::stod(s);
    } catch (...) {
        return fallback;
    }
}

uint64_t to_u64(const std::string& s, uint64_t fallback = 0) {
    try {
        return static_cast<uint64_t>(std::stoull(s));
    } catch (...) {
        return fallback;
    }
}

// Supports both JSON object line and CSV line:
// CSV order:
// timestamp_ms,speed_kmph,ai_heartbeat_ms,gnss_valid,fogpass_cue_active,fogpass_distance_m,
// detected_signal,signal_confidence,optical_obstacle_detected,thermal_obstacle_detected,
// obstacle_distance_m,obstacle_lateral_offset_m,optical_confidence,thermal_confidence,
// obstacle_occlusion_pct,corridor_continuity,obstacle_class,fog_density,headlight_bloom,
// optical_blocked,thermal_blocked,processing_latency_ms,track_curvature,ack_fault,
// maintenance_test_mode,active_end
bool parse_csv_line(const std::string& line, rsaas::SensorFrame& f) {
    std::vector<std::string> cols;
    std::stringstream ss(line);
    std::string cell;
    while (std::getline(ss, cell, ',')) {
        cols.push_back(trim(cell));
    }
    if (cols.size() < 20) return false;
    f.timestamp_ms = to_u64(cols[0]);
    f.speed_kmph = to_double(cols[1]);
    f.ai_heartbeat_ms = to_u64(cols[2]);
    f.gnss_valid = to_bool(cols[3], true);
    f.fogpass_cue_active = to_bool(cols[4], false);
    f.fogpass_distance_m = to_double(cols[5], 2000.0);
    f.detected_signal = rsaas::parse_signal_aspect(cols[6]);
    f.signal_confidence = to_double(cols[7], 0.0);
    f.optical_obstacle_detected = to_bool(cols[8], false);
    f.thermal_obstacle_detected = to_bool(cols[9], false);
    f.obstacle_distance_m = to_double(cols[10], 0.0);
    f.obstacle_lateral_offset_m = to_double(cols[11], 0.0);
    f.optical_confidence = to_double(cols[12], 0.0);
    f.thermal_confidence = to_double(cols[13], 0.0);
    f.obstacle_occlusion_pct = to_double(cols[14], 0.0);
    f.corridor_continuity = to_bool(cols[15], true);
    f.obstacle_class = cols[16];
    f.fog_density = to_double(cols[17], 0.0);
    f.headlight_bloom = to_double(cols[18], 0.0);
    f.optical_blocked = to_bool(cols[19], false);
    if (cols.size() > 20) f.thermal_blocked = to_bool(cols[20], false);
    if (cols.size() > 21) f.processing_latency_ms = to_double(cols[21], 65.0);
    if (cols.size() > 22) f.track_curvature = to_double(cols[22], 0.0);
    if (cols.size() > 23) f.ack_fault = to_bool(cols[23], false);
    if (cols.size() > 24) f.maintenance_test_mode = to_bool(cols[24], false);
    if (cols.size() > 25) f.active_end = to_bool(cols[25], true);
    return true;
}

bool parse_json_frame(const std::string& line, rsaas::SensorFrame& f, bool& should_reset) {
    auto kv = parse_flat_json(line);
    if (kv.empty()) return false;
    auto has = [&](const char* k) { return kv.find(k) != kv.end(); };

    if (has("command") && kv["command"] == "reset") {
        should_reset = true;
        return true;
    }
    if (has("reset") && to_bool(kv["reset"], false)) {
        should_reset = true;
    }

    if (has("timestamp_ms")) f.timestamp_ms = to_u64(kv["timestamp_ms"]);
    if (has("speed_kmph")) f.speed_kmph = to_double(kv["speed_kmph"]);
    if (has("ai_heartbeat_ms")) f.ai_heartbeat_ms = to_u64(kv["ai_heartbeat_ms"]);
    if (has("gnss_valid")) f.gnss_valid = to_bool(kv["gnss_valid"], true);
    if (has("fogpass_cue_active")) f.fogpass_cue_active = to_bool(kv["fogpass_cue_active"]);
    if (has("fogpass_distance_m")) f.fogpass_distance_m = to_double(kv["fogpass_distance_m"], 2000.0);
    if (has("detected_signal")) f.detected_signal = rsaas::parse_signal_aspect(kv["detected_signal"]);
    if (has("signal_confidence")) f.signal_confidence = to_double(kv["signal_confidence"]);
    if (has("optical_obstacle_detected")) f.optical_obstacle_detected = to_bool(kv["optical_obstacle_detected"]);
    if (has("thermal_obstacle_detected")) f.thermal_obstacle_detected = to_bool(kv["thermal_obstacle_detected"]);
    if (has("obstacle_distance_m")) f.obstacle_distance_m = to_double(kv["obstacle_distance_m"]);
    if (has("obstacle_lateral_offset_m")) f.obstacle_lateral_offset_m = to_double(kv["obstacle_lateral_offset_m"]);
    if (has("optical_confidence")) f.optical_confidence = to_double(kv["optical_confidence"]);
    if (has("thermal_confidence")) f.thermal_confidence = to_double(kv["thermal_confidence"]);
    if (has("obstacle_occlusion_pct")) f.obstacle_occlusion_pct = to_double(kv["obstacle_occlusion_pct"]);
    if (has("corridor_continuity")) f.corridor_continuity = to_bool(kv["corridor_continuity"], true);
    if (has("obstacle_class")) f.obstacle_class = kv["obstacle_class"];
    if (has("fog_density")) f.fog_density = to_double(kv["fog_density"]);
    if (has("headlight_bloom")) f.headlight_bloom = to_double(kv["headlight_bloom"]);
    if (has("optical_blocked")) f.optical_blocked = to_bool(kv["optical_blocked"]);
    if (has("thermal_blocked")) f.thermal_blocked = to_bool(kv["thermal_blocked"]);
    if (has("processing_latency_ms")) f.processing_latency_ms = to_double(kv["processing_latency_ms"], 65.0);
    if (has("track_curvature")) f.track_curvature = to_double(kv["track_curvature"], 0.0);
    if (has("ack_fault")) f.ack_fault = to_bool(kv["ack_fault"]);
    if (has("maintenance_test_mode")) f.maintenance_test_mode = to_bool(kv["maintenance_test_mode"]);
    if (has("active_end")) f.active_end = to_bool(kv["active_end"], true);
    return true;
}

std::string serialize_output_json(const rsaas::SafetyOutput& o) {
    std::ostringstream s;
    s << std::fixed << std::setprecision(2);
    s << "{"
      << "\"timestamp_ms\":" << o.timestamp_ms << ","
      << "\"frame_seq\":" << o.frame_seq << ","
      << "\"health_state\":\"" << rsaas::to_string(o.health_state) << "\","
      << "\"optical_state\":\"" << rsaas::to_string(o.optical_state) << "\","
      << "\"thermal_state\":\"" << rsaas::to_string(o.thermal_state) << "\","
      << "\"gnss_state\":\"" << rsaas::to_string(o.gnss_state) << "\","
      << "\"speed_kmph\":" << o.speed_kmph << ","
      << "\"stopped_gate_active\":" << (o.stopped_gate_active ? "true" : "false") << ","
      << "\"stop_dwell_ms\":" << o.stop_dwell_ms << ","
      << "\"corridor_half_width_m\":" << o.corridor_half_width_m << ","
      << "\"in_danger_zone\":" << (o.in_danger_zone ? "true" : "false") << ","
      << "\"obstacle_distance_m\":" << o.obstacle_distance_m << ","
      << "\"obstacle_lateral_offset_m\":" << o.obstacle_lateral_offset_m << ","
      << "\"obstacle_class\":\"" << json_escape(o.obstacle_class) << "\","
      << "\"obstacle_occlusion_pct\":" << o.obstacle_occlusion_pct << ","
      << "\"corridor_continuity\":" << (o.corridor_continuity ? "true" : "false") << ","
      << "\"track_curvature\":" << o.track_curvature << ","
      << "\"obstacle_vote_count\":" << o.obstacle_vote_count << ","
      << "\"obstacle_vote_window\":" << o.obstacle_vote_window << ","
      << "\"obstacle_vote_threshold\":" << o.obstacle_vote_threshold << ","
      << "\"obstacle_confirmed\":" << (o.obstacle_confirmed ? "true" : "false") << ","
      << "\"obstacle_hold_reason\":\"" << json_escape(o.obstacle_hold_reason) << "\","
      << "\"vote_history\":[";
    for (std::size_t i = 0; i < o.vote_history.size(); ++i) {
        if (i) s << ",";
        s << o.vote_history[i];
    }
    s << "],"
      << "\"signal_state\":\"" << rsaas::to_string(o.signal_state) << "\","
      << "\"signal_label\":\"" << json_escape(o.signal_label) << "\","
      << "\"signal_confidence\":" << o.signal_confidence << ","
      << "\"fogpass_cue_active\":" << (o.fogpass_cue_active ? "true" : "false") << ","
      << "\"fogpass_distance_m\":" << o.fogpass_distance_m << ","
      << "\"watchdog_tripped\":" << (o.watchdog_tripped ? "true" : "false") << ","
      << "\"heartbeat_age_ms\":" << o.heartbeat_age_ms << ","
      << "\"fault_latched\":" << (o.fault_latched ? "true" : "false") << ","
      << "\"fault_acknowledged\":" << (o.fault_acknowledged ? "true" : "false") << ","
      << "\"fault_reason\":\"" << json_escape(o.fault_reason) << "\","
      << "\"maintenance_test_mode\":" << (o.maintenance_test_mode ? "true" : "false") << ","
      << "\"fog_density\":" << o.fog_density << ","
      << "\"headlight_bloom\":" << o.headlight_bloom << ","
      << "\"optical_blocked\":" << (o.optical_blocked ? "true" : "false") << ","
      << "\"thermal_blocked\":" << (o.thermal_blocked ? "true" : "false") << ","
      << "\"e2e_latency_ms\":" << o.e2e_latency_ms << ","
      << "\"latency_within_budget\":" << (o.latency_within_budget ? "true" : "false") << ","
      << "\"storage\":{"
      << "\"active_end\":" << (o.storage.active_end ? "true" : "false") << ","
      << "\"mode_label\":\"" << json_escape(o.storage.mode_label) << "\","
      << "\"bitrate_mbps\":" << o.storage.bitrate_mbps << ","
      << "\"fps\":" << o.storage.fps << ","
      << "\"raid1_usable_gb\":" << o.storage.raid1_usable_gb << ","
      << "\"used_gb\":" << o.storage.used_gb << ","
      << "\"retention_days_target\":" << o.storage.retention_days_target << ","
      << "\"estimated_days_remaining\":" << o.storage.estimated_days_remaining << ","
      << "\"logging_active\":" << (o.storage.logging_active ? "true" : "false")
      << "},"
      << "\"primary_audio\":{"
      << "\"code\":\"" << json_escape(o.primary_audio.code) << "\","
      << "\"priority_tag\":\"" << json_escape(o.primary_audio.priority_tag) << "\","
      << "\"label\":\"" << json_escape(o.primary_audio.label) << "\","
      << "\"tone_pattern\":\"" << rsaas::to_string(o.primary_audio.tone_pattern) << "\","
      << "\"trigger_once\":" << (o.primary_audio.trigger_once ? "true" : "false") << ","
      << "\"message\":\"" << json_escape(o.primary_audio.message) << "\""
      << "},"
      << "\"active_alerts\":[";
    for (std::size_t i = 0; i < o.active_alerts.size(); ++i) {
        const auto& a = o.active_alerts[i];
        if (i) s << ",";
        s << "{"
          << "\"id\":\"" << json_escape(a.id) << "\","
          << "\"priority_tag\":\"" << json_escape(a.priority_tag) << "\","
          << "\"priority_rank\":" << a.priority_rank << ","
          << "\"code\":\"" << json_escape(a.code) << "\","
          << "\"label\":\"" << json_escape(a.label) << "\","
          << "\"message\":\"" << json_escape(a.message) << "\","
          << "\"tone_pattern\":\"" << rsaas::to_string(a.tone_pattern) << "\","
          << "\"audio_active\":" << (a.audio_active ? "true" : "false") << ","
          << "\"trigger_once\":" << (a.trigger_once ? "true" : "false") << ","
          << "\"suppressed\":" << (a.suppressed ? "true" : "false") << ","
          << "\"acknowledged\":" << (a.acknowledged ? "true" : "false") << ","
          << "\"latched\":" << (a.latched ? "true" : "false") << ","
          << "\"source\":\"" << json_escape(a.source) << "\","
          << "\"distance_m\":" << a.distance_m
          << "}";
    }
    s << "],"
      << "\"event_log\":[";
    for (std::size_t i = 0; i < o.event_log.size(); ++i) {
        if (i) s << ",";
        s << "\"" << json_escape(o.event_log[i]) << "\"";
    }
    s << "],"
      << "\"invariant_flags\":{"
      << "\"ack_cannot_mute_p1\":" << (o.inv_ack_cannot_mute_p1 ? "true" : "false") << ","
      << "\"danger_zone_m\":" << rsaas::kDangerZoneHalfWidthM << ","
      << "\"logging_always_active_when_stopped\":" << (o.inv_logging_always_active_when_stopped ? "true" : "false") << ","
      << "\"red_fallback_on_unconfirmed\":" << (o.inv_red_fallback_on_unconfirmed ? "true" : "false") << ","
      << "\"watchdog_limit_ms\":" << rsaas::kWatchdogTimeoutMs
      << "}"
      << "}";
    return s.str();
}

} // namespace

int main() {
    std::ios::sync_with_stdio(false);
    std::cin.tie(nullptr);

    rsaas::SafetyWrapper wrapper;
    std::string raw_line;

    while (std::getline(std::cin, raw_line)) {
        const std::string line = trim(raw_line);
        if (line.empty()) continue;

        rsaas::SensorFrame frame;
        bool should_reset = false;
        bool ok = false;

        if (line.front() == '{') {
            ok = parse_json_frame(line, frame, should_reset);
            if (ok && should_reset) {
                wrapper.reset();
                // Pure reset command returns ACK line
                if (line.find("\"command\"") != std::string::npos) {
                    std::cout << "{\"ok\":true,\"event\":\"RESET\"}\n" << std::flush;
                    continue;
                }
            }
        } else {
            ok = parse_csv_line(line, frame);
        }

        if (!ok) {
            std::cout << "{\"ok\":false,\"error\":\"Invalid SensorFrame line\"}\n" << std::flush;
            continue;
        }

        const auto output = wrapper.process_frame(frame);
        std::cout << serialize_output_json(output) << "\n" << std::flush;
    }

    return 0;
}
