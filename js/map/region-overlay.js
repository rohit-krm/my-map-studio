(function () {
  /**
   * Separate Optional Region Overlay (India.json / District / Tehsil / Vidhan Sabha GeoJSON)
   * Keeps core Satellite & Street View workflow completely clean unless user enables/uploads a file!
   */
  const PALETTE = [
    '#22c55e', '#3b82f6', '#f59e0b', '#ec4899', '#8b5cf6',
    '#14b8a6', '#f97316', '#06b6d4', '#84cc16', '#e11d48'
  ];

  let loadedGeoJson = null;
  let loadedFeatures = [];
  let activeNameKey = 'NAME';

  function detectNameProperty(features) {
    if (!features || !features.length) return 'NAME';
    const props = features[0].properties || {};
    const keys = Object.keys(props);
    const preferred = [
      'AC_NAME', 'CONSTITUEN', 'TEHSIL', 'SUB_DIST', 'SDTNAME', 'SUBDIST',
      'DISTRICT', 'DIST_NAME', 'ST_NM', 'STATE', 'NAME_2', 'NAME_3', 'NAME_1', 'NAME', 'name'
    ];
    for (const p of preferred) {
      const hit = keys.find((k) => k.toLowerCase() === p.toLowerCase());
      if (hit) return hit;
    }
    const strKey = keys.find((k) => typeof props[k] === 'string' && props[k].trim().length > 0);
    return strKey || keys[0] || 'NAME';
  }

  function assignColors(features, nameKey) {
    const colorMap = new Map();
    let idx = 0;
    return features.map((f) => {
      const rawName = String(f?.properties?.[nameKey] || `Zone ${idx + 1}`).trim();
      if (!colorMap.has(rawName)) {
        colorMap.set(rawName, PALETTE[idx % PALETTE.length]);
        idx++;
      }
      return {
        ...f,
        properties: {
          ...(f.properties || {}),
          _ms_zone_name: rawName,
          _ms_zone_color: colorMap.get(rawName)
        }
      };
    });
  }

  function parseAndStore(jsonObj, fileName) {
    if (!jsonObj) return null;
    const rawFeatures = jsonObj.type === 'FeatureCollection'
      ? (jsonObj.features || [])
      : jsonObj.type === 'Feature'
        ? [jsonObj]
        : [];
    const polygons = rawFeatures.filter((f) =>
      f && f.geometry && (f.geometry.type === 'Polygon' || f.geometry.type === 'MultiPolygon')
    );
    if (!polygons.length) return null;

    activeNameKey = detectNameProperty(polygons);
    const colored = assignColors(polygons, activeNameKey);
    loadedFeatures = colored;
    loadedGeoJson = { type: 'FeatureCollection', features: colored };

    return {
      fileName: fileName || 'India.json',
      count: colored.length,
      nameKey: activeNameKey,
      zones: Array.from(new Set(colored.map((f) => f.properties._ms_zone_name)))
    };
  }

  function applyToMap(map, enabled, opacity = 0.24) {
    if (!map) return;
    const srcId = 'ms-region-geojson';
    const fillId = 'ms-region-fill';
    const lineId = 'ms-region-border';

    if (!enabled || !loadedGeoJson) {
      if (map.getLayer(fillId)) map.setLayoutProperty(fillId, 'visibility', 'none');
      if (map.getLayer(lineId)) map.setLayoutProperty(lineId, 'visibility', 'none');
      return;
    }

    if (map.getSource(srcId)) {
      map.getSource(srcId).setData(loadedGeoJson);
      if (map.getLayer(fillId)) {
        map.setLayoutProperty(fillId, 'visibility', 'visible');
        map.setPaintProperty(fillId, 'fill-opacity', opacity);
      }
      if (map.getLayer(lineId)) {
        map.setLayoutProperty(lineId, 'visibility', 'visible');
      }
      return;
    }

    // Insert beneath road layers if present so route & car stay super crisp on top
    const beforeId = map.getLayer('ms-road-shoulder') ? 'ms-road-shoulder' : undefined;

    map.addSource(srcId, { type: 'geojson', data: loadedGeoJson });
    map.addLayer({
      id: fillId,
      type: 'fill',
      source: srcId,
      paint: {
        'fill-color': ['coalesce', ['get', '_ms_zone_color'], '#38bdf8'],
        'fill-opacity': opacity
      }
    }, beforeId);
    map.addLayer({
      id: lineId,
      type: 'line',
      source: srcId,
      paint: {
        'line-color': ['coalesce', ['get', '_ms_zone_color'], '#ffffff'],
        'line-width': 2.2,
        'line-opacity': 0.9
      }
    }, beforeId);
  }

  function detectZoneAt(lng, lat) {
    if (!loadedFeatures.length || typeof turf === 'undefined') return '';
    try {
      const pt = turf.point([lng, lat]);
      for (let i = 0; i < loadedFeatures.length; i++) {
        if (turf.booleanPointInPolygon(pt, loadedFeatures[i])) {
          return loadedFeatures[i].properties._ms_zone_name || '';
        }
      }
    } catch {}
    return '';
  }

  function clear() {
    loadedGeoJson = null;
    loadedFeatures = [];
  }

  window.RegionOverlay = {
    parseAndStore,
    applyToMap,
    detectZoneAt,
    clear,
    hasData: () => Boolean(loadedGeoJson && loadedFeatures.length)
  };
})();
