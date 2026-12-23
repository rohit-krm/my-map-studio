(function () {
  /**
   * MapStudio Car v3 — Central Provider & Attribution Config
   * ZERO API keys required out of the box!
   */
  const PROVIDERS = {
    mapStyles: {
      satellite_test: {
        id: 'satellite_test',
        label: 'Satellite (Test)',
        type: 'raster',
        tiles: [
          'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'
        ],
        tileSize: 256,
        // Cap native zoom at 17 so MapLibre smoothly over-zooms instead of showing Esri "Map data not yet available"!
        maxzoom: 17,
        isDark: false,
        attribution: 'Imagery © Esri, Maxar, Earthstar Geographics | Labels © OpenStreetMap',
        commercialNote: 'YouTube/टेस्ट के लिए; पेड क्लाइंट सेल से पहले लाइसेंस जांचें'
      },
      bright: {
        id: 'bright',
        label: 'Vector Bright',
        type: 'vector',
        url: 'https://tiles.openfreemap.org/styles/bright',
        fallbackUrl: 'https://tiles.openfreemap.org/styles/liberty',
        isDark: false,
        attribution: 'OpenFreeMap © OpenMapTiles Data from OpenStreetMap',
        commercialNote: 'OK (Attribution आवश्यक)'
      },
      liberty: {
        id: 'liberty',
        label: 'Vector 3D Buildings',
        type: 'vector',
        url: 'https://tiles.openfreemap.org/styles/liberty',
        fallbackUrl: 'https://tiles.openfreemap.org/styles/bright',
        isDark: false,
        attribution: 'OpenFreeMap © OpenMapTiles Data from OpenStreetMap',
        commercialNote: 'OK (Attribution आवश्यक)'
      },
      positron: {
        id: 'positron',
        label: 'Clean Minimal',
        type: 'vector',
        url: 'https://tiles.openfreemap.org/styles/positron',
        fallbackUrl: 'https://tiles.openfreemap.org/styles/bright',
        isDark: false,
        attribution: 'OpenFreeMap © OpenMapTiles Data from OpenStreetMap',
        commercialNote: 'OK (Attribution आवश्यक)'
      },
      dark: {
        id: 'dark',
        label: 'Night Vector',
        type: 'vector',
        url: 'https://tiles.openfreemap.org/styles/fiord',
        fallbackUrl: 'https://tiles.openfreemap.org/styles/positron',
        forceDarkTint: true,
        isDark: true,
        attribution: 'OpenFreeMap © OpenMapTiles Data from OpenStreetMap',
        commercialNote: 'OK (Attribution आवश्यक)'
      }
    },

    routing: {
      proxyEndpoint: '/api/route',
      directOsrmBase: 'https://router.project-osrm.org/route/v1',
      osrmAttribution: 'Route © OSRM / OpenStreetMap',
      orsAttribution: '© openrouteservice by HeiGIT | Data from OpenStreetMap'
    },

    geocoding: {
      resolveProxy: '/api/resolve',
      photonBase: 'https://photon.komoot.io/api/',
      nominatimBase: 'https://nominatim.openstreetmap.org/search'
    },

    streetView: {
      provider: 'kartaview',
      proxyEndpoint: '/api/streetview',
      directBase: 'https://api.openstreetcam.org/2.0/photo/',
      attribution: '© Grab and KartaView Contributors (CC BY-SA 4.0)'
    },

    prefetch: {
      maxParallel: 4,
      maxTiles: 1800,
      maxBytes: 38 * 1024 * 1024
    },

    defaultCenter: {
      lat: 25.74944,
      lng: 82.68494
    }
  };

  window.MS_PROVIDERS = PROVIDERS;
})();
