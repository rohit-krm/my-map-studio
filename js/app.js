(function () {
  let state = window.MSState.loadState();

  const $ = (id) => document.getElementById(id);

  const els = {
    setupScreen: $('setup-screen'),
    previewScreen: $('route-preview-screen'),
    studioScreen: $('studio-screen'),
    // Setup endpoints
    startQuery: $('start-query'),
    startLabel: $('start-label'),
    startStatus: $('start-coords-status'),
    btnPickStart: $('btn-pick-start'),
    endQuery: $('end-query'),
    endLabel: $('end-label'),
    endStatus: $('end-coords-status'),
    btnPickEnd: $('btn-pick-end'),
    endPinPhotoInput: $('end-pin-photo-input'),
    btnClearPinPhoto: $('btn-clear-pin-photo'),
    endPhotoStatus: $('end-photo-status'),
    // Quick controls
    setupDuration: $('setup-duration'),
    setupDurationVal: $('setup-duration-val'),
    setupZoom: $('setup-zoom'),
    setupZoomVal: $('setup-zoom-val'),
    setupTilt: $('setup-tilt'),
    setupTiltVal: $('setup-tilt-val'),
    setupModelSize: $('setup-model-size'),
    setupModelSizeVal: $('setup-model-size-val'),
    setupConvoy: $('setup-convoy'),
    setupConvoyVal: $('setup-convoy-val'),
    toggleEarthIn: $('toggle-earth-in'),
    toggleEarthOut: $('toggle-earth-out'),
    toggleHeadline: $('toggle-headline'),
    headlineTitle: $('headline-title'),
    headlineSub: $('headline-sub'),
    headlineFields: $('headline-fields'),
    toggleClock: $('toggle-clock'),
    startTimeInput: $('start-time-input'),
    toggleEndCard: $('toggle-end-card'),
    toggleSafeZones: $('toggle-safe-zones'),
    toggleRegionLayer: $('toggle-region-layer'),
    inputRegionGeojson: $('input-region-geojson'),
    regionFileStatus: $('region-file-status'),
    setupWmText: $('setup-wm-text'),
    setupPathColor: $('setup-path-color'),
    setupStreetColor: $('setup-street-color'),
    // Project Save / Load / Reset
    btnSaveJson: $('btn-save-project'),
    inputLoadJson: $('input-load-project'),
    btnReset: $('btn-reset-all'),
    btnLaunchEditor: $('btn-launch-editor'),
    // Studio
    btnBackEditor: $('btn-back-setup'),
    studioHeading: $('studio-route-heading'),
    videoFrame: $('video-frame-container'),
    btnPlayPause: $('btn-play-pause'),
    btnReplay: $('btn-replay'),
    scrubber: $('timeline-scrubber'),
    liveThemeSel: $('live-theme-sel'),
    liveLangSel: $('live-lang-sel'),
    liveCarSel: $('live-car-sel'),
    liveCamSel: $('live-cam-sel'),
    livePlaceStyleSel: $('live-place-style'),
    liveFpsSel: $('live-fps-sel'),
    liveBitrateSel: $('live-bitrate-sel'),
    liveDuration: $('live-duration'),
    liveDurationVal: $('live-duration-val'),
    liveZoom: $('live-zoom'),
    liveZoomVal: $('live-zoom-val'),
    liveTilt: $('live-tilt'),
    liveTiltVal: $('live-tilt-val'),
    liveConvoy: $('live-convoy'),
    liveConvoyVal: $('live-convoy-val'),
    liveModelSize: $('live-model-size'),
    liveModelSizeVal: $('live-model-size-val'),
    liveSafeToggle: $('live-safe-toggle'),
    btnExport: $('btn-export-video'),
    toast: $('toast-box')
  };

  function toast(msg, ms = 3200) {
    els.toast.textContent = msg;
    els.toast.classList.remove('hidden');
    clearTimeout(els.toast._t);
    els.toast._t = setTimeout(() => els.toast.classList.add('hidden'), ms);
  }

  function setSegActive(containerSel, dataKey, value) {
    document.querySelectorAll(`${containerSel} .seg-btn`).forEach((b) => {
      b.classList.toggle('active', b.dataset[dataKey] === String(value));
    });
  }

  function hydrateUI() {
    els.startQuery.value = state.start.query || '';
    els.startLabel.value = state.start.label || '';
    els.startStatus.textContent = Number.isFinite(state.start.lat)
      ? `पिन लॉक: ${state.start.lat.toFixed(5)}, ${state.start.lng.toFixed(5)}`
      : 'लोकेशन सेट नहीं है';

    els.endQuery.value = state.end.query || '';
    els.endLabel.value = state.end.label || '';
    els.endStatus.textContent = Number.isFinite(state.end.lat)
      ? `पिन लॉक: ${state.end.lat.toFixed(5)}, ${state.end.lng.toFixed(5)}`
      : 'लोकेशन सेट नहीं है';

    if (state.end.pinPhotoDataUrl) {
      els.endPhotoStatus.textContent = '🖼️ फोटो जुड़ी है';
      els.btnClearPinPhoto.classList.remove('hidden');
    } else {
      els.endPhotoStatus.textContent = '';
      els.btnClearPinPhoto.classList.add('hidden');
    }

    setSegActive('#route-type-selector', 'routetype', state.routeType);
    setSegActive('#map-theme-selector', 'theme', state.mapTheme);
    setSegActive('#label-lang-selector', 'lang', state.labelLang);
    setSegActive('#ratio-selector', 'ratio', state.ratio);
    setSegActive('#car-model-selector', 'car', state.carModel);
    setSegActive('#camera-mode-selector', 'cam', state.cameraMode);
    setSegActive('#place-style-selector', 'pstyle', state.placeStyle);
    setSegActive('#stop-board-selector', 'board', state.stopBoardStyle || 'highway_green');
    setSegActive('#export-fps-selector', 'fps', state.exportFps);
    setSegActive('#stop-behavior-selector', 'behavior', state.stopBehavior);

    els.setupDuration.value = state.durationSec;
    els.setupDurationVal.textContent = `${state.durationSec}s`;
    els.setupZoom.value = state.routeZoom;
    els.setupZoomVal.textContent = `${Number(state.routeZoom).toFixed(1)}x`;
    els.setupTilt.value = state.tilt;
    els.setupTiltVal.textContent = `${state.tilt}°`;
    els.setupModelSize.value = state.modelSize;
    els.setupModelSizeVal.textContent = `${Number(state.modelSize).toFixed(2)}x`;
    els.setupConvoy.value = state.convoyCount;
    els.setupConvoyVal.textContent = state.convoyCount === 1 ? '1 कार' : `${state.convoyCount} कारें`;

    els.toggleEarthIn.checked = !!state.earthZoomIn;
    els.toggleEarthOut.checked = !!state.earthZoomOut;
    els.toggleHeadline.checked = !!state.headlineEnabled;
    els.headlineFields.classList.toggle('hidden', !state.headlineEnabled);
    els.headlineTitle.value = state.headlineTitle || '';
    els.headlineSub.value = state.headlineSub || '';
    els.toggleClock.checked = !!state.showClock;
    els.startTimeInput.value = state.startTime || '09:00';
    els.toggleEndCard.checked = !!state.showEndCard;
    els.toggleSafeZones.checked = !!state.showSafeZones;
    if (els.toggleRegionLayer) els.toggleRegionLayer.checked = !!state.regionEnabled;
    els.setupWmText.value = state.watermarkText || '';
    els.setupPathColor.value = state.pathColor || '#22c55e';
    els.setupStreetColor.value = state.streetAvailColor || '#f97316';
  }

  function bindSeg(sel, dataKey, prop, castFn) {
    document.querySelectorAll(`${sel} .seg-btn`).forEach((btn) => {
      btn.addEventListener('click', () => {
        const val = castFn ? castFn(btn.dataset[dataKey]) : btn.dataset[dataKey];
        state[prop] = val;
        setSegActive(sel, dataKey, val);
        window.MSState.saveState(state);
      });
    });
  }

  bindSeg('#route-type-selector', 'routetype', 'routeType');
  bindSeg('#map-theme-selector', 'theme', 'mapTheme');
  bindSeg('#label-lang-selector', 'lang', 'labelLang');
  bindSeg('#ratio-selector', 'ratio', 'ratio');
  bindSeg('#car-model-selector', 'car', 'carModel');
  bindSeg('#camera-mode-selector', 'cam', 'cameraMode');
  bindSeg('#place-style-selector', 'pstyle', 'placeStyle');
  bindSeg('#stop-board-selector', 'board', 'stopBoardStyle');
  bindSeg('#export-fps-selector', 'fps', 'exportFps', (v) => Number(v));
  bindSeg('#stop-behavior-selector', 'behavior', 'stopBehavior');

  // Location Picker wiring
  function onPinLocked({ type, lat, lng, detectedName }) {
    const str = `${lat.toFixed(5)}, ${lng.toFixed(5)}`;
    state[type].lat = lat;
    state[type].lng = lng;
    state[type].query = str;
    if (detectedName && !state[type].label.trim()) state[type].label = detectedName;
    window.MSState.saveState(state);
    hydrateUI();
    toast('✓ सटीक मैप पिन लॉक हो गया!');
  }

  els.btnPickStart.addEventListener('click', () => window.LocationPicker.open('start', state, onPinLocked, toast));
  els.btnPickEnd.addEventListener('click', () => window.LocationPicker.open('end', state, onPinLocked, toast));

  function bindEndpointInput(inputEl, statusEl, type) {
    inputEl.addEventListener('input', () => {
      state[type].query = inputEl.value.trim();
      const parsed = window.GeoUtils.extractCoordsFromText(state[type].query);
      if (parsed && !/^https?:\/\//i.test(state[type].query)) {
        state[type].lat = parsed.lat;
        state[type].lng = parsed.lng;
        statusEl.textContent = `पिन लॉक: ${parsed.lat.toFixed(5)}, ${parsed.lng.toFixed(5)}`;
      } else {
        state[type].lat = null;
        state[type].lng = null;
        statusEl.textContent = state[type].query ? 'आगे बढ़ने पर खोजा जाएगा (या 📍 Pick करें)' : 'लोकेशन सेट नहीं है';
      }
      window.MSState.saveState(state);
    });
  }
  bindEndpointInput(els.startQuery, els.startStatus, 'start');
  bindEndpointInput(els.endQuery, els.endStatus, 'end');

  els.startLabel.addEventListener('input', () => { state.start.label = els.startLabel.value; window.MSState.saveState(state); });
  els.endLabel.addEventListener('input', () => { state.end.label = els.endLabel.value; window.MSState.saveState(state); });

  els.endPinPhotoInput.addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      state.end.pinPhotoDataUrl = reader.result;
      hydrateUI();
      toast('✓ Destination Pin फोटो जुड़ गई!');
    };
    reader.readAsDataURL(file);
  });
  els.btnClearPinPhoto.addEventListener('click', () => {
    state.end.pinPhotoDataUrl = null;
    els.endPinPhotoInput.value = '';
    hydrateUI();
  });

  // Setup sliders & toggles
  els.setupDuration.addEventListener('input', () => {
    state.durationSec = Number(els.setupDuration.value);
    els.setupDurationVal.textContent = `${state.durationSec}s`;
    window.MSState.saveState(state);
  });
  els.setupZoom.addEventListener('input', () => {
    state.routeZoom = Number(els.setupZoom.value);
    els.setupZoomVal.textContent = `${state.routeZoom.toFixed(1)}x`;
    window.MSState.saveState(state);
  });
  els.setupTilt.addEventListener('input', () => {
    state.tilt = Number(els.setupTilt.value);
    els.setupTiltVal.textContent = `${state.tilt}°`;
    window.MSState.saveState(state);
  });
  els.setupModelSize.addEventListener('input', () => {
    state.modelSize = Number(els.setupModelSize.value);
    els.setupModelSizeVal.textContent = `${state.modelSize.toFixed(2)}x`;
    window.MSState.saveState(state);
  });
  els.setupConvoy.addEventListener('input', () => {
    state.convoyCount = Number(els.setupConvoy.value);
    els.setupConvoyVal.textContent = state.convoyCount === 1 ? '1 कार' : `${state.convoyCount} कारें`;
    window.MSState.saveState(state);
  });
  els.toggleEarthIn.addEventListener('change', () => { state.earthZoomIn = els.toggleEarthIn.checked; window.MSState.saveState(state); });
  els.toggleEarthOut.addEventListener('change', () => { state.earthZoomOut = els.toggleEarthOut.checked; window.MSState.saveState(state); });
  els.toggleHeadline.addEventListener('change', () => {
    state.headlineEnabled = els.toggleHeadline.checked;
    els.headlineFields.classList.toggle('hidden', !state.headlineEnabled);
    window.MSState.saveState(state);
  });
  els.headlineTitle.addEventListener('input', () => { state.headlineTitle = els.headlineTitle.value; window.MSState.saveState(state); });
  els.headlineSub.addEventListener('input', () => { state.headlineSub = els.headlineSub.value; window.MSState.saveState(state); });
  els.toggleClock.addEventListener('change', () => { state.showClock = els.toggleClock.checked; window.MSState.saveState(state); });
  els.startTimeInput.addEventListener('input', () => { state.startTime = els.startTimeInput.value; window.MSState.saveState(state); });
  els.toggleEndCard.addEventListener('change', () => { state.showEndCard = els.toggleEndCard.checked; window.MSState.saveState(state); });
  els.toggleSafeZones.addEventListener('change', () => { state.showSafeZones = els.toggleSafeZones.checked; window.MSState.saveState(state); });
  els.setupWmText.addEventListener('input', () => { state.watermarkText = els.setupWmText.value; window.MSState.saveState(state); });
  els.setupPathColor.addEventListener('input', () => { state.pathColor = els.setupPathColor.value; window.MSState.saveState(state); });
  els.setupStreetColor.addEventListener('input', () => { state.streetAvailColor = els.setupStreetColor.value; window.MSState.saveState(state); });


  // Separate optional India.json / GeoJSON Region Layer handlers
  if (els.toggleRegionLayer) {
    els.toggleRegionLayer.addEventListener('change', () => {
      state.regionEnabled = els.toggleRegionLayer.checked;
      window.MSState.saveState(state);
      window.MapEngine.updateConfig(state, false);
    });
  }
  if (els.inputRegionGeojson) {
    els.inputRegionGeojson.addEventListener('change', (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const obj = JSON.parse(reader.result);
          const info = window.RegionOverlay.parseAndStore(obj, file.name);
          if (!info) {
            toast('इस फाइल में Polygon/MultiPolygon क्षेत्र नहीं मिले');
            return;
          }
          state.regionEnabled = true;
          state.regionFileName = info.fileName;
          if (els.toggleRegionLayer) els.toggleRegionLayer.checked = true;
          if (els.regionFileStatus) {
            els.regionFileStatus.textContent = `✓ ${info.fileName} लोड हो गई (${info.count} क्षेत्र • फील्ड: ${info.nameKey})`;
          }
          window.MSState.saveState(state);
          toast(`✓ ${info.zones.length} क्षेत्र लोड हो गए!`);
        } catch {
          toast('GeoJSON / India.json फाइल पढ़ी नहीं जा सकी');
        }
      };
      reader.readAsText(file);
      e.target.value = '';
    });
  }

  // Save / Load Project JSON
  els.btnSaveJson.addEventListener('click', () => {
    window.MSState.exportProjectJson(state);
    toast('✓ प्रोजेक्ट JSON सेव हो गया!');
  });
  els.inputLoadJson.addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        state = window.MSState.parseImportedProject(reader.result);
        window.MSState.saveState(state);
        hydrateUI();
        toast('✓ प्रोजेक्ट लोड हो गया!');
      } catch {
        toast('JSON फाइल सही नहीं है');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  });
  els.btnReset.addEventListener('click', () => {
    window.MediaPlayer.clearCache();
    state = window.MSState.resetState();
    hydrateUI();
    toast('डिफ़ॉल्ट सेटिंग्स रीस्टोर हो गईं');
  });

  async function resolveIfMissing(type) {
    if (Number.isFinite(state[type].lat) && Number.isFinite(state[type].lng)) return true;
    const q = (state[type].query || '').trim();
    if (!q) return false;
    const found = await window.LocationPicker.resolveLocationText(q);
    if (found) {
      state[type].lat = found.lat;
      state[type].lng = found.lng;
      if (!state[type].label.trim() && found.label) state[type].label = found.label;
      return true;
    }
    return false;
  }

  function openStudio(confirmedState) {
    state = confirmedState;
    window.MSState.saveState(state);

    els.studioHeading.textContent = `${state.start.label} → ${state.end.label}`;
    els.videoFrame.className = 'video-frame';
    if (state.ratio === '16:9') els.videoFrame.classList.add('ratio-16-9');
    else if (state.ratio === '1:1') els.videoFrame.classList.add('ratio-1-1');
    else els.videoFrame.classList.add('ratio-9-16');

    // Hydrate live dock
    els.liveThemeSel.value = state.mapTheme;
    els.liveLangSel.value = state.labelLang;
    els.liveCarSel.value = state.carModel;
    els.liveCamSel.value = state.cameraMode;
    els.livePlaceStyleSel.value = state.placeStyle;
    els.liveFpsSel.value = String(state.exportFps);
    els.liveBitrateSel.value = String(state.exportBitrateMbps || (state.exportFps === 60 ? 12 : 8));
    els.liveDuration.value = state.durationSec;
    els.liveDurationVal.textContent = `${state.durationSec}s`;
    els.liveZoom.value = state.routeZoom;
    els.liveZoomVal.textContent = Number(state.routeZoom).toFixed(1);
    els.liveTilt.value = state.tilt;
    els.liveTiltVal.textContent = `${state.tilt}°`;
    els.liveConvoy.value = state.convoyCount;
    els.liveConvoyVal.textContent = `${state.convoyCount}`;
    els.liveModelSize.value = state.modelSize;
    els.liveModelSizeVal.textContent = `${Number(state.modelSize).toFixed(2)}x`;
    els.liveSafeToggle.checked = !!state.showSafeZones;
    els.btnExport.textContent = `⬇ Export ${state.exportFps}fps MP4`;

    els.setupScreen.classList.add('hidden');
    els.previewScreen.classList.add('hidden');
    els.studioScreen.classList.remove('hidden');

    window.MapEngine.init(state);
  }

  els.btnLaunchEditor.addEventListener('click', async () => {
    els.btnLaunchEditor.disabled = true;
    els.btnLaunchEditor.textContent = '⏳ लोकेशन चेक...';
    const okS = await resolveIfMissing('start');
    const okE = await resolveIfMissing('end');
    els.btnLaunchEditor.disabled = false;
    els.btnLaunchEditor.textContent = 'Step 2: Route & Street View चुनें →';
    if (!okS || !okE) {
      toast('कृपया Start और Destination दोनों 📍 Pick on Map से चुनें');
      return;
    }
    state.start.label = state.start.label.trim() || 'Start';
    state.end.label = state.end.label.trim() || 'Destination';
    hydrateUI();

    els.setupScreen.classList.add('hidden');
    window.RouteEditor.open(state, (confirmed) => openStudio(confirmed));
  });

  // Studio live controls
  els.btnBackEditor.addEventListener('click', () => {
    window.MapEngine.pause();
    els.studioScreen.classList.add('hidden');
    window.RouteEditor.open(state, (confirmed) => openStudio(confirmed));
  });
  els.btnPlayPause.addEventListener('click', () => {
    const playing = window.MapEngine.togglePlay();
    els.btnPlayPause.textContent = playing ? '❚❚' : '▶';
  });
  els.btnReplay.addEventListener('click', () => {
    window.MapEngine.replay();
    els.btnPlayPause.textContent = '❚❚';
  });
  els.scrubber.addEventListener('input', () => window.MapEngine.seek(Number(els.scrubber.value) / 1000));

  els.liveThemeSel.addEventListener('change', () => {
    state.mapTheme = els.liveThemeSel.value;
    window.MSState.saveState(state);
    window.MapEngine.updateConfig(state, true);
    if (state.mapTheme === 'satellite_test') {
      toast('नोट: Satellite Test सिर्फ़ टेस्टिंग के लिए है — पेड सेल से पहले लाइसेंस जांचें', 4500);
    }
  });
  els.liveLangSel.addEventListener('change', () => {
    state.labelLang = els.liveLangSel.value;
    window.MSState.saveState(state);
    window.MapEngine.updateConfig(state, true);
  });
  els.liveCarSel.addEventListener('change', () => {
    state.carModel = els.liveCarSel.value;
    window.MSState.saveState(state);
    window.MapEngine.updateConfig(state, false);
  });
  els.liveCamSel.addEventListener('change', () => {
    state.cameraMode = els.liveCamSel.value;
    window.MSState.saveState(state);
    window.MapEngine.updateConfig(state, false);
  });
  els.livePlaceStyleSel.addEventListener('change', () => {
    state.placeStyle = els.livePlaceStyleSel.value;
    window.MSState.saveState(state);
    window.MapEngine.updateConfig(state, false);
  });
  els.liveFpsSel.addEventListener('change', () => {
    state.exportFps = Number(els.liveFpsSel.value);
    state.exportBitrateMbps = state.exportFps === 60 ? 12 : 8;
    els.liveBitrateSel.value = String(state.exportBitrateMbps);
    els.btnExport.textContent = `⬇ Export ${state.exportFps}fps MP4`;
    window.MSState.saveState(state);
  });
  els.liveBitrateSel.addEventListener('change', () => {
    state.exportBitrateMbps = Number(els.liveBitrateSel.value);
    window.MSState.saveState(state);
  });
  els.liveDuration.addEventListener('input', () => {
    state.durationSec = Number(els.liveDuration.value);
    els.liveDurationVal.textContent = `${state.durationSec}s`;
    window.MSState.saveState(state);
  });
  els.liveZoom.addEventListener('input', () => {
    state.routeZoom = Number(els.liveZoom.value);
    els.liveZoomVal.textContent = state.routeZoom.toFixed(1);
    window.MapEngine.updateConfig(state, false);
  });
  els.liveTilt.addEventListener('input', () => {
    state.tilt = Number(els.liveTilt.value);
    els.liveTiltVal.textContent = `${state.tilt}°`;
    window.MapEngine.updateConfig(state, false);
  });
  els.liveConvoy.addEventListener('input', () => {
    state.convoyCount = Number(els.liveConvoy.value);
    els.liveConvoyVal.textContent = `${state.convoyCount}`;
    window.MapEngine.updateConfig(state, false);
  });
  els.liveModelSize.addEventListener('input', () => {
    state.modelSize = Number(els.liveModelSize.value);
    els.liveModelSizeVal.textContent = `${state.modelSize.toFixed(2)}x`;
    window.MapEngine.updateConfig(state, false);
  });
  els.liveSafeToggle.addEventListener('change', () => {
    state.showSafeZones = els.liveSafeToggle.checked;
    window.MapEngine.updateConfig(state, false);
  });

  els.btnExport.addEventListener('click', () => {
    window.MSState.saveState(state);
    window.VideoExporter.startExport(state);
  });

  hydrateUI();
})();
