(function () {
  /**
   * Crisp high-DPI shaded 3D-look top-down car models:
   * - 'suv'     : White SUV (Fortuner-style touring feel)
   * - 'vintage' : Red Classic Tourer with roof luggage rack
   * - 'sedan'   : Graphite / Black Luxury Sedan
   * - 'baraat'  : Wedding Decorated White Car with marigold flower garlands & red ribbon!
   */
  const rr = (c, x, y, w, h, r) => window.GeoUtils.roundRect(c, x, y, w, h, r);

  function translateWorldZ(c, headingRad, zPx) {
    if (!zPx) return;
    c.translate(-zPx * Math.sin(headingRad), -zPx * Math.cos(headingRad));
  }

  function drawHeadlightsAndBrakes(c, isNight, isBraking, steerAngle, frontY, rearY, halfW) {
    // Ground headlight cones
    const beamLen = isNight ? -105 : -54;
    const spread = isNight ? 32 : 18;
    const alpha = isNight ? 0.85 : 0.34;
    const grad = c.createLinearGradient(0, frontY, 0, beamLen);
    grad.addColorStop(0, `rgba(254, 249, 195, ${alpha})`);
    grad.addColorStop(1, 'rgba(254, 249, 195, 0)');
    c.fillStyle = grad;
    c.beginPath();
    c.moveTo(-halfW + 2, frontY);
    c.lineTo(-spread + steerAngle * 14, beamLen);
    c.lineTo(spread + steerAngle * 14, beamLen);
    c.lineTo(halfW - 2, frontY);
    c.closePath();
    c.fill();

    // Brake glow behind car
    if (isBraking) {
      c.save();
      c.shadowColor = '#ef4444';
      c.shadowBlur = 16;
      c.fillStyle = '#ff2a2a';
      c.fillRect(-halfW + 1.5, rearY - 2.6, 5.4, 3.2);
      c.fillRect(halfW - 6.9, rearY - 2.6, 5.4, 3.2);
      const rGrad = c.createRadialGradient(0, rearY + 5, 1, 0, rearY + 5, 22);
      rGrad.addColorStop(0, 'rgba(239,68,68,0.75)');
      rGrad.addColorStop(1, 'rgba(239,68,68,0)');
      c.fillStyle = rGrad;
      c.beginPath();
      c.arc(0, rearY + 5, 22, 0, Math.PI * 2);
      c.fill();
      c.restore();
    }
  }

  function drawWheels(c, steerAngle, halfW, frontY, rearY, phase) {
    const tread = (phase * 14) % 5;
    const ws = [
      { x: -halfW, y: frontY, front: true },
      { x: halfW, y: frontY, front: true },
      { x: -halfW, y: rearY, front: false },
      { x: halfW, y: rearY, front: false }
    ];
    ws.forEach((w) => {
      c.save();
      c.translate(w.x, w.y);
      if (w.front) c.rotate(steerAngle * 0.65);
      c.fillStyle = '#090d16';
      rr(c, -2.5, -5.2, 5, 10.4, 2);
      c.fill();
      c.fillStyle = '#475569';
      c.fillRect(-1.7, -3.5 + tread, 3.4, 1.4);
      c.restore();
    });
  }

  function drawBaraatGarlands(c) {
    // Vibrant marigold & rose V-garland on front bonnet + red satin ribbon!
    const flowers = [
      { x: -8, y: -19, col: '#f59e0b' }, { x: -5.5, y: -16.5, col: '#fbbf24' },
      { x: -3, y: -14, col: '#ea580c' }, { x: 0, y: -12.5, col: '#ef4444' },
      { x: 3, y: -14, col: '#ea580c' }, { x: 5.5, y: -16.5, col: '#fbbf24' },
      { x: 8, y: -19, col: '#f59e0b' }
    ];
    c.save();
    c.strokeStyle = '#dc2626';
    c.lineWidth = 1.6;
    c.beginPath();
    c.moveTo(-9, -20);
    c.lineTo(0, -12.5);
    c.lineTo(9, -20);
    c.stroke();

    flowers.forEach((f) => {
      c.beginPath();
      c.arc(f.x, f.y, 2.2, 0, Math.PI * 2);
      c.fillStyle = f.col;
      c.fill();
      c.lineWidth = 0.6;
      c.strokeStyle = '#7c2d12';
      c.stroke();
    });

    // Roof red/gold floral cross strip
    c.fillStyle = '#ef4444';
    rr(c, -2, -2, 4, 13, 1.5);
    c.fill();
    c.fillStyle = '#fbbf24';
    c.beginPath();
    c.arc(0, 4.5, 2.4, 0, Math.PI * 2);
    c.fill();
    c.restore();
  }

  function drawVintageRack(c) {
    // Classic wood/brown luggage rack with mini suitcase on roof
    c.save();
    c.strokeStyle = '#78350f';
    c.lineWidth = 1.1;
    rr(c, -6.2, -3.5, 12.4, 12, 1.6);
    c.stroke();
    // Suitcase 1 (tan)
    c.fillStyle = '#d97706';
    rr(c, -5, -1.8, 9.8, 4.6, 1.2);
    c.fill();
    c.strokeStyle = '#92400e';
    c.lineWidth = 0.8;
    c.stroke();
    // Suitcase 2 (teal)
    c.fillStyle = '#0f766e';
    rr(c, -4.4, 3.3, 8.6, 4.2, 1.1);
    c.fill();
    c.strokeStyle = '#134e4a';
    c.stroke();
    c.restore();
  }

  function drawSingleCar(c, opts) {
    const {
      model = 'suv',
      scale = 1.1,
      phase = 0,
      isMoving = false,
      isBraking = false,
      isNight = false,
      steerAngle = 0,
      pitch = 45,
      headingRad = 0
    } = opts;

    const palette = {
      suv: {
        bodyTop: '#ffffff', bodyMid: '#f1f5f9', bodyBot: '#cbd5e1',
        side: '#64748b', stroke: '#334155', roof: '#f8fafc', w: 22, h: 46
      },
      vintage: {
        bodyTop: '#ef4444', bodyMid: '#dc2626', bodyBot: '#991b1b',
        side: '#7f1d1d', stroke: '#450a0a', roof: '#fee2e2', w: 20, h: 42
      },
      sedan: {
        bodyTop: '#334155', bodyMid: '#1e293b', bodyBot: '#0f172a',
        side: '#020617', stroke: '#94a3b8', roof: '#1e293b', w: 20.5, h: 44
      },
      baraat: {
        bodyTop: '#ffffff', bodyMid: '#fefce8', bodyBot: '#e2e8f0',
        side: '#64748b', stroke: '#334155', roof: '#ffffff', w: 22, h: 46
      }
    };

    const pal = palette[model] || palette.suv;
    const hw = pal.w / 2;
    const hh = pal.h / 2;
    const tiltFactor = Math.max(0, Math.min(1, pitch / 60));
    const bodyZ = tiltFactor * 6.5;
    const roofZ = tiltFactor * 4.5;
    const vibX = isMoving ? Math.sin(phase * 14) * 0.16 : 0;

    c.save();
    c.scale(scale, scale);
    c.translate(vibX, 0);

    // Light cones & brake glow
    drawHeadlightsAndBrakes(c, isNight, isBraking, steerAngle, -hh, hh, hw);

    // Soft Ground Contact Shadow
    c.save();
    translateWorldZ(c, headingRad, -tiltFactor * 2.2);
    c.fillStyle = 'rgba(0, 0, 0, 0.45)';
    rr(c, -hw - 2, -hh + 1, pal.w + 4, pal.h + 2, 7.5);
    c.fill();
    c.restore();

    // Wheels planted firmly on road
    drawWheels(c, steerAngle, hw + 0.3, -hh * 0.56, hh * 0.56, phase);

    // Lower 3D Chassis thickness when tilted
    if (bodyZ > 0.35) {
      c.save();
      translateWorldZ(c, headingRad, bodyZ * 0.35);
      c.fillStyle = pal.side;
      rr(c, -hw + steerAngle * 1.4, -hh, pal.w, pal.h, 6.8);
      c.fill();
      c.restore();
    }

    // Main Car Body Shell
    c.save();
    translateWorldZ(c, headingRad, bodyZ);
    c.translate(steerAngle * 3.0, 0);

    // Side Mirrors
    c.fillStyle = pal.bodyMid;
    rr(c, -hw - 2.6, -hh * 0.42, 3.6, 2.7, 1);
    c.fill();
    rr(c, hw - 1.0, -hh * 0.42, 3.6, 2.7, 1);
    c.fill();

    // Gradient Paint Shell
    const bGrad = c.createLinearGradient(-hw, -hh, hw, hh);
    bGrad.addColorStop(0, pal.bodyTop);
    bGrad.addColorStop(0.55, pal.bodyMid);
    bGrad.addColorStop(1, pal.bodyBot);
    c.fillStyle = bGrad;
    rr(c, -hw, -hh, pal.w, pal.h, 6.8);
    c.fill();
    c.lineWidth = 1.15;
    c.strokeStyle = pal.stroke;
    c.stroke();

    // Gloss hood highlight stripe
    c.fillStyle = model === 'sedan' ? 'rgba(255,255,255,0.14)' : 'rgba(255,255,255,0.45)';
    rr(c, -hw + 3.2, -hh + 2.5, 4, hh * 0.6, 2);
    c.fill();

    // Headlight lenses
    c.fillStyle = '#fef08a';
    c.fillRect(-hw + 2, -hh + 0.3, 4.8, 2.4);
    c.fillRect(hw - 6.8, -hh + 0.3, 4.8, 2.4);

    // Taillight bars
    c.fillStyle = isBraking ? '#ff1e1e' : '#b91c1c';
    c.fillRect(-hw + 1.8, hh - 2.5, 5.2, 2.2);
    c.fillRect(hw - 7.0, hh - 2.5, 5.2, 2.2);

    // Baraat bonnet flower garland
    if (model === 'baraat') {
      drawBaraatGarlands(c);
    }

    // Elevated Cabin / Roof
    c.save();
    translateWorldZ(c, headingRad, roofZ);

    // Front windshield
    c.fillStyle = '#0f172a';
    c.beginPath();
    c.moveTo(-hw + 2.4, -hh * 0.56);
    c.lineTo(hw - 2.4, -hh * 0.56);
    c.lineTo(hw - 3.6, -hh * 0.16);
    c.lineTo(-hw + 3.6, -hh * 0.16);
    c.closePath();
    c.fill();

    // Rear glass
    c.beginPath();
    c.moveTo(-hw + 3.5, hh * 0.48);
    c.lineTo(hw - 3.5, hh * 0.48);
    c.lineTo(hw - 2.4, hh * 0.78);
    c.lineTo(-hw + 2.4, hh * 0.78);
    c.closePath();
    c.fill();

    // Side windows
    c.fillStyle = '#1e293b';
    c.fillRect(-hw + 1.8, -hh * 0.42, 1.8, hh * 0.96);
    c.fillRect(hw - 3.6, -hh * 0.42, 1.8, hh * 0.96);

    // Roof top panel
    c.fillStyle = pal.roof;
    rr(c, -hw + 3.2, -hh * 0.18, pal.w - 6.4, hh * 0.68, 2.8);
    c.fill();
    c.strokeStyle = 'rgba(15,23,42,0.28)';
    c.lineWidth = 0.8;
    c.stroke();

    if (model === 'vintage') {
      drawVintageRack(c);
    } else if (model === 'baraat') {
      // Gold floral ribbon drawn above already; small sunroof ring
      c.fillStyle = '#0f172a';
      rr(c, -4.6, -2.6, 9.2, 4.2, 1.3);
      c.fill();
    } else {
      // Sunroof glass + metallic rails
      c.fillStyle = '#0f172a';
      rr(c, -5, -2.2, 10, 5.2, 1.6);
      c.fill();
    }

    c.restore();
    c.restore();
    c.restore();
  }

  function drawDirectPlaneOrSimpleCar(c, opts) {
    // If routeType === 'arc', render sleek crisp top-down car/arrow or jet
    if (opts.routeType !== 'arc') {
      drawSingleCar(c, opts);
      return;
    }
    const { scale = 1.1, steerAngle = 0 } = opts;
    c.save();
    c.scale(scale, scale);
    c.rotate(steerAngle * 0.35);

    // Shadow offset
    c.save();
    c.translate(16, 18);
    c.fillStyle = 'rgba(0,0,0,0.32)';
    c.beginPath();
    c.moveTo(0, -22);
    c.lineTo(26, 7);
    c.lineTo(26, 11);
    c.lineTo(0, 3);
    c.lineTo(-26, 11);
    c.lineTo(-26, 7);
    c.closePath();
    c.fill();
    c.restore();

    // Wings
    c.fillStyle = '#e2e8f0';
    c.beginPath();
    c.moveTo(0, -10);
    c.lineTo(27, 7);
    c.lineTo(27, 11);
    c.lineTo(0, 3);
    c.lineTo(-27, 11);
    c.lineTo(-27, 7);
    c.closePath();
    c.fill();
    c.strokeStyle = '#64748b';
    c.lineWidth = 1;
    c.stroke();

    // Fuselage
    c.fillStyle = '#ffffff';
    rr(c, -4.2, -24, 8.4, 46, 4.2);
    c.fill();
    c.stroke();

    // Cockpit
    c.fillStyle = '#0284c7';
    rr(c, -2.5, -20, 5, 4.5, 1.8);
    c.fill();
    c.restore();
  }

  window.CarModels = {
    drawCar: drawDirectPlaneOrSimpleCar,
    drawSingleCar
  };
})();
