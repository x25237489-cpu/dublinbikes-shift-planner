(() => {
  const cards = document.getElementById('station-cards');
  const board = document.querySelector('.station-board');
  let plan, selected, map, layer;
  const markers = new Map();
  const shell = document.createElement('div'); shell.className = 'city-explorer';
  shell.innerHTML = '<div class="city-map-wrap"><div class="city-map-heading"><span>DUBLIN / PILOT NETWORK</span><button type="button" id="fit-network">Show all stations</button></div><div id="city-map" aria-label="Dublin pilot station map"></div><div class="city-map-key"><span><i class="receive"></i>Receive</span><span><i class="release"></i>Release</span><span><i class="neutral"></i>No assigned move</span></div><p class="city-map-note">Select a numbered station to inspect its inventory. Locations are from the current feed; no travel route is calculated.</p></div><div class="station-inspector"><div class="inspector-heading"><span>STATION DIRECTORY</span><small>Select to inspect</small></div><div id="station-directory"></div><div id="station-detail"></div></div>';
  cards.before(shell); document.getElementById('station-detail').append(cards);
  board.querySelector('h3').textContent = 'The city, station by station.';
  board.querySelector('.board-heading p').textContent = 'Explore the eight pilot stations. Select a location or station name to see the reading, proposed action and historical evidence together.';
  const titleCase = text => String(text).toLowerCase().replace(/\b[a-z]/g, c => c.toUpperCase());
  function choose(id, focus = false) {
    selected = String(id);
    for (const card of cards.children) {
      if (!card.dataset.stationId) { card.hidden = false; continue; }
      card.hidden = card.dataset.stationId !== selected;
      if (!card.hidden) { const heading = card.querySelector('h4'); if (heading) heading.textContent = titleCase(heading.textContent); }
    }
    document.querySelectorAll('[data-directory-id]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.directoryId === selected)));
    const visibleIds = [...cards.children].map(card => card.dataset.stationId);
    markers.forEach((marker, key) => { marker.setOpacity(visibleIds.includes(key) ? 1 : .35); const el = marker.getElement(); if (el) el.classList.toggle('is-selected', key === selected); });
    if (focus) document.getElementById('station-detail').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }
  function refresh() {
    if (!plan) return;
    const visible = [...cards.children].filter(card => card.dataset.stationId).map(card => card.dataset.stationId);
    const directory = document.getElementById('station-directory'); directory.replaceChildren();
    for (const id of visible) {
      const row = plan.stations.find(item => String(item.station_id) === id); if (!row) continue;
      const button = document.createElement('button'); button.type = 'button'; button.dataset.directoryId = id;
      const number = document.createElement('span'); number.className = 'directory-number'; number.textContent = id;
      const name = document.createElement('span'); name.className = 'directory-name'; name.textContent = titleCase(row.name || `Station ${id}`);
      const action = document.createElement('span'); action.className = 'directory-action';
      action.textContent = row.excluded_reason ? 'Review' : row.assigned_delivery ? `+${row.assigned_delivery}` : row.assigned_pickup ? `−${row.assigned_pickup}` : '—';
      button.append(number, name, action); button.addEventListener('click', () => choose(id)); directory.append(button);
    }
    choose(visible.includes(selected) ? selected : visible[0]);
  }
  function renderMap() {
    const root = document.getElementById('city-map');
    if (!window.L) { root.textContent = 'The map could not load. All station readings remain available in the directory.'; root.classList.add('map-unavailable'); return; }
    if (!map) {
      map = L.map(root, { scrollWheelZoom: false, zoomControl: true });
      if (location.protocol !== 'file:') {
        const tiles = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors' }).addTo(map);
        tiles.on('tileerror', () => { document.querySelector('.city-map-note').textContent = 'Some map tiles could not load. Station markers and the directory remain available; no travel route is calculated.'; });
      }
      layer = L.layerGroup().addTo(map);
    }
    layer.clearLayers(); markers.clear();
    const positions = [];
    for (const row of plan.stations) {
      if (!Number.isFinite(row.latitude) || !Number.isFinite(row.longitude)) continue;
      const id = String(row.station_id), role = row.excluded_reason ? 'review' : row.assigned_delivery ? 'receive' : row.assigned_pickup ? 'release' : 'neutral';
      const label = document.createElement('span'); label.textContent = id;
      const marker = L.marker([row.latitude, row.longitude], { icon: L.divIcon({ className: `network-pin ${role}`, html: label, iconSize: [36,36], iconAnchor: [18,18] }), title: titleCase(row.name || `Station ${id}`), keyboard: true }).addTo(layer);
      const tooltip = document.createElement('span'); tooltip.textContent = titleCase(row.name || `Station ${id}`); marker.bindTooltip(tooltip, { direction: 'top', offset: [0,-15] });
      marker.on('click', () => { const all = document.querySelector('[data-station-filter="all"]'); all.click(); refresh(); choose(id); });
      markers.set(id, marker); positions.push([row.latitude,row.longitude]);
    }
    map.invalidateSize(); if (positions.length) map.fitBounds(positions, { padding: [45,45], maxZoom: 14, animate: false });
    document.getElementById('fit-network').onclick = () => { if (positions.length) map.fitBounds(positions, { padding: [45,45], maxZoom: 14 }); };
    choose(selected);
  }
  new MutationObserver(refresh).observe(cards, { childList: true });
  window.addEventListener('planner:update', event => { plan = event.detail; selected = null; refresh(); renderMap(); });
  document.getElementById('station-pressure').addEventListener('click', event => { const row = event.target.closest('[data-station-jump]'); if (row && plan) { refresh(); choose(row.dataset.stationJump, true); } });
})();
