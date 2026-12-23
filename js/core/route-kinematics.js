(function () {
  // Precompute sharp corners ONCE from the pre-sampled route table
  function detectSharpTurns(table) {
    if (!table || !table.coords || table.coords.length < 4 || table.totalKm < 0.2) return [];
    const totalKm = table.totalKm;
    const stepKm = Math.max(0.025, Math.min(0.12, totalKm / 260));
    const winKm = Math.max(0.04, Math.min(0.14, stepKm * 1.4));
    const minZoomGapKm = Math.max(0.35, totalKm * 0.08);
    const turns = [];
    let lastZoomKm = -999;

    for (let d = winKm * 2; d < totalKm - winKm * 2; d += stepKm) {
      const pPrev = window.GeoUtils.sampleRouteAtKm(table, d - winKm);
      const pCurr = window.GeoUtils.sampleRouteAtKm(table, d);
      const pNext = window.GeoUtils.sampleRouteAtKm(table, d + winKm);

      const b1 = window.GeoUtils.bearingDeg(pPrev.lng, pPrev.lat, pCurr.lng, pCurr.lat);
      const b2 = window.GeoUtils.bearingDeg(pCurr.lng, pCurr.lat, pNext.lng, pNext.lat);
      const diff = window.GeoUtils.angleDiffDeg(b1, b2);

      if (diff >= 26) {
        const frac = d / totalKm;
        const severity = Math.min(1, (diff - 26) / 64);
        const allowZoom = diff >= 42 && (d - lastZoomKm >= minZoomGapKm);
        const prev = turns[turns.length - 1];
        if (prev && Math.abs(frac - prev.fraction) < 0.03) {
          if (severity > prev.severity) {
            prev.fraction = frac;
            prev.severity = severity;
            if (allowZoom && !prev.allowZoom) {
              prev.allowZoom = true;
              lastZoomKm = d;
            }
          }
        } else {
          if (allowZoom) lastZoomKm = d;
          turns.push({ fraction: frac, severity, allowZoom });
        }
      }
    }
    return turns;
  }

  /**
   * Evaluate speed multiplier, braking state, turn zoom boost, and active stop highlight.
   * Uses ONLY pure math — zero Turf calls per frame!
   */
  function evaluate({ travelFrac, state, computedStops, sharpTurns, activeHaltStopIdx }) {
    const edge = Math.sin(Math.min(1, Math.max(0.02, travelFrac)) * Math.PI);
    // Smooth start/end ease while keeping cruising fast & steady
    let factor = 0.42 + 0.58 * Math.pow(edge, 0.35);
    let isBraking = travelFrac > 0.965;
    let highlightedStopIdx = -1;
    let turnZoomBoost = 0;

    const zoomScale = (Number(state.turnZoomIntensity ?? 35) || 0) / 100;
    const slowScale = (Number(state.turnSlowIntensity ?? 55) || 0) / 100;

    if (state.routeType === 'road' && Array.isArray(sharpTurns)) {
      const brakeRad = 0.028;
      const zoomRad = 0.046;
      for (let i = 0; i < sharpTurns.length; i++) {
        const t = sharpTurns[i];
        const dist = Math.abs(travelFrac - t.fraction);
        if (dist < brakeRad && slowScale > 0) {
          const prox = 1 - dist / brakeRad;
          const bell = 0.5 - 0.5 * Math.cos(prox * Math.PI);
          const cornerFactor = Math.max(0.28, 1 - bell * slowScale * (0.42 + 0.3 * t.severity));
          if (cornerFactor < factor) {
            factor = cornerFactor;
            if (travelFrac <= t.fraction + 0.004 && prox > 0.25) isBraking = true;
          }
        }
        if (t.allowZoom && dist < zoomRad && zoomScale > 0) {
          const zProx = 1 - dist / zoomRad;
          const zBell = 0.5 - 0.5 * Math.cos(zProx * Math.PI);
          const boost = zBell * zoomScale * (0.6 + 0.5 * t.severity);
          if (boost > turnZoomBoost) turnZoomBoost = boost;
        }
      }
    }

    if (Array.isArray(computedStops)) {
      const appRad = 0.026;
      const depRad = 0.024;
      for (let i = 0; i < computedStops.length; i++) {
        const st = computedStops[i];
        const delta = st.fraction - travelFrac;
        if (delta >= 0 && delta < appRad) {
          const norm = delta / appRad;
          const minCrawl = state.stopBehavior === 'halt' ? 0.14 : 0.3;
          const curve = minCrawl + (1 - minCrawl) * Math.pow(norm, 1.3);
          if (curve < factor) {
            factor = curve;
            isBraking = true;
          }
          highlightedStopIdx = i;
        } else if (delta < 0 && Math.abs(delta) < depRad) {
          const norm = Math.abs(delta) / depRad;
          const minCrawl = state.stopBehavior === 'halt' ? 0.22 : 0.3;
          const curve = minCrawl + (1 - minCrawl) * Math.pow(norm, 0.72);
          if (curve < factor) factor = curve;
          if (Math.abs(delta) < 0.018) highlightedStopIdx = i;
        }
      }
    }

    if (activeHaltStopIdx !== -1) {
      factor = 0;
      isBraking = true;
      highlightedStopIdx = activeHaltStopIdx;
    }

    return {
      factor: Math.max(0, factor),
      isBraking,
      highlightedStopIdx,
      turnZoomBoost
    };
  }

  window.RouteKinematics = {
    detectSharpTurns,
    evaluate
  };
})();
