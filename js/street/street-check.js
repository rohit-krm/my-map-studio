(function () {
  /**
   * Scans the route for open KartaView street-level imagery (CC BY-SA 4.0, NO API key!).
   * Groups hits into contiguous orange route segments so user can pick where Street View runs.
   */
  let proxyAvailable = null;

  async function fetchKartaViewAt(lat, lng, radius = 65, ipp = 8) {
    const prov = window.MS_PROVIDERS.streetView;

    // 1. Try Vercel serverless proxy first (prevents CORS & enables clean MP4 canvas export)
    if (proxyAvailable !== false) {
      try {
        const res = await fetch(
          `${prov.proxyEndpoint}?lat=${lat.toFixed(6)}&lng=${lng.toFixed(6)}&radius=${radius}&ipp=${ipp}`
        );
        if (res.ok && res.headers.get('content-type')?.includes('application/json')) {
          proxyAvailable = true;
          const data = await res.json();
          return (data.photos || []).map((p) => ({
            ...p,
            proxiedUrl: `${prov.proxyEndpoint}?img=${encodeURIComponent(p.url)}`
          }));
        }
        if (res.status === 404 || res.status === 405) {
          proxyAvailable = false;
        }
      } catch {
        proxyAvailable = false;
      }
    }

    // 2. Direct browser fallback (for VS Code Live Server / static testing)
    try {
      const directUrl = `${prov.directBase}?lat=${lat.toFixed(6)}&lng=${lng.toFixed(6)}&radius=${radius}&ipp=${ipp}`;
      const res = await fetch(directUrl);
      if (!res.ok) return [];
      const json = await res.json();
      const list = json?.result?.data || json?.osv?.list || [];
      return (Array.isArray(list) ? list : []).map((p) => {
        const bestUrl = p.fileurlProc || p.fileurlLTh || p.fileurlTh || p.th_name || '';
        return {
          id: String(p.id || ''),
          lat: Number(p.lat),
          lng: Number(p.lng),
          heading: Number(p.heading) || 0,
          shotDate: p.shot_date || p.date_added || '',
          sequenceId: String(p.sequence_id || ''),
          url: bestUrl,
          proxiedUrl: bestUrl
        };
      }).filter((p) => Number.isFinite(p.lat) && Number.isFinite(p.lng) && p.url.startsWith('http'));
    } catch {
      return [];
    }
  }

  function pickClosestPhoto(photos, targetLat, targetLng) {
    if (!photos.length) return null;
    let best = photos[0];
    let bestD = Infinity;
    for (const p of photos) {
      const d = window.GeoUtils.haversineKm(targetLat, targetLng, p.lat, p.lng);
      if (d < bestD) {
        bestD = d;
        best = p;
      }
    }
    return bestD <= 0.085 ? best : null;
  }

  async function scanRouteCoverage(table, onProgress) {
    if (!table || !table.coords || table.coords.length < 2) {
      return { segments: [], totalHits: 0, sampleCount: 0 };
    }

    const totalKm = table.totalKm;
    // Keep scanning fast & polite: ~10 to 26 evenly spaced probe points max
    const sampleCount = Math.max(6, Math.min(26, Math.ceil(totalKm / Math.max(0.25, totalKm / 20))));
    const stepKm = totalKm / sampleCount;

    const hits = [];
    let completed = 0;

    // Polite concurrency limit of 3 parallel requests
    const queue = [];
    for (let i = 0; i <= sampleCount; i++) {
      const km = Math.min(totalKm, i * stepKm);
      queue.push({ i, km, pt: window.GeoUtils.sampleRouteAtKm(table, km) });
    }

    async function worker() {
      while (queue.length > 0) {
        const item = queue.shift();
        const photos = await fetchKartaViewAt(item.pt.lat, item.pt.lng, 70, 8);
        const best = pickClosestPhoto(photos, item.pt.lat, item.pt.lng);
        if (best) {
          hits.push({
            km: item.km,
            photo: {
              ...best,
              routeKm: item.km
            }
          });
        }
        completed++;
        if (typeof onProgress === 'function') {
          onProgress(Math.round((completed / (sampleCount + 1)) * 100));
        }
      }
    }

    await Promise.all([worker(), worker(), worker()]);

    hits.sort((a, b) => a.km - b.km);

    // Group adjacent hits into contiguous amber/orange segments
    const mergeGapKm = Math.max(stepKm * 1.45, 0.35);
    const segments = [];
    for (const h of hits) {
      const last = segments[segments.length - 1];
      if (last && h.km - last.endKm <= mergeGapKm) {
        last.endKm = Math.min(totalKm, Number((h.km + stepKm * 0.45).toFixed(2)));
        // Avoid duplicate photo IDs
        if (!last.photos.some((ep) => ep.id && ep.id === h.photo.id)) {
          last.photos.push(h.photo);
        }
      } else {
        segments.push({
          id: `sv_${Date.now()}_${segments.length}`,
          startKm: Math.max(0, Number((h.km - stepKm * 0.35).toFixed(2))),
          endKm: Math.min(totalKm, Number((h.km + stepKm * 0.45).toFixed(2))),
          available: 'streetview',
          mode: 'streetview', // default ON where available; user can switch to 'map' or 'orbit'
          photos: [h.photo],
          clipUrl: null,
          clipType: null,
          clipName: ''
        });
      }
    }

    return {
      segments,
      totalHits: hits.length,
      sampleCount: sampleCount + 1
    };
  }

  window.StreetCheck = {
    scanRouteCoverage,
    fetchKartaViewAt
  };
})();
