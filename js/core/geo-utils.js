(function () {
  const OLC_ALPHABET = '23456789CFGHJMPQRVWX';
  const PAIR_RESOLUTIONS = [20.0, 1.0, 0.05, 0.0025, 0.000125];

  function toRad(deg) { return (deg * Math.PI) / 180; }
  function toDeg(rad) { return (rad * 180) / Math.PI; }

  function haversineKm(lat1, lng1, lat2, lng2) {
    const R = 6371;
    const dLat = toRad(lat2 - lat1);
    const dLng = toRad(lng2 - lng1);
    const a =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) *
      Math.sin(dLng / 2) * Math.sin(dLng / 2);
    return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }

  function bearingDeg(lng1, lat1, lng2, lat2) {
    const phi1 = toRad(lat1);
    const phi2 = toRad(lat2);
    const lam = toRad(lng2 - lng1);
    const y = Math.sin(lam) * Math.cos(phi2);
    const x = Math.cos(phi1) * Math.sin(phi2) - Math.sin(phi1) * Math.cos(phi2) * Math.cos(lam);
    return (toDeg(Math.atan2(y, x)) + 360) % 360;
  }

  function angleDiffDeg(a, b) {
    return Math.abs(((b - a + 540) % 360) - 180);
  }

  function lerpAngleDeg(from, to, alpha) {
    const diff = ((to - from + 540) % 360) - 180;
    return (from + diff * alpha + 360) % 360;
  }

  function easeInOutCubic(t) {
    return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  }

  function clamp(v, min, max) {
    return Math.max(min, Math.min(max, v));
  }

  function encodePlusCode(lat, lng, len = 8) {
    let adjLat = clamp(lat, -90, 90) + 90;
    let adjLng = clamp(lng, -180, 180) + 180;
    let code = '';
    for (let i = 0; i < len; i += 2) {
      const res = PAIR_RESOLUTIONS[i / 2];
      const dLat = Math.floor(adjLat / res);
      const dLng = Math.floor(adjLng / res);
      adjLat -= dLat * res;
      adjLng -= dLng * res;
      code += OLC_ALPHABET[dLat] + OLC_ALPHABET[dLng];
    }
    return code;
  }

  function decodePlusCode(codeInput, refLat, refLng) {
    if (!codeInput) return null;
    let code = codeInput.toUpperCase().trim();
    const plusIdx = code.indexOf('+');
    if (plusIdx === -1) return null;
    if (plusIdx < 8) {
      if (!Number.isFinite(refLat) || !Number.isFinite(refLng)) return null;
      code = encodePlusCode(refLat, refLng, 8).slice(0, 8 - plusIdx) + code;
    }
    const clean = code.replace('+', '');
    if (clean.length < 8) return null;
    let lat = -90, lng = -180;
    for (let i = 0; i < Math.min(10, clean.length); i += 2) {
      const lv = OLC_ALPHABET.indexOf(clean[i]);
      const gv = OLC_ALPHABET.indexOf(clean[i + 1]);
      if (lv === -1 || gv === -1) return null;
      lat += lv * PAIR_RESOLUTIONS[i / 2];
      lng += gv * PAIR_RESOLUTIONS[i / 2];
    }
    const res = PAIR_RESOLUTIONS[Math.min(4, Math.floor(clean.length / 2) - 1)];
    let fLat = lat + res / 2;
    let fLng = lng + res / 2;
    if (plusIdx < 8 && Number.isFinite(refLat) && Number.isFinite(refLng)) {
      const span = PAIR_RESOLUTIONS[Math.max(0, plusIdx / 2 - 1)] || 1.0;
      while (fLat - refLat > span / 2) fLat -= span;
      while (refLat - fLat > span / 2) fLat += span;
      while (fLng - refLng > span / 2) fLng -= span;
      while (refLng - fLng > span / 2) fLng += span;
    }
    return { lat: fLat, lng: fLng };
  }

  function extractCoordsFromText(str) {
    if (!str) return null;
    let decoded = str;
    try { decoded = decodeURIComponent(str); } catch {}
    const dMatch = decoded.match(/!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/);
    if (dMatch) return { lat: parseFloat(dMatch[1]), lng: parseFloat(dMatch[2]) };
    const qMatch = decoded.match(/[?&](?:q|ll|center)=(-?\d+\.\d+)\s*,\s*(-?\d+\.\d+)/i);
    if (qMatch) return { lat: parseFloat(qMatch[1]), lng: parseFloat(qMatch[2]) };
    const atMatch = decoded.match(/@(-?\d+\.\d+),(-?\d+\.\d+)/);
    if (atMatch) return { lat: parseFloat(atMatch[1]), lng: parseFloat(atMatch[2]) };
    const pMatch = decoded.trim().match(/^(-?\d+\.\d+)\s*,\s*(-?\d+\.\d+)$/);
    if (pMatch) return { lat: parseFloat(pMatch[1]), lng: parseFloat(pMatch[2]) };
    return null;
  }

  function isDirectLinkOrCoords(text) {
    return (
      /^https?:\/\//i.test(text) ||
      /maps\.app\.goo\.gl|google\.com\/maps|goo\.gl\/maps/i.test(text) ||
      /^(-?\d+\.\d+)\s*,\s*(-?\d+\.\d+)$/.test(text) ||
      /\b[23456789CFGHJMPQRVWX]{4,8}\+[23456789CFGHJMPQRVWX]{2,4}\b/i.test(text)
    );
  }

  // Generate great-circle style arc coordinates between two points
  function buildDirectArcCoords(startLngLat, endLngLat, steps = 90) {
    const coords = [];
    const lat1 = startLngLat[1], lng1 = startLngLat[0];
    const lat2 = endLngLat[1], lng2 = endLngLat[0];
    const dist = haversineKm(lat1, lng1, lat2, lng2);
    if (typeof turf !== 'undefined' && dist > 1) {
      try {
        const line = turf.greatCircle(turf.point(startLngLat), turf.point(endLngLat), { npoints: steps });
        if (line?.geometry?.type === 'LineString') return line.geometry.coordinates;
      } catch {}
    }
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      coords.push([lng1 + (lng2 - lng1) * t, lat1 + (lat2 - lat1) * t]);
    }
    return coords;
  }

  // Precompute dense route table ONCE so per-frame animation does ZERO Turf calls!
  function buildRouteTable(rawCoords) {
    if (!Array.isArray(rawCoords) || rawCoords.length < 2) {
      return { coords: [], cumKm: [], bearings: [], totalKm: 0, bbox: null };
    }

    // Deduplicate consecutive identical points
    const pts = [rawCoords[0]];
    for (let i = 1; i < rawCoords.length; i++) {
      const prev = pts[pts.length - 1];
      const curr = rawCoords[i];
      if (Math.hypot(curr[0] - prev[0], curr[1] - prev[1]) > 1e-7) {
        pts.push(curr);
      }
    }
    if (pts.length < 2) pts.push(rawCoords[rawCoords.length - 1]);

    const cumKm = new Array(pts.length);
    cumKm[0] = 0;
    let minLng = pts[0][0], maxLng = pts[0][0], minLat = pts[0][1], maxLat = pts[0][1];

    for (let i = 1; i < pts.length; i++) {
      const d = haversineKm(pts[i - 1][1], pts[i - 1][0], pts[i][1], pts[i][0]);
      cumKm[i] = cumKm[i - 1] + d;
      if (pts[i][0] < minLng) minLng = pts[i][0];
      if (pts[i][0] > maxLng) maxLng = pts[i][0];
      if (pts[i][1] < minLat) minLat = pts[i][1];
      if (pts[i][1] > maxLat) maxLat = pts[i][1];
    }

    const bearings = new Array(pts.length);
    for (let i = 0; i < pts.length - 1; i++) {
      bearings[i] = bearingDeg(pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1]);
    }
    bearings[pts.length - 1] = bearings[pts.length - 2] || 0;

    return {
      coords: pts,
      cumKm,
      bearings,
      totalKm: Math.max(0.05, cumKm[cumKm.length - 1]),
      bbox: [minLng, minLat, maxLng, maxLat]
    };
  }

  // O(log N) binary search lookup along precomputed route table
  function sampleRouteAtKm(table, km) {
    const { coords, cumKm, bearings, totalKm } = table;
    if (!coords.length) return { lng: 0, lat: 0, bearing: 0, idx: 0 };
    if (km <= 0) return { lng: coords[0][0], lat: coords[0][1], bearing: bearings[0], idx: 0 };
    if (km >= totalKm) {
      const last = coords.length - 1;
      return { lng: coords[last][0], lat: coords[last][1], bearing: bearings[last], idx: last };
    }

    let lo = 0, hi = cumKm.length - 1;
    while (lo < hi - 1) {
      const mid = (lo + hi) >> 1;
      if (cumKm[mid] <= km) lo = mid;
      else hi = mid;
    }

    const span = cumKm[hi] - cumKm[lo];
    const t = span > 1e-8 ? (km - cumKm[lo]) / span : 0;
    const lng = coords[lo][0] + (coords[hi][0] - coords[lo][0]) * t;
    const lat = coords[lo][1] + (coords[hi][1] - coords[lo][1]) * t;
    const b = lerpAngleDeg(bearings[lo], bearings[hi], t);
    return { lng, lat, bearing: b, idx: lo };
  }

  function sliceRouteCoords(table, startKm, endKm) {
    if (!table || table.coords.length < 2) return [];
    const s = clamp(startKm, 0, table.totalKm);
    const e = clamp(endKm, 0, table.totalKm);
    if (e <= s) {
      const p = sampleRouteAtKm(table, s);
      return [[p.lng, p.lat], [p.lng, p.lat]];
    }
    const pStart = sampleRouteAtKm(table, s);
    const pEnd = sampleRouteAtKm(table, e);
    const out = [[pStart.lng, pStart.lat]];
    for (let i = pStart.idx + 1; i <= pEnd.idx && i < table.coords.length; i++) {
      if (table.cumKm[i] > s + 1e-6 && table.cumKm[i] < e - 1e-6) {
        out.push(table.coords[i]);
      }
    }
    out.push([pEnd.lng, pEnd.lat]);
    return out;
  }

  // Approximate nearest km along route table (fast linear scan without Turf overhead)
  function findNearestKmOnTable(table, lng, lat) {
    let bestKm = 0;
    let bestDist = Infinity;
    for (let i = 0; i < table.coords.length; i++) {
      const d = haversineKm(lat, lng, table.coords[i][1], table.coords[i][0]);
      if (d < bestDist) {
        bestDist = d;
        bestKm = table.cumKm[i];
      }
    }
    return { km: bestKm, distKm: bestDist };
  }

  function roundRect(ctx, x, y, w, h, r) {
    const rad = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.arcTo(x + w, y, x + w, y + h, rad);
    ctx.arcTo(x + w, y + h, x, y + h, rad);
    ctx.arcTo(x, y + h, x, y, rad);
    ctx.arcTo(x, y, x + w, y, rad);
    ctx.closePath();
  }

  function formatClockMinutes(totalMinutes) {
    const wrapped = ((Math.round(totalMinutes) % 1440) + 1440) % 1440;
    let hh = Math.floor(wrapped / 60);
    const mm = String(wrapped % 60).padStart(2, '0');
    const ampm = hh >= 12 ? 'PM' : 'AM';
    hh = hh % 12;
    if (hh === 0) hh = 12;
    return `${String(hh).padStart(2, '0')}:${mm} ${ampm}`;
  }

  function parseStartTimeToMinutes(hhmm) {
    const parts = String(hhmm || '09:00').split(':');
    const h = Number(parts[0]) || 0;
    const m = Number(parts[1]) || 0;
    return h * 60 + m;
  }

  window.GeoUtils = {
    toRad,
    toDeg,
    haversineKm,
    bearingDeg,
    angleDiffDeg,
    lerpAngleDeg,
    easeInOutCubic,
    clamp,
    decodePlusCode,
    extractCoordsFromText,
    isDirectLinkOrCoords,
    buildDirectArcCoords,
    buildRouteTable,
    sampleRouteAtKm,
    sliceRouteCoords,
    findNearestKmOnTable,
    roundRect,
    formatClockMinutes,
    parseStartTimeToMinutes
  };
})();
