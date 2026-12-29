(() => {
  'use strict';

  // All HTML pages contribute to the same list. Only the homepage renders it.
  const mapElement = document.getElementById('map');
  const preview = location.protocol === 'file:' ||
    ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
  if (preview && !mapElement) return;

  function coordinates(lat, lon) {
    const valid = n => typeof n === 'number' || (typeof n === 'string' && n.trim() !== '');
    if (!valid(lat) || !valid(lon)) return null;
    lat = Number(lat);
    lon = Number(lon);
    return Math.abs(lat) <= 90 && Math.abs(lon) <= 180 ? [lat, lon] : null;
  }

  function showMap(visitors) {
    const map = L.map(mapElement).setView([20, 0], 2);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 18,
      attribution: '&copy; <a href="https://www.openstreetmap.org/">OpenStreetMap</a> contributors'
    }).addTo(map);

    // child_added supplies historical rows and new visitors, including this page's own write.
    const seen = new Set();
    visitors.on('child_added', snapshot => {
      const row = snapshot.val();
      if (!row) return;
      const point = coordinates(row.lat, row.lon);
      const id = row.ip || snapshot.key;
      if (!point || seen.has(id)) return;
      seen.add(id);
      L.circleMarker(point, {
        radius: 5,
        fillColor: '#2563eb',
        color: '#1d4ed8',
        weight: 1,
        opacity: 0.9,
        fillOpacity: 0.8
      }).addTo(map);
    }, error => console.warn('[Visitor map] Read failed', error.code));
  }

  async function recordVisit(visitors) {
    const response = await fetch('https://ipapi.co/json/', { referrerPolicy: 'no-referrer' });
    if (!response.ok) return;
    const data = await response.json();
    if (!data || data.error || typeof data.ip !== 'string') return;
    const ip = data.ip.trim();
    const point = coordinates(data.latitude, data.longitude);
    if (!ip || !point) return;

    // A stable key avoids storing the raw address or a page-by-page browsing history.
    const bytes = new TextEncoder().encode('lanrem-ljk:visitors:' + ip);
    const digest = await crypto.subtle.digest('SHA-256', bytes);
    const key = Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('');
    const entry = visitors.child(key);
    if ((await entry.once('value')).exists()) return;

    // Previously the homepage used push IDs and an ip field. Keep those markers intact.
    const legacy = await visitors.orderByChild('ip').equalTo(ip).limitToFirst(1).once('value');
    if (legacy.exists()) return;

    const visit = {
      lat: Number(point[0].toFixed(2)),
      lon: Number(point[1].toFixed(2)),
      ts: Date.now()
    };
    // Multiple tabs may finish the lookup together. Only the first may create the row.
    await entry.transaction(current => current === null ? visit : undefined, undefined, false);
  }

  function visitorList() {
    const firebaseConfig = {
      apiKey: "AIzaSyDNEtRx0IQpgQ7MUq_5UvvFY9Np7BW0eeI",
      authDomain: "lanrem-ljk.firebaseapp.com",
      databaseURL: "https://lanrem-ljk-default-rtdb.asia-southeast1.firebasedatabase.app",
      projectId: "lanrem-ljk",
      storageBucket: "lanrem-ljk.appspot.com",
      messagingSenderId: "182202252009",
      appId: "1:182202252009:web:06bfbf04bf7a36c5040e78",
      measurementId: "G-FSZ9EBDE30"
    };
    firebase.initializeApp(firebaseConfig);
    return firebase.database().ref('visitors');
  }

  try {
    const visitors = visitorList();
    if (!preview) {
      recordVisit(visitors).catch(error => console.warn('[Visitor map] Visit failed', error.code || error.name));
    }
    if (mapElement && window.L) showMap(visitors);
  } catch (error) {
    console.warn('[Visitor map] Initialization failed', error.code || error.name);
  }
})();
