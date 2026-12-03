(() => {
  const apiUrl = String(window.DUBLINBIKES_CONFIG?.API_URL ?? '').replace(/\/$/, '');
  const $ = id => document.getElementById(id);
  const status = $('status');
  const form = $('question-form');
  const button = $('ask-button');
  const fmt = new Intl.NumberFormat('en-IE');
  const percent = value => Number.isFinite(value) ? `${value.toFixed(1)}%` : 'n.a.';
  const stamp = seconds => Number.isFinite(seconds) ? new Date(seconds * 1000).toLocaleString('en-IE', { timeZone: 'UTC', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false }) + ' UTC' : 'Missing';
  const age = seconds => Number.isFinite(seconds) ? `${Math.floor(Math.max(0, seconds) / 60)}m ${Math.floor(Math.max(0, seconds) % 60)}s old` : 'Unknown age';
  const cell = (tr, value, className = '') => { const td = document.createElement('td'); td.textContent = value; if (className) td.className = className; tr.append(td); return td; };

  function setStatus(message, error = false) { status.textContent = message; status.classList.toggle('error', error); }
  function role(row) { return row.excluded_reason ? 'excluded' : row.assigned_delivery ? 'receive' : row.assigned_pickup ? 'release' : 'none'; }
  function addText(parent, tag, content, className = '') { const el = document.createElement(tag); el.textContent = content; if (className) el.className = className; parent.append(el); return el; }

  function renderTransfers(plan) {
    const root = $('transfer-list'); root.replaceChildren();
    if (!plan.transfers.length) { addText(root, 'p', 'No balanced transfer is feasible with the current readings and controls.', 'empty'); return; }
    const byId = Object.fromEntries(plan.stations.map(row => [row.station_id, row]));
    for (const move of plan.transfers) {
      const item = addText(root, 'div', '', 'transfer'); item.textContent = '';
      const from = document.createElement('div'); addText(from, 'strong', byId[move.from_station_id]?.name ?? `Station ${move.from_station_id}`); addText(from, 'span', `Release · #${move.from_station_id}`); item.append(from);
      addText(item, 'span', `${move.bikes} ${move.bikes === 1 ? 'bike' : 'bikes'} →`, 'amount');
      const to = document.createElement('div'); to.className = 'to'; addText(to, 'strong', byId[move.to_station_id]?.name ?? `Station ${move.to_station_id}`); addText(to, 'span', `Receive · #${move.to_station_id}`); item.append(to);
    }
  }

  function renderStations(plan) {
    const body = $('station-rows'); body.replaceChildren();
    const ordered = [...plan.stations].sort((a, b) => Number(a.station_id) - Number(b.station_id));
    for (const row of ordered) {
      const tr = document.createElement('tr');
      const station = cell(tr, row.name || `Station ${row.station_id}`); addText(station, 'small', `#${row.station_id} · ${row.valid_days_2025 ?? '—'} valid days`);
      cell(tr, Number.isFinite(row.bikes) && Number.isFinite(row.docks) ? `${row.bikes} / ${row.docks}` : 'Unavailable');
      cell(tr, Number.isFinite(row.historical_snapshots) ? `${percent(row.low_bike_share_pct)} (${fmt.format(row.low_bike_snapshots)}/${fmt.format(row.historical_snapshots)})` : '—');
      cell(tr, Number.isFinite(row.historical_snapshots) ? `${percent(row.low_dock_share_pct)} (${fmt.format(row.low_dock_snapshots)}/${fmt.format(row.historical_snapshots)})` : '—');
      cell(tr, Number.isFinite(row.target_min_bikes) && Number.isFinite(row.target_max_bikes) ? `${row.target_min_bikes}–${row.target_max_bikes}` : '—');
      const moveCell = document.createElement('td'); tr.append(moveCell); const r = role(row);
      const moveText = r === 'receive' ? `Receive ${row.assigned_delivery}` : r === 'release' ? `Release ${row.assigned_pickup}` : r === 'excluded' ? 'Excluded' : 'No move';
      addText(moveCell, 'span', moveText, `chip ${r}`);
      const report = cell(tr, stamp(row.last_reported)); addText(report, 'small', age(row.age_seconds), row.freshness === 'aging-review' ? 'warning' : '');
      const note = row.excluded_reason || row.note || row.reason || '—'; cell(tr, note, row.excluded_reason || row.freshness === 'aging-review' ? 'warning' : 'muted');
      body.append(tr);
    }
  }

  function renderMap(plan) {
    const root = $('station-map'); root.replaceChildren();
    const points = plan.stations.filter(row => Number.isFinite(row.latitude) && Number.isFinite(row.longitude));
    if (!points.length) { addText(root, 'p', 'Station coordinates unavailable.', 'empty'); return; }
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg'); svg.setAttribute('viewBox', '0 0 540 250'); svg.setAttribute('aria-hidden', 'true');
    const longitudes = points.map(row => row.longitude), latitudes = points.map(row => row.latitude);
    const minX = Math.min(...longitudes) - .003, maxX = Math.max(...longitudes) + .003, minY = Math.min(...latitudes) - .003, maxY = Math.max(...latitudes) + .003;
    const project = row => ({ x: 35 + (row.longitude - minX) / (maxX - minX) * 470, y: 222 - (row.latitude - minY) / (maxY - minY) * 194 });
    for (let i = 0; i < 5; i++) { const line = document.createElementNS(ns, 'line'); line.setAttribute('x1', 18); line.setAttribute('x2', 522); line.setAttribute('y1', 25 + i * 50); line.setAttribute('y2', 25 + i * 50); line.setAttribute('stroke', '#dce8e4'); svg.append(line); }
    const colors = { receive: '#148c6f', release: '#d88b3b', none: '#64808c', excluded: '#b36964' };
    // The three Heuston-area stations have nearly overlapping coordinates.
    // Keep their markers at the feed positions but separate their ID labels.
    const labelLayout = {
      '86': { dx: 12, dy: -12 },
      '93': { dx: -13, dy: 4, anchor: 'end' },
      '100': { dx: 12, dy: 20 },
    };
    for (const row of points) {
      const { x, y } = project(row);
      const circle = document.createElementNS(ns, 'circle'); circle.setAttribute('cx', x); circle.setAttribute('cy', y); circle.setAttribute('r', 9); circle.setAttribute('fill', colors[role(row)]); circle.setAttribute('stroke', '#fff'); circle.setAttribute('stroke-width', 3); svg.append(circle);
      const layout = labelLayout[row.station_id] ?? { dx: 12, dy: 4 };
      const label = document.createElementNS(ns, 'text'); label.setAttribute('x', x + layout.dx); label.setAttribute('y', y + layout.dy); label.setAttribute('text-anchor', layout.anchor ?? 'start'); label.setAttribute('font-size', 11); label.setAttribute('font-weight', 800); label.setAttribute('fill', '#294a56'); label.textContent = row.station_id; svg.append(label);
    }
    root.append(svg);
  }

  function render(data) {
    const plan = data.plan;
    $('results').hidden = false;
    $('decision-title').textContent = plan.moves ? 'Review a balanced transfer plan' : 'No feasible transfer';
    $('result-meta').textContent = `Checked ${new Date(data.checked_at_utc).toLocaleString('en-IE', { timeZone: 'UTC' })} UTC · 2025 bin: ${plan.lookup.replaceAll('|', ' / ')} · ${plan.mode === 'simulated' ? 'Simulated counts' : 'Live station counts'}`;
    $('mode-badge').textContent = plan.mode === 'simulated' ? 'SIMULATED' : 'LIVE'; $('mode-badge').classList.toggle('simulated', plan.mode === 'simulated');
    $('metric-moves').textContent = fmt.format(plan.moves); $('metric-limit').textContent = fmt.format(plan.shift_move_limit);
    $('metric-pickups').textContent = fmt.format(plan.pickups); $('metric-deliveries').textContent = fmt.format(plan.deliveries);
    $('metric-review').textContent = fmt.format(plan.stations.filter(row => row.excluded_reason || row.freshness === 'aging-review' || row.note).length);
    $('ai-answer').textContent = data.ai.status === 'answered' ? data.ai.text.replace(/\*\*/g, '') : data.ai.status === 'error' ? 'The checked plan is available. The AI explanation returned an error; review the calculated figures below.' : 'The checked plan is available. An AI explanation has not been configured on the server.';
    $('ai-meta').textContent = data.ai.status === 'answered' ? `${data.ai.model} · ${data.ai.usage ? `${data.ai.usage.input_tokens ?? 0} input / ${data.ai.usage.output_tokens ?? 0} output tokens` : 'Token use unavailable'}` : data.ai.status === 'error' ? data.ai.error : '';
    renderTransfers(plan); renderStations(plan); renderMap(plan);
    $('results').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  form.addEventListener('submit', async event => {
    event.preventDefault();
    const question = $('question').value.trim();
    if (!question) return;
    if (!apiUrl) { setStatus('The public calculation service is not connected yet. The page and controls are prepared; deployment is in progress.', true); return; }
    button.disabled = true; setStatus('Refreshing the Sheet and station feed, then checking the policy…');
    try {
      const response = await fetch(`${apiUrl}/api/answer`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ question }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.detail || data.error || `Service returned ${response.status}`);
      render(data); setStatus(`Checked ${data.plan.stations.length} pilot stations. A dispatcher must approve any proposed move.`);
    } catch (error) { setStatus(`Could not check the plan: ${error.message}`, true); }
    finally { button.disabled = false; }
  });
  document.querySelectorAll('[data-question]').forEach(item => item.addEventListener('click', () => { $('question').value = item.dataset.question; $('question').focus(); }));
})();
