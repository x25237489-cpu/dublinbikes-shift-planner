import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseCsvLine } from './auditDublinbikes2025.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const processed = path.join(root, 'data', 'processed');
const auditFeed = path.join(root, 'data', 'audit', 'live_station_snapshot_2026-12-02.geojson');
const pilotIds = new Set(['10', '61', '65', '86', '89', '90', '93', '100']);

function readCsv(file) {
  const lines = fs.readFileSync(file, 'utf8').trimEnd().split(/\r?\n/);
  const headers = parseCsvLine(lines.shift().replace(/^\uFEFF/, '')).fields;
  return lines.map(line => {
    const values = parseCsvLine(line).fields;
    if (values.length !== headers.length) throw new Error(`CSV width mismatch: ${file}`);
    return Object.fromEntries(headers.map((key, index) => [key, values[index]]));
  });
}

function nearestRank(sorted, proportion) {
  return sorted[Math.ceil(proportion * sorted.length) - 1];
}

export function deriveRiskThresholds2025() {
  const historical = readCsv(path.join(processed, 'station_exposure_2025.csv'));
  const bins = readCsv(path.join(processed, 'station_time_exposure_2025.csv'));
  const features = JSON.parse(fs.readFileSync(auditFeed, 'utf8')).features;
  const live = new Map(features.map(feature => [String(feature.properties.station_id), feature.properties]));
  const eligible = new Set(historical.filter(row => {
    const current = live.get(row.station_id);
    return current && Number(row.valid_days) >= 350 && Number(row.valid_rows) >= 50_000 &&
      current.name === row.name && Number(current.capacity) === Number(row.reported_capacity);
  }).map(row => row.station_id));
  const qualified = bins.filter(row => eligible.has(row.station_id) && Number(row.snapshots) >= 100);
  if (eligible.size !== 110 || qualified.length !== 21_120) throw new Error(`Unexpected eligible pool: ${eligible.size} stations, ${qualified.length} bins`);
  const bike = qualified.map(row => Number(row.low_bike_snapshot_pct)).sort((a, b) => a - b);
  const dock = qualified.map(row => Number(row.low_dock_snapshot_pct)).sort((a, b) => a - b);
  const thresholds = {
    source: 'All 2025 valid station-status snapshots; station-season-day-type-recorded-hour bins',
    coverage_screen: 'Matched to 2026-12-02 live audit snapshot by station_id, name and capacity; >=350 valid days and >=50000 valid snapshots in 2025; >=100 valid snapshots per bin',
    near_low_definition: 'Available bikes or free docks <=10% of reported capacity; 10% is analyst judgement',
    percentile_rule: 'Equal weight per eligible station-time bin; nearest-rank 75th and 90th percentiles. Choosing these percentiles is a policy judgement; their numerical values are data-derived.',
    eligible_stations: eligible.size,
    eligible_bins: qualified.length,
    high_risk_at_or_above_pct: {
      low_bikes: nearestRank(bike, .75),
      low_free_docks: nearestRank(dock, .75),
    },
    critical_risk_at_or_above_pct: {
      low_bikes: nearestRank(bike, .90),
      low_free_docks: nearestRank(dock, .90),
    },
    pilot_station_ids: [...pilotIds].sort((a, b) => Number(a) - Number(b)),
  };
  fs.writeFileSync(path.join(processed, 'risk_thresholds_2025.json'), JSON.stringify(thresholds, null, 2) + '\n');
  const pilot = qualified.filter(row => pilotIds.has(row.station_id));
  if (pilot.length !== pilotIds.size * 4 * 2 * 24) throw new Error(`Incomplete pilot bins: ${pilot.length}`);
  const columns = ['station_id', 'season', 'day_type', 'hour', 'snapshots', 'low_bike_snapshots', 'low_bike_snapshot_pct', 'bike_risk', 'low_dock_snapshots', 'low_dock_snapshot_pct', 'dock_risk'];
  const risk = (value, high, critical) => value >= critical ? 'critical' : value >= high ? 'high' : 'below_high';
  const lines = [columns.join(',')];
  for (const row of pilot) {
    lines.push([
      row.station_id, row.season, row.day_type, row.hour, row.snapshots,
      row.low_bike_snapshots, row.low_bike_snapshot_pct,
      risk(Number(row.low_bike_snapshot_pct), thresholds.high_risk_at_or_above_pct.low_bikes, thresholds.critical_risk_at_or_above_pct.low_bikes),
      row.low_dock_snapshots, row.low_dock_snapshot_pct,
      risk(Number(row.low_dock_snapshot_pct), thresholds.high_risk_at_or_above_pct.low_free_docks, thresholds.critical_risk_at_or_above_pct.low_free_docks),
    ].join(','));
  }
  fs.writeFileSync(path.join(processed, 'pilot_risk_bins_2025.csv'), lines.join('\n') + '\n');
  return thresholds;
}
