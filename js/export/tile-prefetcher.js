(function () {
  /**
   * Polite, OpenFreeMap-compliant route tile prefetcher!
   * Limits: max 4 parallel requests, max 2400 tiles, max 42 MB (well below OpenFreeMap's 3000 / 50MB caps).
   * Pre-warms browser HTTP cache along the route BEFORE encoding so frames never stall waiting on network!
   */
  function lngLatToTile(lng, lat, z) {
    const n = Math.pow(2, z);
    const x = Math.floor(((lng + 180) / 360) * n);
    const latRad = (lat * Math.PI) / 180;
    const y = Math.floor(((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * n);
    return { x, y };
  }

  async function prefetchForRoute(map, table, targetZoom, themeId, onProgress) {
    const limits = window.MS_PROVIDERS.prefetch;
    const cfg = window.MS_PROVIDERS.mapStyles[themeId];
    if (!table || !table.coords || !table.coords.length || !cfg) return { skipped: true };

    // Only directly prefetch raster satellite tiles (vector tiles are cached automatically by MapLibre
    // during a quick silent warmup flyover pass below!)
    const zMin = Math.max(10, Math.floor(targetZoom) - 1);
    const zMax = Math.min(17, Math.ceil(targetZoom));

    if (cfg.type === 'raster' && Array.isArray(cfg.tiles) && cfg.tiles.length > 0) {
      const seen = new Set();
      const urls = [];
      const tpl = cfg.tiles[0];
      const stepKm = Math.max(0.15, table.totalKm / 80);

      for (let z = zMin; z <= zMax; z++) {
        for (let d = 0; d <= table.totalKm; d += stepKm) {
          const p = window.GeoUtils.sampleRouteAtKm(table, d);
          const t = lngLatToTile(p.lng, p.lat, z);
          for (let dx = -1; dx <= 1; dx++) {
            for (let dy = -1; dy <= 1; dy++) {
              const key = `${z}/${t.x + dx}/${t.y + dy}`;
              if (!seen.has(key)) {
                seen.add(key);
                urls.push(tpl.replace('{z}', z).replace('{x}', t.x + dx).replace('{y}', t.y + dy));
              }
            }
          }
          if (urls.length >= limits.maxTiles) break;
        }
        if (urls.length >= limits.maxTiles) break;
      }

      let done = 0;
      let bytes = 0;
      const queue = urls.slice(0, limits.maxTiles);

      async function worker() {
        while (queue.length > 0 && bytes < limits.maxBytes) {
          const url = queue.shift();
          try {
            const r = await fetch(url, { mode: 'cors', cache: 'force-cache' });
            if (r.ok) {
              const blob = await r.blob();
              bytes += blob.size;
            }
          } catch {}
          done++;
          if (typeof onProgress === 'function') {
            onProgress(Math.min(100, Math.round((done / urls.length) * 100)));
          }
        }
      }

      const workers = [];
      for (let w = 0; w < limits.maxParallel; w++) workers.push(worker());
      await Promise.all(workers);
      return { prefetched: done, bytes };
    }

    // For OpenFreeMap Vector tiles: fast silent jump-along warmup keeps maxTileCacheSize warm!
    if (map) {
      const hops = Math.min(18, Math.max(6, Math.ceil(table.totalKm / 1.5)));
      for (let i = 0; i <= hops; i++) {
        const p = window.GeoUtils.sampleRouteAtKm(table, (table.totalKm * i) / hops);
        map.jumpTo({ center: [p.lng, p.lat], zoom: targetZoom });
        await new Promise((resolve) => {
          const done = () => resolve();
          const timer = setTimeout(done, 160);
          if (map.areTilesLoaded()) {
            clearTimeout(timer);
            resolve();
            return;
          }
          map.once('idle', () => {
            clearTimeout(timer);
            resolve();
          });
        });
        if (typeof onProgress === 'function') {
          onProgress(Math.round(((i + 1) / (hops + 1)) * 100));
        }
      }
    }
    return { prefetched: 'vector_warmed' };
  }

  window.TilePrefetcher = {
    prefetchForRoute
  };
})();
