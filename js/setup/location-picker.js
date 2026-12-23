(function () {
  /**
   * Clean, legal Map Pin Picker using OpenFreeMap vector maps (+ optional Satellite Test layer).
   * ZERO mt0.google.com unofficial tiles!
   */
  let pickerMap = null;
  let pickerMarker = null;
  let targetType = 'start';
  let selectedCoords = { lat: 25.74944, lng: 82.68494 };
  let detectedName = '';
  let onConfirmCb = null;
  let notifyFn = null;

  const els = {
    modal: document.getElementById('map-picker-modal'),
    title: document.getElementById('picker-modal-title'),
    hint: document.getElementById('picker-place-name'),
    coordsReadout: document.getElementById('picker-coords-readout'),
    searchInput: document.getElementById('picker-search-input'),
    btnSearch: document.getElementById('btn-picker-search'),
    btnCancel: document.getElementById('btn-cancel-picker'),
    btnConfirm: document.getElementById('btn-confirm-picker')
  };

  async function resolveLocationText(query, biasLat = 25.75, biasLng = 82.68) {
    const q = String(query || '').trim();
    if (!q) return null;

    // 1. Direct coordinates or URL coord regex (instant, zero API call!)
    const direct = window.GeoUtils.extractCoordsFromText(q);
    if (direct && !/^https?:\/\//i.test(q)) {
      return { ...direct, zoom: 16, source: 'coords' };
    }
    if (direct && /^https?:\/\//i.test(q)) {
      return { ...direct, zoom: 16, source: 'url_coords' };
    }

    // 2. Full Plus Code client-side decode (instant!)
    const plusMatch = q.match(/\b([23456789CFGHJMPQRVWX]{4,8}\+[23456789CFGHJMPQRVWX]{2,4})\b/i);
    if (plusMatch && plusMatch[1].indexOf('+') >= 8) {
      const dec = window.GeoUtils.decodePlusCode(plusMatch[1]);
      if (dec) return { ...dec, zoom: 16, source: 'plus_code' };
    }

    // 3. Try Vercel /api/resolve proxy if present
    try {
      const res = await fetch(window.MS_PROVIDERS.geocoding.resolveProxy, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: q, biasLat, biasLng })
      });
      if (res.ok && res.headers.get('content-type')?.includes('application/json')) {
        const d = await res.json();
        if (Number.isFinite(d.lat) && Number.isFinite(d.lng)) {
          return {
            lat: d.lat,
            lng: d.lng,
            label: d.label || '',
            zoom: window.GeoUtils.isDirectLinkOrCoords(q) ? 16 : 14,
            source: d.source || 'resolve'
          };
        }
      }
    } catch {}

    // 4. Direct browser fallback: Photon (OSM) -> Nominatim (OSM)
    try {
      const pUrl = `${window.MS_PROVIDERS.geocoding.photonBase}?q=${encodeURIComponent(q)}&lat=${biasLat}&lon=${biasLng}&limit=5`;
      const pRes = await fetch(pUrl);
      if (pRes.ok) {
        const pData = await pRes.json();
        if (Array.isArray(pData.features) && pData.features.length > 0) {
          const [lng, lat] = pData.features[0].geometry.coordinates;
          if (plusMatch) {
            const dec = window.GeoUtils.decodePlusCode(plusMatch[1], lat, lng);
            if (dec) return { ...dec, zoom: 16, source: 'plus_code' };
          }
          return {
            lat,
            lng,
            label: pData.features[0].properties?.name || '',
            zoom: 14,
            source: 'photon'
          };
        }
      }
    } catch {}

    try {
      const nUrl = `${window.MS_PROVIDERS.geocoding.nominatimBase}?format=json&limit=3&q=${encodeURIComponent(q)}`;
      const nRes = await fetch(nUrl);
      if (nRes.ok) {
        const nData = await nRes.json();
        if (Array.isArray(nData) && nData.length > 0) {
          const lat = parseFloat(nData[0].lat);
          const lng = parseFloat(nData[0].lon);
          return {
            lat,
            lng,
            label: (nData[0].display_name || '').split(',')[0],
            zoom: 14,
            source: 'nominatim'
          };
        }
      }
    } catch {}

    return null;
  }

  function updateReadout(lat, lng) {
    selectedCoords = { lat, lng };
    els.coordsReadout.textContent = `${lat.toFixed(5)}, ${lng.toFixed(5)}`;
    els.hint.textContent = `📍 पिन लॉक: ${lat.toFixed(5)}, ${lng.toFixed(5)} (Confirm दबाएं)`;
  }

  function buildPickerStyle(layerType) {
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
        layers: [{ id: 'sat-layer', type: 'raster', source: 'satBase' }]
      };
    }
    return window.MS_PROVIDERS.mapStyles.bright.url;
  }

  function open(type, state, onConfirm, notify) {
    targetType = type;
    onConfirmCb = onConfirm;
    notifyFn = notify;
    detectedName = '';

    els.title.textContent = type === 'start'
      ? '📍 Starting Location चुनें (मैप पर क्लिक/ड्रैग करें)'
      : '📍 Destination Location चुनें (मैप पर क्लिक/ड्रैग करें)';

    const existing = state[type] || {};
    const other = type === 'start' ? state.end : state.start;
    const def = window.MS_PROVIDERS.defaultCenter;
    const initLat = Number.isFinite(existing.lat) ? existing.lat : (Number.isFinite(other?.lat) ? other.lat : def.lat);
    const initLng = Number.isFinite(existing.lng) ? existing.lng : (Number.isFinite(other?.lng) ? other.lng : def.lng);

    els.searchInput.value = '';
    els.modal.classList.remove('hidden');
    updateReadout(initLat, initLng);

    if (!pickerMap) {
      pickerMap = new maplibregl.Map({
        container: 'picker-map-canvas',
        style: buildPickerStyle('vector'),
        center: [initLng, initLat],
        zoom: 14,
        attributionControl: true
      });
      pickerMap.addControl(new maplibregl.NavigationControl(), 'top-right');

      pickerMarker = new maplibregl.Marker({ draggable: true, color: '#00e5ff' })
        .setLngLat([initLng, initLat])
        .addTo(pickerMap);

      pickerMarker.on('dragend', () => {
        const p = pickerMarker.getLngLat();
        updateReadout(p.lat, p.lng);
      });

      pickerMap.on('click', (e) => {
        pickerMarker.setLngLat([e.lngLat.lng, e.lngLat.lat]);
        updateReadout(e.lngLat.lat, e.lngLat.lng);
      });
    } else {
      setTimeout(() => {
        pickerMap.resize();
        pickerMap.jumpTo({ center: [initLng, initLat], zoom: 14 });
        pickerMarker.setLngLat([initLng, initLat]);
      }, 40);
    }
  }

  async function doSearch() {
    const q = els.searchInput.value.trim();
    if (!q || !pickerMap) return;
    els.btnSearch.disabled = true;
    els.btnSearch.textContent = '⏳...';
    try {
      const found = await resolveLocationText(q, selectedCoords.lat, selectedCoords.lng);
      if (found) {
        detectedName = found.label || '';
        pickerMap.flyTo({ center: [found.lng, found.lat], zoom: found.zoom });
        pickerMarker.setLngLat([found.lng, found.lat]);
        updateReadout(found.lat, found.lng);
      } else if (notifyFn) {
        notifyFn('जगह नहीं मिली — नज़दीकी शहर लिखें या सीधे मैप पर पिन ड्रॉप करें।');
      }
    } finally {
      els.btnSearch.disabled = false;
      els.btnSearch.textContent = '🔍 Find';
    }
  }

  document.querySelectorAll('#picker-layer-selector .seg-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('#picker-layer-selector .seg-btn').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      if (!pickerMap) return;
      pickerMap.setStyle(buildPickerStyle(btn.dataset.layer));
    });
  });

  els.btnSearch.addEventListener('click', doSearch);
  els.searchInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      doSearch();
    }
  });
  els.searchInput.addEventListener('paste', () => {
    setTimeout(() => {
      if (window.GeoUtils.isDirectLinkOrCoords(els.searchInput.value.trim())) doSearch();
    }, 30);
  });
  els.btnCancel.addEventListener('click', () => els.modal.classList.add('hidden'));
  els.btnConfirm.addEventListener('click', () => {
    els.modal.classList.add('hidden');
    if (typeof onConfirmCb === 'function') {
      onConfirmCb({
        type: targetType,
        lat: selectedCoords.lat,
        lng: selectedCoords.lng,
        detectedName
      });
    }
  });

  window.LocationPicker = {
    open,
    resolveLocationText
  };
})();
