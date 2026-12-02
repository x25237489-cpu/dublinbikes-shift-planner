import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseCsvLine } from './auditDublinbikes2025.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const processed = path.join(root, 'data', 'processed');
const destination = path.join(root, 'site', 'worker', 'data.js');

function readCsv(name) {
  const [header, ...lines] = fs.readFileSync(path.join(processed, name), 'utf8').trimEnd().split(/\r?\n/);
  const keys = parseCsvLine(header).fields;
  return lines.map(line => {
    const values = parseCsvLine(line).fields;
    if (values.length !== keys.length) throw new Error(`CSV width mismatch: ${name}`);
    return Object.fromEntries(keys.map((key, index) => [key, values[index]]));
  });
}

const pilotIds = new Set(['10', '61', '65', '86', '89', '90', '93', '100']);
const stations = Object.fromEntries(readCsv('station_exposure_2025.csv')
  .filter(row => pilotIds.has(row.station_id))
  .map(row => [row.station_id, { name: row.name, capacity: Number(row.reported_capacity), validDays: Number(row.valid_days) }]));
const risks = new Map(readCsv('pilot_risk_bins_2025.csv').map(row => [
  `${row.station_id}|${row.season}|${row.day_type}|${row.hour}`,
  [Number(row.snapshots), Number(row.low_bike_snapshots), Number(row.low_dock_snapshots)],
]));
const bins = Object.fromEntries(readCsv('pilot_inventory_targets_2025.csv').map(row => {
  const key = `${row.station_id}|${row.season}|${row.day_type}|${row.hour}`;
  const risk = risks.get(key);
  if (!risk || risk[0] !== Number(row.valid_snapshots)) throw new Error(`Unmatched bin ${key}`);
  return [key, [...risk, Number(row.capacity), Number(row.historical_median_bikes), Number(row.judged_reserve_each_side), Number(row.target_min_bikes), Number(row.target_max_bikes)]];
}));
if (Object.keys(stations).length !== 8 || Object.keys(bins).length !== 1536) throw new Error('Unexpected public summary size');
const thresholds = JSON.parse(fs.readFileSync(path.join(processed, 'risk_thresholds_2025.json'), 'utf8'));
const content = `// Generated from all twelve 2025 Smart Dublin CSV files. Run node scripts/buildWorkerData.mjs.\n` +
  `export const stationHistory = ${JSON.stringify(stations)};\n` +
  `// Each bin: [valid snapshots, low-bike snapshots, low-free-dock snapshots, capacity, lower median bikes, judged reserve, target minimum, target maximum].\n` +
  `export const historicalBins = ${JSON.stringify(bins)};\n` +
  `export const riskThresholds = ${JSON.stringify({ high: thresholds.high_risk_at_or_above_pct, critical: thresholds.critical_risk_at_or_above_pct })};\n`;
fs.mkdirSync(path.dirname(destination), { recursive: true });
fs.writeFileSync(destination, content);
if (typeof process !== 'undefined') process.stdout.write(`Generated ${Object.keys(bins).length} public bins\n`);
export { bins };
