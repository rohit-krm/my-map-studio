// Vercel Serverless Proxy for Routing
// Zero-Key Default: uses public OSRM.
// Future Upgrade: set ORS_API_KEY in Vercel Environment Variables to auto-switch to api.heigit.org (OpenRouteService)!

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  try {
    const { coordinates = [], alternatives = true, profile = 'driving' } = req.body || {};
    if (!Array.isArray(coordinates) || coordinates.length < 2) {
      return res.status(400).json({ error: 'At least 2 [lng, lat] coordinates required.' });
    }

    const validCoords = coordinates
      .map((c) => [Number(c[0]), Number(c[1])])
      .filter((c) => Number.isFinite(c[0]) && Number.isFinite(c[1]));

    if (validCoords.length < 2) {
      return res.status(400).json({ error: 'Invalid coordinates.' });
    }

    const orsKey = process.env.ORS_API_KEY;
    if (orsKey && validCoords.length <= 50) {
      const orsProfile = profile === 'bike' ? 'cycling-regular' : 'driving-car';
      const orsUrl = `https://api.heigit.org/openrouteservice/v2/directions/${orsProfile}/geojson`;
      const orsBody = {
        coordinates: validCoords,
        instructions: false
      };
      if (alternatives && validCoords.length === 2) {
        orsBody.alternative_routes = { target_count: 3, share_factor: 0.6 };
      }

      try {
        const orsRes = await fetch(orsUrl, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': orsKey
          },
          body: JSON.stringify(orsBody)
        });
        if (orsRes.ok) {
          const data = await orsRes.json();
          const routes = (data.features || []).map((f, idx) => ({
            coords: f.geometry?.coordinates || [],
            distanceKm: (f.properties?.summary?.distance || 0) / 1000,
            durationSec: f.properties?.summary?.duration || 0,
            label: `Route ${idx + 1}`
          })).filter((r) => r.coords.length >= 2);

          if (routes.length > 0) {
            return res.status(200).json({
              provider: 'heigit_ors',
              attribution: '© openrouteservice by HeiGIT | Data from OpenStreetMap',
              routes
            });
          }
        }
      } catch {
        // Gracefully fall back to OSRM below
      }
    }

    // Default zero-key OSRM routing
    const osrmProfile = profile === 'bike' ? 'bike' : 'driving';
    const coordStr = validCoords.map((c) => `${c[0]},${c[1]}`).join(';');
    const altParam = alternatives && validCoords.length === 2 ? '&alternatives=true' : '';
    const osrmUrl = `https://router.project-osrm.org/route/v1/${osrmProfile}/${coordStr}?overview=full&geometries=geojson${altParam}`;

    const osrmRes = await fetch(osrmUrl, {
      headers: { 'User-Agent': 'MapStudioCarV2/1.0' }
    });
    const osrmData = await osrmRes.json();

    if (!osrmRes.ok || !Array.isArray(osrmData.routes) || osrmData.routes.length === 0) {
      return res.status(404).json({ error: 'No road route found between selected pins.' });
    }

    const routes = osrmData.routes.map((r, idx) => ({
      coords: r.geometry?.coordinates || [],
      distanceKm: (r.distance || 0) / 1000,
      durationSec: r.duration || 0,
      label: `Route ${idx + 1}`
    })).filter((r) => r.coords.length >= 2);

    return res.status(200).json({
      provider: 'osrm',
      attribution: 'Route © OSRM / OpenStreetMap',
      routes
    });
  } catch (err) {
    return res.status(500).json({ error: 'Routing proxy failed', details: err.message });
  }
}
