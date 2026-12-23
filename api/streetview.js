// Vercel Serverless Proxy for KartaView Open Street-Level Imagery (CC BY-SA 4.0)
// Zero API key needed. Proxies server-side to reduce CORS issues.

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') return res.status(200).end();

  try {
    let lat, lng, radius = 60, ipp = 12, imageUrl = null;

    if (req.method === 'GET') {
      if (req.query.img) {
        imageUrl = String(req.query.img);
      } else {
        lat = Number(req.query.lat);
        lng = Number(req.query.lng);
        radius = Math.min(250, Math.max(20, Number(req.query.radius) || 60));
        ipp = Math.min(25, Math.max(1, Number(req.query.ipp) || 12));
      }
    } else if (req.method === 'POST') {
      const body = req.body || {};
      lat = Number(body.lat);
      lng = Number(body.lng);
      radius = Math.min(250, Math.max(20, Number(body.radius) || 60));
      ipp = Math.min(25, Math.max(1, Number(body.ipp) || 12));
    }

    // Optional CORS-clean image relay strictly for KartaView / OpenStreetCam hosts
    if (imageUrl) {
      let parsed;
      try {
        parsed = new URL(imageUrl);
      } catch {
        return res.status(400).json({ error: 'Invalid image URL' });
      }
      const allowedHost = /(^|\.)(openstreetcam\.org|kartaview\.org|cloudfront\.net)$/i.test(parsed.hostname);
      if (!allowedHost || parsed.protocol !== 'https:') {
        return res.status(403).json({ error: 'Disallowed image host' });
      }
      const imgRes = await fetch(parsed.toString());
      if (!imgRes.ok) return res.status(imgRes.status).end();
      const ct = imgRes.headers.get('content-type') || 'image/jpeg';
      const arr = Buffer.from(await imgRes.arrayBuffer());
      res.setHeader('Content-Type', ct);
      res.setHeader('Cache-Control', 'public, max-age=86400');
      return res.status(200).send(arr);
    }

    if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
      return res.status(400).json({ error: 'Valid lat and lng required.' });
    }

    const url = `https://api.openstreetcam.org/2.0/photo/?lat=${lat}&lng=${lng}&radius=${radius}&ipp=${ipp}`;
    const kvRes = await fetch(url, {
      headers: { 'User-Agent': 'MapStudioCarV2/1.0' }
    });

    if (!kvRes.ok) {
      return res.status(200).json({ provider: 'kartaview', photos: [], note: 'KartaView unavailable' });
    }

    const json = await kvRes.json();
    const list = json?.result?.data || json?.osv?.list || [];

    const photos = (Array.isArray(list) ? list : []).map((p) => {
      const bestUrl = p.fileurlProc || p.fileurlLTh || p.fileurlTh || p.th_name || '';
      const fullUrl = bestUrl && bestUrl.startsWith('http') ? bestUrl : '';
      return {
        id: String(p.id || ''),
        lat: Number(p.lat),
        lng: Number(p.lng),
        heading: Number(p.heading) || 0,
        shotDate: p.shot_date || p.date_added || '',
        sequenceId: String(p.sequence_id || ''),
        url: fullUrl
      };
    }).filter((p) => Number.isFinite(p.lat) && Number.isFinite(p.lng) && p.url);

    return res.status(200).json({
      provider: 'kartaview',
      attribution: '© Grab and KartaView Contributors (CC BY-SA 4.0)',
      photos
    });
  } catch (err) {
    return res.status(200).json({
      provider: 'kartaview',
      photos: [],
      error: err.message
    });
  }
}
