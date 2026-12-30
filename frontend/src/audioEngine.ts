import { TonePattern } from "./types";

/**
 * Real-time Web Audio Synthesizer matching the exact RSAAS Audio Taxonomy:
 * - P1 Obstacle:            1800/2400 Hz alternating, 4/s
 * - P1 Red / Not Seen:      800/1000 Hz alternating, 2/s
 * - P2 System Fault:        500 Hz triple burst every 3 s until acknowledged
 * - P3 Yellow:              1000 Hz, 1/s
 * - P4 Double Yellow:       1000 Hz double beep every 2 s
 * - P5 Green:               600 Hz soft chime once
 */

export const TONE_SPECS: Record<
  TonePattern,
  { freqLabel: string; cadenceLabel: string; color: string }
> = {
  NONE: { freqLabel: "Silent", cadenceLabel: "—", color: "#8B929B" },
  P1_OBSTACLE_ALT_1800_2400_4HZ: {
    freqLabel: "1800 / 2400 Hz alt",
    cadenceLabel: "4/s",
    color: "#E03E36",
  },
  P1_RED_ALT_800_1000_2HZ: {
    freqLabel: "800 / 1000 Hz alt",
    cadenceLabel: "2/s",
    color: "#E03E36",
  },
  P2_FAULT_500_TRIPLE_3S: {
    freqLabel: "500 Hz triple burst",
    cadenceLabel: "every 3 s",
    color: "#E59A24",
  },
  P3_YELLOW_1000_1HZ: {
    freqLabel: "1000 Hz pulse",
    cadenceLabel: "1/s",
    color: "#F2B705",
  },
  P4_DOUBLE_YELLOW_1000_DBL_2S: {
    freqLabel: "1000 Hz double beep",
    cadenceLabel: "every 2 s",
    color: "#F2B705",
  },
  P5_GREEN_600_ONCE: {
    freqLabel: "600 Hz soft chime",
    cadenceLabel: "once",
    color: "#2EB67D",
  },
};

