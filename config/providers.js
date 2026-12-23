(function () {
  /**
   * MapStudio Car v2 — Central Provider & Attribution Config
   * ZERO API keys are required out of the box!
   * Change URLs/providers here later without touching engine files.
   */
  const PROVIDERS = {
    // OpenFreeMap vector styles (commercial use allowed with attribution, no API key)
    mapStyles: {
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
        // Uses Fiord / Dark from OpenFreeMap, with programmatic darkening fallback on bright/positron
        url: 'https://tiles.openfreemap.org/styles/fiord',
        fallbackUrl: 'https://tiles.openfreemap.org/styles/positron',
        forceDarkTint: true,
        isDark: true,
        attribution: 'OpenFreeMap © OpenMapTiles Data from OpenStreetMap',
        commercialNote: 'OK (Attribution आवश्यक)'
      },
      satellite_test: {
        id: 'satellite_test',
        label: 'Satellite (Test)',
        type: 'raster',
        tiles: [
          'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'
        ],
        tileSize: 256,
        maxzoom: 19,
        isDark: false,
        attribution: 'Imagery © Esri, Maxar, Earthstar Geographics | Labels © OpenStreetMap',
        commercialNote: 'सिर्फ़ टेस्टिंग के लिए — पेड सेल से पहले लाइसेंस जांचें'
      }
    },

    // Optional licensed satellite overlay slot for future upgrade
    // Paste your commercial tile URL + attribution here when ready:
    licensedSatellite: {
      enabled: false,
      label: 'Licensed Satellite',
      tiles: [],
      attribution: ''
    },

    // Routing configuration
    routing: {
      proxyEndpoint: '/api/route',
      directOsrmBase: 'https://router.project-osrm.org/route/v1',
      osrmAttribution: 'Route © OSRM / OpenStreetMap',
      orsAttribution: '© openrouteservice by HeiGIT | Data from OpenStreetMap'
    },

    // Geocoding (no API key needed)
    geocoding: {
      resolveProxy: '/api/resolve',
      photonBase: 'https://photon.komoot.io/api/',
      nominatimBase: 'https://nominatim.openstreetmap.org/search'
    },

    // Street View — Open crowdsourced KartaView (CC BY-SA 4.0, no API key needed)
    streetView: {
      provider: 'kartaview',
      proxyEndpoint: '/api/streetview',
      directBase: 'https://api.openstreetcam.org/2.0/photo/',
      attribution: '© Grab and KartaView Contributors (CC BY-SA 4.0)'
    },

    // Prefetch limits compliant with OpenFreeMap public instance rules
    prefetch: {
      maxParallel: 4,
      maxTiles: 2400, // safely below 3,000 limit
      maxBytes: 42 * 1024 * 1024 // safely below 50 MB limit
    },

    // Default initial map focus (Jaunpur, UP — user can change anywhere worldwide)
    defaultCenter: {
      lat: 25.74944,
      lng: 82.68494
    }
  };

  window.MS_PROVIDERS = PROVIDERS;
})();
