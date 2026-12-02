import { stationHistory, historicalBins, riskThresholds } from './data.js';

const pilotIds = ['10', '61', '65', '86', '89', '90', '93', '100'];
const tierRank = { critical: 2, high: 1, below_high: 0 };
const season = month => month === 12 || month <= 2 ? 'winter' : month <= 5 ? 'spring' : month <= 8 ? 'summer' : 'autumn';
const integer = value => Number.isInteger(value) && value >= 0;
const tier = (share, high, critical) => share >= critical ? 'critical' : share >= high ? 'high' : 'below_high';

export function evaluateDecisionPolicy({ liveFeatures, sheetRows, shiftMoveLimit, nowEpochSeconds, rehearsalMode = false }) {
  if (!integer(shiftMoveLimit) || !Number.isFinite(nowEpochSeconds)) throw new Error('Invalid shift limit or evaluation time');
  if (new Set(liveFeatures.map(feature => String(feature.properties.station_id))).size !== liveFeatures.length) throw new Error('Duplicate live station_id');
  if (new Set(sheetRows.map(row => String(row.station_id))).size !== sheetRows.length) throw new Error('Duplicate Sheet station_id');
  const time = new Date(nowEpochSeconds * 1000);
  const dayType = [0, 6].includes(time.getUTCDay()) ? 'weekend' : 'weekday';
  const lookup = `${season(time.getUTCMonth() + 1)}|${dayType}|${time.getUTCHours()}`;
  const live = new Map(liveFeatures.map(feature => [String(feature.properties.station_id), { ...feature.properties, coordinates: feature.geometry?.coordinates }]));
  const sheet = new Map(sheetRows.map(row => [String(row.station_id), row]));
  const stations = [];
  for (const id of pilotIds) {
    const current = live.get(id);
    const control = sheet.get(id);
    const history = stationHistory[id];
    const bin = historicalBins[`${id}|${lookup}`];
    const observedAge = nowEpochSeconds - Number(current?.last_reported);
    const row = {
      station_id: id, name: current?.name ?? history?.name ?? '', excluded_reason: null,
      assigned_pickup: 0, assigned_delivery: 0,
      capacity: current ? Number(current.capacity) : null,
      bikes: current ? Number(current.num_bikes_available) : null,
      docks: current ? Number(current.num_docks_available) : null,
      longitude: Array.isArray(current?.coordinates) ? Number(current.coordinates[0]) : null,
      latitude: Array.isArray(current?.coordinates) ? Number(current.coordinates[1]) : null,
      last_reported: current ? Number(current.last_reported) : null,
      age_seconds: Number.isFinite(observedAge) ? observedAge : null,
      freshness: Number.isFinite(observedAge) ? observedAge > 300 ? 'aging-review' : 'fresh' : 'unknown',
      valid_days_2025: history?.validDays ?? null,
    };
    if (bin) {
      const [n, lowBikeN, lowDockN, , median, , low, high] = bin;
      Object.assign(row, {
        historical_snapshots: n, low_bike_snapshots: lowBikeN, low_dock_snapshots: lowDockN,
        low_bike_share_pct: n ? 100 * lowBikeN / n : null,
        low_dock_share_pct: n ? 100 * lowDockN / n : null,
        historical_median_bikes: median, target_min_bikes: low, target_max_bikes: high,
      });
    }
    stations.push(row);
    if (!current || !control || !history || !bin) { row.excluded_reason = 'missing live, Sheet or historical input'; continue; }
    if (control.enabled !== true || control.dispatcher_hold === true) { row.excluded_reason = 'disabled or dispatcher hold'; continue; }
    const capacity = Number(current.capacity);
    if (current.name !== history.name || control.name !== history.name || capacity !== history.capacity || capacity !== bin[3]) { row.excluded_reason = 'station identity or capacity mismatch'; continue; }
    if (current.is_installed !== true || current.is_renting !== true || current.is_returning !== true) { row.excluded_reason = 'station not fully operating'; continue; }
    const ageSeconds = observedAge;
    if (!Number.isFinite(ageSeconds) || ageSeconds > 900 || ageSeconds < -120) { row.excluded_reason = 'stale or future-dated live reading'; continue; }
    row.freshness = ageSeconds > 300 ? 'aging-review' : 'fresh';
    const maxPickup = Number(control.max_pickup);
    const maxDelivery = Number(control.max_delivery);
    if (!integer(maxPickup) || !integer(maxDelivery) || control.max_pickup === '' || control.max_delivery === '') { row.excluded_reason = 'invalid Sheet station cap'; continue; }
    let bikes = Number(current.num_bikes_available);
    let docks = Number(current.num_docks_available);
    if (rehearsalMode) {
      const overrideBikes = control.rehearsal_bikes;
      const overrideDocks = control.rehearsal_docks;
      const hasBikes = overrideBikes !== '' && overrideBikes !== null && overrideBikes !== undefined;
      const hasDocks = overrideDocks !== '' && overrideDocks !== null && overrideDocks !== undefined;
      if (hasBikes !== hasDocks) { row.excluded_reason = 'incomplete rehearsal override pair'; continue; }
      if (hasBikes) { bikes = Number(overrideBikes); docks = Number(overrideDocks); row.rehearsal_override_applied = true; }
    }
    if (!integer(bikes) || !integer(docks) || bikes > capacity || docks > capacity || bikes + docks > capacity || (bikes === 0 && docks === 0)) { row.excluded_reason = 'invalid bike or dock count'; continue; }
    const [n, lowBikeN, lowDockN, , median, reserve, low, high] = bin;
    if (n < 100 || !(reserve <= low && low <= high && high <= capacity - reserve)) { row.excluded_reason = 'insufficient or inconsistent history'; continue; }
    const lowBikeShare = 100 * lowBikeN / n;
    const lowDockShare = 100 * lowDockN / n;
    const bikeRisk = tier(lowBikeShare, riskThresholds.high.low_bikes, riskThresholds.critical.low_bikes);
    const dockRisk = tier(lowDockShare, riskThresholds.high.low_free_docks, riskThresholds.critical.low_free_docks);
    const liveBikeExtreme = bikes / capacity <= .10;
    const liveDockExtreme = docks / capacity <= .10;
    const request = bikes < low && (bikeRisk !== 'below_high' || liveBikeExtreme) ? Math.max(0, Math.min(low - bikes, docks - reserve, maxDelivery)) : 0;
    const offer = bikes > high && (dockRisk !== 'below_high' || liveDockExtreme) ? Math.max(0, Math.min(bikes - high, bikes - reserve, maxPickup)) : 0;
    if (request && offer) throw new Error(`Station both receives and releases: ${id}`);
    Object.assign(row, {
      capacity, bikes, docks, note: String(control.note ?? ''), historical_snapshots: n,
      low_bike_snapshots: lowBikeN, low_bike_share_pct: lowBikeShare, bike_risk: bikeRisk,
      low_dock_snapshots: lowDockN, low_dock_share_pct: lowDockShare, dock_risk: dockRisk,
      historical_median_bikes: median, target_min_bikes: low, target_max_bikes: high,
      valid_days_2025: history.validDays, request, offer, live_bike_extreme: liveBikeExtreme, live_dock_extreme: liveDockExtreme,
    });
  }
  const receivers = stations.filter(row => row.request > 0).sort((a, b) => Number(b.live_bike_extreme) - Number(a.live_bike_extreme) || tierRank[b.bike_risk] - tierRank[a.bike_risk] || b.low_bike_share_pct - a.low_bike_share_pct || b.request - a.request || Number(a.station_id) - Number(b.station_id));
  const donors = stations.filter(row => row.offer > 0).sort((a, b) => Number(b.live_dock_extreme) - Number(a.live_dock_extreme) || tierRank[b.dock_risk] - tierRank[a.dock_risk] || b.low_dock_share_pct - a.low_dock_share_pct || b.offer - a.offer || Number(a.station_id) - Number(b.station_id));
  const requested = receivers.reduce((sum, row) => sum + row.request, 0);
  const offered = donors.reduce((sum, row) => sum + row.offer, 0);
  const moves = Math.min(shiftMoveLimit, requested, offered);
  const transfers = [];
  let remaining = moves;
  let ri = 0;
  let di = 0;
  while (remaining > 0) {
    const receiver = receivers[ri];
    const donor = donors[di];
    if (!receiver || !donor) throw new Error('Unbalanced allocation');
    const quantity = Math.min(remaining, receiver.request - receiver.assigned_delivery, donor.offer - donor.assigned_pickup);
    if (quantity <= 0) throw new Error('Allocation made no progress');
    receiver.assigned_delivery += quantity;
    donor.assigned_pickup += quantity;
    transfers.push({ from_station_id: donor.station_id, to_station_id: receiver.station_id, bikes: quantity });
    remaining -= quantity;
    if (receiver.assigned_delivery === receiver.request) ri++;
    if (donor.assigned_pickup === donor.offer) di++;
  }
  const pickups = stations.reduce((sum, row) => sum + row.assigned_pickup, 0);
  const deliveries = stations.reduce((sum, row) => sum + row.assigned_delivery, 0);
  if (pickups !== deliveries || pickups !== moves || pickups > shiftMoveLimit) throw new Error('Plan balance failed');
  for (const row of stations.filter(row => !row.excluded_reason)) {
    row.after_bikes = row.bikes - row.assigned_pickup + row.assigned_delivery;
    row.after_docks = row.docks + row.assigned_pickup - row.assigned_delivery;
    row.remaining_receiver_gap = Math.max(0, row.target_min_bikes - row.after_bikes);
    row.remaining_donor_gap = Math.max(0, row.after_bikes - row.target_max_bikes);
    row.reason = row.request ? 'below target; receive candidate' : row.offer ? 'above target; release candidate' :
      row.bikes < row.target_min_bikes ? 'below target; no feasible qualifying delivery' :
      row.bikes > row.target_max_bikes ? 'above target; no feasible qualifying pickup' : 'within target band';
  }
  return { mode: rehearsalMode ? 'simulated' : 'live', lookup, shift_move_limit: shiftMoveLimit, requested, offered, moves, pickups, deliveries, recommendation: moves ? 'review transfer plan' : 'no feasible transfer', receiver_order: receivers.map(row => row.station_id), donor_order: donors.map(row => row.station_id), transfers, stations };
}
