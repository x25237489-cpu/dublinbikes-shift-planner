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
  let currentPlan = null;
  let activeFilter = 'all';

  function setStatus(message, error = false) { status.textContent = message; status.classList.toggle('error', error); }
  function role(row) { return row.excluded_reason ? 'excluded' : row.assigned_delivery ? 'receive' : row.assigned_pickup ? 'release' : 'none'; }
  function addText(parent, tag, content, className = '') { const el = document.createElement(tag); el.textContent = content; if (className) el.className = className; parent.append(el); return el; }

  function renderTransfers(plan) {
    const root = $('transfer-list'); root.replaceChildren();
    if (!plan.transfers.length) {
      const empty = addText(root, 'div', '', 'transfer-empty');
      addText(empty, 'span', '0 MOVES ASSIGNED', 'mini-label');
      addText(empty, 'strong', 'Hold the move');
      addText(empty, 'p', 'No balanced pickup and delivery is feasible with these readings and controls. Inspect the station cards before the dispatcher decides what to do next.');
      return;
    }
    const byId = Object.fromEntries(plan.stations.map(row => [row.station_id, row]));
    for (const [index, move] of plan.transfers.entries()) {
      const item = addText(root, 'div', '', 'transfer');
      const from = addText(item, 'div', '', 'transfer-end');
      addText(from, 'span', `PICKUP · #${move.from_station_id}`, 'transfer-kicker');
      addText(from, 'strong', byId[move.from_station_id]?.name ?? `Station ${move.from_station_id}`);
      const middle = addText(item, 'div', '', 'transfer-quantity');
      addText(middle, 'strong', fmt.format(move.bikes));
      addText(middle, 'span', move.bikes === 1 ? 'bike' : 'bikes');
      const to = addText(item, 'div', '', 'transfer-end to');
      addText(to, 'span', `DELIVERY · #${move.to_station_id}`, 'transfer-kicker');
      addText(to, 'strong', byId[move.to_station_id]?.name ?? `Station ${move.to_station_id}`);
      item.setAttribute('aria-label', `Transfer ${index + 1}: ${move.bikes} bikes from station ${move.from_station_id} to station ${move.to_station_id}`);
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

  function needsReview(row) { return Boolean(row.excluded_reason || row.freshness === 'aging-review' || row.note); }
  function condition(row) {
    if (row.excluded_reason) return 'excluded';
    if (row.assigned_delivery) return 'receive';
    if (row.assigned_pickup) return 'release';
    if (Number.isFinite(row.bikes) && Number.isFinite(row.target_min_bikes) && row.bikes < row.target_min_bikes) return 'below';
    if (Number.isFinite(row.bikes) && Number.isFinite(row.target_max_bikes) && row.bikes > row.target_max_bikes) return 'above';
    return 'within';
  }
  function matchesFilter(row, filter) {
    if (filter === 'review') return needsReview(row);
    if (filter === 'below') return Number.isFinite(row.bikes) && Number.isFinite(row.target_min_bikes) && row.bikes < row.target_min_bikes;
    if (filter === 'above') return Number.isFinite(row.bikes) && Number.isFinite(row.target_max_bikes) && row.bikes > row.target_max_bikes;
    return true;
  }
  function addMetric(parent, title, value, detail) {
    const item = addText(parent, 'div', '', 'station-history-metric');
    addText(item, 'span', title);
    addText(item, 'strong', value);
    addText(item, 'small', detail);
  }
  function renderCards(plan) {
    const root = $('station-cards'); root.replaceChildren();
    const counts = { all: plan.stations.length, below: 0, above: 0, review: 0 };
    for (const row of plan.stations) for (const key of ['below', 'above', 'review']) if (matchesFilter(row, key)) counts[key]++;
    for (const key of Object.keys(counts)) $(`count-${key}`).textContent = counts[key];
    document.querySelectorAll('[data-station-filter]').forEach(control => {
      const selected = control.dataset.stationFilter === activeFilter;
      control.classList.toggle('active', selected);
      control.setAttribute('aria-pressed', String(selected));
    });
    const rank = { receive: 0, release: 1, below: 2, above: 3, excluded: 4, within: 5 };
    const ordered = [...plan.stations].filter(row => matchesFilter(row, activeFilter)).sort((a, b) => {
      const stateA = condition(a), stateB = condition(b);
      if (rank[stateA] !== rank[stateB]) return rank[stateA] - rank[stateB];
      if (stateA === 'receive') return b.assigned_delivery - a.assigned_delivery || Number(a.station_id) - Number(b.station_id);
      if (stateA === 'release') return b.assigned_pickup - a.assigned_pickup || Number(a.station_id) - Number(b.station_id);
      if (stateA === 'below' || stateA === 'above') return Math.abs(targetGap(b)) - Math.abs(targetGap(a)) || Number(a.station_id) - Number(b.station_id);
      return Number(a.station_id) - Number(b.station_id);
    });
    if (!ordered.length) { addText(root, 'p', `No pilot stations match this filter.`, 'station-empty'); return; }
    for (const row of ordered) {
      const state = condition(row);
      const card = addText(root, 'article', '', `station-card station-${state}`);
      card.dataset.stationId = row.station_id;
      card.tabIndex = -1;
      const head = addText(card, 'div', '', 'station-card-head');
      const identity = addText(head, 'div', '', 'station-identity');
      addText(identity, 'span', `STATION ${row.station_id}`, 'station-id');
      addText(identity, 'h4', row.name || `Station ${row.station_id}`);
      const label = state === 'receive' ? `Receive ${row.assigned_delivery}` : state === 'release' ? `Release ${row.assigned_pickup}` : state === 'below' ? 'Below target' : state === 'above' ? 'Above target' : state === 'excluded' ? 'Excluded' : 'Within target';
      addText(head, 'span', label, `station-state ${state}`);

      const inventory = addText(card, 'div', '', 'station-inventory');
      const current = addText(inventory, 'div', '', 'inventory-current');
      addText(current, 'strong', Number.isFinite(row.bikes) ? fmt.format(row.bikes) : '—');
      addText(current, 'span', 'bikes now');
      const secondary = addText(inventory, 'div', '', 'inventory-secondary');
      addText(secondary, 'strong', Number.isFinite(row.docks) ? fmt.format(row.docks) : '—');
      addText(secondary, 'span', 'free docks');
      const target = addText(inventory, 'div', '', 'inventory-target');
      addText(target, 'span', 'TARGET BAND');
      addText(target, 'strong', Number.isFinite(row.target_min_bikes) && Number.isFinite(row.target_max_bikes) ? `${row.target_min_bikes}–${row.target_max_bikes} bikes` : 'Not available');

      const capacity = Number.isFinite(row.bikes) && Number.isFinite(row.docks) ? row.bikes + row.docks : NaN;
      const meter = addText(card, 'div', '', 'inventory-meter');
      const track = addText(meter, 'div', '', 'inventory-track');
      if (Number.isFinite(capacity) && capacity > 0) {
        track.setAttribute('role', 'img');
        track.setAttribute('aria-label', `${row.bikes} bikes and ${row.docks} free docks; target ${Number.isFinite(row.target_min_bikes) ? `${row.target_min_bikes} to ${row.target_max_bikes} bikes` : 'unavailable'}`);
        const fill = addText(track, 'div', '', 'inventory-fill'); fill.style.width = `${Math.max(0, Math.min(100, row.bikes / capacity * 100))}%`;
        if (Number.isFinite(row.target_min_bikes) && Number.isFinite(row.target_max_bikes)) {
          const band = addText(track, 'div', '', 'target-band');
          band.style.left = `${Math.max(0, Math.min(100, row.target_min_bikes / capacity * 100))}%`;
          band.style.width = `${Math.max(0, Math.min(100, (row.target_max_bikes - row.target_min_bikes) / capacity * 100))}%`;
        }
      } else track.setAttribute('aria-label', 'Current inventory unavailable');
      const scale = addText(meter, 'div', '', 'inventory-scale');
      addText(scale, 'span', '0 bikes');
      addText(scale, 'span', Number.isFinite(capacity) ? `${capacity} capacity` : 'Capacity unavailable');

      const history = addText(card, 'div', '', 'station-history');
      const denominator = Number.isFinite(row.historical_snapshots) ? fmt.format(row.historical_snapshots) : '—';
      addMetric(history, '2025 low-bike exposure', percent(row.low_bike_share_pct), `${Number.isFinite(row.low_bike_snapshots) ? fmt.format(row.low_bike_snapshots) : '—'} / ${denominator} snapshots`);
      addMetric(history, '2025 low-dock exposure', percent(row.low_dock_share_pct), `${Number.isFinite(row.low_dock_snapshots) ? fmt.format(row.low_dock_snapshots) : '—'} / ${denominator} snapshots`);
      const foot = addText(card, 'div', '', 'station-card-foot');
      addText(foot, 'span', `${row.valid_days_2025 ?? '—'} valid days in 2025`);
      addText(foot, 'span', `Reported ${stamp(row.last_reported)} · ${age(row.age_seconds)}`, row.freshness === 'aging-review' ? 'stale' : '');
      const note = row.excluded_reason || row.note || row.reason;
      if (note) addText(card, 'p', note, 'station-note');
    }
  }

  function targetGap(row) {
    if (!Number.isFinite(row.bikes) || !Number.isFinite(row.target_min_bikes) || !Number.isFinite(row.target_max_bikes)) return NaN;
    if (row.bikes < row.target_min_bikes) return row.bikes - row.target_min_bikes;
    if (row.bikes > row.target_max_bikes) return row.bikes - row.target_max_bikes;
    return 0;
  }
  function renderPressure(plan) {
    const root = $('station-pressure'); root.replaceChildren();
    const ordered = [...plan.stations].sort((a, b) => {
      const aGap = targetGap(a), bGap = targetGap(b);
      if (!Number.isFinite(aGap)) return 1;
      if (!Number.isFinite(bGap)) return -1;
      return aGap - bGap || Number(a.station_id) - Number(b.station_id);
    });
    const maxGap = Math.max(1, ...ordered.map(row => Math.abs(targetGap(row))).filter(Number.isFinite));
    for (const row of ordered) {
      const gap = targetGap(row);
      const item = addText(root, 'button', '', `pressure-row ${gap < 0 ? 'deficit' : gap > 0 ? 'surplus' : 'in-band'}`);
      item.type = 'button'; item.dataset.stationJump = row.station_id;
      item.setAttribute('aria-label', `${row.name || `Station ${row.station_id}`}: ${Number.isFinite(gap) ? gap < 0 ? `${-gap} bikes below target` : gap > 0 ? `${gap} bikes above target` : 'within target band' : 'target comparison unavailable'}. View station detail.`);
      const name = addText(item, 'span', '', 'pressure-name');
      name.title = row.name || `Station ${row.station_id}`;
      addText(name, 'strong', row.name || `Station ${row.station_id}`);
      addText(name, 'small', `#${row.station_id}`);
      const axis = addText(item, 'span', '', 'pressure-axis');
      const bar = addText(axis, 'span', '', `pressure-bar ${gap < 0 ? 'deficit' : gap > 0 ? 'surplus' : 'in-band'}`);
      if (Number.isFinite(gap)) bar.style.width = gap ? `${Math.max(3, Math.abs(gap) / maxGap * 48)}%` : '6px';
      addText(item, 'span', Number.isFinite(gap) ? gap < 0 ? `${-gap} below` : gap > 0 ? `+${gap} above` : 'in band' : 'n.a.', 'pressure-value');
    }
  }

  function render(data) {
    const plan = data.plan;
    $('results').hidden = false;
    $('decision-title').textContent = plan.moves ? 'Review a balanced transfer plan' : 'No feasible transfer';
    $('result-meta').textContent = `Checked ${new Date(data.checked_at_utc).toLocaleString('en-IE', { timeZone: 'UTC' })} UTC · 2025 bin: ${plan.lookup.replaceAll('|', ' / ')} · ${plan.mode === 'simulated' ? 'Simulated counts' : 'Live station counts'}`;
    $('mode-badge').textContent = plan.mode === 'simulated' ? 'SIMULATED' : 'LIVE'; $('mode-badge').classList.toggle('simulated', plan.mode === 'simulated');
    $('metric-moves').textContent = fmt.format(plan.moves); $('metric-limit').textContent = fmt.format(plan.shift_move_limit);
    $('limit-fill').style.width = `${plan.shift_move_limit > 0 ? Math.max(0, Math.min(100, plan.moves / plan.shift_move_limit * 100)) : 0}%`;
    $('metric-pickups').textContent = fmt.format(plan.pickups); $('metric-deliveries').textContent = fmt.format(plan.deliveries);
    $('metric-review').textContent = fmt.format(plan.stations.filter(row => row.excluded_reason || row.freshness === 'aging-review' || row.note).length);
    $('ai-answer').textContent = data.ai.status === 'answered' ? data.ai.text.replace(/\*\*/g, '') : data.ai.status === 'error' ? 'The checked plan is available. The AI explanation returned an error; review the calculated figures below.' : 'The checked plan is available. An AI explanation has not been configured on the server.';
    $('ai-meta').textContent = data.ai.status === 'answered' ? `${data.ai.model} · ${data.ai.usage ? `${data.ai.usage.input_tokens ?? 0} input / ${data.ai.usage.output_tokens ?? 0} output tokens` : 'Token use unavailable'}` : data.ai.status === 'error' ? data.ai.error : '';
    currentPlan = plan;
    activeFilter = 'all';
    renderTransfers(plan); renderStations(plan); renderCards(plan); renderPressure(plan);
    window.dispatchEvent(new CustomEvent('planner:update', { detail: plan }));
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
  document.querySelectorAll('[data-station-filter]').forEach(item => item.addEventListener('click', () => { if (!currentPlan) return; activeFilter = item.dataset.stationFilter; renderCards(currentPlan); }));
  $('station-pressure').addEventListener('click', event => {
    const jump = event.target.closest('[data-station-jump]');
    if (!jump || !currentPlan) return;
    activeFilter = 'all'; renderCards(currentPlan);
    const card = [...$('station-cards').children].find(item => item.dataset.stationId === jump.dataset.stationJump);
    if (card) { card.focus({ preventScroll: true }); card.scrollIntoView({ behavior: 'smooth', block: 'center' }); }
  });
})();
