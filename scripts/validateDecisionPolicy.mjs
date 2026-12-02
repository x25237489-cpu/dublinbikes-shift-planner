import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { evaluateDecisionPolicy } from './evaluateDecisionPolicy.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const geo = JSON.parse(fs.readFileSync(path.join(root, 'data', 'audit', 'live_station_snapshot_2026-12-02.geojson'), 'utf8'));
const ids = ['10', '61', '65', '86', '89', '90', '93', '100'];
const nowEpochSeconds = 1796246249; // captured file creation time: 2026-12-02 21:17:29 UTC
const makeRows = () => ids.map(id => ({
  station_id: id, name: geo.features.find(feature => String(feature.properties.station_id) === id).properties.name,
  enabled: true, dispatcher_hold: false, note: '', max_pickup: 12, max_delivery: 12,
  rehearsal_bikes: '', rehearsal_docks: '',
}));
const evaluate = (options = {}) => evaluateDecisionPolicy({ liveFeatures: options.liveFeatures ?? geo.features, sheetRows: options.sheetRows ?? makeRows(), shiftMoveLimit: options.shiftMoveLimit ?? 12, nowEpochSeconds, rehearsalMode: options.rehearsalMode ?? false });

function verifyPhysical(result) {
  assert.equal(result.pickups, result.deliveries);
  assert.equal(result.moves, result.pickups);
  assert.ok(result.moves <= result.shift_move_limit);
  for (const row of result.stations.filter(row => !row.excluded_reason)) {
    const reserve = Math.ceil(.20 * row.capacity);
    const afterBikes = row.bikes - row.assigned_pickup + row.assigned_delivery;
    const afterDocks = row.docks + row.assigned_pickup - row.assigned_delivery;
    assert.ok(afterBikes >= 0 && afterBikes <= row.capacity);
    assert.ok(afterDocks >= 0 && afterDocks <= row.capacity);
    assert.ok(row.assigned_pickup <= row.offer && row.assigned_delivery <= row.request);
    if (row.assigned_pickup) assert.ok(afterBikes >= reserve && afterDocks >= row.docks, `Donor feasibility failed: ${row.station_id}`);
    if (row.assigned_delivery) assert.ok(afterDocks >= reserve && afterBikes >= row.bikes, `Receiver feasibility failed: ${row.station_id}`);
  }
}

const baseline = evaluate();
verifyPhysical(baseline);
assert.equal(baseline.moves, 12);
assert.deepEqual(baseline.receiver_order, ['89', '61', '65', '90']);
assert.deepEqual(baseline.donor_order, ['100', '86', '93', '10']);
assert.deepEqual(baseline.transfers, [
  { from_station_id: '100', to_station_id: '89', bikes: 5 },
  { from_station_id: '86', to_station_id: '61', bikes: 5 },
  { from_station_id: '86', to_station_id: '65', bikes: 1 },
  { from_station_id: '86', to_station_id: '90', bikes: 1 },
]);

const limited = evaluate({ shiftMoveLimit: 4 });
verifyPhysical(limited);
assert.deepEqual(limited.transfers, [{ from_station_id: '100', to_station_id: '89', bikes: 4 }]);

const rehearsalRows = makeRows();
const station89 = rehearsalRows.find(row => row.station_id === '89');
station89.rehearsal_bikes = 12;
station89.rehearsal_docks = 28;
const rehearsal = evaluate({ sheetRows: rehearsalRows, rehearsalMode: true });
verifyPhysical(rehearsal);
assert.equal(rehearsal.mode, 'simulated');
assert.equal(rehearsal.moves, 9);
assert.equal(rehearsal.stations.find(row => row.station_id === '89').assigned_delivery, 0);

const staleFeatures = structuredClone(geo.features);
staleFeatures.find(feature => String(feature.properties.station_id) === '100').properties.last_reported = nowEpochSeconds - 901;
const stale = evaluate({ liveFeatures: staleFeatures });
verifyPhysical(stale);
assert.equal(stale.stations.find(row => row.station_id === '100').excluded_reason, 'stale or future-dated live reading');
assert.equal(stale.moves, 12);

const heldRows = makeRows();
heldRows.find(row => row.station_id === '100').dispatcher_hold = true;
const held = evaluate({ sheetRows: heldRows });
verifyPhysical(held);
assert.equal(held.stations.find(row => row.station_id === '100').excluded_reason, 'disabled or dispatcher hold');

const incompleteRows = makeRows();
incompleteRows.find(row => row.station_id === '89').rehearsal_bikes = 12;
const incomplete = evaluate({ sheetRows: incompleteRows, rehearsalMode: true });
verifyPhysical(incomplete);
assert.equal(incomplete.stations.find(row => row.station_id === '89').excluded_reason, 'incomplete rehearsal override pair');

const duplicateRows = makeRows();
duplicateRows.push({ ...duplicateRows[0] });
assert.throws(() => evaluate({ sheetRows: duplicateRows }), /Duplicate Sheet station_id/);

const result = {
  snapshot_capture_utc: '2026-12-02T21:17:29Z',
  inputs: 'Captured Smart Dublin GeoJSON; hypothetical shift limit and station caps; source-recorded winter weekday 21:00 bin',
  baseline: { requested: baseline.requested, offered: baseline.offered, moves: baseline.moves, receiver_order: baseline.receiver_order, donor_order: baseline.donor_order, transfers: baseline.transfers, aging_stations: baseline.stations.filter(row => row.freshness === 'aging-review').map(row => row.station_id) },
  limit_four: { moves: limited.moves, transfers: limited.transfers },
  rehearsal_station_89_12_bikes_28_docks: { moves: rehearsal.moves, transfers: rehearsal.transfers },
  stale_station_100: { moves: stale.moves, excluded_reason: stale.stations.find(row => row.station_id === '100').excluded_reason, transfers: stale.transfers },
  hold_station_100: { moves: held.moves, excluded_reason: held.stations.find(row => row.station_id === '100').excluded_reason },
  incomplete_override_station_89: { excluded_reason: incomplete.stations.find(row => row.station_id === '89').excluded_reason },
  duplicate_id: 'Rejected before calculation',
  assertions: 'All cases balanced and within shift, station cap and bike/dock capacity. Donors retain the judged bike reserve; recipients retain the judged free-dock reserve. Partial moves can leave a shortage and must display it. Expected priorities and overrides matched.',
};
fs.writeFileSync(path.join(root, 'data', 'processed', 'policy_validation_2026-12-02.json'), JSON.stringify(result, null, 2) + '\n');
if (typeof process !== 'undefined') process.stdout.write('Decision Policy validation passed\n');
export { result };