export class RsaasAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private timer: number | null = null;
  private currentPattern: TonePattern = "NONE";
  private stepIndex = 0;
  private armed = false;
  private volume = 0.24;

  public isArmed(): boolean {
    return this.armed;
  }

  public unlock(): void {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.volume;
      this.masterGain.connect(this.ctx.destination);
    }
    if (this.ctx.state === "suspended") {
      this.ctx.resume().catch(() => {});
    }
    this.armed = true;
    // Re-trigger active pattern cleanly if already set
    const active = this.currentPattern;
    this.stopTimer();
    if (active !== "NONE" && active !== "P5_GREEN_600_ONCE") {
      this.startPattern(active);
    }
  }

  public mute(): void {
    this.armed = false;
    this.stopTimer();
  }

  public setVolume(v: number): void {
    this.volume = Math.max(0, Math.min(1, v));
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.02);
    }
  }

  private playTone(
    freq: number,
    durationSec: number,
    type: OscillatorType = "sine",
    gainScale = 1.0,
    delaySec = 0
  ): void {
    if (!this.ctx || !this.masterGain || !this.armed) return;
    if (this.ctx.state === "suspended") {
      this.ctx.resume().catch(() => {});
    }
    const now = this.ctx.currentTime + delaySec;
    const osc = this.ctx.createOscillator();
    const env = this.ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);

    // Smooth click-free envelope
    env.gain.setValueAtTime(0.0001, now);
    env.gain.exponentialRampToValueAtTime(Math.max(0.001, gainScale), now + 0.012);
    env.gain.setValueAtTime(Math.max(0.001, gainScale), now + Math.max(0.02, durationSec - 0.02));
    env.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

    osc.connect(env);
    env.connect(this.masterGain);

    osc.start(now);
    osc.stop(now + durationSec + 0.01);
  }

  private stopTimer(): void {
    if (this.timer !== null) {
      window.clearInterval(this.timer);
      this.timer = null;
    }
  }

  private startPattern(pattern: TonePattern): void {
    this.stepIndex = 0;

    if (pattern === "P1_OBSTACLE_ALT_1800_2400_4HZ") {
      // 4 alternations per second -> every 250 ms
      const fire = () => {
        const freq = this.stepIndex % 2 === 0 ? 1800 : 2400;
        this.playTone(freq, 0.19, "triangle", 1.0);
        this.stepIndex++;
      };
      fire();
      this.timer = window.setInterval(fire, 250);
    } else if (pattern === "P1_RED_ALT_800_1000_2HZ") {
      // 2 alternations per second -> every 500 ms
      const fire = () => {
        const freq = this.stepIndex % 2 === 0 ? 800 : 1000;
        this.playTone(freq, 0.36, "sawtooth", 0.55);
        this.stepIndex++;
      };
      fire();
      this.timer = window.setInterval(fire, 500);
    } else if (pattern === "P2_FAULT_500_TRIPLE_3S") {
      // 500 Hz triple burst every 3 s
      const fire = () => {
        this.playTone(500, 0.16, "square", 0.5, 0.0);
        this.playTone(500, 0.16, "square", 0.5, 0.24);
        this.playTone(500, 0.16, "square", 0.5, 0.48);
      };
      fire();
      this.timer = window.setInterval(fire, 3000);
    } else if (pattern === "P3_YELLOW_1000_1HZ") {
      // 1000 Hz, 1/s
      const fire = () => {
        this.playTone(1000, 0.22, "sine", 0.72);
      };
      fire();
      this.timer = window.setInterval(fire, 1000);
    } else if (pattern === "P4_DOUBLE_YELLOW_1000_DBL_2S") {
      // 1000 Hz double beep every 2 s
      const fire = () => {
        this.playTone(1000, 0.15, "sine", 0.68, 0.0);
        this.playTone(1000, 0.15, "sine", 0.68, 0.24);
      };
      fire();
      this.timer = window.setInterval(fire, 2000);
    } else if (pattern === "P5_GREEN_600_ONCE") {
      // 600 Hz soft chime once
      this.playTone(600, 0.45, "sine", 0.55);
    }
  }

  public setPattern(pattern: TonePattern, triggerOnce = false): void {
    if (!this.armed) {
      this.currentPattern = pattern;
      return;
    }

    if (pattern === "P5_GREEN_600_ONCE") {
      this.stopTimer();
      if (triggerOnce || this.currentPattern !== pattern) {
        this.playTone(600, 0.45, "sine", 0.55);
      }
      this.currentPattern = pattern;
      return;
    }

    if (pattern === this.currentPattern && (pattern === "NONE" || this.timer !== null)) {
      return;
    }

    this.stopTimer();
    this.currentPattern = pattern;
    if (pattern !== "NONE") {
      this.startPattern(pattern);
    }
  }

  public audition(pattern: TonePattern): void {
    if (!this.armed) {
      this.unlock();
    }
    if (pattern === "P1_OBSTACLE_ALT_1800_2400_4HZ") {
      this.playTone(1800, 0.18, "triangle", 1.0, 0.0);
      this.playTone(2400, 0.18, "triangle", 1.0, 0.25);
      this.playTone(1800, 0.18, "triangle", 1.0, 0.5);
      this.playTone(2400, 0.18, "triangle", 1.0, 0.75);
    } else if (pattern === "P1_RED_ALT_800_1000_2HZ") {
      this.playTone(800, 0.34, "sawtooth", 0.55, 0.0);
      this.playTone(1000, 0.34, "sawtooth", 0.55, 0.5);
    } else if (pattern === "P2_FAULT_500_TRIPLE_3S") {
      this.playTone(500, 0.16, "square", 0.5, 0.0);
      this.playTone(500, 0.16, "square", 0.5, 0.24);
      this.playTone(500, 0.16, "square", 0.5, 0.48);
    } else if (pattern === "P3_YELLOW_1000_1HZ") {
      this.playTone(1000, 0.25, "sine", 0.75, 0.0);
    } else if (pattern === "P4_DOUBLE_YELLOW_1000_DBL_2S") {
      this.playTone(1000, 0.15, "sine", 0.72, 0.0);
      this.playTone(1000, 0.15, "sine", 0.72, 0.24);
    } else if (pattern === "P5_GREEN_600_ONCE") {
      this.playTone(600, 0.48, "sine", 0.58, 0.0);
    }
  }

  public dispose(): void {
    this.stopTimer();
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }
}
