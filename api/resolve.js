// Clean Location Resolver (Zero API key, NO HTML scraping!)
// Supports: Direct lat,lng | Plus Codes | Photon/Nominatim OSM geocoding | URL query coord parsing

const OLC_ALPHABET = '23456789CFGHJMPQRVWX';
const PAIR_RESOLUTIONS = [20.0, 1.0, 0.05, 0.0025, 0.000125];

function encodePlusCode(lat, lng, len = 8) {
  let adjLat = Math.min(90, Math.max(-90, lat)) + 90;
  let adjLng = Math.min(180, Math.max(-180, lng)) + 180;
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
    const prefix = encodePlusCode(refLat, refLng, 8).slice(0, 8 - plusIdx);
    code = prefix + code;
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

function extractCoordsFromString(str) {
  if (!str) return null;
  const decoded = decodeURIComponent(str);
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

async function geocodeText(text, biasLat = 25.75, biasLng = 82.68) {
  const cleaned = String(text || '').trim();
  if (!cleaned) return null;

  try {
    const pUrl = `https://photon.komoot.io/api/?q=${encodeURIComponent(cleaned)}&lat=${biasLat}&lon=${biasLng}&limit=5`;
    const pRes = await fetch(pUrl);
    if (pRes.ok) {
      const pData = await pRes.json();
      const features = pData.features || [];
      if (features.length > 0) {
        const [lng, lat] = features[0].geometry.coordinates;
        return { lat, lng, label: features[0].properties?.name || cleaned, source: 'photon' };
      }
    }
  } catch {}

  try {
    const nUrl = `https://nominatim.openstreetmap.org/search?format=json&limit=3&q=${encodeURIComponent(cleaned)}`;
    const nRes = await fetch(nUrl, { headers: { 'User-Agent': 'MapStudioCarV2/1.0' } });
    if (nRes.ok) {
      const nData = await nRes.json();
      if (Array.isArray(nData) && nData.length > 0) {
        return {
          lat: parseFloat(nData[0].lat),
          lng: parseFloat(nData[0].lon),
          label: nData[0].display_name?.split(',')[0] || cleaned,
          source: 'nominatim'
        };
      }
    }
  } catch {}

  return null;
}

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  try {
    const { query, biasLat = 25.75, biasLng = 82.68 } = req.body || {};
    const input = String(query || '').trim();
    if (!input) return res.status(400).json({ error: 'Empty query' });

    // 1. Direct coordinates or full map URL query string
    const direct = extractCoordsFromString(input);
    if (direct) return res.status(200).json({ ...direct, source: 'coordinates' });

    // 2. Short link redirect header check only (NO HTML body scraping)
    if (/^https?:\/\//i.test(input)) {
      try {
        const r = await fetch(input, { method: 'HEAD', redirect: 'follow' });
        const fromRedirect = extractCoordsFromString(r.url || '');
        if (fromRedirect) return res.status(200).json({ ...fromRedirect, source: 'url_redirect' });
      } catch {}
      return res.status(404).json({
        error: 'इस शॉर्ट लिंक से सीधे कोऑर्डिनेट नहीं मिले — कृपया मैप पर पिन ड्रॉप करें या full lat,lng पेस्ट करें।'
      });
    }

    // 3. Open Location Code (Plus Code)
    const plusMatch = input.match(/\b([23456789CFGHJMPQRVWX]{4,8}\+[23456789CFGHJMPQRVWX]{2,4})\b/i);
    if (plusMatch) {
      const code = plusMatch[1].toUpperCase();
      if (code.indexOf('+') >= 8) {
        const dec = decodePlusCode(code);
        if (dec) return res.status(200).json({ ...dec, source: 'plus_code' });
      }
      const locality = input.replace(plusMatch[0], '').replace(/^[\s,]+/, '').trim();
      const ref = await geocodeText(locality || 'Jaunpur, Uttar Pradesh', biasLat, biasLng);
      if (ref) {
        const dec = decodePlusCode(code, ref.lat, ref.lng);
        if (dec) return res.status(200).json({ ...dec, source: 'plus_code' });
        return res.status(200).json(ref);
      }
    }

    // 4. OSM Geocoding
    const geo = await geocodeText(input, biasLat, biasLng);
    if (geo) return res.status(200).json(geo);

    return res.status(404).json({ error: 'स्थान नहीं मिला — कृपया Pick on Map से पिन लॉक करें।' });
  } catch (err) {
    return res.status(500).json({ error: 'Resolve failed', details: err.message });
  }
}
