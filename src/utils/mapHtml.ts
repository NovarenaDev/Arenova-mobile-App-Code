export const getMapHtml = (lat: number, lng: number) => {
  const safeLat = isNaN(lat) || lat === 0 ? 17.3850 : lat;
  const safeLng = isNaN(lng) || lng === 0 ? 78.4867 : lng;
  
  return `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
  <link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" />
  <link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.css" />
  <script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
  <script>
    if (typeof L === 'undefined') {
      document.write('<script src="https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.js"><\\/script>');
    }
  </script>
  <style>
    * { box-sizing: border-box; }
    html, body {
      padding: 0;
      margin: 0;
      height: 100%;
      width: 100%;
      overflow: hidden;
      background: #F3F4F6;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
    }
    #map {
      position: absolute;
      top: 0;
      bottom: 0;
      left: 0;
      right: 0;
      width: 100%;
      height: 100%;
      z-index: 1;
      background: #E5E7EB;
    }
    #loading-overlay {
      position: absolute;
      top: 0;
      left: 0;
      right: 0;
      bottom: 0;
      background: #FFFFFF;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      z-index: 9999;
      transition: opacity 0.3s ease;
    }
    .spinner {
      width: 38px;
      height: 38px;
      border: 4px solid #E5E7EB;
      border-top-color: #FF5100;
      border-radius: 50%;
      animation: spin 0.8s linear infinite;
    }
    @keyframes spin {
      to { transform: rotate(360deg); }
    }
    #search-box {
      position: absolute;
      top: 12px;
      left: 12px;
      right: 12px;
      z-index: 1000;
      background: white;
      padding: 6px 8px;
      border-radius: 14px;
      box-shadow: 0 4px 14px rgba(0,0,0,0.12);
      display: flex;
      align-items: center;
      border: 1px solid #E5E7EB;
    }
    #search-input {
      flex: 1;
      border: none;
      padding: 8px 10px;
      font-size: 14px;
      outline: none;
      background: transparent;
      color: #111827;
    }
    #search-button {
      background: #FF5100;
      color: white;
      border: none;
      padding: 8px 14px;
      border-radius: 10px;
      cursor: pointer;
      font-weight: 600;
      font-size: 13px;
    }
    #locate-button {
      position: absolute;
      bottom: 120px;
      right: 12px;
      z-index: 1000;
      background: white;
      width: 42px;
      height: 42px;
      border-radius: 21px;
      box-shadow: 0 4px 12px rgba(0,0,0,0.2);
      display: flex;
      align-items: center;
      justify-content: center;
      border: 1px solid #E5E7EB;
      cursor: pointer;
    }
    .leaflet-top.leaflet-right {
      top: 66px !important;
    }
    .leaflet-control-layers {
      border-radius: 12px !important;
      border: 1px solid #E5E7EB !important;
      box-shadow: 0 4px 12px rgba(0,0,0,0.12) !important;
      font-size: 12px !important;
      font-family: inherit !important;
    }
    .leaflet-bottom.leaflet-right {
      bottom: 170px !important;
    }
  </style>
</head>
<body>
  <div id="loading-overlay">
    <div class="spinner"></div>
    <div style="margin-top: 14px; font-size: 14px; color: #4B5563; font-weight: 500;">Loading Map...</div>
  </div>

  <div id="search-box">
    <input type="text" id="search-input" placeholder="Search stadium, court, area or locality..." />
    <button id="search-button">Search</button>
  </div>

  <button id="locate-button" title="My GPS Location">
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#0F2C59" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
      <polygon points="3 11 22 2 13 21 11 13 3 11"></polygon>
    </svg>
  </button>

  <div id="map"></div>
  
  <script>
    var initLat = ${safeLat};
    var initLng = ${safeLng};
    var mapInstance = null;
    var markerInstance = null;

    function tryInitMap() {
      if (typeof L !== 'undefined') {
        initMap();
      } else {
        setTimeout(tryInitMap, 100);
      }
    }

    function initMap() {
      try {
        var map = L.map('map', { 
          zoomControl: false,
          fadeAnimation: true,
          markerZoomAnimation: true
        }).setView([initLat, initLng], 16);
        mapInstance = map;

        // Google Maps Standard Roadmap
        var googleRoads = L.tileLayer('https://mt{s}.google.com/vt/lyrs=m&x={x}&y={y}&z={z}', {
          maxZoom: 21,
          subdomains: ['0', '1', '2', '3'],
          attribution: '© Google Maps'
        });

        // Google Satellite / Hybrid
        var googleHybrid = L.tileLayer('https://mt{s}.google.com/vt/lyrs=y&x={x}&y={y}&z={z}', {
          maxZoom: 20,
          subdomains: ['0', '1', '2', '3'],
          attribution: '© Google Satellite'
        });

        // OpenStreetMap Layer
        var osm = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
          maxZoom: 19,
          subdomains: ['a', 'b', 'c'],
          attribution: '© OpenStreetMap'
        });

        // Add Google Roads by default
        googleRoads.addTo(map);

        // Failover if Google tiles fail
        var hasSwitched = false;
        googleRoads.on('tileerror', function() {
          if (!hasSwitched && !map.hasLayer(osm) && !map.hasLayer(googleHybrid)) {
            hasSwitched = true;
            console.log('Google tile failed, activating OSM fallback');
            map.removeLayer(googleRoads);
            osm.addTo(map);
          }
        });

        // Layer Switcher
        var baseLayers = {
          "Google Maps": googleRoads,
          "Satellite": googleHybrid,
          "OpenStreetMap": osm
        };
        L.control.layers(baseLayers, null, { position: 'topright' }).addTo(map);

        L.control.zoom({ position: 'bottomright' }).addTo(map);

        // Custom Pin Icon
        var customPinIcon = L.divIcon({
          className: 'custom-map-pin',
          html: '<div style="width:36px;height:36px;position:relative;display:flex;align-items:center;justify-content:center;">' +
                '<div style="width:28px;height:28px;background:#FF5100;border:3px solid #FFFFFF;border-radius:50% 50% 50% 0;transform:rotate(-45deg);box-shadow:0 4px 10px rgba(0,0,0,0.35);"></div>' +
                '<div style="position:absolute;top:10px;left:14px;width:8px;height:8px;background:#FFFFFF;border-radius:50%;"></div>' +
                '</div>',
          iconSize: [36, 36],
          iconAnchor: [18, 36],
          popupAnchor: [0, -36]
        });

        var marker = L.marker([initLat, initLng], { 
          draggable: true,
          icon: customPinIcon
        }).addTo(map);
        markerInstance = marker;

        // Hide loading overlay
        var overlay = document.getElementById('loading-overlay');
        if (overlay) {
          overlay.style.opacity = '0';
          setTimeout(function() { overlay.style.display = 'none'; }, 300);
        }

        // Invalidate map size to prevent gray tiles in webview
        setTimeout(function() { map.invalidateSize(); }, 200);
        setTimeout(function() { map.invalidateSize(); }, 500);
        setTimeout(function() { map.invalidateSize(); }, 1000);

        reverseGeocode(initLat, initLng);

        document.getElementById('search-button').addEventListener('click', performSearch);
        document.getElementById('search-input').addEventListener('keypress', function(e) {
          if (e.key === 'Enter') performSearch();
        });

        document.getElementById('locate-button').addEventListener('click', function() {
          if (navigator.geolocation) {
            navigator.geolocation.getCurrentPosition(function(pos) {
              var userLat = pos.coords.latitude;
              var userLng = pos.coords.longitude;
              map.setView([userLat, userLng], 17);
              marker.setLatLng([userLat, userLng]);
              reverseGeocode(userLat, userLng);
            }, function(err) {
              console.warn('Geolocation error:', err);
            }, { timeout: 8000, enableHighAccuracy: true });
          }
        });

        marker.on('dragend', function(e) {
          var pos = marker.getLatLng();
          reverseGeocode(pos.lat, pos.lng);
        });

        map.on('click', function(e) {
          marker.setLatLng(e.latlng);
          reverseGeocode(e.latlng.lat, e.latlng.lng);
        });

      } catch (err) {
        console.error('Map init error:', err);
      }
    }

    function performSearch() {
      var query = document.getElementById('search-input').value;
      if (!query || !mapInstance || !markerInstance) return;
      
      fetch('https://nominatim.openstreetmap.org/search?format=json&addressdetails=1&email=arenova-app@example.com&q=' + encodeURIComponent(query))
        .then(function(response) { return response.json(); })
        .then(function(data) {
          if (data && data.length > 0) {
            var searchLat = parseFloat(data[0].lat);
            var searchLon = parseFloat(data[0].lon);
            
            mapInstance.setView([searchLat, searchLon], 17);
            markerInstance.setLatLng([searchLat, searchLon]);
            
            processNominatimResult(data[0]);
          }
        })
        .catch(function(err) {
          console.error('Search error:', err);
        });
    }

    function reverseGeocode(lat, lng) {
      sendToApp(lat, lng, 'Selected Venue', 'City', 'Fetching address details...');
      
      var controller = (typeof AbortController !== 'undefined') ? new AbortController() : null;
      var timeoutId = controller ? setTimeout(function() { controller.abort(); }, 4000) : null;
      
      var fetchOptions = controller ? { signal: controller.signal } : {};

      fetch('https://nominatim.openstreetmap.org/reverse?format=json&addressdetails=1&email=arenova-app@example.com&lat=' + lat + '&lon=' + lng, fetchOptions)
        .then(function(response) {
          if (timeoutId) clearTimeout(timeoutId);
          return response.json();
        })
        .then(function(data) {
          processNominatimResult(data);
        })
        .catch(function(err) {
          sendToApp(lat, lng, 'Selected Venue', 'City', lat.toFixed(4) + ', ' + lng.toFixed(4));
        });
    }

    function processNominatimResult(result) {
      var rLat = parseFloat(result.lat);
      var rLng = parseFloat(result.lon);
      var displayName = result.display_name || '';
      var addressData = result.address || {};
      
      var city = addressData.city || addressData.town || addressData.village || addressData.suburb || addressData.county || '';
      var name = addressData.amenity || addressData.stadium || addressData.sports_centre || addressData.leisure || addressData.building || addressData.tourism || addressData.industrial || '';
      
      var road = addressData.road || '';
      
      if (!name) {
        name = road ? road : 'Base Location';
      }
      
      sendToApp(rLat, rLng, name, city, displayName);
    }

    function sendToApp(lat, lng, name, city, address) {
      var msg = {
        latitude: lat,
        longitude: lng,
        name: name,
        city: city,
        address: address
      };
      if (window.ReactNativeWebView && window.ReactNativeWebView.postMessage) {
        window.ReactNativeWebView.postMessage(JSON.stringify(msg));
      }
    }

    if (document.readyState === 'complete' || document.readyState === 'interactive') {
      tryInitMap();
    } else {
      window.addEventListener('DOMContentLoaded', tryInitMap);
      window.addEventListener('load', tryInitMap);
    }
  </script>
</body>
</html>
`;
};
