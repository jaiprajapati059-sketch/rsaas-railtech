import React, { useEffect, useRef } from "react";
import { SafetyOutput } from "./types";

interface DualFeedCanvasProps {
  output: SafetyOutput;
  isPlaying: boolean;
  isActive?: boolean;
}

interface ProjectedPoint {
  x: number;
  y: number;
  scale: number;
}

function project(
  distM: number,
  lateralM: number,
  curvature: number,
  w: number,
  h: number
): ProjectedPoint {
  const horizonY = h * 0.37;
  const clampedDist = Math.max(18, Math.min(1300, distM));
  const t = 1 - Math.pow(clampedDist / 1300, 0.42);
  const y = horizonY + t * (h - horizonY + 18);
  const curveShift = curvature * Math.pow(1 - t, 2.0) * w * 0.48;
  const scale = 0.08 + t * 1.15;
  const pxPerMeter = w * 0.046 * (0.14 + t * 1.55);
  const x = w * 0.5 + curveShift + lateralM * pxPerMeter;
  return { x, y, scale };
}

function drawCurvedBand(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  curvature: number,
  leftM: number,
  rightM: number,
  fillStyle: string | CanvasGradient,
  strokeStyle?: string,
  lineWidth = 1.4,
  dashed = false
) {
  const steps = 28;
  ctx.save();
  ctx.beginPath();
  for (let i = 0; i <= steps; i++) {
    const d = 22 + (1250 - 22) * (i / steps);
    const p = project(d, leftM, curvature, w, h);
    if (i === 0) ctx.moveTo(p.x, p.y);
    else ctx.lineTo(p.x, p.y);
  }
  for (let i = steps; i >= 0; i--) {
    const d = 22 + (1250 - 22) * (i / steps);
    const p = project(d, rightM, curvature, w, h);
    ctx.lineTo(p.x, p.y);
  }
  ctx.closePath();
  ctx.fillStyle = fillStyle;
  ctx.fill();

  if (strokeStyle) {
    ctx.strokeStyle = strokeStyle;
    ctx.lineWidth = lineWidth;
    ctx.setLineDash(dashed ? [7, 5] : []);
    ctx.beginPath();
    for (let i = 0; i <= steps; i++) {
      const d = 22 + (1250 - 22) * (i / steps);
      const p = project(d, leftM, curvature, w, h);
      if (i === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    }
    ctx.stroke();

    ctx.beginPath();
    for (let i = 0; i <= steps; i++) {
      const d = 22 + (1250 - 22) * (i / steps);
      const p = project(d, rightM, curvature, w, h);
      if (i === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    }
    ctx.stroke();
  }
  ctx.restore();
}

function drawObstacleSilhouette(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  scale: number,
  kind: string,
  thermal: boolean
) {
  const s = Math.max(0.22, Math.min(2.2, scale));
  ctx.save();
  ctx.translate(x, y);

  if (thermal) {
    // High-contrast thermal heat signature
    const glow = ctx.createRadialGradient(0, -24 * s, 2, 0, -24 * s, 36 * s);
    glow.addColorStop(0, "rgba(255, 248, 210, 0.94)");
    glow.addColorStop(0.35, "rgba(229, 154, 36, 0.65)");
    glow.addColorStop(0.7, "rgba(184, 52, 74, 0.28)");
    glow.addColorStop(1, "rgba(24, 16, 20, 0)");
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.ellipse(0, -24 * s, 34 * s, 40 * s, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  const fill = thermal
    ? "#fff5cf"
    : kind === "VEHICLE"
    ? "#c8ccd2"
    : kind === "CATTLE"
    ? "#7b6554"
    : "#3a3f47";
  const accent = thermal ? "#e59a24" : "#f2b705";

  if (kind === "VEHICLE") {
    ctx.fillStyle = fill;
    ctx.fillRect(-28 * s, -32 * s, 56 * s, 24 * s);
    ctx.fillRect(-19 * s, -48 * s, 38 * s, 18 * s);
    ctx.fillStyle = thermal ? "#f2b705" : "#111214";
    ctx.beginPath();
    ctx.arc(-18 * s, -6 * s, 7 * s, 0, Math.PI * 2);
    ctx.arc(18 * s, -6 * s, 7 * s, 0, Math.PI * 2);
    ctx.fill();
    if (!thermal) {
      ctx.fillStyle = "#f2e7b1";
      ctx.fillRect(-24 * s, -22 * s, 7 * s, 5 * s);
      ctx.fillRect(17 * s, -22 * s, 7 * s, 5 * s);
    }
  } else if (kind === "CATTLE") {
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.ellipse(0, -22 * s, 24 * s, 14 * s, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(22 * s, -30 * s, 9 * s, 8 * s, -0.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillRect(-16 * s, -14 * s, 4.5 * s, 14 * s);
    ctx.fillRect(-6 * s, -14 * s, 4.5 * s, 14 * s);
    ctx.fillRect(8 * s, -14 * s, 4.5 * s, 14 * s);
    ctx.fillRect(16 * s, -14 * s, 4.5 * s, 14 * s);
  } else {
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.arc(0, -48 * s, 7.5 * s, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.roundRect(-8.5 * s, -40 * s, 17 * s, 25 * s, 2 * s);
    ctx.fill();
    ctx.fillRect(-7.5 * s, -16 * s, 5.5 * s, 16 * s);
    ctx.fillRect(2 * s, -16 * s, 5.5 * s, 16 * s);
    if (!thermal) {
      ctx.fillStyle = accent;
      ctx.fillRect(-8 * s, -32 * s, 16 * s, 4 * s);
    }
  }

  ctx.restore();
}

function drawLensBlockageOverlay(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  label: string,
  thermal: boolean
) {
  ctx.save();
  ctx.fillStyle = thermal ? "rgba(18, 12, 16, 0.90)" : "rgba(20, 17, 14, 0.90)";
  ctx.fillRect(0, 0, w, h);

  // Obstruction / fouling patches
  for (let i = 0; i < 14; i++) {
    const cx = ((i * 97) % 100) * 0.01 * w;
    const cy = ((i * 53 + 17) % 100) * 0.01 * h;
    const rx = 28 + (i % 4) * 26;
    const ry = 22 + ((i + 2) % 4) * 22;
    ctx.fillStyle = thermal
      ? `rgba(42, 26, 30, ${0.42 + (i % 3) * 0.14})`
      : `rgba(54, 44, 34, ${0.44 + (i % 3) * 0.14})`;
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, i * 0.5, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.strokeStyle = "#E03E36";
  ctx.lineWidth = 1.5;
  ctx.fillStyle = "#140D0D";
  const bw = 266;
  const bh = 62;
  ctx.fillRect((w - bw) / 2, (h - bh) / 2, bw, bh);
  ctx.strokeRect((w - bw) / 2, (h - bh) / 2, bw, bh);

  ctx.fillStyle = "#E03E36";
  ctx.font = '700 13px "JetBrains Mono", monospace';
  ctx.textAlign = "center";
  ctx.fillText(label, w / 2, h / 2 - 4);
  ctx.fillStyle = "#8B929B";
  ctx.font = '500 10px "JetBrains Mono", monospace';
  ctx.fillText("SENSOR OCCLUDED · CHECK WIPER / HOUSING", w / 2, h / 2 + 16);
  ctx.restore();
}

function renderFeed(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  out: SafetyOutput,
  phase: number,
  thermal: boolean,
  pulse: number
) {
  const horizonY = h * 0.37;
  const curv = out.track_curvature;

  // 1. Matte industrial sky & ballast bed (Optical neutral charcoal vs Thermal monochrome-amber ironbow)
  const skyGrad = ctx.createLinearGradient(0, 0, 0, horizonY);
  if (thermal) {
    skyGrad.addColorStop(0, "#0E0A14");
    skyGrad.addColorStop(0.6, "#1C1324");
    skyGrad.addColorStop(1, "#2A1B2E");
  } else {
    skyGrad.addColorStop(0, "#101214");
    skyGrad.addColorStop(0.62, "#191C20");
    skyGrad.addColorStop(1, "#25292F");
  }
  ctx.fillStyle = skyGrad;
  ctx.fillRect(0, 0, w, horizonY + 2);

  const groundGrad = ctx.createLinearGradient(0, horizonY, 0, h);
  if (thermal) {
    groundGrad.addColorStop(0, "#241728");
    groundGrad.addColorStop(0.5, "#170F1C");
    groundGrad.addColorStop(1, "#0E0A12");
  } else {
    groundGrad.addColorStop(0, "#1A1C1F");
    groundGrad.addColorStop(0.5, "#131518");
    groundGrad.addColorStop(1, "#0C0E10");
  }
  ctx.fillStyle = groundGrad;
  ctx.fillRect(0, horizonY, w, h - horizonY);

  // Subtle horizon tick marks (OEM instrumentation feel)
  ctx.save();
  ctx.strokeStyle = thermal ? "rgba(229, 154, 36, 0.16)" : "rgba(236, 238, 241, 0.08)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(0, horizonY);
  ctx.lineTo(w, horizonY);
  ctx.stroke();
  for (let x = 24; x < w; x += 48) {
    ctx.beginPath();
    ctx.moveTo(x, horizonY - 3);
    ctx.lineTo(x, horizonY + 3);
    ctx.stroke();
  }
  ctx.restore();

  // 2. Ballast bed
  drawCurvedBand(
    ctx,
    w,
    h,
    curv,
    -3.3,
    3.3,
    thermal ? "rgba(58, 30, 52, 0.55)" : "rgba(38, 41, 46, 0.72)"
  );

  // 3. ±2.5 m Safety Danger Zone Corridor
  const zoneAlert = out.obstacle_confirmed && out.in_danger_zone;
  const corridorFill = zoneAlert
    ? `rgba(224, 62, 54, ${0.14 + 0.06 * Math.sin(pulse * 7)})`
    : thermal
    ? "rgba(229, 154, 36, 0.09)"
    : "rgba(46, 182, 125, 0.09)";
  const corridorStroke = zoneAlert
    ? "#E03E36"
    : thermal
    ? "#E59A24"
    : "#2EB67D";
  drawCurvedBand(ctx, w, h, curv, -2.5, 2.5, corridorFill, corridorStroke, zoneAlert ? 2.0 : 1.3, true);

  // 4. Scrolling Concrete Sleepers
  const sleeperCount = 24;
  ctx.save();
  for (let i = 0; i < sleeperCount; i++) {
    const frac = (i / sleeperCount + phase) % 1;
    const dist = 20 + Math.pow(frac, 2.15) * 900;
    const pL = project(dist, -1.25, curv, w, h);
    const pR = project(dist, 1.25, curv, w, h);
    ctx.strokeStyle = thermal
      ? `rgba(128, 62, 86, ${0.22 + (1 - frac) * 0.52})`
      : `rgba(80, 84, 92, ${0.22 + (1 - frac) * 0.6})`;
    ctx.lineWidth = Math.max(1, 5.0 * (1 - frac));
    ctx.beginPath();
    ctx.moveTo(pL.x, pL.y);
    ctx.lineTo(pR.x, pR.y);
    ctx.stroke();
  }
  ctx.restore();

  // 5. Twin Broad-Gauge Steel Rails (±0.84 m)
  const railColor = thermal ? "#C97E88" : "#B9BFC7";
  ctx.save();
  for (const offset of [-0.84, 0.84]) {
    ctx.beginPath();
    for (let i = 0; i <= 28; i++) {
      const d = 20 + (1250 - 20) * (i / 28);
      const p = project(d, offset, curv, w, h);
      if (i === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    }
    ctx.strokeStyle = railColor;
    ctx.lineWidth = thermal ? 2.0 : 2.4;
    ctx.stroke();
  }
  ctx.restore();

  // 6. Trackside OHE Catenary Masts
  for (let i = 0; i < 6; i++) {
    const frac = (i / 6 + phase * 0.5) % 1;
    const dist = 35 + Math.pow(frac, 1.8) * 980;
    for (const side of [-3.9, 3.9]) {
      const base = project(dist, side, curv, w, h);
      const mastH = Math.max(14, 165 * base.scale);
      ctx.strokeStyle = thermal
        ? "rgba(96, 54, 72, 0.55)"
        : "rgba(68, 72, 80, 0.68)";
      ctx.lineWidth = Math.max(1, 3.2 * base.scale);
      ctx.beginPath();
      ctx.moveTo(base.x, base.y);
      ctx.lineTo(base.x, base.y - mastH);
      ctx.stroke();
    }
  }

  // 7. Distance ticks along right corridor edge
  ctx.save();
  ctx.font = '600 9.5px "JetBrains Mono", monospace';
  ctx.textAlign = "left";
  for (const dm of [100, 250, 500, 1000]) {
    const p = project(dm, 2.58, curv, w, h);
    ctx.fillStyle = thermal ? "rgba(229, 154, 36, 0.85)" : "rgba(139, 146, 155, 0.9)";
    ctx.fillText(`${dm}M`, p.x + 5, p.y + 3);
  }
  ctx.restore();

  // 8. Signal Gantry + FogPASS ROI Crop Box (Indian Railways Signal Amber #E59A24)
  if (out.fogpass_cue_active || out.signal_state !== "NONE") {
    const sigDist = Math.max(70, Math.min(1150, out.fogpass_distance_m || 450));
    const sp = project(sigDist, -3.15, curv, w, h);
    const poleH = Math.max(28, 112 * sp.scale);
    const boxSize = Math.max(24, 52 * sp.scale);

    ctx.strokeStyle = thermal ? "#7A4C5E" : "#5D636C";
    ctx.lineWidth = Math.max(2, 3.8 * sp.scale);
    ctx.beginPath();
    ctx.moveTo(sp.x, sp.y);
    ctx.lineTo(sp.x, sp.y - poleH);
    ctx.stroke();

    const hx = sp.x - boxSize * 0.25;
    const hy = sp.y - poleH - boxSize * 0.45;
    ctx.fillStyle = "#0B0C0E";
    ctx.fillRect(hx, hy, boxSize * 0.5, boxSize * 0.9);

    let lampColor = "#3A3F47";
    if (out.signal_state === "GREEN") lampColor = "#2EB67D";
    else if (out.signal_state === "DOUBLE_YELLOW") lampColor = "#F2B705";
    else if (out.signal_state === "YELLOW") lampColor = "#F2B705";
    else if (out.signal_state === "RED") lampColor = "#E03E36";
    else if (out.signal_state === "SIGNAL_NOT_SEEN") {
      lampColor = Math.sin(pulse * 9) > 0 ? "#E03E36" : "#5D1E1B";
    }

    ctx.fillStyle = lampColor;
    ctx.beginPath();
    ctx.arc(hx + boxSize * 0.25, hy + boxSize * 0.32, Math.max(3, boxSize * 0.14), 0, Math.PI * 2);
    ctx.fill();
    if (out.signal_state === "DOUBLE_YELLOW") {
      ctx.beginPath();
      ctx.arc(hx + boxSize * 0.25, hy + boxSize * 0.64, Math.max(3, boxSize * 0.14), 0, Math.PI * 2);
      ctx.fill();
    }

    // Crisp FogPASS ROI Crop Box
    const roiPad = 14;
    const rx = hx - roiPad;
    const ry = hy - roiPad * 0.8;
    const rw = boxSize * 0.5 + roiPad * 2;
    const rh = boxSize * 0.9 + roiPad * 1.6;
    ctx.save();
    const isDangerSig = out.signal_state === "SIGNAL_NOT_SEEN" || out.signal_state === "RED";
    const roiStroke = isDangerSig ? "#E03E36" : "#E59A24";
    ctx.strokeStyle = roiStroke;
    ctx.lineWidth = 1.4;
    ctx.setLineDash([4, 3]);
    ctx.strokeRect(rx, ry, rw, rh);
    ctx.setLineDash([]);

    const tagText =
      out.signal_state === "SIGNAL_NOT_SEEN"
        ? `ROI · NOT SEEN ${Math.round(sigDist)}M`
        : `ROI · ${out.signal_state} ${Math.round(sigDist)}M`;
    ctx.font = '600 9.5px "JetBrains Mono", monospace';
    const tw = ctx.measureText(tagText).width + 10;
    const tx = Math.max(10, Math.min(w - tw - 10, rx - 4));
    const ty = Math.max(32, ry - 19);
    ctx.fillStyle = isDangerSig ? "#261110" : "#1B160E";
    ctx.fillRect(tx, ty, tw, 15);
    ctx.strokeStyle = roiStroke;
    ctx.lineWidth = 1;
    ctx.strokeRect(tx, ty, tw, 15);
    ctx.fillStyle = isDangerSig ? "#F4B6B2" : "#E59A24";
    ctx.textAlign = "left";
    ctx.fillText(tagText, tx + 5, ty + 11);
    ctx.restore();
  }

  // 9. Obstacle Rendering + Bounding Box
  const hasObstacle = out.obstacle_distance_m > 0 && out.obstacle_class !== "NONE";
  if (hasObstacle) {
    const op = project(out.obstacle_distance_m, out.obstacle_lateral_offset_m, curv, w, h);
    const s = Math.max(0.28, Math.min(2.1, op.scale));
    drawObstacleSilhouette(ctx, op.x, op.y, s, out.obstacle_class, thermal);

    if (out.obstacle_occlusion_pct > 0) {
      ctx.save();
      const occFrac = Math.min(0.6, out.obstacle_occlusion_pct / 100);
      const bw = 54 * s;
      const bh = 62 * s;
      const occW = bw * occFrac;
      ctx.fillStyle = thermal ? "rgba(28, 16, 22, 0.78)" : "rgba(18, 19, 22, 0.88)";
      ctx.fillRect(op.x - bw / 2, op.y - bh, occW, bh);
      ctx.strokeStyle = "#E59A24";
      ctx.lineWidth = 1.2;
      ctx.strokeRect(op.x - bw / 2, op.y - bh, occW, bh);
      ctx.restore();
    }

    const boxW = Math.max(26, 56 * s);
    const boxH = Math.max(32, 66 * s);
    const bx = op.x - boxW / 2;
    const by = op.y - boxH + 4 * s;
    const boxColor = out.obstacle_confirmed
      ? out.stopped_gate_active
        ? "#F2B705"
        : "#E03E36"
      : "#E59A24";

    ctx.save();
    ctx.strokeStyle = boxColor;
    ctx.lineWidth = out.obstacle_confirmed ? 1.8 : 1.2;
    ctx.strokeRect(bx, by, boxW, boxH);

    // Crisp corner ticks
    const tick = Math.min(8, boxW * 0.24);
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(bx, by + tick); ctx.lineTo(bx, by); ctx.lineTo(bx + tick, by);
    ctx.moveTo(bx + boxW - tick, by); ctx.lineTo(bx + boxW, by); ctx.lineTo(bx + boxW, by + tick);
    ctx.moveTo(bx, by + boxH - tick); ctx.lineTo(bx, by + boxH); ctx.lineTo(bx + tick, by + boxH);
    ctx.moveTo(bx + boxW - tick, by + boxH); ctx.lineTo(bx + boxW, by + boxH); ctx.lineTo(bx + boxW, by + boxH - tick);
    ctx.stroke();

    const lbl = `${out.obstacle_class} · ${Math.round(out.obstacle_distance_m)}M`;
    ctx.font = '700 10px "JetBrains Mono", monospace';
    const lw = ctx.measureText(lbl).width + 10;
    const lx = Math.max(10, Math.min(w - lw - 10, op.x - lw / 2));
    const ly = Math.max(34, by - 18);
    ctx.fillStyle = out.obstacle_confirmed ? "#281110" : "#181510";
    ctx.fillRect(lx, ly, lw, 15);
    ctx.strokeStyle = boxColor;
    ctx.lineWidth = 1;
    ctx.strokeRect(lx, ly, lw, 15);
    ctx.fillStyle = "#ECEEF1";
    ctx.textAlign = "left";
    ctx.fillText(lbl, lx + 5, ly + 11);

    if (out.obstacle_occlusion_pct > 0) {
      const occTag = `OCCL ${Math.round(out.obstacle_occlusion_pct)}%`;
      const ow = ctx.measureText(occTag).width + 8;
      ctx.fillStyle = "#1F180D";
      ctx.fillRect(lx, ly + boxH + 22, ow, 14);
      ctx.strokeStyle = "#E59A24";
      ctx.strokeRect(lx, ly + boxH + 22, ow, 14);
      ctx.fillStyle = "#E59A24";
      ctx.fillText(occTag, lx + 4, ly + boxH + 32.5);
    }
    ctx.restore();
  }

  // 10. Dynamic Environmental Overlays
  if (!thermal && out.fog_density > 0.08) {
    const fogAlpha = Math.min(0.84, out.fog_density * 0.88);
    const fogGrad = ctx.createLinearGradient(0, horizonY - 40, 0, h);
    fogGrad.addColorStop(0, `rgba(196, 198, 200, ${fogAlpha})`);
    fogGrad.addColorStop(0.55, `rgba(176, 179, 182, ${fogAlpha * 0.86})`);
    fogGrad.addColorStop(1, `rgba(154, 157, 160, ${fogAlpha * 0.5})`);
    ctx.fillStyle = fogGrad;
    ctx.fillRect(0, 0, w, h);
  } else if (thermal && out.fog_density > 0.35) {
    ctx.fillStyle = `rgba(28, 16, 26, ${out.fog_density * 0.14})`;
    ctx.fillRect(0, 0, w, h);
  }

  if (!thermal && out.headlight_bloom > 0.12) {
    const bx = w * 0.62;
    const by = horizonY + h * 0.05;
    const radius = w * (0.28 + out.headlight_bloom * 0.52);
    const glare = ctx.createRadialGradient(bx, by, 4, bx, by, radius);
    glare.addColorStop(0, `rgba(255, 250, 232, ${Math.min(0.96, out.headlight_bloom)})`);
    glare.addColorStop(0.28, `rgba(245, 224, 168, ${out.headlight_bloom * 0.68})`);
    glare.addColorStop(0.62, `rgba(229, 154, 36, ${out.headlight_bloom * 0.22})`);
    glare.addColorStop(1, "rgba(229, 154, 36, 0)");
    ctx.fillStyle = glare;
    ctx.fillRect(0, 0, w, h);

    ctx.fillStyle = `rgba(255, 245, 210, ${out.headlight_bloom * 0.38})`;
    ctx.fillRect(0, by - 3, w, 6);
  }

  // Thermal microbolometer scanlines & calibrated scale bar
  if (thermal) {
    ctx.save();
    ctx.fillStyle = "rgba(0, 0, 0, 0.14)";
    for (let y = 0; y < h; y += 3) {
      ctx.fillRect(0, y, w, 1);
    }
    const sx = w - 16;
    const sy = 42;
    const sh = h - 78;
    const sg = ctx.createLinearGradient(0, sy, 0, sy + sh);
    sg.addColorStop(0, "#fff5cf");
    sg.addColorStop(0.32, "#e59a24");
    sg.addColorStop(0.68, "#8c3b5c");
    sg.addColorStop(1, "#1c1324");
    ctx.fillStyle = sg;
    ctx.fillRect(sx, sy, 6, sh);
    ctx.strokeStyle = "#3A3F47";
    ctx.strokeRect(sx, sy, 6, sh);
    ctx.font = '600 8.5px "JetBrains Mono", monospace';
    ctx.fillStyle = "#ECEEF1";
    ctx.textAlign = "right";
    ctx.fillText("44°", sx - 3, sy + 6);
    ctx.fillStyle = "#8B929B";
    ctx.fillText("12°", sx - 3, sy + sh);
    ctx.restore();
  }

  // Subtle center crosshair ticks for OEM cab camera feel
  ctx.save();
  ctx.strokeStyle = "rgba(236, 238, 241, 0.16)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(w / 2 - 12, horizonY);
  ctx.lineTo(w / 2 - 4, horizonY);
  ctx.moveTo(w / 2 + 4, horizonY);
  ctx.lineTo(w / 2 + 12, horizonY);
  ctx.stroke();
  ctx.restore();

  // 11. Lens Blockage Overlays
  if (!thermal && out.optical_blocked) {
    drawLensBlockageOverlay(ctx, w, h, "OPTICAL LENS BLOCKED", false);
  }
  if (thermal && out.thermal_blocked) {
    drawLensBlockageOverlay(ctx, w, h, "THERMAL LWIR BLOCKED", true);
  }

  // 12. Flat Gunmetal HUD Header & Footer Bars
  ctx.save();
  ctx.fillStyle = "rgba(11, 12, 14, 0.84)";
  ctx.fillRect(0, 0, w, 26);
  ctx.strokeStyle = "#23262B";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(0, 26);
  ctx.lineTo(w, 26);
  ctx.stroke();

  const sensorState = thermal ? out.thermal_state : out.optical_state;
  const badgeColor =
    sensorState === "OK"
      ? "#2EB67D"
      : sensorState === "BLOCKED"
      ? "#E03E36"
      : "#F2B705";

  ctx.fillStyle = badgeColor;
  ctx.fillRect(14, 10, 6, 6);

  ctx.fillStyle = "#ECEEF1";
  ctx.font = '700 10.5px "JetBrains Mono", monospace';
  ctx.textAlign = "left";
  ctx.fillText(
    thermal ? "CAM-B · LWIR THERMAL 8–14µm" : "CAM-A · OPTICAL RGB 1080P",
    26,
    17
  );

  ctx.fillStyle = badgeColor;
  ctx.textAlign = "right";
  ctx.fillText(sensorState, w - 14, 17);

  ctx.fillStyle = "rgba(11, 12, 14, 0.84)";
  ctx.fillRect(0, h - 22, w, 22);
  ctx.strokeStyle = "#23262B";
  ctx.beginPath();
  ctx.moveTo(0, h - 22);
  ctx.lineTo(w, h - 22);
  ctx.stroke();

  ctx.fillStyle = "#8B929B";
  ctx.font = '500 9.5px "JetBrains Mono", monospace';
  ctx.textAlign = "left";
  if (thermal) {
    const hold =
      out.obstacle_hold_reason !== "NONE"
        ? `HOLD: ${out.obstacle_hold_reason}`
        : "HOLD: STANDBY";
    ctx.fillText(`CORRIDOR ±2.5M  |  ${hold}`, 12, h - 7.5);
  } else {
    ctx.fillText(
      `FOG ${Math.round(out.fog_density * 100)}%  |  GLARE ${Math.round(
        out.headlight_bloom * 100
      )}%  |  OCCL ${Math.round(out.obstacle_occlusion_pct)}%`,
      12,
      h - 7.5
    );
  }
  ctx.textAlign = "right";
  ctx.fillStyle = "#5D636C";
  ctx.fillText(`SEQ #${String(out.frame_seq).padStart(4, "0")}`, w - 12, h - 7.5);
  ctx.restore();
}

export const DualFeedCanvas: React.FC<DualFeedCanvasProps> = ({
  output,
  isPlaying,
  isActive = true,
}) => {
  const optRef = useRef<HTMLCanvasElement | null>(null);
  const thmRef = useRef<HTMLCanvasElement | null>(null);
  const outRef = useRef<SafetyOutput>(output);
  const playRef = useRef<boolean>(isPlaying);

  useEffect(() => {
    outRef.current = output;
  }, [output]);

  useEffect(() => {
    playRef.current = isPlaying;
  }, [isPlaying]);

  useEffect(() => {
    // Skip all heavy canvas draw calls & RAF scheduling while hidden behind IntroPortal
    if (!isActive) return;

    let rafId = 0;
    let phase = 0;
    let lastTs = performance.now();

    const loop = (now: number) => {
      const dt = Math.min(0.05, (now - lastTs) / 1000);
      lastTs = now;
      const o = outRef.current;

      if (playRef.current || o.speed_kmph > 0) {
        const scrollRate = (o.speed_kmph / 160) * 1.35;
        phase = (phase + dt * scrollRate) % 1;
      }

      const pulse = now / 1000;
      for (const [ref, isThermal] of [
        [optRef, false],
        [thmRef, true],
      ] as const) {
        const canvas = ref.current;
        if (!canvas) continue;
        const rect = canvas.getBoundingClientRect();
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const tw = Math.max(320, Math.round(rect.width * dpr));
        const th = Math.max(220, Math.round(rect.height * dpr));
        if (canvas.width !== tw || canvas.height !== th) {
          canvas.width = tw;
          canvas.height = th;
        }
        const ctx = canvas.getContext("2d");
        if (!ctx) continue;
        ctx.save();
        ctx.scale(dpr, dpr);
        renderFeed(ctx, rect.width, rect.height, o, phase, isThermal, pulse);
        ctx.restore();
      }

      rafId = requestAnimationFrame(loop);
    };

    rafId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafId);
  }, [isActive]);

  const borderAlert = output.primary_audio.priority_tag === "P1";
  const bracketClass = borderAlert ? "danger" : "amber";

  return (
    <div className={`dual-feed-shell ${borderAlert ? "p1-active" : ""}`}>
      <div className="dual-feed-grid">
        <div className="camera-pane">
          <span className={`vp-bracket tl ${bracketClass}`} />
          <span className={`vp-bracket tr ${bracketClass}`} />
          <span className={`vp-bracket bl ${bracketClass}`} />
          <span className={`vp-bracket br ${bracketClass}`} />
          <canvas ref={optRef} className="camera-canvas" />
        </div>
        <div className="camera-pane">
          <span className={`vp-bracket tl ${bracketClass}`} />
          <span className={`vp-bracket tr ${bracketClass}`} />
          <span className={`vp-bracket bl ${bracketClass}`} />
          <span className={`vp-bracket br ${bracketClass}`} />
          <canvas ref={thmRef} className="camera-canvas" />
        </div>
      </div>
    </div>
  );
};
