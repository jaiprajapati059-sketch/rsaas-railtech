import React, { useEffect } from "react";
import { motion } from "framer-motion";

interface CabBootScreenProps {
  onComplete: () => void;
}

const BIT_CHECKS = [
  { label: "C++17 SAFETY CORE", status: "OK", tone: "safe", delay: 0.28 },
  { label: "CAM-A OPTICAL / CAM-B LWIR", status: "READY", tone: "safe", delay: 0.62 },
  { label: "FOGPASS SYNC", status: "ARMED", tone: "amber", delay: 0.96 },
] as const;

export const CabBootScreen: React.FC<CabBootScreenProps> = ({ onComplete }) => {
  useEffect(() => {
    const timer = window.setTimeout(() => {
      onComplete();
    }, 1850);

    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Enter" || e.key === " " || e.key === "Escape") {
        e.preventDefault();
        onComplete();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("keydown", onKey);
    };
  }, [onComplete]);

  return (
    <motion.div
      className="boot-overlay"
      onClick={onComplete}
      initial={{ opacity: 1 }}
      exit={{ opacity: 0, scale: 1.02 }}
      transition={{ duration: 0.34, ease: [0.22, 1, 0.36, 1] }}
      role="dialog"
      aria-label="RSAAS cab system power-up sequence"
    >
      <motion.div
        className="boot-frame"
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
      >
        <span className="boot-corner tl" />
        <span className="boot-corner tr" />
        <span className="boot-corner bl" />
        <span className="boot-corner br" />

        <div className="boot-kicker">
          <span>NON-VITAL DRIVER ADVISORY</span>
          <span>REV 1.0 · BIT</span>
        </div>

        <motion.div
          className="boot-wordmark"
          initial={{ opacity: 0, letterSpacing: "0.26em" }}
          animate={{ opacity: 1, letterSpacing: "0.14em" }}
          transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
        >
          <span>RSAAS</span>
          <span
            style={{
              fontFamily: "var(--font-mono)",
              fontSize: 13,
              letterSpacing: "0.12em",
              color: "var(--amber)",
              fontWeight: 600,
            }}
          >
            RAILTECH
          </span>
        </motion.div>

        <div className="boot-sub">
          RAILWAY SAFETY AUDIO ALERT SYSTEM · LOCOMOTIVE CAB UNIT
        </div>

        {/* Crisp horizontal track-line sweep SVG */}
        <svg className="boot-rail-svg" viewBox="0 0 500 36" fill="none" aria-hidden="true">
          <line x1="0" y1="22" x2="500" y2="22" stroke="#23262b" strokeWidth="1.5" />
          {[30, 75, 120, 165, 210, 255, 300, 345, 390, 435, 480].map((x) => (
            <line key={x} x1={x} y1="19" x2={x} y2="25" stroke="#2e3239" strokeWidth="1.5" />
          ))}
          <motion.line
            x1="0"
            y1="22"
            x2="500"
            y2="22"
            stroke="#E59A24"
            strokeWidth="2"
            initial={{ pathLength: 0 }}
            animate={{ pathLength: 1 }}
            transition={{ duration: 1.05, ease: [0.22, 1, 0.36, 1] }}
          />
          <motion.line
            x1="0"
            y1="14"
            x2="500"
            y2="14"
            stroke="#3A3F47"
            strokeWidth="1"
            strokeDasharray="4 6"
            initial={{ pathLength: 0 }}
            animate={{ pathLength: 1 }}
            transition={{ duration: 0.9, delay: 0.1, ease: "easeOut" }}
          />
          <motion.rect
            x="430"
            y="6"
            width="10"
            height="10"
            rx="1"
            fill="#0E1012"
            stroke="#E59A24"
            strokeWidth="1.5"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ delay: 0.72, duration: 0.22 }}
          />
          <motion.circle
            cx="435"
            cy="11"
            r="2.6"
            fill="#2EB67D"
            initial={{ scale: 0 }}
            animate={{ scale: 1 }}
            transition={{ delay: 0.95, duration: 0.2 }}
          />
        </svg>

        {/* Staggered Power-Up Built-In Test (BIT) Readout */}
        <div className="boot-bits">
          {BIT_CHECKS.map((item) => (
            <motion.div
              key={item.label}
              className="boot-bit-row"
              initial={{ opacity: 0, x: -6 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ delay: item.delay, duration: 0.22, ease: "easeOut" }}
            >
              <span className="boot-bit-label">
                <span
                  style={{
                    width: 6,
                    height: 6,
                    display: "inline-block",
                    background: item.tone === "amber" ? "var(--amber)" : "var(--safe)",
                  }}
                />
                {item.label}
              </span>
              <span className="boot-bit-dots" />
              <span className={`boot-bit-status ${item.tone === "amber" ? "amber" : ""}`}>
                {item.status}
              </span>
            </motion.div>
          ))}
        </div>

        <div className="boot-bar-track">
          <motion.div
            className="boot-bar-fill"
            initial={{ scaleX: 0 }}
            animate={{ scaleX: 1 }}
            transition={{ duration: 1.55, ease: [0.22, 1, 0.36, 1] }}
          />
        </div>

        <div className="boot-skip-hint">
          <span>INIT SEQUENCE · 1.8S</span>
          <span>CLICK OR PRESS ENTER TO SKIP</span>
        </div>
      </motion.div>
    </motion.div>
  );
};
