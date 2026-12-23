(function () {
  /**
   * Step 2: Interactive Route, Stops & Street View Segments Editor
   * - Clean OpenFreeMap vector map (+ optional Satellite Test toggle, ZERO mt0.google.com!)
   * - Modes: Move Map | Tap Road (OSRM / HeiGIT) | Draw Bypass (smooth hand-draw) | Add Stop
   * - Dual-Color Path highlighting: Green/Cyan (Map Only) vs Amber/Orange (Street View Available) vs Purple (My Clip)
   * - Auto KartaView Street View scan along route + Custom km range + Real Photo/Video Clip upload per stop or range!
   */
  let map = null;
  let state = null;
  let routeTable = null;
  let altRoutes = [];
  let activeRouteIdx = 0;
  let routeHistory = [];
  let startMarker = null;
  let endMarker = null;
  let stopMarkers = [];

  let clickMode = 'route';   // 'route' | 'stop'
  let subMode = 'move';      // 'move' | 'tap' | 'draw'
  let isDrawing = false;
  let strokeCoords = [];
  let pendingStop = null;
  let onConfirmCb = null;

  const els = {
    screen: document.getElementById('route-preview-screen'),
    title: document.getElementById('preview-route-title'),
    distPill: document.getElementById('preview-dist-pill'),
    subModeKids: document.getElementById('route-submode-kids'),
    altRoutesBar: document.getElementById('alt-routes-bar'),
    helper: document.getElementById('preview-helper-banner'),
    btnUndo: document.getElementById('btn-undo-via'),
    btnReset: document.getElementById('btn-clear-via'),
    btnBack: document.getElementById('btn-preview-back'),
    btnConfirm: document.getElementById('btn-confirm-route-go'),
    btnScanSv: document.getElementById('btn-scan-streetview'),
    svStatusText: document.getElementById('sv-scan-status'),
    btnAddCustomRange: document.getElementById('btn-add-custom-range'),
    segmentsList: document.getElementById('preview-segments-list'),
    stopsCount: document.getElementById('preview-stops-count'),
    stopsList: document.getElementById('preview-stops-list'),
    popover: document.getElementById('quick-stop-popover'),
    popoverKm: document.getElementById('popover-auto-km'),
    popoverName: document.getElementById('popover-stop-name'),
    btnPopoverCancel: document.getElementById('btn-popover-cancel'),
    btnPopoverSave: document.getElementById('btn-popover-save'),
    toast: document.getElementById('toast-box')
  };

  function toast(msg, ms = 3200) {
    if (!els.toast) return;
    els.toast.textContent = msg;
    els.toast.classList.remove('hidden');
    clearTimeout(els.toast._t);
    els.toast._t = setTimeout(() => els.toast.classList.add('hidden'), ms);
  }

  async function fetchRouteWithFallback(coordinates, alternatives = true) {
    // 1. Try Vercel /api/route (uses HeiGIT/ORS automatically if ORS_API_KEY is set later!)
    try {
      const res = await fetch(window.MS_PROVIDERS.routing.proxyEndpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ coordinates, alternatives, profile: 'driving' })
      });
      if (res.ok && res.headers.get('content-type')?.includes('application/json')) {
        const data = await res.json();
        if (Array.isArray(data.routes) && data.routes.length > 0) {
          return {
            provider: data.provider || 'osrm',
            attribution: data.attribution || window.MS_PROVIDERS.routing.osrmAttribution,
            routes: data.routes
          };
        }
      }
    } catch {}

    // 2. Direct browser fallback to zero-key public OSRM
    const coordStr = coordinates.map((c) => `${c[0]},${c[1]}`).join(';');
    const altParam = alternatives && coordinates.length === 2 ? '&alternatives=true' : '';
    const url = `${window.MS_PROVIDERS.routing.directOsrmBase}/driving/${coordStr}?overview=full&geometries=geojson${altParam}`;
    const res = await fetch(url);
    const data = await res.json();
    if (!res.ok || !Array.isArray(data.routes) || !data.routes.length) {
      throw new Error('No road route found');
    }
    return {
      provider: 'osrm',
      attribution: window.MS_PROVIDERS.routing.osrmAttribution,
      routes: data.routes.map((r, i) => ({
        coords: r.geometry.coordinates,
        distanceKm: r.distance / 1000,
        durationSec: r.duration || 0,
        label: `Route ${i + 1}`
      }))
    };
  }

  function getEditorStyle(layerType = 'vector') {
    if (layerType === 'satellite_test') {
      const sat = window.MS_PROVIDERS.mapStyles.satellite_test;
      return {
        version: 8,
        sources: {
          satBase: {
            type: 'raster',
            tiles: sat.tiles,
            tileSize: 256,
            attribution: sat.attribution
          }
        },
        layers: [{ id: 'sat-base', type: 'raster', source: 'satBase' }]
      };
    }
    return window.MS_PROVIDERS.mapStyles.bright.url;
  }

  function addOverlayLayers() {
    if (!map || map.getSource('pe-selected')) return;

    map.addSource('pe-alt', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
    map.addSource('pe-selected', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
    map.addSource('pe-segments', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
    map.addSource('pe-stroke', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });

    map.addLayer({
      id: 'pe-alt-line',
      type: 'line',
      source: 'pe-alt',
      layout: { 'line-join': 'round', 'line-cap': 'round' },
      paint: { 'line-color': '#64748b', 'line-width': 5, 'line-dasharray': [2, 2], 'line-opacity': 0.72 }
    });
    map.addLayer({
      id: 'pe-selected-casing',
      type: 'line',
      source: 'pe-selected',
      layout: { 'line-join': 'round', 'line-cap': 'round' },
      paint: { 'line-color': '#020617', 'line-width': 10, 'line-opacity': 0.92 }
    });
    map.addLayer({
      id: 'pe-selected-line',
      type: 'line',
      source: 'pe-selected',
      layout: { 'line-join': 'round', 'line-cap': 'round' },
      paint: { 'line-color': '#22c55e', 'line-width': 6, 'line-opacity': 0.96 }
    });
    // Highlighted segments: Orange = Street View available, Purple = My Clip, Blue = 3D Orbit
    map.addLayer({
      id: 'pe-segments-line',
      type: 'line',
      source: 'pe-segments',
      layout: { 'line-join': 'round', 'line-cap': 'round' },
      paint: {
        'line-color': ['coalesce', ['get', 'color'], '#f97316'],
        'line-width': 8,
        'line-opacity': 0.95
      }
    });
    map.addLayer({
      id: 'pe-stroke-line',
      type: 'line',
      source: 'pe-stroke',
      layout: { 'line-join': 'round', 'line-cap': 'round' },
      paint: { 'line-color': '#facc15', 'line-width': 5.5, 'line-dasharray': [1.5, 1] }
    });
  }

  function updateGeoLayers() {
    if (!map || !map.getSource('pe-selected')) return;
    const chosen = altRoutes[activeRouteIdx];
    map.getSource('pe-selected').setData(
      chosen ? { type: 'Feature', geometry: { type: 'LineString', coordinates: chosen.coords }, properties: {} } : { type: 'FeatureCollection', features: [] }
    );
    map.getSource('pe-alt').setData({
      type: 'FeatureCollection',
      features: altRoutes.filter((_, i) => i !== activeRouteIdx).map((r) => ({
        type: 'Feature',
        geometry: { type: 'LineString', coordinates: r.coords },
        properties: {}
      }))
    });

    // Dual-color segment overlays
    const segFeatures = [];
    if (routeTable && Array.isArray(state.segments)) {
      state.segments.forEach((seg) => {
        if (seg.mode === 'map' && seg.available !== 'streetview') return;
        const coords = window.GeoUtils.sliceRouteCoords(routeTable, seg.startKm, seg.endKm);
        if (coords.length < 2) return;
        let color = '#f97316'; // amber: Street View available
        if (seg.mode === 'map') color = '#94a3b8'; // muted when user turned SV off
        else if (seg.mode === 'clip' || seg.clipUrl) color = '#a855f7'; // purple: user clip
        else if (seg.mode === 'orbit') color = '#38bdf8'; // sky: 3D orbit
        segFeatures.push({
          type: 'Feature',
          geometry: { type: 'LineString', coordinates: coords },
          properties: { color }
        });
      });
    }
    map.getSource('pe-segments').setData({ type: 'FeatureCollection', features: segFeatures });
  }

  function refreshMarkers() {
    if (!map) return;
    if (startMarker) startMarker.remove();
    if (endMarker) endMarker.remove();
    stopMarkers.forEach((m) => m.remove());
    stopMarkers = [];

    startMarker = new maplibregl.Marker({ color: '#22c55e' })
      .setLngLat([state.start.lng, state.start.lat])
      .addTo(map);
    endMarker = new maplibregl.Marker({ color: '#ef4444' })
      .setLngLat([state.end.lng, state.end.lat])
      .addTo(map);

    if (routeTable) {
      (state.stops || []).forEach((s) => {
        if (!s.name) return;
        const pt = window.GeoUtils.sampleRouteAtKm(routeTable, s.kmFromStart || 0);
        const el = document.createElement('div');
        el.className = 'preview-map-badge';
        el.textContent = `${s.mediaUrl ? '🎬 ' : '🚩 '}${s.name}`;
        stopMarkers.push(new maplibregl.Marker({ element: el, anchor: 'bottom' }).setLngLat([pt.lng, pt.lat]).addTo(map));
      });
    }
  }

  function applySelectedRoute(idx, fit = false) {
    activeRouteIdx = idx;
    const chosen = altRoutes[idx];
    if (!chosen) return;
    state.routeCoords = chosen.coords;
    state.totalDistanceKm = chosen.distanceKm;
    if (chosen.durationSec > 0) {
      state.tripDurationMin = Math.max(5, Math.round(chosen.durationSec / 60));
    }
    routeTable = window.GeoUtils.buildRouteTable(chosen.coords);

    // Sync stops distances to new route table
    state.stops = (state.stops || []).map((s) => {
      if (Number.isFinite(s.lat) && Number.isFinite(s.lng)) {
        const near = window.GeoUtils.findNearestKmOnTable(routeTable, s.lng, s.lat);
        if (near.distKm <= 0.35) {
          return {
            ...s,
            kmFromStart: Number(near.km.toFixed(2)),
            kmFromDest: Number(Math.max(0, routeTable.totalKm - near.km).toFixed(2))
          };
        }
        return null;
      }
      const kmS = window.GeoUtils.clamp(Number(s.kmFromStart) || 0, 0.1, routeTable.totalKm - 0.1);
      return { ...s, kmFromStart: kmS, kmFromDest: Number((routeTable.totalKm - kmS).toFixed(2)) };
    }).filter(Boolean).sort((a, b) => a.kmFromStart - b.kmFromStart);

    // Clamp existing segments
    state.segments = (state.segments || []).filter((seg) => seg.startKm < routeTable.totalKm).map((seg) => ({
      ...seg,
      startKm: Math.max(0, Math.min(routeTable.totalKm - 0.1, seg.startKm)),
      endKm: Math.max(0.1, Math.min(routeTable.totalKm, seg.endKm))
    }));

    els.distPill.textContent = `दूरी: ${routeTable.totalKm < 10 ? routeTable.totalKm.toFixed(1) : Math.round(routeTable.totalKm)} km`;
    renderAltChips();
    updateGeoLayers();
    refreshMarkers();
    renderStopsList();
    renderSegmentsList();

    if (fit && map && routeTable.bbox) {
      const [minX, minY, maxX, maxY] = routeTable.bbox;
      map.fitBounds([[minX, minY], [maxX, maxY]], { padding: 65, duration: 400 });
    }
  }

  function renderAltChips() {
    els.altRoutesBar.innerHTML = '';
    if (altRoutes.length <= 1) return;
    altRoutes.forEach((r, i) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `alt-route-chip ${i === activeRouteIdx ? 'active' : ''}`;
      btn.textContent = `${r.label} (${r.distanceKm < 10 ? r.distanceKm.toFixed(1) : Math.round(r.distanceKm)} km)`;
      btn.addEventListener('click', () => {
        routeHistory = [];
        applySelectedRoute(i, false);
      });
      els.altRoutesBar.appendChild(btn);
    });
  }

  async function loadAutoRoutes(fit = false) {
    const startPt = [state.start.lng, state.start.lat];
    const endPt = [state.end.lng, state.end.lat];

    if (state.routeType === 'arc') {
      const coords = window.GeoUtils.buildDirectArcCoords(startPt, endPt, 120);
      const tbl = window.GeoUtils.buildRouteTable(coords);
      altRoutes = [{ coords, distanceKm: tbl.totalKm, durationSec: Math.round(tbl.totalKm / 8), label: 'Direct Arc' }];
      state.routingProvider = 'direct_arc';
      applySelectedRoute(0, fit);
      return;
    }

    els.distPill.textContent = 'रास्ता खोजा जा रहा...';
    try {
      const res = await fetchRouteWithFallback([startPt, endPt], true);
      state.routingProvider = res.provider;
      state.routingAttribution = res.attribution;
      altRoutes = res.routes;
      applySelectedRoute(0, fit);
    } catch {
      const coords = [startPt, endPt];
      const tbl = window.GeoUtils.buildRouteTable(coords);
      altRoutes = [{ coords, distanceKm: tbl.totalKm, durationSec: 0, label: 'Direct Line' }];
      applySelectedRoute(0, fit);
      toast('सड़क का डेटा नहीं मिला — आप ✏️ Draw Bypass से रास्ता बना सकते हैं');
    }
  }

  async function handleTapRoad(lngLat) {
    if (state.routeType === 'arc') return;
    const chosen = altRoutes[activeRouteIdx];
    if (!chosen || chosen.coords.length < 2) return;
    const tapPt = [lngLat.lng, lngLat.lat];

    for (let i = 0; i < altRoutes.length; i++) {
      if (i === activeRouteIdx) continue;
      const altL = turf.lineString(altRoutes[i].coords);
      const snap = turf.nearestPointOnLine(altL, turf.point(tapPt), { units: 'kilometers' });
      if ((snap.properties.dist ?? 999) <= 0.14) {
        routeHistory = [];
        applySelectedRoute(i, false);
        toast(`✓ ${altRoutes[i].label} चुन लिया गया`);
        return;
      }
    }

    const baseLine = turf.lineString(chosen.coords);
    const totalLen = turf.length(baseLine, { units: 'kilometers' });
    const near = turf.nearestPointOnLine(baseLine, turf.point(tapPt), { units: 'kilometers' });
    const cDist = near.properties.location || 0;
    const halfWin = Math.max(1.0, Math.min(2.5, (near.properties.dist || 0.4) * 3.0));
    const entryDist = Math.max(0, cDist - halfWin);
    const exitDist = Math.min(totalLen, cDist + halfWin);

    const entryPt = entryDist <= 0.01 ? chosen.coords[0] : turf.along(baseLine, entryDist, { units: 'kilometers' }).geometry.coordinates;
    const exitPt = exitDist >= totalLen - 0.01 ? chosen.coords[chosen.coords.length - 1] : turf.along(baseLine, exitDist, { units: 'kilometers' }).geometry.coordinates;

    try {
      const det = await fetchRouteWithFallback([entryPt, tapPt, exitPt], false);
      const dCoords = det.routes[0].coords;
      const dLine = turf.lineString(dCoords);
      const snapCheck = turf.nearestPointOnLine(dLine, turf.point(tapPt), { units: 'kilometers' });
      if ((snapCheck.properties.dist ?? 999) > 0.16) {
        toast('यहाँ ऑटो रोड नहीं है — ✏️ Draw Bypass से खुद जोड़ें');
        return;
      }
      routeHistory.push(chosen.coords.slice());
      const before = entryDist > 0.01 ? turf.lineSliceAlong(baseLine, 0, entryDist, { units: 'kilometers' }).geometry.coordinates : [chosen.coords[0]];
      const after = exitDist < totalLen - 0.01 ? turf.lineSliceAlong(baseLine, exitDist, totalLen, { units: 'kilometers' }).geometry.coordinates : [chosen.coords[chosen.coords.length - 1]];
      const merged = [...before, ...dCoords, ...after];
      altRoutes[activeRouteIdx] = {
        coords: merged,
        distanceKm: turf.length(turf.lineString(merged), { units: 'kilometers' }),
        durationSec: chosen.durationSec,
        label: 'Custom Road'
      };
      applySelectedRoute(activeRouteIdx, false);
      toast('✓ बाहरी सड़क जुड़ गई!');
    } catch {
      toast('सड़क जोड़ने में दिक्कत — ✏️ Draw Bypass आज़माएं');
    }
  }

  function trimOvershootAndSmooth(raw, baseLine) {
    let trimmed = raw.slice();
    if (trimmed.length >= 4) {
      const startPt = turf.point([state.start.lng, state.start.lat]);
      const endPt = turf.point([state.end.lng, state.end.lat]);
      const half = Math.floor(trimmed.length * 0.35);
      for (const pin of [startPt, endPt]) {
        let bestI = -1, bestD = 999;
        for (let i = half; i < trimmed.length; i++) {
          const d = turf.distance(turf.point(trimmed[i]), pin, { units: 'kilometers' });
          if (d < bestD) { bestD = d; bestI = i; }
        }
        if (bestD <= 0.03 && bestI < trimmed.length - 1) {
          trimmed = trimmed.slice(0, bestI + 1);
          trimmed[trimmed.length - 1] = pin.geometry.coordinates;
          break;
        }
      }
    }
    try {
      const simp = turf.simplify(turf.lineString(trimmed), { tolerance: 0.00009, highQuality: true });
      if (simp.geometry.coordinates.length >= 3) {
        const cur = turf.bezierSpline(simp, { resolution: 5000, sharpness: 0.3 }).geometry.coordinates;
        cur[0] = trimmed[0];
        cur[cur.length - 1] = trimmed[trimmed.length - 1];
        return cur;
      }
      return simp.geometry.coordinates;
    } catch {
      return trimmed;
    }
  }

  function attachDrawEvents() {
    const canvas = map.getCanvas();
    const toLngLat = (cx, cy) => {
      const rect = canvas.getBoundingClientRect();
      const ll = map.unproject([cx - rect.left, cy - rect.top]);
      return [ll.lng, ll.lat];
    };
    const updateStroke = () => {
      const src = map.getSource('pe-stroke');
      if (!src) return;
      src.setData(strokeCoords.length >= 2
        ? { type: 'Feature', geometry: { type: 'LineString', coordinates: strokeCoords }, properties: {} }
        : { type: 'FeatureCollection', features: [] });
    };
    const finishStroke = () => {
      if (!isDrawing) return;
      isDrawing = false;
      const raw = strokeCoords.slice();
      strokeCoords = [];
      updateStroke();
      if (raw.length < 2) return;
      const chosen = altRoutes[activeRouteIdx];
      if (!chosen) return;

      const baseLine = turf.lineString(chosen.coords);
      const totalLen = turf.length(baseLine, { units: 'kilometers' });
      const smooth = trimOvershootAndSmooth(raw, baseLine);
      const sA = turf.nearestPointOnLine(baseLine, turf.point(smooth[0]), { units: 'kilometers' });
      const sB = turf.nearestPointOnLine(baseLine, turf.point(smooth[smooth.length - 1]), { units: 'kilometers' });
      let dA = sA.properties.location || 0;
      let dB = sB.properties.location || 0;
      if (dA > dB) { const tmp = dA; dA = dB; dB = tmp; smooth.reverse(); }
      smooth[0] = dA <= 0.015 ? chosen.coords[0] : turf.along(baseLine, dA, { units: 'kilometers' }).geometry.coordinates;
      smooth[smooth.length - 1] = dB >= totalLen - 0.015 ? chosen.coords[chosen.coords.length - 1] : turf.along(baseLine, dB, { units: 'kilometers' }).geometry.coordinates;

      routeHistory.push(chosen.coords.slice());
      const before = dA > 0.015 ? turf.lineSliceAlong(baseLine, 0, dA, { units: 'kilometers' }).geometry.coordinates : [chosen.coords[0]];
      const after = dB < totalLen - 0.015 ? turf.lineSliceAlong(baseLine, dB, totalLen, { units: 'kilometers' }).geometry.coordinates : [chosen.coords[chosen.coords.length - 1]];
      const merged = [...before, ...smooth, ...after];
      altRoutes[activeRouteIdx] = {
        coords: merged,
        distanceKm: turf.length(turf.lineString(merged), { units: 'kilometers' }),
        durationSec: chosen.durationSec,
        label: 'Custom Bypass'
      };
      applySelectedRoute(activeRouteIdx, false);
      toast('✓ ड्रॉ किया हुआ रास्ता स्मूद होकर जुड़ गया');
    };

    canvas.addEventListener('mousedown', (e) => {
      if (clickMode !== 'route' || subMode !== 'draw' || e.button !== 0 || e.ctrlKey) return;
      e.preventDefault();
      isDrawing = true;
      strokeCoords = [toLngLat(e.clientX, e.clientY)];
      updateStroke();
    });
    window.addEventListener('mousemove', (e) => {
      if (!isDrawing) return;
      const p = toLngLat(e.clientX, e.clientY);
      const last = strokeCoords[strokeCoords.length - 1];
      if (Math.hypot(p[0] - last[0], p[1] - last[1]) > 0.000035) {
        strokeCoords.push(p);
        updateStroke();
      }
    });
    window.addEventListener('mouseup', finishStroke);

    canvas.addEventListener('touchstart', (e) => {
      if (clickMode !== 'route' || subMode !== 'draw' || e.touches.length !== 1) return;
      e.preventDefault();
      isDrawing = true;
      strokeCoords = [toLngLat(e.touches[0].clientX, e.touches[0].clientY)];
      updateStroke();
    }, { passive: false });
    canvas.addEventListener('touchmove', (e) => {
      if (!isDrawing || e.touches.length !== 1) return;
      e.preventDefault();
      const p = toLngLat(e.touches[0].clientX, e.touches[0].clientY);
      const last = strokeCoords[strokeCoords.length - 1];
      if (Math.hypot(p[0] - last[0], p[1] - last[1]) > 0.000035) {
        strokeCoords.push(p);
        updateStroke();
      }
    }, { passive: false });
    canvas.addEventListener('touchend', finishStroke);
  }

  function applyInteractionLock() {
    if (!map) return;
    const isDraw = clickMode === 'route' && subMode === 'draw';
    if (isDraw) {
      map.dragPan.disable();
      map.doubleClickZoom.disable();
      map.getCanvas().style.cursor = 'crosshair';
    } else {
      map.dragPan.enable();
      map.doubleClickZoom.enable();
      map.getCanvas().style.cursor = clickMode === 'stop' ? 'cell' : subMode === 'tap' ? 'pointer' : 'grab';
    }
  }

  function updateToolbar() {
    document.querySelectorAll('#preview-click-mode .seg-btn').forEach((b) => b.classList.toggle('active', b.dataset.clickmode === clickMode));
    document.querySelectorAll('#route-submode-kids .seg-btn').forEach((b) => b.classList.toggle('active', b.dataset.submode === subMode));
    els.subModeKids.classList.toggle('hidden', clickMode !== 'route');
    applyInteractionLock();
    if (clickMode === 'stop') {
      els.helper.innerHTML = '📍 <b>Add Stop</b>: सड़क पर कहीं भी क्लिक करके नाम जोड़ें (हर स्टॉप पर फोटो/क्लिप लगा सकते हैं)';
    } else if (subMode === 'tap') {
      els.helper.innerHTML = '🛣️ <b>Tap Road</b>: किसी बाहरी सड़क पर क्लिक करें — रास्ता वहीं से जुड़ जाएगा';
    } else if (subMode === 'draw') {
      els.helper.innerHTML = '✏️ <b>Draw Bypass</b>: हरी लाइन से खींचकर मिसिंग गली जोड़ें';
    } else {
      els.helper.innerHTML = '✋ <b>Move Map</b>: मैप खिसकाएं • नारंगी हिस्सा = KartaView Street View उपलब्ध • बैंगनी = My Clip';
    }
  }

  function renderStopsList() {
    const stops = state.stops || [];
    els.stopsCount.textContent = stops.length;
    els.stopsList.innerHTML = '';
    if (!stops.length) {
      els.stopsList.innerHTML = '<p class="sub-hint">ऊपर <b>📍 Add Stop</b> चुनें और मैप पर सड़क पर क्लिक करें।</p>';
      return;
    }

    stops.forEach((s, idx) => {
      const card = document.createElement('div');
      card.className = 'preview-stop-card';
      card.innerHTML = `
        <div class="preview-stop-info">
          <span class="preview-stop-name">${s.name}</span>
          <span class="preview-stop-km">${(s.kmFromStart || 0).toFixed(1)} km पर ${s.mediaName ? `• 🎬 ${s.mediaName}` : ''}</span>
        </div>
        <div style="display:flex; gap:5px; align-items:center;">
          <label class="mini-file-btn" title="इस स्टॉप के लिए असली फोटो या 3-5s वीडियो क्लिप जोड़ें">
            📎 ${s.mediaUrl ? 'बदलें' : 'क्लिप'}
            <input type="file" accept="image/*,video/mp4,video/webm" class="hidden stop-media-input" data-idx="${idx}" />
          </label>
          <button type="button" class="btn-remove-stop" data-idx="${idx}" title="हटाएं">✕</button>
        </div>
      `;
      els.stopsList.appendChild(card);
    });

    els.stopsList.querySelectorAll('.stop-media-input').forEach((inp) => {
      inp.addEventListener('change', (e) => {
        const i = Number(e.target.dataset.idx);
        const file = e.target.files?.[0];
        if (!file) return;
        const st = state.stops[i];
        if (st.mediaUrl && st.mediaUrl.startsWith('blob:')) URL.revokeObjectURL(st.mediaUrl);
        st.mediaUrl = URL.createObjectURL(file);
        st.mediaType = file.type.startsWith('video') ? 'video' : 'image';
        st.mediaName = file.name.slice(0, 18);
        st.mediaHoldSec = st.mediaType === 'video' ? 3.5 : 2.5;
        renderStopsList();
        refreshMarkers();
        toast(`✓ "${st.name}" के लिए असली ${st.mediaType === 'video' ? 'वीडियो' : 'फोटो'} जुड़ गया`);
      });
    });

    els.stopsList.querySelectorAll('.btn-remove-stop').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        const i = Number(e.target.dataset.idx);
        const st = state.stops[i];
        if (st?.mediaUrl?.startsWith('blob:')) URL.revokeObjectURL(st.mediaUrl);
        state.stops.splice(i, 1);
        renderStopsList();
        refreshMarkers();
      });
    });
  }

  function renderSegmentsList() {
    const segs = state.segments || [];
    const total = routeTable ? routeTable.totalKm : 1;
    els.segmentsList.innerHTML = '';

    if (!segs.length) {
      els.segmentsList.innerHTML = '<p class="sub-hint">पहले <b>🔍 Scan Street View</b> दबाएं — या <b>+ कस्टम रेंज</b> से अपनी क्लिप/ऑर्बिट जोड़ें।</p>';
      return;
    }

    segs.forEach((seg, idx) => {
      const card = document.createElement('div');
      card.className = `seg-card ${seg.mode === 'streetview' ? 'is-sv' : seg.clipUrl ? 'is-clip' : seg.mode === 'orbit' ? 'is-orbit' : ''}`;
      const badge = seg.available === 'streetview'
        ? `🟠 Street View (${(seg.photos || []).length} फोटो)`
        : `🟣 कस्टम रेंज`;
      card.innerHTML = `
        <div class="seg-head-row">
          <span class="seg-badge">${badge}</span>
          <button type="button" class="btn-remove-stop seg-del" data-idx="${idx}" title="हटाएं">✕</button>
        </div>
        <div class="seg-range-row">
          <label>Start km <input type="number" step="0.1" min="0" max="${total.toFixed(1)}" value="${Number(seg.startKm).toFixed(1)}" class="seg-start-inp" data-idx="${idx}" /></label>
          <label>End km <input type="number" step="0.1" min="0.1" max="${total.toFixed(1)}" value="${Number(seg.endKm).toFixed(1)}" class="seg-end-inp" data-idx="${idx}" /></label>
        </div>
        <div class="seg-mode-row">
          <select class="seg-mode-sel" data-idx="${idx}">
            ${seg.available === 'streetview' ? `<option value="streetview" ${seg.mode === 'streetview' ? 'selected' : ''}>🟠 Street View (KartaView)</option>` : ''}
            <option value="map" ${seg.mode === 'map' ? 'selected' : ''}>🟢 Map / Satellite Only</option>
            <option value="orbit" ${seg.mode === 'orbit' ? 'selected' : ''}>🔵 3D Orbit Zoom</option>
            <option value="clip" ${seg.mode === 'clip' ? 'selected' : ''}>🟣 My Clip (Photo/Video)</option>
          </select>
          <label class="mini-file-btn" title="इस रेंज पर अपनी क्लिप/फोटो जोड़ें">
            📎 ${seg.clipName ? 'बदलें' : 'क्लिप'}
            <input type="file" accept="image/*,video/mp4,video/webm" class="hidden seg-clip-inp" data-idx="${idx}" />
          </label>
        </div>
        ${seg.clipName ? `<small class="coords-hint" style="color:#c4b5fd;">✓ ${seg.clipName}</small>` : ''}
      `;
      els.segmentsList.appendChild(card);
    });

    els.segmentsList.querySelectorAll('.seg-start-inp').forEach((inp) => {
      inp.addEventListener('change', (e) => {
        const i = Number(e.target.dataset.idx);
        const v = window.GeoUtils.clamp(parseFloat(e.target.value) || 0, 0, Math.max(0, state.segments[i].endKm - 0.1));
        state.segments[i].startKm = Number(v.toFixed(2));
        e.target.value = state.segments[i].startKm.toFixed(1);
        updateGeoLayers();
      });
    });
    els.segmentsList.querySelectorAll('.seg-end-inp').forEach((inp) => {
      inp.addEventListener('change', (e) => {
        const i = Number(e.target.dataset.idx);
        const v = window.GeoUtils.clamp(parseFloat(e.target.value) || 0.2, state.segments[i].startKm + 0.1, total);
        state.segments[i].endKm = Number(v.toFixed(2));
        e.target.value = state.segments[i].endKm.toFixed(1);
        updateGeoLayers();
      });
    });
    els.segmentsList.querySelectorAll('.seg-mode-sel').forEach((sel) => {
      sel.addEventListener('change', (e) => {
        const i = Number(e.target.dataset.idx);
        state.segments[i].mode = e.target.value;
        renderSegmentsList();
        updateGeoLayers();
      });
    });
    els.segmentsList.querySelectorAll('.seg-clip-inp').forEach((inp) => {
      inp.addEventListener('change', (e) => {
        const i = Number(e.target.dataset.idx);
        const file = e.target.files?.[0];
        if (!file) return;
        const seg = state.segments[i];
        if (seg.clipUrl && seg.clipUrl.startsWith('blob:')) URL.revokeObjectURL(seg.clipUrl);
        seg.clipUrl = URL.createObjectURL(file);
        seg.clipType = file.type.startsWith('video') ? 'video' : 'image';
        seg.clipName = file.name.slice(0, 22);
        seg.mode = 'clip';
        renderSegmentsList();
        updateGeoLayers();
      });
    });
    els.segmentsList.querySelectorAll('.seg-del').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        const i = Number(e.target.dataset.idx);
        const seg = state.segments[i];
        if (seg?.clipUrl?.startsWith('blob:')) URL.revokeObjectURL(seg.clipUrl);
        state.segments.splice(i, 1);
        renderSegmentsList();
        updateGeoLayers();
      });
    });
  }

  async function scanStreetView() {
    if (!routeTable) return;
    els.btnScanSv.disabled = true;
    els.btnScanSv.textContent = '⏳ स्कैन 0%';
    els.svStatusText.textContent = 'KartaView रोड फोटो जाँची जा रही हैं...';
    state.streetScanStatus = 'scanning';

    try {
      const result = await window.StreetCheck.scanRouteCoverage(routeTable, (pct) => {
        els.btnScanSv.textContent = `⏳ स्कैन ${pct}%`;
      });

      // Keep user's custom clip/orbit segments intact, replace old auto streetview segments
      const customKeep = (state.segments || []).filter((s) => s.available !== 'streetview');
      state.segments = [...result.segments, ...customKeep].sort((a, b) => a.startKm - b.startKm);

      if (result.segments.length > 0) {
        state.streetScanStatus = 'done';
        els.svStatusText.textContent = `✓ ${result.segments.length} नारंगी हिस्से मिले (${result.totalHits}/${result.sampleCount} पॉइंट्स पर KartaView फोटो)`;
        toast(`🟠 ${result.segments.length} हिस्सों में Street View मिला!`);
      } else {
        state.streetScanStatus = 'empty';
        els.svStatusText.textContent = 'इस रास्ते पर KartaView कवरेज नहीं मिली — "+ कस्टम रेंज" से अपनी क्लिप/ऑर्बिट जोड़ें।';
        toast('इस ग्रामीण/लोकल रास्ते पर KartaView फोटो नहीं मिलीं — कस्टम क्लिप जोड़ सकते हैं');
      }
      renderSegmentsList();
      updateGeoLayers();
    } catch {
      els.svStatusText.textContent = 'Street View स्कैन में नेटवर्क दिक्कत आई।';
    } finally {
      els.btnScanSv.disabled = false;
      els.btnScanSv.textContent = '🔍 Scan Street View';
    }
  }

  function addCustomRange() {
    if (!routeTable) return;
    const total = routeTable.totalKm;
    const startKm = Number(Math.max(0, total * 0.3).toFixed(2));
    const endKm = Number(Math.min(total, Math.max(startKm + 0.3, total * 0.5)).toFixed(2));
    state.segments = state.segments || [];
    state.segments.push({
      id: `custom_${Date.now()}`,
      startKm,
      endKm,
      available: 'custom',
      mode: 'orbit',
      photos: [],
      clipUrl: null,
      clipType: null,
      clipName: ''
    });
    renderSegmentsList();
    updateGeoLayers();
    toast('✓ कस्टम रेंज जुड़ गई — Start/End km व क्लिप चुनें');
  }

  async function open(appState, onConfirm) {
    state = appState;
    onConfirmCb = onConfirm;
    routeHistory = [];
    altRoutes = [];
    activeRouteIdx = 0;
    clickMode = 'route';
    subMode = 'move';
    els.popover.classList.add('hidden');
    els.title.textContent = `${state.start.label} → ${state.end.label}`;
    els.svStatusText.textContent = state.streetScanMessage || 'Street View जांचने के लिए बटन दबाएं';
    updateToolbar();
    els.screen.classList.remove('hidden');

    if (!map) {
      map = new maplibregl.Map({
        container: 'preview-map-container',
        style: getEditorStyle('vector'),
        center: [state.start.lng, state.start.lat],
        zoom: 13,
        attributionControl: true
      });
      map.addControl(new maplibregl.NavigationControl(), 'top-right');

      map.on('load', async () => {
        addOverlayLayers();
        attachDrawEvents();
        await loadAutoRoutes(true);
      });
      map.on('style.load', () => {
        addOverlayLayers();
        updateGeoLayers();
      });
      map.on('click', (e) => {
        if (clickMode === 'stop') {
          if (!routeTable) return;
          const near = window.GeoUtils.findNearestKmOnTable(routeTable, e.lngLat.lng, e.lngLat.lat);
          const pt = window.GeoUtils.sampleRouteAtKm(routeTable, near.km);
          pendingStop = {
            id: `st_${Date.now()}`,
            kmFromStart: Number(near.km.toFixed(2)),
            kmFromDest: Number(Math.max(0, routeTable.totalKm - near.km).toFixed(2)),
            lat: pt.lat,
            lng: pt.lng
          };
          els.popoverKm.textContent = `स्टार्ट से ${pendingStop.kmFromStart} km • अंत से ${pendingStop.kmFromDest} km`;
          els.popoverName.value = '';
          els.popover.classList.remove('hidden');
          setTimeout(() => els.popoverName.focus(), 40);
        } else if (clickMode === 'route' && subMode === 'tap') {
          handleTapRoad(e.lngLat);
        }
      });
    } else {
      setTimeout(async () => {
        map.resize();
        applyInteractionLock();
        await loadAutoRoutes(true);
      }, 40);
    }
  }

  document.querySelectorAll('#preview-click-mode .seg-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      clickMode = btn.dataset.clickmode;
      els.popover.classList.add('hidden');
      updateToolbar();
    });
  });
  document.querySelectorAll('#route-submode-kids .seg-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      subMode = btn.dataset.submode;
      els.popover.classList.add('hidden');
      updateToolbar();
    });
  });
  document.querySelectorAll('#preview-layer-selector .seg-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('#preview-layer-selector .seg-btn').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      if (map) map.setStyle(getEditorStyle(btn.dataset.layer));
    });
  });

  els.btnScanSv.addEventListener('click', scanStreetView);
  els.btnAddCustomRange.addEventListener('click', addCustomRange);
  els.btnUndo.addEventListener('click', () => {
    if (!routeHistory.length) return;
    const prev = routeHistory.pop();
    altRoutes[activeRouteIdx] = {
      coords: prev,
      distanceKm: turf.length(turf.lineString(prev), { units: 'kilometers' }),
      durationSec: altRoutes[activeRouteIdx]?.durationSec || 0,
      label: routeHistory.length ? 'Custom Road' : `Route ${activeRouteIdx + 1}`
    };
    applySelectedRoute(activeRouteIdx, false);
  });
  els.btnReset.addEventListener('click', () => {
    routeHistory = [];
    loadAutoRoutes(false);
  });
  els.btnPopoverCancel.addEventListener('click', () => {
    pendingStop = null;
    els.popover.classList.add('hidden');
  });
  const savePopover = () => {
    if (!pendingStop) return;
    const name = els.popoverName.value.trim();
    if (!name) return els.popoverName.focus();
    state.stops.push({ ...pendingStop, name, mediaType: 'none', mediaUrl: null, mediaName: '', mediaHoldSec: 2.5 });
    state.stops.sort((a, b) => a.kmFromStart - b.kmFromStart);
    pendingStop = null;
    els.popover.classList.add('hidden');
    renderStopsList();
    refreshMarkers();
  };
  els.btnPopoverSave.addEventListener('click', savePopover);
  els.popoverName.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); savePopover(); }
  });

  els.btnBack.addEventListener('click', () => {
    els.screen.classList.add('hidden');
    document.getElementById('setup-screen').classList.remove('hidden');
  });
  els.btnConfirm.addEventListener('click', () => {
    els.screen.classList.add('hidden');
    if (typeof onConfirmCb === 'function') onConfirmCb(state);
  });

  window.RouteEditor = {
    open,
    fetchRouteWithFallback
  };
})();
