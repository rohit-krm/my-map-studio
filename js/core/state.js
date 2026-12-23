(function () {
  const STORAGE_KEY = 'mapstudio_car_v2_state';

  const defaultState = {
    start: {
      query: '25.74944, 82.68494',
      label: 'जौनपुर शाही पुल',
      lat: 25.74944,
      lng: 82.68494
    },
    end: {
      query: '25.96654, 82.65333',
      label: 'गुजर ताल, जौनपुर',
      lat: 25.96654,
      lng: 82.65333,
      pinPhotoDataUrl: null
    },
    // Route mode: 'road' | 'arc'
    routeType: 'road',
    // Stops: [{ id, name, kmFromStart, kmFromDest, lat, lng, mediaType: 'none'|'image'|'video', mediaUrl, mediaName, mediaHoldSec }]
    stops: [],
    // View segments along route:
    // [{ id, startKm, endKm, available: 'streetview'|'custom', mode: 'streetview'|'map'|'orbit'|'clip', photos: [], clipUrl: null, clipType: null, clipName: '' }]
    segments: [],
    // Map & visual theme
    mapTheme: 'satellite_test',        // 'bright' | 'liberty' | 'positron' | 'dark' | 'satellite_test'
    labelLang: 'hi',           // 'hi' | 'en' | 'local'
    ratio: '9:16',             // '9:16' | '16:9' | '1:1'
    cameraMode: 'follow',      // 'north' | 'follow'
    tilt: 45,                  // 0 - 60
    routeZoom: 14.5,           // 9 - 18
    turnZoomIntensity: 35,     // 0 - 100
    turnSlowIntensity: 55,     // 0 - 100
    // Start/End globe zoom OFF by default (as requested!)
    earthZoomIn: false,
    earthZoomOut: false,
    // Car & Convoy
    carModel: 'suv',           // 'suv' | 'vintage' | 'sedan' | 'baraat'
    modelSize: 1.15,           // 0.6 - 2.0
    convoyCount: 1,            // 1 - 5
    // Pacing & Export
    durationSec: 28,           // Exact target driving duration (10 - 90 sec)
    exportFps: 30,             // 30 (Draft Fast) | 60 (Final Smooth)
    exportBitrateMbps: 10,     // 8 - 14 Mbps
    // Stops & Labels
    stopBehavior: 'slow',      // 'slow' | 'halt'
    haltSeconds: 1.5,
    placeStyle: 'while_passing',
    stopBoardStyle: 'highway_green', // 'highway_green' | 'station_yellow' | 'pill' // 'always' | 'when_passed' | 'while_passing'
    // Path colors
    pathColor: '#22c55e',
    roadColor: '#0f172a',
    streetAvailColor: '#f97316',
    // HUD, Headline, Clock, End Summary Card & Safe-Zone
    headlineEnabled: false,
    headlineTitle: 'जौनपुर का सफ़र',
    headlineSub: 'शाही पुल से गुजर ताल तक का रास्ता',
    showClock: true,
    startTime: '09:00',
    tripDurationMin: 55,
    showEndCard: true,
    showSafeZones: true,       // Preview only; auto-hidden in exported MP4
    watermarkText: '@jaunpurkilife',
    // Separate Optional GeoJSON / India.json Region Overlay
    regionEnabled: false,
    regionScope: 'off', // 'off' | 'jaunpur_tehsil' | 'district' | 'state'
    regionOpacity: 0.24,
    regionFileName: '',
    // Runtime computed route data (not persisted to localStorage)
    routeCoords: [],
    totalDistanceKm: 0,
    routingProvider: 'osrm',
    routingAttribution: 'Route © OSRM / OpenStreetMap',
    streetScanStatus: 'idle',  // 'idle' | 'scanning' | 'done' | 'empty'
    streetScanMessage: ''
  };

  function deepClone(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return deepClone(defaultState);
      const saved = JSON.parse(raw);
      return {
        ...deepClone(defaultState),
        ...saved,
        start: { ...deepClone(defaultState.start), ...(saved.start || {}) },
        end: { ...deepClone(defaultState.end), ...(saved.end || {}), pinPhotoDataUrl: null },
        stops: Array.isArray(saved.stops) ? saved.stops.map((s) => ({ ...s, mediaUrl: null, mediaType: 'none', mediaName: '' })) : [],
        segments: [],
        routeCoords: []
      };
    } catch {
      return deepClone(defaultState);
    }
  }

  function saveState(st) {
    try {
      const serializable = {
        ...st,
        routeCoords: [],
        segments: [],
        end: { ...st.end, pinPhotoDataUrl: null },
        stops: (st.stops || []).map((s) => ({
          id: s.id,
          name: s.name,
          kmFromStart: s.kmFromStart,
          kmFromDest: s.kmFromDest,
          lat: s.lat,
          lng: s.lng
        }))
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(serializable));
    } catch {}
  }

  function exportProjectJson(st) {
    const clean = {
      version: 'mapstudio-car-v3',
      savedAt: new Date().toISOString(),
      project: {
        ...st,
        end: { ...st.end, pinPhotoDataUrl: st.end.pinPhotoDataUrl || null },
        stops: (st.stops || []).map((s) => ({
          id: s.id,
          name: s.name,
          kmFromStart: s.kmFromStart,
          kmFromDest: s.kmFromDest,
          lat: s.lat,
          lng: s.lng,
          mediaHoldSec: s.mediaHoldSec || 2.5
        })),
        segments: (st.segments || []).map((seg) => ({
          id: seg.id,
          startKm: seg.startKm,
          endKm: seg.endKm,
          available: seg.available,
          mode: seg.mode === 'clip' ? 'map' : seg.mode
        }))
      }
    };
    const blob = new Blob([JSON.stringify(clean, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const slug = (st.start.label || 'route').replace(/\s+/g, '-');
    a.href = url;
    a.download = `mapstudio-project-${slug}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  function parseImportedProject(jsonText) {
    const parsed = JSON.parse(jsonText);
    const p = parsed.project || parsed;
    return {
      ...deepClone(defaultState),
      ...p,
      start: { ...deepClone(defaultState.start), ...(p.start || {}) },
      end: { ...deepClone(defaultState.end), ...(p.end || {}) },
      stops: Array.isArray(p.stops) ? p.stops : [],
      segments: Array.isArray(p.segments) ? p.segments : []
    };
  }

  function resetState() {
    localStorage.removeItem(STORAGE_KEY);
    return deepClone(defaultState);
  }

  window.MSState = {
    defaultState,
    loadState,
    saveState,
    exportProjectJson,
    parseImportedProject,
    resetState
  };
})();
