import React, { useEffect, useRef, useState } from "react";
import { MotionValue, motion, useMotionValue, useReducedMotion } from "framer-motion";
import { ArrowDown, ArrowRight } from "lucide-react";

interface IntroPortalProps {
  consoleOpacity: MotionValue<number>;
  onCanvasActiveChange: (active: boolean) => void;
  onComplete: () => void;
}

function clamp01(v: number): number {
  return v <= 0 ? 0 : v >= 1 ? 1 : v;
}

function lerpRange(v: number, inMin: number, inMax: number, outMin: number, outMax: number): number {
  const t = clamp01((v - inMin) / (inMax - inMin));
  return outMin + t * (outMax - outMin);
}

/**
 * Rock-solid, zero-lag scroll-driven opening portal (150vh).
 * Uses a passive window scroll listener (RAF-throttled) driving GPU MotionValues directly,
 * avoiding `useScroll({ target })` ref-hydration crashes and `opacity: 0` initial-paint bugs.
 *
 * Invariant: At every scroll progress p ∈ [0, 1], max(portalOpacity, consoleOpacity) === 1,
 * so a blank #0B0C0E screen is mathematically impossible.
 */
export const IntroPortal: React.FC<IntroPortalProps> = ({
  consoleOpacity,
  onCanvasActiveChange,
  onComplete,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const completedRef = useRef(false);
  const canvasActiveRef = useRef(false);
  const rafRef = useRef<number | null>(null);
  const prefersReduced = useReducedMotion();

  const [pct, setPct] = useState(0);

  // Guaranteed visible initial paint at scrollY = 0
  const logoScale = useMotionValue(1);
  const logoOpacity = useMotionValue(1);
  const portalOpacity = useMotionValue(1);
  const progressScaleX = useMotionValue(0);
  const railScaleX = useMotionValue(0.22);
  const cueOpacity = useMotionValue(1);
  const leftSpecX = useMotionValue(prefersReduced ? 0 : -28);
  const leftSpecOpacity = useMotionValue(0);
  const rightSpecX = useMotionValue(prefersReduced ? 0 : 28);
  const rightSpecOpacity = useMotionValue(0);

  const applyProgress = (pRaw: number) => {
    const p = clamp01(pRaw);
    setPct(Math.round(p * 100));

    progressScaleX.set(p);
    railScaleX.set(lerpRange(p, 0, 0.55, 0.22, 1));
    cueOpacity.set(lerpRange(p, 0, 0.24, 1, 0));

    logoScale.set(prefersReduced ? 1 : lerpRange(p, 0, 0.76, 1, 2.6));
    logoOpacity.set(lerpRange(p, 0.46, 0.76, 1, 0));

    // Side spec cards slide in smoothly from margins
    if (p <= 0.52) {
      leftSpecOpacity.set(lerpRange(p, 0.08, 0.28, 0, 1));
      rightSpecOpacity.set(lerpRange(p, 0.12, 0.32, 0, 1));
    } else {
      leftSpecOpacity.set(lerpRange(p, 0.52, 0.68, 1, 0));
      rightSpecOpacity.set(lerpRange(p, 0.52, 0.68, 1, 0));
    }

    if (!prefersReduced) {
      leftSpecX.set(p <= 0.36 ? lerpRange(p, 0.08, 0.36, -28, 0) : lerpRange(p, 0.36, 0.68, 0, -18));
      rightSpecX.set(p <= 0.4 ? lerpRange(p, 0.12, 0.4, 28, 0) : lerpRange(p, 0.4, 0.68, 0, 18));
    } else {
      leftSpecX.set(0);
      rightSpecX.set(0);
    }

    // Overlapping crossfade: console reaches 1.0 BEFORE portal fades to 0
    // At p <= 0.74 -> portalOpacity = 1; at p >= 0.84 -> consoleOpacity = 1
    const cAlpha = lerpRange(p, 0.56, 0.84, 0, 1);
    const pAlpha = lerpRange(p, 0.78, 0.96, 1, 0);
    consoleOpacity.set(cAlpha);
    portalOpacity.set(pAlpha);

    // Wake heavy dual-canvas rendering ONLY once crossing 0.72
    const shouldActivateCanvas = p >= 0.72;
    if (shouldActivateCanvas !== canvasActiveRef.current) {
      canvasActiveRef.current = shouldActivateCanvas;
      onCanvasActiveChange(shouldActivateCanvas);
    }

    if (p >= 0.96 && !completedRef.current) {
      completedRef.current = true;
      consoleOpacity.set(1);
      portalOpacity.set(0);
      onCanvasActiveChange(true);
      onComplete();
    }
  };

  const handleEnterNow = () => {
    if (completedRef.current) return;
    completedRef.current = true;
    canvasActiveRef.current = true;
    consoleOpacity.set(1);
    portalOpacity.set(0);
    onCanvasActiveChange(true);
    window.scrollTo({ top: 0, behavior: "auto" });
    onComplete();
  };

  useEffect(() => {
    // Always start deterministically at scroll top with logo fully visible
    window.scrollTo({ top: 0, behavior: "auto" });
    applyProgress(0);

    const measureAndUpdate = () => {
      rafRef.current = null;
      const el = containerRef.current;
      const trackHeight = el ? el.offsetHeight : Math.round(window.innerHeight * 1.5);
      const scrollable = Math.max(1, trackHeight - window.innerHeight);
      const p = clamp01(window.scrollY / scrollable);
      applyProgress(p);
    };

    const onScroll = () => {
      if (rafRef.current !== null) return;
      rafRef.current = window.requestAnimationFrame(measureAndUpdate);
    };

    const onResize = () => onScroll();

    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Enter" || e.key === "Escape") {
        e.preventDefault();
        handleEnterNow();
      }
    };

    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onResize, { passive: true });
    window.addEventListener("keydown", onKey);

    return () => {
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
      }
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onResize);
      window.removeEventListener("keydown", onKey);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div
      ref={containerRef}
      className="portal-scroll-track"
      role="region"
      aria-label="RSAAS scroll-driven opening portal"
    >
      <motion.div className="portal-sticky-stage" style={{ opacity: portalOpacity }}>
        {/* Moving background trains layer (always visible on initial paint behind logo) */}
        <div className="portal-trains-layer" aria-hidden="true">
          <div className="rail-corridor rail-corridor-far">
            <div className="rail-line" />
            {prefersReduced ? (
              <div className="train-consist train-far" style={{ left: "14%" }}>
                <svg viewBox="0 0 360 28" width="360" height="28" fill="none">
                  <rect x="0" y="8" width="84" height="16" fill="#16181C" stroke="#23262B" />
                  <rect x="90" y="8" width="84" height="16" fill="#16181C" stroke="#23262B" />
                  <rect x="180" y="8" width="84" height="16" fill="#16181C" stroke="#23262B" />
                  <path d="M270 8 H332 L344 16 V24 H270 Z" fill="#1A1D22" stroke="#2D3138" />
                  <rect x="0" y="14" width="2.5" height="4" fill="#E03E36" />
                  <rect x="341" y="16" width="3" height="3.5" fill="#E59A24" />
                </svg>
              </div>
            ) : (
              <motion.div
                className="train-consist train-far"
                initial={{ x: "-10vw" }}
                animate={{ x: "112vw" }}
                transition={{ duration: 22, repeat: Infinity, ease: "linear" }}
              >
                <svg viewBox="0 0 360 28" width="360" height="28" fill="none">
                  <rect x="0" y="8" width="84" height="16" fill="#16181C" stroke="#23262B" />
                  <rect x="90" y="8" width="84" height="16" fill="#16181C" stroke="#23262B" />
                  <rect x="180" y="8" width="84" height="16" fill="#16181C" stroke="#23262B" />
                  <path d="M270 8 H332 L344 16 V24 H270 Z" fill="#1A1D22" stroke="#2D3138" />
                  <rect x="0" y="14" width="2.5" height="4" fill="#E03E36" />
                  <rect x="341" y="16" width="3" height="3.5" fill="#E59A24" />
                  <polygon points="344,16 360,12 360,23 344,20" fill="#E59A24" opacity="0.22" />
                </svg>
              </motion.div>
            )}
          </div>

          <div className="rail-corridor rail-corridor-mid">
            <div className="rail-line strong" />
            <div className="rail-sleepers" />
            {prefersReduced ? (
              <div className="train-consist train-mid" style={{ left: "58%" }}>
                <svg viewBox="0 0 460 36" width="460" height="36" fill="none">
                  <path d="M10 31 V19 L28 9 H104 V31 Z" fill="#191C21" stroke="#2B2F37" />
                  <rect x="9" y="21" width="3" height="3.5" fill="#E59A24" />
                  {[112, 200, 288, 376].map((x) => (
                    <g key={x}>
                      <rect x={x} y="9" width="80" height="22" fill="#15171B" stroke="#23262B" />
                      <line x1={x} y1="24" x2={x + 80} y2="24" stroke="#E59A24" strokeWidth="1" opacity="0.3" />
                    </g>
                  ))}
                </svg>
              </div>
            ) : (
              <motion.div
                className="train-consist train-mid"
                initial={{ x: "78vw" }}
                animate={{ x: "-42vw" }}
                transition={{ duration: 14, repeat: Infinity, ease: "linear" }}
              >
                <svg viewBox="0 0 460 36" width="460" height="36" fill="none">
                  <path d="M10 31 V19 L28 9 H104 V31 Z" fill="#191C21" stroke="#2B2F37" />
                  <polygon points="10,21 0,16 0,28 10,25" fill="#E59A24" opacity="0.24" />
                  <rect x="9" y="21" width="3" height="3.5" fill="#E59A24" />
                  {[112, 200, 288, 376].map((x) => (
                    <g key={x}>
                      <rect x={x} y="9" width="80" height="22" fill="#15171B" stroke="#23262B" />
                      <line x1={x} y1="24" x2={x + 80} y2="24" stroke="#E59A24" strokeWidth="1" opacity="0.3" />
                    </g>
                  ))}
                </svg>
              </motion.div>
            )}

            <div className="portal-signal-gantry">
              <div className="portal-signal-box">
                <span className="portal-sig-lamp" style={{ background: "#23262B" }} />
                <span className="portal-sig-lamp" style={{ background: "#F2B705", opacity: 0.75 }} />
                <span className="portal-sig-lamp" style={{ background: "#2EB67D" }} />
              </div>
              <div className="portal-signal-mast" />
            </div>
          </div>
        </div>

        {/* Minimal Top Header */}
        <div className="portal-topbar">
          <div className="portal-topbar-left">
            <span className="portal-status-dot" />
            <span>LOCOMOTIVE CAB UNIT · NON-VITAL DRIVER ADVISORY</span>
          </div>
          <div className="portal-topbar-right">
            <span className="portal-pct tabular">INIT {String(pct).padStart(3, "0")}%</span>
            <motion.button
              whileTap={{ scale: 0.97 }}
              className="portal-skip-btn"
              onClick={handleEnterNow}
            >
              <span>Enter Console</span>
              <ArrowRight size={12} />
            </motion.button>
          </div>
        </div>

        {/* Center Hero Stage */}
        <div className="portal-center-stage">
          <motion.div
            className="portal-spec-card left"
            style={{ x: leftSpecX, opacity: leftSpecOpacity }}
          >
            <div className="portal-spec-tag">DUAL-SPECTRUM SENSING</div>
            <div className="portal-spec-row">
              <span>CAM-A OPTICAL 1080P</span>
              <span className="ok">READY</span>
            </div>
            <div className="portal-spec-row">
              <span>CAM-B LWIR 8–14 µm</span>
              <span className="ok">READY</span>
            </div>
            <div className="portal-spec-row">
              <span>CORRIDOR FIT</span>
              <span className="amber">±2.5 M</span>
            </div>
          </motion.div>

          {/* Zooming RSAAS Logo Wrapper — starts strictly at opacity: 1, scale: 1 */}
          <motion.div
            className="portal-logo-wrap"
            style={{ scale: logoScale, opacity: logoOpacity }}
          >
            <span className="vp-bracket tl amber" />
            <span className="vp-bracket tr amber" />
            <span className="vp-bracket bl amber" />
            <span className="vp-bracket br amber" />

            <svg
              xmlns="http://www.w3.org/2000/svg"
              viewBox="0 0 320 96"
              width="320"
              height="96"
              className="portal-logo-svg"
              role="img"
              aria-label="RSAAS Rail Safety Advisory"
            >
              <rect
                width="320"
                height="96"
                rx="6"
                fill="#0B0C0E"
                stroke="#23262B"
                strokeWidth="1.5"
              />
              <g transform="translate(20, 18)">
                <rect
                  x="0"
                  y="0"
                  width="60"
                  height="60"
                  rx="4"
                  fill="#131518"
                  stroke="#E59A24"
                  strokeWidth="2"
                />
                <circle cx="21" cy="30" r="8" fill="none" stroke="#ECEEF1" strokeWidth="2.5" />
                <circle cx="39" cy="30" r="8" fill="none" stroke="#E59A24" strokeWidth="2.5" />
                <line x1="29" y1="30" x2="31" y2="30" stroke="#ECEEF1" strokeWidth="2" />
              </g>
              <text
                x="98"
                y="55"
                fill="#ECEEF1"
                fontFamily="Inter, Arial, sans-serif"
                fontSize="30"
                fontWeight="700"
                letterSpacing="4"
              >
                RSAAS
              </text>
              <text
                x="100"
                y="75"
                fill="#8B929B"
                fontFamily="JetBrains Mono, monospace"
                fontSize="10"
                letterSpacing="2"
              >
                RAIL SAFETY ADVISORY
              </text>
            </svg>

            <motion.div className="portal-rail-sweep" style={{ scaleX: railScaleX }} />

            <div className="portal-logo-meta">
              <span>C++17 DETERMINISTIC CORE</span>
              <span className="dot-sep" />
              <span>&lt; 0.5S BUDGET</span>
              <span className="dot-sep" />
              <span>15-DAY RAID1</span>
            </div>
          </motion.div>

          <motion.div
            className="portal-spec-card right"
            style={{ x: rightSpecX, opacity: rightSpecOpacity }}
          >
            <div className="portal-spec-tag">SAFETY WRAPPER BIT</div>
            <div className="portal-spec-row">
              <span>C++17 CORE</span>
              <span className="ok">OK</span>
            </div>
            <div className="portal-spec-row">
              <span>FOGPASS SYNC</span>
              <span className="amber">ARMED</span>
            </div>
            <div className="portal-spec-row">
              <span>WATCHDOG LIMIT</span>
              <span className="ok">500 MS</span>
            </div>
          </motion.div>
        </div>

        {/* Bottom Scroll Cue + Progress Line */}
        <div className="portal-footer">
          <motion.div className="portal-scroll-cue" style={{ opacity: cueOpacity }}>
            <ArrowDown size={13} color="#E59A24" />
            <span>SCROLL TO LAUNCH CONSOLE · OR PRESS ENTER</span>
          </motion.div>
          <div className="portal-progress-track">
            <motion.div className="portal-progress-fill" style={{ scaleX: progressScaleX }} />
          </div>
        </div>
      </motion.div>
    </div>
  );
};
