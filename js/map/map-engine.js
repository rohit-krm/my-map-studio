(function () {
  /**
   * MapStudio Car v2 — Core MapLibre Studio Engine
   * - Crisp OpenFreeMap vector styles (Hindi/English/Local labels, ZERO raster blur!)
   * - Optional Satellite (Test) with crisp vector labels overlayed cleanly
   * - NO Earth Zoom-In by default (starts directly at route origin!)
   * - Precomputed O(log N) binary-search route lookup (ZERO Turf per frame!)
   * - Smooth Drone Follow Bearing OR North-Up Lock + 3D Orbit segments
   * - Convoy mode (1-5 cars cleanly spaced along the exact road!)
   * - Place Style modes (always | when_passed | while_passing) + Safe-Zone & Collision Avoidance
   * - Street View (KartaView) + Stop/Segment My Clip cinema card overlay
   * - Dynamic HUD + End Summary Glass Card + Always-visible Attribution
   */
  let map = null;
  let state = null;
  let routeTable = null;
  let sharpTurns = [];
  let computedStops = [];
  let destPhotoImg = null;
  let rafId = null;
  let isPlaying = false;
  let isExportMode = false;
  let progress = 0; // 0..1 across full timeline (driving + optional intro/outro + end card)
  let lastTs = null;
  let lastTelemetry = { speedKmh: 0, coveredKm: 0, totalKm: 1, progressFrac: 0, clockText: '', usedStreetView: false, endCardAlpha: 0 };

  // Smooth camera & vehicle state
  let smoothBearing = 0;
  let smoothZoom = null;
  let smoothPitch = null;
  let smoothCarAngle = null;
  let smoothSteer = 0;
  let wheelPhase = 0;

  // Halt / Media Hold state
  let activeHaltIdx = -1;
  let haltRemaining = 0;
  let haltDuration = 1.5;
  let completedHalts = new Set();
  let usedStreetViewInRun = false;

  const overlayCanvas = document.getElementById('overlay-canvas');
  const ctx = overlayCanvas.getContext('2d');
  const scrubber = document.getElementById('timeline-scrubber');

  function applyLabelLanguageToStyle(styleObj, lang) {
    if (!styleObj || !Array.isArray(styleObj.layers)) return styleObj;
    const isNight = state?.mapTheme === 'dark';

    styleObj.layers.forEach((layer) => {
      if (layer.type === 'symbol' && layer.layout && layer.layout['text-field']) {
        const tf = JSON.stringify(layer.layout['text-field']);
        if (tf.includes('name')) {
          try {
            if (lang === 'hi') {
              layer.layout['text-field'] = ['coalesce', ['get', 'name:hi'], ['get', 'name']];
            } else if (lang === 'en') {
              layer.layout['text-field'] = ['coalesce', ['get', 'name:en'], ['get', 'name']];
            }
            // Extra halo contrast for crisp readability on moving video
            layer.paint = layer.paint || {};
            layer.paint['text-halo-width'] = Math.max(1.6, Number(layer.paint['text-halo-width']) || 1.6);
            layer.paint['text-halo-color'] = isNight ? 'rgba(2, 6, 23, 0.92)' : 'rgba(255, 255, 255, 0.92)';
          } catch {}
        }
      }
    });
    return styleObj;
  }

  async function buildMapStyle(themeId, labelLang) {
    const prov = window.MS_PROVIDERS;
    const cfg = prov.mapStyles[themeId] || prov.mapStyles.bright;

    // Satellite Test mode: cleanly composite OpenFreeMap vector labels ON TOP of Esri satellite (no blurry raster text!)
    if (cfg.type === 'raster') {
      const baseStyle = {
        version: 8,
        sources: {
          esriSat: {
            type: 'raster',
            tiles: cfg.tiles,
            tileSize: cfg.tileSize || 256,
            maxzoom: cfg.maxzoom || 17,
            attribution: cfg.attribution
          }
        },
        layers: [
          { id: 'bg-base', type: 'background', paint: { 'background-color': '#0b1410' } },
          { id: 'sat-raster', type: 'raster', source: 'esriSat', paint: { 'raster-fade-duration': 0 } }
        ]
      };
      // Attempt to overlay crisp OpenFreeMap vector symbol labels transparently
      try {
        const res = await fetch(prov.mapStyles.positron.url);
        if (res.ok) {
          const vec = await res.json();
          if (vec.glyphs) baseStyle.glyphs = vec.glyphs;
          if (vec.sprite) baseStyle.sprite = vec.sprite;
          Object.entries(vec.sources || {}).forEach(([k, v]) => {
            if (!baseStyle.sources[k]) baseStyle.sources[k] = v;
          });
          (vec.layers || []).forEach((l) => {
            if (l.type === 'symbol' && l.layout && l.layout['text-field']) {
              const copy = JSON.parse(JSON.stringify(l));
              copy.paint = copy.paint || {};
              copy.paint['text-color'] = '#ffffff';
              copy.paint['text-halo-color'] = 'rgba(2, 6, 23, 0.9)';
              copy.paint['text-halo-width'] = 2;
              baseStyle.layers.push(copy);
            }
          });
          applyLabelLanguageToStyle(baseStyle, labelLang);
        }
      } catch {
        // Fallback: satellite imagery alone + crisp overlayCanvas stop badges
      }
      return baseStyle;
    }

    // OpenFreeMap Vector Styles
    for (const candidate of [cfg.url, cfg.fallbackUrl]) {
      if (!candidate) continue;
      try {
        const ctrl = new AbortController();
        const t = setTimeout(() => ctrl.abort(), 6000);
        const res = await fetch(candidate, { signal: ctrl.signal });
        clearTimeout(t);
        if (!res.ok) continue;
        const styleObj = await res.json();
        applyLabelLanguageToStyle(styleObj, labelLang);

        // If Dark theme fell back to positron/bright, gently tint it dark night-mode
        if (cfg.isDark && candidate === cfg.fallbackUrl && Array.isArray(styleObj.layers)) {
          styleObj.layers.forEach((l) => {
            l.paint = l.paint || {};
            if (l.type === 'background') l.paint['background-color'] = '#060c18';
            else if (l.type === 'fill' && /water/i.test(l.id)) l.paint['fill-color'] = '#0f2942';
            else if (l.type === 'fill') l.paint['fill-color'] = '#111827';
            else if (l.type === 'symbol') {
              l.paint['text-color'] = '#e2e8f0';
              l.paint['text-halo-color'] = 'rgba(2,6,23,0.95)';
            }
          });
        }
        return styleObj;
      } catch {}
    }

    return cfg.url;
  }

  function addRouteLayers() {
    if (!map || !routeTable || !routeTable.coords.length) return;
    if (map.getSource('ms-full-route')) return;

    const isArc = state.routeType === 'arc';
    const isNight = state.mapTheme === 'dark';

    map.addSource('ms-full-route', {
      type: 'geojson',
      data: { type: 'Feature', geometry: { type: 'LineString', coordinates: routeTable.coords }, properties: {} }
    });
    map.addSource('ms-active-route', {
      type: 'geojson',
      data: { type: 'Feature', geometry: { type: 'LineString', coordinates: [routeTable.coords[0], routeTable.coords[0]] }, properties: {} }
    });

    // Build Amber Street-View & Purple Clip route highlights
    const segFeatures = [];
    (state.segments || []).forEach((seg) => {
      if (seg.mode === 'map') return;
      const sc = window.GeoUtils.sliceRouteCoords(routeTable, seg.startKm, seg.endKm);
      if (sc.length < 2) return;
      const col = seg.mode === 'clip' ? '#a855f7' : seg.mode === 'orbit' ? '#38bdf8' : state.streetAvailColor || '#f97316';
      segFeatures.push({
        type: 'Feature',
        geometry: { type: 'LineString', coordinates: sc },
        properties: { color: col }
      });
    });
    map.addSource('ms-special-segs', {
      type: 'geojson',
      data: { type: 'FeatureCollection', features: segFeatures }
    });

    // Night streetlight glow
    map.addLayer({
      id: 'ms-night-glow',
      type: 'line',
      source: 'ms-full-route',
      layout: { 'line-join': 'round', 'line-cap': 'butt' },
      paint: {
        'line-color': '#fbbf24',
        'line-width': 18,
        'line-dasharray': [0.25, 2.8],
        'line-blur': 4,
        'line-opacity': isNight && !isArc ? 0.6 : 0
      }
    });

    // Road shoulder casing
    map.addLayer({
      id: 'ms-road-shoulder',
      type: 'line',
      source: 'ms-full-route',
      layout: { 'line-join': 'round', 'line-cap': 'round' },
      paint: {
        'line-color': isArc ? '#38bdf8' : isNight ? '#475569' : '#f8fafc',
        'line-width': isArc ? 3 : 13,
        'line-dasharray': isArc ? [3, 3] : [1, 0],
        'line-opacity': isArc ? 0.7 : 0.9
      }
    });

    // Asphalt base
    map.addLayer({
      id: 'ms-road-core',
      type: 'line',
      source: 'ms-full-route',
      layout: { 'line-join': 'round', 'line-cap': 'round' },
      paint: {
        'line-color': isArc ? '#0284c7' : isNight ? '#090d16' : (state.roadColor || '#0f172a'),
        'line-width': isArc ? 0 : 9.5,
        'line-opacity': isArc ? 0 : 0.95
      }
    });

    // Orange / Purple highlighted segments along base road
    map.addLayer({
      id: 'ms-special-segs-layer',
      type: 'line',
      source: 'ms-special-segs',
      layout: { 'line-join': 'round', 'line-cap': 'round' },
      paint: {
        'line-color': ['coalesce', ['get', 'color'], '#f97316'],
        'line-width': 11,
        'line-opacity': 0.55
      }
    });

    // Center dashed lane markings
    map.addLayer({
      id: 'ms-lane-dash',
      type: 'line',
      source: 'ms-full-route',
      layout: { 'line-join': 'round', 'line-cap': 'butt' },
      paint: {
        'line-color': isNight ? '#fde047' : '#e2e8f0',
        'line-width': 1.5,
        'line-dasharray': [2.5, 2.5],
        'line-opacity': isArc ? 0 : 0.78
      }
    });

    // Active covered glowing trail
    map.addLayer({
      id: 'ms-covered-glow',
      type: 'line',
      source: 'ms-active-route',
      layout: { 'line-join': 'round', 'line-cap': 'round' },
      paint: {
        'line-color': isArc ? '#38bdf8' : (state.pathColor || '#22c55e'),
        'line-width': isArc ? 10 : 14,
        'line-blur': 4,
        'line-opacity': isNight ? 0.58 : 0.35
      }
    });
    map.addLayer({
      id: 'ms-covered-main',
      type: 'line',
      source: 'ms-active-route',
      layout: { 'line-join': 'round', 'line-cap': 'round' },
      paint: {
        'line-color': isArc ? '#e0f2fe' : (state.pathColor || '#22c55e'),
        'line-width': isArc ? 4 : 7.5,
        'line-opacity': 0.98
      }
    });
  }

  function preloadDestPhoto() {
    destPhotoImg = null;
    if (!state?.end?.pinPhotoDataUrl) return;
    const im = new Image();
    im.onload = () => { destPhotoImg = im; renderFrame(progress); };
    im.src = state.end.pinPhotoDataUrl;
  }

  function prepareRouteData() {
    routeTable = window.GeoUtils.buildRouteTable(state.routeCoords || []);
    sharpTurns = window.RouteKinematics.detectSharpTurns(routeTable);
    computedStops = (state.stops || [])
      .filter((s) => s.name && s.name.trim())
      .map((s, idx) => {
        const km = window.GeoUtils.clamp(Number(s.kmFromStart) || 0, 0.05, Math.max(0.1, routeTable.totalKm - 0.05));
        const pt = window.GeoUtils.sampleRouteAtKm(routeTable, km);
        return {
          ...s,
          km,
          fraction: km / routeTable.totalKm,
          coord: [pt.lng, pt.lat],
          side: idx % 2 === 0 ? -1 : 1
        };
      })
      .sort((a, b) => a.fraction - b.fraction);
  }

  function resizeOverlay() {
    const container = document.getElementById('video-frame-container');
    if (!container) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const rect = container.getBoundingClientRect();
    overlayCanvas.width = Math.max(1, Math.floor(rect.width * dpr));
    overlayCanvas.height = Math.max(1, Math.floor(rect.height * dpr));
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  async function init(newState) {
    state = newState;
    progress = 0;
    lastTs = null;
    isExportMode = false;
    smoothZoom = null;
    smoothPitch = null;
    smoothCarAngle = null;
    smoothSteer = 0;
    wheelPhase = 0;
    activeHaltIdx = -1;
    haltRemaining = 0;
    completedHalts.clear();
    usedStreetViewInRun = false;

    preloadDestPhoto();
    prepareRouteData();
    window.MediaPlayer.preloadSegmentPhotos(state.segments);
    window.MediaPlayer.preloadStopMedia(state.stops);

    if (!routeTable.coords.length) return;
    const startPt = routeTable.coords[0];
    smoothBearing = state.cameraMode === 'follow' ? (routeTable.bearings[0] || 0) : 0;

    if (map) {
      map.remove();
      map = null;
    }

    const styleObj = await buildMapStyle(state.mapTheme, state.labelLang);

    map = new maplibregl.Map({
      container: 'map-container',
      style: styleObj,
      center: startPt,
      zoom: state.earthZoomIn ? 2.5 : state.routeZoom,
      pitch: state.earthZoomIn ? 0 : state.tilt,
      bearing: state.cameraMode === 'follow' ? smoothBearing : 0,
      fadeDuration: 0,
      maxTileCacheSize: 800,
      preserveDrawingBuffer: true,
      antialias: true,
      interactive: false,
      attributionControl: false // We render crisp always-visible attribution inside canvas & video!
    });

    map.on('load', () => {
      map.resize();
      addRouteLayers();
      if (window.RegionOverlay) window.RegionOverlay.applyToMap(map, state.regionEnabled, state.regionOpacity || 0.24);
      resizeOverlay();
      isPlaying = true;
      document.getElementById('btn-play-pause').textContent = '❚❚';
      startLoop();
    });
  }

  function findActiveSegment(coveredKm) {
    const segs = state.segments || [];
    for (let i = 0; i < segs.length; i++) {
      const s = segs[i];
      if (s.mode === 'map') continue;
      if (coveredKm >= s.startKm && coveredKm <= s.endKm) {
        const span = Math.max(0.01, s.endKm - s.startKm);
        const localFrac = window.GeoUtils.clamp((coveredKm - s.startKm) / span, 0, 1);
        return { seg: s, localFrac };
      }
    }
    return null;
  }

  function getTimelineShares() {
    const intro = state.earthZoomIn ? 0.12 : 0;
    const outro = state.earthZoomOut ? 0.10 : 0;
    const endCard = state.showEndCard ? 0.08 : 0;
    const travel = Math.max(0.45, 1 - intro - outro - endCard);
    return { intro, travel, outro, endCard };
  }

  function advance(dt) {
    if (!state || !routeTable || !routeTable.coords.length) return true;
    const shares = getTimelineShares();
    const targetTravelSec = window.GeoUtils.clamp(Number(state.durationSec) || 28, 10, 90);
    const totalDur = targetTravelSec / shares.travel;

    const travelStart = shares.intro;
    const travelEnd = shares.intro + shares.travel;

    if (progress >= travelStart && progress <= travelEnd) {
      const travelFrac = (progress - travelStart) / shares.travel;

      // Check Stop Brief Halt or Stop Media Hold
      if (activeHaltIdx !== -1) {
        haltRemaining -= dt;
        if (haltRemaining <= 0) {
          completedHalts.add(activeHaltIdx);
          activeHaltIdx = -1;
          haltRemaining = 0;
        }
      } else {
        for (let i = 0; i < computedStops.length; i++) {
          const st = computedStops[i];
          const needsHold = (state.stopBehavior === 'halt') || Boolean(st.mediaUrl);
          if (needsHold && !completedHalts.has(i) && Math.abs(travelFrac - st.fraction) < 0.008) {
            activeHaltIdx = i;
            haltDuration = st.mediaUrl
              ? window.GeoUtils.clamp(Number(st.mediaHoldSec) || (st.mediaType === 'video' ? 3.5 : 2.5), 1.5, 8)
              : window.GeoUtils.clamp(Number(state.haltSeconds) || 1.5, 0.6, 5);
            haltRemaining = haltDuration;
            progress = travelStart + st.fraction * shares.travel;
            break;
          }
        }
      }

      if (activeHaltIdx === -1) {
        const kin = window.RouteKinematics.evaluate({
          travelFrac,
          state,
          computedStops,
          sharpTurns,
          activeHaltStopIdx: -1
        });
        progress += (dt / totalDur) * Math.max(0.35, kin.factor);
      }
    } else {
      progress += dt / totalDur;
    }

    if (progress >= 1) {
      progress = 1;
      renderFrame(1);
      return true;
    }

    renderFrame(progress);
    return false;
  }

  function startLoop() {
    if (rafId) cancelAnimationFrame(rafId);
    function tick(ts) {
      if (isExportMode) return;
      if (!lastTs) lastTs = ts;
      const dt = Math.min(0.05, (ts - lastTs) / 1000);
      lastTs = ts;
      if (isPlaying) {
        const done = advance(dt);
        if (done) {
          isPlaying = false;
          document.getElementById('btn-play-pause').textContent = '▶';
          return;
        }
      } else {
        renderFrame(progress);
      }
      rafId = requestAnimationFrame(tick);
    }
    rafId = requestAnimationFrame(tick);
  }

  function renderFrame(p) {
    if (!map || !routeTable || !routeTable.coords.length) return;
    if (scrubber) scrubber.value = Math.round(p * 1000);

    const shares = getTimelineShares();
    const travelStart = shares.intro;
    const travelEnd = shares.intro + shares.travel;
    const outroEnd = travelEnd + shares.outro;

    let travelFrac = 0;
    let targetZoom = state.routeZoom;
    let targetPitch = state.tilt;
    let isBraking = false;
    let speedKmh = 0;
    let highlightedStopIdx = -1;
    let endCardAlpha = 0;
    let inIntroOutro = false;

    if (p < travelStart && shares.intro > 0) {
      inIntroOutro = true;
      const t = window.GeoUtils.easeInOutCubic(p / shares.intro);
      targetZoom = 2.5 + (state.routeZoom - 2.5) * t;
      targetPitch = state.tilt * t;
      travelFrac = 0;
    } else if (p <= travelEnd) {
      travelFrac = window.GeoUtils.clamp((p - travelStart) / shares.travel, 0, 1);
      const kin = window.RouteKinematics.evaluate({
        travelFrac,
        state,
        computedStops,
        sharpTurns,
        activeHaltStopIdx: activeHaltIdx
      });
      targetZoom = Math.min(18.2, state.routeZoom + (kin.turnZoomBoost || 0));
      isBraking = kin.isBraking;
      highlightedStopIdx = kin.highlightedStopIdx;

      const avgSpeedKmh = (routeTable.totalKm / Math.max(0.1, state.tripDurationMin / 60));
      speedKmh = activeHaltIdx !== -1 ? 0 : Math.max(12, Math.round(avgSpeedKmh * (0.7 + kin.factor * 0.85)));
      if (speedKmh > 0) wheelPhase += 0.35;
    } else if (p <= outroEnd && shares.outro > 0) {
      inIntroOutro = true;
      travelFrac = 1;
      const t = window.GeoUtils.easeInOutCubic((p - travelEnd) / shares.outro);
      targetZoom = state.routeZoom - (state.routeZoom - 3) * t;
      targetPitch = state.tilt * (1 - t);
      isBraking = true;
    } else {
      travelFrac = 1;
      isBraking = true;
      if (shares.endCard > 0) {
        const ecT = window.GeoUtils.clamp((p - outroEnd) / shares.endCard, 0, 1);
        endCardAlpha = window.GeoUtils.easeInOutCubic(Math.min(1, ecT * 2.2));
      }
    }

    const coveredKm = routeTable.totalKm * travelFrac;
    const sample = window.GeoUtils.sampleRouteAtKm(routeTable, coveredKm);

    // Check active segment (Street View / 3D Orbit / My Clip)
    const activeSegInfo = (p >= travelStart && p <= travelEnd) ? findActiveSegment(coveredKm) : null;
    if (activeSegInfo && activeSegInfo.seg.mode === 'orbit') {
      targetZoom = Math.min(17.6, state.routeZoom + 1.4);
      targetPitch = Math.max(targetPitch, 55);
    }

    // Smooth zoom & pitch
    if (smoothZoom === null || inIntroOutro) smoothZoom = targetZoom;
    else smoothZoom += (targetZoom - smoothZoom) * 0.09;
    if (smoothPitch === null || inIntroOutro) smoothPitch = targetPitch;
    else smoothPitch += (targetPitch - smoothPitch) * 0.12;

    // Camera bearing: Follow road smoothly, OR orbit gently on orbit segment, OR lock North-Up
    let desiredBearing = 0;
    if (activeSegInfo && activeSegInfo.seg.mode === 'orbit') {
      desiredBearing = (smoothBearing + 1.2) % 360;
      smoothBearing = desiredBearing;
    } else if (state.cameraMode === 'follow' && !inIntroOutro) {
      desiredBearing = sample.bearing;
      smoothBearing = window.GeoUtils.lerpAngleDeg(smoothBearing, desiredBearing, 0.08);
    } else {
      smoothBearing = window.GeoUtils.lerpAngleDeg(smoothBearing, 0, 0.12);
    }

    // Update covered green route using fast subarray slice (zero Turf!)
    const activeSrc = map.getSource('ms-active-route');
    if (activeSrc) {
      const sliced = window.GeoUtils.sliceRouteCoords(routeTable, 0, Math.max(0.005, coveredKm));
      activeSrc.setData({ type: 'Feature', geometry: { type: 'LineString', coordinates: sliced }, properties: {} });
    }

    map.jumpTo({
      center: [sample.lng, sample.lat],
      zoom: smoothZoom,
      pitch: smoothPitch,
      bearing: smoothBearing
    });

    // Compute live screen heading for car
    const ahead = window.GeoUtils.sampleRouteAtKm(routeTable, Math.min(routeTable.totalKm, coveredKm + 0.03));
    const behind = window.GeoUtils.sampleRouteAtKm(routeTable, Math.max(0, coveredKm - 0.03));
    const p1 = map.project(coveredKm < routeTable.totalKm - 0.03 ? [sample.lng, sample.lat] : [behind.lng, behind.lat]);
    const p2 = map.project(coveredKm < routeTable.totalKm - 0.03 ? [ahead.lng, ahead.lat] : [sample.lng, sample.lat]);
    const dx = p2.x - p1.x;
    const dy = p2.y - p1.y;
    const rawAng = Math.hypot(dx, dy) > 0.001 ? Math.atan2(dy, dx) + Math.PI / 2 : 0;
    if (smoothCarAngle === null) {
      smoothCarAngle = rawAng;
    } else {
      let diff = rawAng - smoothCarAngle;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      smoothCarAngle += diff * 0.34;
      smoothSteer += (window.GeoUtils.clamp(diff * 2.2, -0.5, 0.5) - smoothSteer) * 0.25;
    }

    // Active Media Overlay (Stop media takes priority during hold, else active segment SV/Clip)
    let mediaPayload = null;
    if (activeHaltIdx !== -1 && computedStops[activeHaltIdx]?.mediaUrl) {
      const st = computedStops[activeHaltIdx];
      const elapsed = Math.max(0, haltDuration - haltRemaining);
      const lf = window.GeoUtils.clamp(elapsed / haltDuration, 0, 1);
      const alpha = Math.min(1, lf * 6, (1 - lf) * 6);
      const mediaRec = st.mediaType === 'video'
        ? window.MediaPlayer.getOrLoadVideo(st.mediaUrl)
        : window.MediaPlayer.getOrLoadImage(st.mediaUrl);
      if (st.mediaType === 'video' && !isExportMode && mediaRec?.video?.paused) {
        mediaRec.video.play().catch(() => {});
      }
      mediaPayload = {
        kind: st.mediaType === 'video' ? 'stop_video' : 'stop_image',
        title: st.name,
        subtitle: `${st.km.toFixed(1)} km स्टॉप`,
        mediaRec,
        localFrac: lf,
        localTimeSec: elapsed,
        alpha
      };
    } else if (activeSegInfo) {
      const seg = activeSegInfo.seg;
      const lf = activeSegInfo.localFrac;
      const alpha = Math.min(1, lf * 7, (1 - lf) * 7);
      if (seg.mode === 'clip' && seg.clipUrl) {
        const mediaRec = seg.clipType === 'video'
          ? window.MediaPlayer.getOrLoadVideo(seg.clipUrl)
          : window.MediaPlayer.getOrLoadImage(seg.clipUrl);
        if (seg.clipType === 'video' && !isExportMode && mediaRec?.video?.paused) {
          mediaRec.video.play().catch(() => {});
        }
        mediaPayload = {
          kind: seg.clipType === 'video' ? 'clip_video' : 'clip_image',
          title: `${seg.startKm.toFixed(1)}–${seg.endKm.toFixed(1)} km`,
          subtitle: seg.clipName || 'Real Ground Clip',
          mediaRec,
          localFrac: lf,
          localTimeSec: lf * Math.max(2, (seg.endKm - seg.startKm) * 2),
          alpha
        };
      } else if (seg.mode === 'streetview' && Array.isArray(seg.photos) && seg.photos.length) {
        const pIdx = Math.min(seg.photos.length - 1, Math.floor(lf * seg.photos.length));
        const photo = seg.photos[pIdx];
        const mediaRec = window.MediaPlayer.getOrLoadImage(photo.proxiedUrl || photo.url);
        if (mediaRec?.status === 'ready') usedStreetViewInRun = true;
        mediaPayload = {
          kind: 'streetview',
          title: `सड़क दृश्य (${coveredKm.toFixed(1)} km)`,
          subtitle: photo.shotDate ? `तारीख: ${photo.shotDate}` : 'KartaView Open Street Imagery',
          mediaRec,
          localFrac: (lf * seg.photos.length) % 1,
          localTimeSec: 0,
          alpha
        };
      }
    }

    // Live clock computation
    const startMin = window.GeoUtils.parseStartTimeToMinutes(state.startTime);
    const curMin = startMin + travelFrac * (Number(state.tripDurationMin) || 0);
    const clockText = window.GeoUtils.formatClockMinutes(curMin);

    const activeZone = (state.regionEnabled && window.RegionOverlay)
      ? window.RegionOverlay.detectZoneAt(sample.lng, sample.lat)
      : '';

    lastTelemetry = {
      speedKmh,
      coveredKm,
      totalKm: routeTable.totalKm,
      progressFrac: travelFrac,
      clockText,
      activeZone,
      usedStreetView: usedStreetViewInRun,
      endCardAlpha,
      mediaPayload
    };

    drawMapOverlay(sample, smoothCarAngle, smoothSteer, travelFrac, speedKmh > 0, isBraking, highlightedStopIdx, mediaPayload);
  }

  function drawMapOverlay(sample, carAng, steer, travelFrac, isMoving, isBraking, highlightedStopIdx, mediaPayload) {
    const mapContainer = document.getElementById('map-container');
    const w = mapContainer ? mapContainer.clientWidth : overlayCanvas.clientWidth;
    const h = mapContainer ? mapContainer.clientHeight : overlayCanvas.clientHeight;
    if (!w || !h) return;

    ctx.clearRect(0, 0, w, h);

    const isNight = state.mapTheme === 'dark';
    if (isNight) {
      const vig = ctx.createRadialGradient(w / 2, h / 2, w * 0.25, w / 2, h / 2, Math.max(w, h) * 0.72);
      vig.addColorStop(0, 'rgba(2,6,23,0)');
      vig.addColorStop(1, 'rgba(2,6,23,0.40)');
      ctx.fillStyle = vig;
      ctx.fillRect(0, 0, w, h);
    }

    // Occupied bounding boxes to prevent badge overlap!
    const topSafeY = state.headlineEnabled ? h * 0.165 : h * 0.085;
    const botSafeY = h * 0.80;
    const occupied = [];

    // 1. Start & End pins + crisp badges
    const startPt = map.project(routeTable.coords[0]);
    const endPt = map.project(routeTable.coords[routeTable.coords.length - 1]);
    drawEndpoint(ctx, startPt.x, startPt.y, state.start.label, '#22c55e', true, w, h, null, occupied, topSafeY, botSafeY);
    drawEndpoint(ctx, endPt.x, endPt.y, state.end.label, '#ef4444', false, w, h, destPhotoImg, occupied, topSafeY, botSafeY);

    // 2. Smart Stop Badges respecting Place Style ('always' | 'when_passed' | 'while_passing') & Safe Zones!
    const pStyle = state.placeStyle || 'while_passing';
    computedStops.forEach((st, idx) => {
      const passed = travelFrac >= st.fraction - 0.008;
      const near = Math.abs(travelFrac - st.fraction) < 0.075 || idx === highlightedStopIdx;
      if (pStyle === 'when_passed' && !passed) return;
      if (pStyle === 'while_passing' && !near && !passed) return;

      const sp = map.project(st.coord);
      if (sp.x < 10 || sp.x > w - 10 || sp.y < topSafeY - 8 || sp.y > botSafeY + 8) return;

      drawStopBadge(ctx, sp.x, sp.y, st.name, st.side, passed, idx === highlightedStopIdx, Math.abs(st.km - (routeTable.totalKm * travelFrac)), w, occupied, topSafeY, botSafeY);
    });

    // 3. Draw Convoy (1-5 cars cleanly spaced behind lead car on exact curved road!)
    const convoyCount = window.GeoUtils.clamp(Number(state.convoyCount) || 1, 1, 5);
    const latRad = window.GeoUtils.toRad(sample.lat);
    const mPerPx = 156543.03392 * Math.cos(latRad) / Math.pow(2, smoothZoom || state.routeZoom);
    const gapKm = ((54 * (state.modelSize || 1.1)) * mPerPx) / 1000;
    const curKm = routeTable.totalKm * travelFrac;

    for (let i = convoyCount - 1; i >= 0; i--) {
      const cKm = Math.max(0, curKm - i * gapKm);
      if (i > 0 && curKm < i * gapKm * 0.6) continue; // emerge cleanly from start point
      const cs = window.GeoUtils.sampleRouteAtKm(routeTable, cKm);
      const cp = map.project([cs.lng, cs.lat]);
      const cAhead = window.GeoUtils.sampleRouteAtKm(routeTable, Math.min(routeTable.totalKm, cKm + 0.025));
      const pA = map.project([cAhead.lng, cAhead.lat]);
      const localAngle = Math.hypot(pA.x - cp.x, pA.y - cp.y) > 0.001
        ? Math.atan2(pA.y - cp.y, pA.x - cp.x) + Math.PI / 2
        : carAng;

      ctx.save();
      ctx.translate(cp.x, cp.y);
      ctx.rotate(i === 0 ? carAng : localAngle);
      window.CarModels.drawCar(ctx, {
        routeType: state.routeType,
        model: i === 0 ? state.carModel : (state.carModel === 'baraat' ? 'suv' : state.carModel),
        scale: (state.modelSize || 1.15) * (i === 0 ? 1 : 0.92),
        phase: wheelPhase + i * 0.7,
        isMoving,
        isBraking,
        isNight,
        steerAngle: i === 0 ? steer : 0,
        pitch: smoothPitch || state.tilt,
        headingRad: i === 0 ? carAng : localAngle
      });
      ctx.restore();
    }

    // 4. Street View / My Clip Cinema Card
    if (mediaPayload) {
      window.MediaPlayer.drawMediaOverlay(ctx, w, h, {
        ...mediaPayload,
        isHeadlineOn: state.headlineEnabled,
        isPortrait: w < h
      });
    }

    // 5. Preview HUD overlay (During MP4 export, HUD is drawn cleanly at native 1080p on compCtx instead!)
    if (!isExportMode) {
      window.HudRenderer.drawSafeZoneGuides(ctx, w, h, state, false);
      window.HudRenderer.drawTopHeadlineCard(ctx, w, h, state);
      window.HudRenderer.drawTelemetryHud(ctx, w, h, state, lastTelemetry);
      window.HudRenderer.drawEndSummaryCard(ctx, w, h, state, routeTable.totalKm, computedStops.length, lastTelemetry.endCardAlpha);
      window.HudRenderer.drawAttributionAndWatermark(ctx, w, h, state, lastTelemetry.usedStreetView);
    }
  }

  function drawEndpoint(c, x, y, label, col, isStart, w, h, photoImg, occupied, topSafe, botSafe) {
    if (!label) return;
    if (x < -40 || x > w + 40 || y < -40 || y > h + 40) return;

    c.save();
    c.beginPath();
    c.arc(x, y, 6.5, 0, Math.PI * 2);
    c.fillStyle = col;
    c.fill();
    c.lineWidth = 2.2;
    c.strokeStyle = '#ffffff';
    c.stroke();

    let offsetAbove = 11;
    if (!isStart && photoImg) {
      const r = 20, cy = y - 32;
      c.beginPath();
      c.arc(x, cy, r, Math.PI * 0.82, Math.PI * 0.18, false);
      c.quadraticCurveTo(x + 7, y - 10, x, y - 2);
      c.quadraticCurveTo(x - 7, y - 10, x - r * Math.cos(Math.PI * 0.18), cy + r * Math.sin(Math.PI * 0.18));
      c.closePath();
      c.fillStyle = col;
      c.fill();
      c.lineWidth = 2;
      c.strokeStyle = '#fff';
      c.stroke();
      c.save();
      c.beginPath();
      c.arc(x, cy, r - 3, 0, Math.PI * 2);
      c.clip();
      const iw = photoImg.naturalWidth || photoImg.width;
      const ih = photoImg.naturalHeight || photoImg.height;
      const sc = Math.max(((r - 3) * 2) / iw, ((r - 3) * 2) / ih);
      c.drawImage(photoImg, x - (iw * sc) / 2, cy - (ih * sc) / 2, iw * sc, ih * sc);
      c.restore();
      offsetAbove = 58;
    }

    c.font = '800 13.5px "Noto Sans Devanagari", "Inter", sans-serif';
    const tw = c.measureText(label).width;
    const bw = Math.min(w - 24, tw + 22);
    const bh = 27;
    const bx = window.GeoUtils.clamp(x - bw / 2, 12, w - bw - 12);
    let by = isStart ? y + 12 : y - bh - offsetAbove;
    by = window.GeoUtils.clamp(by, topSafe + 2, botSafe - bh - 2);

    const rect = { x: bx, y: by, w: bw, h: bh };
    occupied.push(rect);

    window.GeoUtils.roundRect(c, bx, by, bw, bh, 8);
    c.fillStyle = 'rgba(9, 13, 22, 0.90)';
    c.fill();
    c.lineWidth = 1.6;
    c.strokeStyle = col;
    c.stroke();

    c.fillStyle = '#ffffff';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText(label, bx + bw / 2, by + bh / 2 + 0.5, bw - 12);
    c.restore();
  }

  function drawStopBadge(c, x, y, name, side, passed, isPop, distKm, w, occupied, topSafe, botSafe) {
    const boardStyle = state.stopBoardStyle || 'highway_green';
    // Perspective scaling: far from car -> small (0.70x), close -> large (1.18x)!
    const proximity = window.GeoUtils.clamp(1 - distKm / Math.max(1.2, (routeTable?.totalKm || 10) * 0.16), 0, 1);
    const pScale = 0.72 + proximity * 0.44 + (isPop ? 0.08 : 0);

    c.save();
    const poleH = 20 * pScale;
    const fs = Math.round((isPop ? 13 : 11.5) * pScale);
    c.font = `800 ${fs}px "Noto Sans Devanagari", "Inter", sans-serif`;
    const txt = `${passed && boardStyle === 'pill' ? '✓ ' : ''}${name}`;
    const bw = Math.min(w - 28, (c.measureText(txt).width + 20 * pScale));
    const bh = Math.round((boardStyle === 'pill' ? 23 : 26) * pScale);

    let bx = window.GeoUtils.clamp(x - bw / 2, 12, w - bw - 12);
    let by = window.GeoUtils.clamp(y - poleH - bh, topSafe + 2, botSafe - bh - 2);

    let rect = { x: bx, y: by, w: bw, h: bh };
    if (occupied.some((r) => window.HudRenderer.rectsOverlap(r, rect, 3))) {
      const altY = by + bh + 6;
      if (altY + bh < botSafe) rect = { x: bx, y: altY, w: bw, h: bh };
      else { c.restore(); return; }
    }
    occupied.push(rect);

    if (boardStyle === 'highway_green' || boardStyle === 'station_yellow') {
      // Ground-planted signboard poles!
      const poleLX = rect.x + rect.w * 0.22;
      const poleRX = rect.x + rect.w * 0.78;
      c.strokeStyle = '#cbd5e1';
      c.lineWidth = Math.max(1.6, 2.2 * pScale);
      c.beginPath();
      c.moveTo(poleLX, rect.y + rect.h);
      c.lineTo(poleLX, Math.min(botSafe, rect.y + rect.h + poleH * 0.85));
      c.moveTo(poleRX, rect.y + rect.h);
      c.lineTo(poleRX, Math.min(botSafe, rect.y + rect.h + poleH * 0.85));
      c.stroke();

      c.shadowColor = 'rgba(0,0,0,0.45)';
      c.shadowBlur = 8;
      window.GeoUtils.roundRect(c, rect.x, rect.y, rect.w, rect.h, 5 * pScale);
      if (boardStyle === 'highway_green') {
        c.fillStyle = passed || isPop ? '#15803d' : '#166534';
        c.fill();
        c.shadowBlur = 0;
        c.lineWidth = Math.max(1.4, 2 * pScale);
        c.strokeStyle = '#f8fafc';
        c.stroke();
        c.fillStyle = '#ffffff';
      } else {
        // Railway Station Yellow Signboard
        c.fillStyle = '#facc15';
        c.fill();
        c.shadowBlur = 0;
        c.lineWidth = Math.max(1.6, 2.2 * pScale);
        c.strokeStyle = '#111827';
        c.stroke();
        c.fillStyle = '#090d16';
      }
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText(txt, rect.x + rect.w / 2, rect.y + rect.h / 2 + 0.5, rect.w - 10);
    } else {
      // Classic rounded pill badge
      window.GeoUtils.roundRect(c, rect.x, rect.y, rect.w, rect.h, 7);
      c.fillStyle = isPop ? 'rgba(5, 150, 105, 0.96)' : passed ? 'rgba(6, 78, 59, 0.92)' : 'rgba(15, 23, 42, 0.90)';
      c.fill();
      c.lineWidth = isPop ? 1.6 : 1.1;
      c.strokeStyle = isPop ? '#ffffff' : passed ? '#22c55e' : 'rgba(255,255,255,0.28)';
      c.stroke();
      c.fillStyle = isPop ? '#ffffff' : passed ? '#bbf7d0' : '#f8fafc';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText(txt, rect.x + rect.w / 2, rect.y + rect.h / 2 + 0.5, rect.w - 10);
    }
    c.restore();
  }

  // Deterministic Export API (for fast, crisp 30/60fps WebCodecs MP4!)
  async function startDeterministicExport(outW, outH, dprScale) {
    isExportMode = true;
    isPlaying = false;
    if (rafId) cancelAnimationFrame(rafId);

    progress = 0;
    lastTs = null;
    smoothZoom = null;
    smoothPitch = null;
    smoothCarAngle = null;
    smoothSteer = 0;
    wheelPhase = 0;
    activeHaltIdx = -1;
    haltRemaining = 0;
    completedHalts.clear();
    usedStreetViewInRun = false;

    await window.MediaPlayer.preloadSegmentPhotos(state.segments);
    window.MediaPlayer.preloadStopMedia(state.stops);

    // EXACT 1:1 EXPORT SYNC: Set container to exact logical size, match MapLibre DPR & overlay transform
    const cssW = Math.round(outW / dprScale);
    const cssH = Math.round(outH / dprScale);
    const frame = document.getElementById('video-frame-container');
    const mapCont = document.getElementById('map-container');
    if (frame) {
      frame.style.width = `${cssW}px`;
      frame.style.height = `${cssH}px`;
      frame.style.maxWidth = 'none';
      frame.style.maxHeight = 'none';
    }
    if (mapCont) {
      mapCont.style.width = `${cssW}px`;
      mapCont.style.height = `${cssH}px`;
    }
    if (map) {
      map.setPixelRatio(dprScale);
      map.resize();
    }
    overlayCanvas.width = Math.round(cssW * dprScale);
    overlayCanvas.height = Math.round(cssH * dprScale);
    ctx.setTransform(dprScale, 0, 0, dprScale, 0, 0);

    renderFrame(0);
  }

  async function stepDeterministicFrame(dt) {
    const done = advance(dt);
    const mp = lastTelemetry.mediaPayload;
    if (mp && mp.kind && mp.kind.endsWith('video') && mp.mediaRec?.status === 'ready') {
      await window.MediaPlayer.seekVideoExact(mp.mediaRec.video, mp.localTimeSec || 0);
      renderFrame(progress);
    }
    return { done, progress, telemetry: lastTelemetry };
  }

  function finishDeterministicExport() {
    isExportMode = false;
    const frame = document.getElementById('video-frame-container');
    const mapCont = document.getElementById('map-container');
    if (frame) {
      frame.style.width = '';
      frame.style.height = '';
      frame.style.maxWidth = '';
      frame.style.maxHeight = '';
    }
    if (mapCont) {
      mapCont.style.width = '';
      mapCont.style.height = '';
    }
    if (map) {
      map.setPixelRatio(window.devicePixelRatio || 1);
      map.resize();
    }
    resizeOverlay();
    renderFrame(progress);
  }

  function drawHudOnExportCanvas(compCtx, outW, outH) {
    window.HudRenderer.drawTopHeadlineCard(compCtx, outW, outH, state);
    window.HudRenderer.drawTelemetryHud(compCtx, outW, outH, state, lastTelemetry);
    window.HudRenderer.drawEndSummaryCard(compCtx, outW, outH, state, routeTable?.totalKm || 0, computedStops.length, lastTelemetry.endCardAlpha);
    window.HudRenderer.drawAttributionAndWatermark(compCtx, outW, outH, state, lastTelemetry.usedStreetView);
  }

  function togglePlay() {
    if (progress >= 1) progress = 0;
    isPlaying = !isPlaying;
    lastTs = null;
    if (isPlaying) startLoop();
    return isPlaying;
  }

  function pause() { isPlaying = false; }

  function replay() {
    progress = 0;
    lastTs = null;
    smoothZoom = null;
    smoothPitch = null;
    smoothCarAngle = null;
    activeHaltIdx = -1;
    haltRemaining = 0;
    completedHalts.clear();
    usedStreetViewInRun = false;
    isPlaying = true;
    startLoop();
  }

  function seek(norm) {
    progress = window.GeoUtils.clamp(norm, 0, 1);
    activeHaltIdx = -1;
    haltRemaining = 0;
    smoothZoom = null;
    renderFrame(progress);
  }

  async function updateConfig(newState, reloadStyle = false) {
    state = newState;
    if (!map) return;
    if (reloadStyle) {
      const stObj = await buildMapStyle(state.mapTheme, state.labelLang);
      map.once('style.load', () => {
        addRouteLayers();
      if (window.RegionOverlay) window.RegionOverlay.applyToMap(map, state.regionEnabled, state.regionOpacity || 0.24);
        renderFrame(progress);
      });
      map.setStyle(stObj);
      return;
    }
    if (map.getLayer('ms-covered-main') && state.routeType !== 'arc') {
      map.setPaintProperty('ms-covered-main', 'line-color', state.pathColor);
    }
    if (map.getLayer('ms-covered-glow') && state.routeType !== 'arc') {
      map.setPaintProperty('ms-covered-glow', 'line-color', state.pathColor);
    }
    if (window.RegionOverlay) window.RegionOverlay.applyToMap(map, state.regionEnabled, state.regionOpacity || 0.24);
    renderFrame(progress);
  }

  window.addEventListener('resize', () => {
    if (isExportMode) return;
    if (map) map.resize();
    resizeOverlay();
  });

  window.MapEngine = {
    init,
    togglePlay,
    pause,
    replay,
    seek,
    updateConfig,
    startDeterministicExport,
    stepDeterministicFrame,
    finishDeterministicExport,
    drawHudOnExportCanvas,
    getMapInstance: () => map,
    getOverlayCanvas: () => overlayCanvas,
    getRouteTable: () => routeTable
  };
})();
