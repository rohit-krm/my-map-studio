(function () {
  /**
   * Handles:
   * 1) Preloading & CORS-safe rendering of KartaView Street View photos along amber segments
   * 2) Rendering user-uploaded Stop/Segment real Photos & Short Video Clips ("My Clip")
   * 3) Smooth Ken Burns motion + rounded Cinema Card / Fullscreen crossfade
   * 4) Exact frame-accurate <video> seeking during deterministic MP4 export
   */
  const imgCache = new Map();
  const videoCache = new Map();

  function getOrLoadImage(url) {
    if (!url) return null;
    if (imgCache.has(url)) return imgCache.get(url);

    const rec = { img: new Image(), status: 'loading' };
    rec.img.crossOrigin = 'anonymous';
    rec.img.onload = () => {
      rec.status = 'ready';
    };
    rec.img.onerror = () => {
      rec.status = 'error';
    };
    rec.img.src = url;
    imgCache.set(url, rec);
    return rec;
  }

  function preloadSegmentPhotos(segments) {
    const promises = [];
    (segments || []).forEach((seg) => {
      if (seg.clipUrl && seg.clipType === 'image') {
        getOrLoadImage(seg.clipUrl);
      }
      if (seg.clipUrl && seg.clipType === 'video') {
        getOrLoadVideo(seg.clipUrl);
      }
      if (Array.isArray(seg.photos)) {
        seg.photos.forEach((p) => {
          const target = p.proxiedUrl || p.url;
          if (!target) return;
          const rec = getOrLoadImage(target);
          if (rec && rec.status === 'loading') {
            promises.push(new Promise((resolve) => {
              const t = setTimeout(resolve, 2500);
              const check = () => {
                clearTimeout(t);
                resolve();
              };
              rec.img.addEventListener('load', check, { once: true });
              rec.img.addEventListener('error', check, { once: true });
            }));
          }
        });
      }
    });
    return Promise.all(promises);
  }

  function preloadStopMedia(stops) {
    (stops || []).forEach((s) => {
      if (!s.mediaUrl) return;
      if (s.mediaType === 'image') getOrLoadImage(s.mediaUrl);
      if (s.mediaType === 'video') getOrLoadVideo(s.mediaUrl);
    });
  }

  function getOrLoadVideo(url) {
    if (!url) return null;
    if (videoCache.has(url)) return videoCache.get(url);
    const vid = document.createElement('video');
    vid.src = url;
    vid.muted = true;
    vid.playsInline = true;
    vid.loop = true;
    vid.preload = 'auto';
    const rec = { video: vid, status: 'loading' };
    vid.addEventListener('loadeddata', () => { rec.status = 'ready'; });
    vid.addEventListener('error', () => { rec.status = 'error'; });
    videoCache.set(url, rec);
    return rec;
  }

  async function seekVideoExact(videoEl, timeSec) {
    if (!videoEl || videoEl.readyState < 1 || !Number.isFinite(videoEl.duration) || videoEl.duration <= 0) {
      return;
    }
    const clamped = Math.max(0, timeSec % videoEl.duration);
    if (Math.abs(videoEl.currentTime - clamped) < 0.025) return;
    await new Promise((resolve) => {
      const done = () => resolve();
      const timer = setTimeout(done, 160);
      videoEl.addEventListener('seeked', () => {
        clearTimeout(timer);
        resolve();
      }, { once: true });
      try {
        videoEl.currentTime = clamped;
      } catch {
        clearTimeout(timer);
        resolve();
      }
    });
  }

  function drawCoverMedia(ctx, el, natW, natH, x, y, w, h, zoom = 1, panX = 0) {
    if (!natW || !natH) return;
    const scale = Math.max(w / natW, h / natH) * zoom;
    const dw = natW * scale;
    const dh = natH * scale;
    const dx = x + (w - dw) / 2 + panX;
    const dy = y + (h - dh) / 2;
    ctx.drawImage(el, dx, dy, dw, dh);
  }

  /**
   * Renders active Street View photo run OR My Clip cinema card safely on overlay canvas.
   * Respects top headline safe zone & bottom attribution bar!
   */
  function drawMediaOverlay(ctx, w, h, payload) {
    if (!payload) return { drewStreetView: false, activeBox: null };

    const {
      kind,           // 'streetview' | 'clip_image' | 'clip_video' | 'stop_image' | 'stop_video'
      title,
      subtitle,
      mediaRec,
      localFrac,      // 0..1 progress inside segment/stop hold
      alpha,          // 0..1 crossfade opacity
      isHeadlineOn,
      isPortrait
    } = payload;

    if (alpha <= 0.01 || !mediaRec || mediaRec.status !== 'ready') {
      return { drewStreetView: false, activeBox: null };
    }

    const isVid = kind.endsWith('video');
    const el = isVid ? mediaRec.video : mediaRec.img;
    const natW = isVid ? el.videoWidth : (el.naturalWidth || el.width);
    const natH = isVid ? el.videoHeight : (el.naturalHeight || el.height);
    if (!natW || !natH) return { drewStreetView: false, activeBox: null };

    // Calculate cinematic picture-in-frame size so viewer stays oriented with map + badge + credit
    const topSafe = isHeadlineOn ? h * 0.165 : h * 0.095;
    const bottomSafe = h * 0.13;
    const availH = h - topSafe - bottomSafe;
    const padX = Math.max(16, w * 0.045);
    const cardW = isPortrait ? w - padX * 2 : Math.min(w * 0.68, 760);
    const cardH = Math.min(availH * 0.86, isPortrait ? cardW * 0.72 : availH * 0.82);
    const cardX = (w - cardW) / 2;
    const cardY = topSafe + (availH - cardH) * 0.45;
    const radius = Math.max(14, w * 0.03);

    // Subtle smooth Ken Burns push for photos
    const zoom = isVid ? 1.0 : 1.02 + localFrac * 0.1;
    const panX = isVid ? 0 : (localFrac - 0.5) * -14;

    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, alpha));

    // Soft vignette behind card so ground view pops
    ctx.fillStyle = 'rgba(2, 6, 23, 0.42)';
    ctx.fillRect(0, 0, w, h);

    // Drop shadow around cinema card
    ctx.shadowColor = 'rgba(0, 0, 0, 0.68)';
    ctx.shadowBlur = 24;
    ctx.shadowOffsetY = 8;

    window.GeoUtils.roundRect(ctx, cardX, cardY, cardW, cardH, radius);
    ctx.fillStyle = '#0b1220';
    ctx.fill();
    ctx.shadowBlur = 0;

    // Clipped photo/video draw (protected against tainted CORS)
    try {
      ctx.save();
      window.GeoUtils.roundRect(ctx, cardX, cardY, cardW, cardH, radius);
      ctx.clip();
      drawCoverMedia(ctx, el, natW, natH, cardX, cardY, cardW, cardH, zoom, panX);

      // Bottom inner gradient inside card for crisp caption
      const capGrad = ctx.createLinearGradient(0, cardY + cardH - 72, 0, cardY + cardH);
      capGrad.addColorStop(0, 'rgba(0,0,0,0)');
      capGrad.addColorStop(1, 'rgba(2,6,23,0.86)');
      ctx.fillStyle = capGrad;
      ctx.fillRect(cardX, cardY + cardH - 72, cardW, 72);
      ctx.restore();
    } catch {
      ctx.restore();
      return { drewStreetView: false, activeBox: null };
    }

    // Crisp card border
    const borderCol = kind === 'streetview' ? '#f97316' : '#22c55e';
    window.GeoUtils.roundRect(ctx, cardX, cardY, cardW, cardH, radius);
    ctx.lineWidth = Math.max(2, w * 0.0045);
    ctx.strokeStyle = borderCol;
    ctx.stroke();

    // Small tag pill at top-left of card
    const tagTxt = kind === 'streetview' ? 'STREET VIEW • KartaView' : 'REAL VIEW • CLIP';
    const tagFont = Math.max(9.5, Math.min(13, w * 0.025));
    ctx.font = `800 ${tagFont}px "Inter", sans-serif`;
    const tagW = ctx.measureText(tagTxt).width + 16;
    const tagH = tagFont + 10;
    const tagX = cardX + 12;
    const tagY = cardY + 12;
    window.GeoUtils.roundRect(ctx, tagX, tagY, tagW, tagH, 999);
    ctx.fillStyle = kind === 'streetview' ? 'rgba(234, 88, 12, 0.92)' : 'rgba(5, 150, 105, 0.92)';
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(tagTxt, tagX + 8, tagY + tagH / 2 + 0.5);

    // Title & subtitle inside bottom of card
    if (title) {
      const titleFont = Math.max(13, Math.min(20, w * 0.036));
      ctx.font = `800 ${titleFont}px "Noto Sans Devanagari", "Inter", sans-serif`;
      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'bottom';
      ctx.fillText(title, cardX + 14, cardY + cardH - (subtitle ? 26 : 12), cardW - 28);
    }
    if (subtitle) {
      const subFont = Math.max(10, Math.min(14, w * 0.026));
      ctx.font = `600 ${subFont}px "Noto Sans Devanagari", "Inter", sans-serif`;
      ctx.fillStyle = '#cbd5e1';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'bottom';
      ctx.fillText(subtitle, cardX + 14, cardY + cardH - 10, cardW - 28);
    }

    ctx.restore();
    return {
      drewStreetView: kind === 'streetview',
      activeBox: { x: cardX, y: cardY, w: cardW, h: cardH }
    };
  }

  function clearCache() {
    imgCache.clear();
    videoCache.forEach((rec) => {
      try {
        rec.video.pause();
        rec.video.src = '';
      } catch {}
    });
    videoCache.clear();
  }

  window.MediaPlayer = {
    getOrLoadImage,
    getOrLoadVideo,
    preloadSegmentPhotos,
    preloadStopMedia,
    seekVideoExact,
    drawMediaOverlay,
    clearCache
  };
})();
