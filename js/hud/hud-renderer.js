(function () {
  /**
   * Renders crisp, collision-free overlays directly on canvas (both preview & 1080p MP4 export!):
   * - Optional Top Headline Card (yellow border style)
   * - Dynamic-width Telemetry HUD (KM/H | covered/total km | Live Clock/ETA | Progress Bar)
   * - Optional Preview-only Safe-Zone dashed guides
   * - Optional End Summary Glass Card (+XX km, STOP/STOPS singular-plural accurate!)
   * - Always-visible compliant Attribution Credit Bar + optional creator watermark
   */
  const rr = (c, x, y, w, h, r) => window.GeoUtils.roundRect(c, x, y, w, h, r);

  function rectsOverlap(a, b, pad = 4) {
    return !(
      a.x + a.w + pad < b.x ||
      a.x > b.x + b.w + pad ||
      a.y + a.h + pad < b.y ||
      a.y > b.y + b.h + pad
    );
  }

  function getAttributionString(state, usedStreetView) {
    const prov = window.MS_PROVIDERS;
    const styleCfg = prov.mapStyles[state.mapTheme] || prov.mapStyles.bright;
    const parts = [styleCfg.attribution];
    if (usedStreetView) {
      parts.push(prov.streetView.attribution);
    }
    if (state.routeType === 'road' && state.routingProvider === 'heigit_ors') {
      parts.push('© openrouteservice by HeiGIT');
    }
    return parts.join(' • ');
  }

  function drawSafeZoneGuides(c, w, h, state, isExport) {
    if (isExport || !state.showSafeZones) return;
    c.save();
    c.setLineDash([6, 5]);
    c.lineWidth = 1.2;
    c.strokeStyle = 'rgba(250, 204, 21, 0.45)';
    const topY = state.headlineEnabled ? h * 0.165 : h * 0.085;
    const botY = h * 0.80;
    c.beginPath();
    c.moveTo(10, topY);
    c.lineTo(w - 10, topY);
    c.moveTo(10, botY);
    c.lineTo(w - 10, botY);
    c.stroke();

    c.setLineDash([]);
    c.font = '600 9px "Inter", sans-serif';
    c.fillStyle = 'rgba(250, 204, 21, 0.72)';
    c.textAlign = 'left';
    c.fillText('SAFE ZONE TOP', 14, topY - 4);
    c.fillText('SUBTITLE / REELS SAFE ZONE', 14, botY + 11);
    c.restore();
  }

  function drawTopHeadlineCard(c, w, h, state) {
    if (!state.headlineEnabled) return null;
    const title = (state.headlineTitle || '').trim();
    const sub = (state.headlineSub || '').trim();
    if (!title && !sub) return null;

    const unit = Math.min(w, h) / 420;
    const padX = 16 * unit;
    const padY = 10 * unit;
    const margin = 12 * unit;
    const cardW = Math.min(w - margin * 2, Math.max(w * 0.62, 260 * unit));
    const titleSize = Math.max(12, Math.min(26, 17 * unit));
    const subSize = Math.max(9.5, Math.min(18, 11.5 * unit));
    const cardH = (title ? titleSize * 1.3 : 0) + (sub ? subSize * 1.45 : 0) + padY * 2;
    const cardX = margin;
    const cardY = margin;

    c.save();
    rr(c, cardX, cardY, cardW, cardH, 12 * unit);
    c.fillStyle = 'rgba(9, 13, 22, 0.86)';
    c.fill();
    c.lineWidth = Math.max(1.8, 2.2 * unit);
    c.strokeStyle = '#facc15';
    c.stroke();

    let ty = cardY + padY;
    c.textAlign = 'left';
    c.textBaseline = 'top';
    if (title) {
      c.font = `800 ${titleSize}px "Noto Sans Devanagari", "Inter", sans-serif`;
      c.fillStyle = '#fef08a';
      c.fillText(title, cardX + padX, ty, cardW - padX * 2);
      ty += titleSize * 1.3;
    }
    if (sub) {
      c.font = `600 ${subSize}px "Noto Sans Devanagari", "Inter", sans-serif`;
      c.fillStyle = '#f8fafc';
      c.fillText(sub, cardX + padX, ty, cardW - padX * 2);
    }
    c.restore();

    return { x: cardX, y: cardY, w: cardW, h: cardH };
  }

  function drawTelemetryHud(c, w, h, state, telemetry) {
    const {
      speedKmh = 0,
      coveredKm = 0,
      totalKm = 1,
      progressFrac = 0,
      clockText = '',
      activeZone = ''
    } = telemetry;

    const unit = Math.min(w, h) / 420;
    const margin = 12 * unit;
    const padX = 12 * unit;
    const gap = 14 * unit;

    const speedNumStr = String(Math.round(speedKmh));
    const speedUnitStr = ' KM/H';
    const distStr = `${coveredKm.toFixed(coveredKm < 10 ? 1 : 0)} / ${totalKm.toFixed(totalKm < 10 ? 1 : 0)} km`;

    const fSpeed = `800 ${17.5 * unit}px "Inter", sans-serif`;
    const fUnit = `700 ${9.2 * unit}px "Inter", sans-serif`;
    const fDist = `800 ${12 * unit}px "Inter", sans-serif`;
    const fClock = `700 ${10 * unit}px "Inter", sans-serif`;

    c.save();
    c.font = fSpeed;
    const wSpeed = c.measureText(speedNumStr).width;
    c.font = fUnit;
    const wUnit = c.measureText(speedUnitStr).width;
    c.font = fDist;
    const wDist = c.measureText(distStr).width;

    // Dynamic box width guarantees ZERO text overlap at ANY speed or distance (e.g., 268 KM/H | 1286 / 3036 km)!
    const minContentW = wSpeed + wUnit + gap + wDist;
    const boxW = Math.min(w - margin * 2, Math.max(178 * unit, minContentW + padX * 2));
    const showClock = state.showClock && clockText;
    const showZone = Boolean(state.regionEnabled && activeZone);
    const boxH = (showClock ? 58 : 44) * unit + (showZone ? 16 * unit : 0);

    const x = w - boxW - margin;
    const y = state.headlineEnabled && w < h ? margin + 62 * unit : margin;

    rr(c, x, y, boxW, boxH, 12 * unit);
    c.fillStyle = 'rgba(9, 13, 22, 0.80)';
    c.fill();
    c.lineWidth = Math.max(1, 1.2 * unit);
    c.strokeStyle = 'rgba(255, 255, 255, 0.18)';
    c.stroke();

    const rowY = y + 21 * unit;
    c.textBaseline = 'alphabetic';
    c.textAlign = 'left';
    c.font = fSpeed;
    c.fillStyle = '#00e5ff';
    c.fillText(speedNumStr, x + padX, rowY);

    c.font = fUnit;
    c.fillStyle = '#94a3b8';
    c.fillText(speedUnitStr, x + padX + wSpeed, rowY);

    c.font = fDist;
    c.fillStyle = '#4ade80';
    c.textAlign = 'right';
    c.fillText(distStr, x + boxW - padX, rowY);

    let barY = y + 32 * unit;
    if (showClock) {
      c.font = fClock;
      c.fillStyle = '#fde68a';
      c.textAlign = 'left';
      c.fillText(`🕒 ${clockText}`, x + padX, y + 36 * unit);
      barY = y + 44 * unit;
    }
    if (showZone) {
      c.font = `700 ${9.5 * unit}px "Noto Sans Devanagari", "Inter", sans-serif`;
      c.fillStyle = '#7dd3fc';
      c.textAlign = 'left';
      c.fillText(`📍 ${activeZone}`, x + padX, barY + 2 * unit, boxW - padX * 2);
      barY += 15 * unit;
    }

    const trackX = x + padX;
    const trackW = boxW - padX * 2;
    const trackH = 4.6 * unit;
    rr(c, trackX, barY, trackW, trackH, trackH / 2);
    c.fillStyle = 'rgba(255, 255, 255, 0.16)';
    c.fill();

    const fillW = trackW * Math.max(0, Math.min(1, progressFrac));
    if (fillW > 0) {
      const grad = c.createLinearGradient(trackX, 0, trackX + trackW, 0);
      grad.addColorStop(0, '#00e5ff');
      grad.addColorStop(1, '#22c55e');
      rr(c, trackX, barY, fillW, trackH, trackH / 2);
      c.fillStyle = grad;
      c.fill();
    }

    // Glowing head dot
    c.beginPath();
    c.arc(trackX + fillW, barY + trackH / 2, 4 * unit, 0, Math.PI * 2);
    c.fillStyle = '#ffffff';
    c.fill();
    c.lineWidth = 1.6 * unit;
    c.strokeStyle = '#22c55e';
    c.stroke();

    c.restore();
    return { x, y, w: boxW, h: boxH };
  }

  function drawEndSummaryCard(c, w, h, state, totalKm, stopCount, alpha) {
    if (!state.showEndCard || alpha <= 0.02) return;
    const unit = Math.min(w, h) / 420;
    const cardW = Math.min(w * 0.82, 340 * unit);
    const cardH = 160 * unit;
    const x = (w - cardW) / 2;
    const y = (h - cardH) / 2;

    const kmLabel = totalKm >= 10 ? `${Math.round(totalKm)} KM` : `${totalKm.toFixed(1)} KM`;
    const stopWord = stopCount === 1 ? 'STOP' : 'STOPS';
    const timeLabel = `${Math.round(state.tripDurationMin || 0)} MIN`;

    c.save();
    c.globalAlpha = Math.max(0, Math.min(1, alpha));
    c.fillStyle = 'rgba(2, 6, 23, 0.45)';
    c.fillRect(0, 0, w, h);

    c.shadowColor = 'rgba(0,0,0,0.6)';
    c.shadowBlur = 24;
    rr(c, x, y, cardW, cardH, 18 * unit);
    c.fillStyle = 'rgba(15, 23, 42, 0.88)';
    c.fill();
    c.shadowBlur = 0;
    c.lineWidth = 1.6 * unit;
    c.strokeStyle = 'rgba(56, 189, 248, 0.65)';
    c.stroke();

    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.font = `700 ${11 * unit}px "Inter", sans-serif`;
    c.fillStyle = '#38bdf8';
    c.fillText('JOURNEY COMPLETE', w / 2, y + 26 * unit);

    c.font = `800 ${15 * unit}px "Noto Sans Devanagari", "Inter", sans-serif`;
    c.fillStyle = '#ffffff';
    c.fillText(`${state.start.label} → ${state.end.label}`, w / 2, y + 54 * unit, cardW - 26 * unit);

    // Divider
    c.strokeStyle = 'rgba(255,255,255,0.14)';
    c.lineWidth = 1;
    c.beginPath();
    c.moveTo(x + 22 * unit, y + 76 * unit);
    c.lineTo(x + cardW - 22 * unit, y + 76 * unit);
    c.stroke();

    // 3 crisp stat columns
    const cols = [
      { v: kmLabel, l: 'DISTANCE', col: '#4ade80' },
      { v: String(stopCount), l: stopWord, col: '#facc15' },
      { v: timeLabel, l: 'EST. TIME', col: '#00e5ff' }
    ];
    cols.forEach((item, idx) => {
      const cx = x + (cardW / 3) * (idx + 0.5);
      c.font = `800 ${19 * unit}px "Inter", sans-serif`;
      c.fillStyle = item.col;
      c.fillText(item.v, cx, y + 106 * unit);
      c.font = `700 ${9.5 * unit}px "Inter", sans-serif`;
      c.fillStyle = '#94a3b8';
      c.fillText(item.l, cx, y + 128 * unit);
    });

    c.restore();
  }

  function drawAttributionAndWatermark(c, w, h, state, usedStreetView) {
    const unit = Math.min(w, h) / 420;
    const padX = 8 * unit;
    const bottomY = h - 8 * unit;

    // 1. Always-visible Attribution Credit (Required by OpenFreeMap, OpenStreetMap, KartaView, Esri!)
    const creditText = getAttributionString(state, usedStreetView);
    const fCredit = `600 ${Math.max(8, Math.min(11, 8.8 * unit))}px "Inter", sans-serif`;
    c.save();
    c.font = fCredit;
    const creditW = Math.min(w - 18 * unit, c.measureText(creditText).width + padX * 2);
    const creditH = 18 * unit;
    const cx = w - creditW - 8 * unit;
    const cy = bottomY - creditH;

    rr(c, cx, cy, creditW, creditH, 5 * unit);
    c.fillStyle = 'rgba(2, 6, 23, 0.72)';
    c.fill();
    c.fillStyle = 'rgba(248, 250, 252, 0.90)';
    c.textAlign = 'right';
    c.textBaseline = 'middle';
    c.fillText(creditText, cx + creditW - padX, cy + creditH / 2 + 0.5, creditW - padX * 2);
    c.restore();

    // 2. Creator Watermark (bottom-left, stays clear of attribution!)
    const wm = (state.watermarkText || '').trim();
    if (wm) {
      const fWm = `700 ${Math.max(9, Math.min(13, 10 * unit))}px "Noto Sans Devanagari", "Inter", sans-serif`;
      c.save();
      c.font = fWm;
      const wmW = Math.min(w * 0.42, c.measureText(wm).width + padX * 2);
      const wmH = 19 * unit;
      const wx = 8 * unit;
      const wy = bottomY - wmH;
      if (wx + wmW < cx - 6) {
        rr(c, wx, wy, wmW, wmH, 6 * unit);
        c.fillStyle = 'rgba(9, 13, 22, 0.62)';
        c.fill();
        c.strokeStyle = 'rgba(255,255,255,0.16)';
        c.lineWidth = 0.9;
        c.stroke();
        c.fillStyle = '#f8fafc';
        c.textAlign = 'left';
        c.textBaseline = 'middle';
        c.fillText(wm, wx + padX, wy + wmH / 2 + 0.5, wmW - padX * 2);
      }
      c.restore();
    }
  }

  window.HudRenderer = {
    rectsOverlap,
    drawSafeZoneGuides,
    drawTopHeadlineCard,
    drawTelemetryHud,
    drawEndSummaryCard,
    drawAttributionAndWatermark,
    getAttributionString
  };
})();
