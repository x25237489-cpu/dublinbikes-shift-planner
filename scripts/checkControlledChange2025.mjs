import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseCsvLine } from './auditDublinbikes2025.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export function checkControlledChange2025() {
  const file = path.join(root, 'data', 'processed', 'station_time_exposure_2025.csv');
  const [header, ...lines] = fs.readFileSync(file, 'utf8').trimEnd().split(/\r?\n/);
  const keys = parseCsvLine(header).fields;
  const groups = new Map();
  for (const line of lines) {
    const values = parseCsvLine(line).fields;
    const row = Object.fromEntries(keys.map((key, index) => [key, values[index]]));
    if (row.season === 'winter' || !['61', '90', '100'].includes(row.station_id)) continue;
    let group = null;
    if (row.station_id === '61' || row.station_id === '100') group = `${row.station_id}|nonwinter_all`;
    else if (row.day_type === 'weekday' && [7, 8, 9].includes(Number(row.hour))) group = '90|weekday_recorded_07_09';
    else if (row.day_type === 'weekday' && [17, 18, 19].includes(Number(row.hour))) group = '90|weekday_recorded_17_19';
    if (!group) continue;
    if (!groups.has(group)) groups.set(group, { valid_snapshots: 0, low_bike_snapshots: 0, low_dock_snapshots: 0 });
    const target = groups.get(group);
    target.valid_snapshots += Number(row.snapshots);
    target.low_bike_snapshots += Number(row.low_bike_snapshots);
    target.low_dock_snapshots += Number(row.low_dock_snapshots);
  }
  const result = Object.fromEntries([...groups].map(([key, counts]) => [key, {
    ...counts,
    low_bike_pct: 100 * counts.low_bike_snapshots / counts.valid_snapshots,
    low_dock_pct: 100 * counts.low_dock_snapshots / counts.valid_snapshots,
  }]));
  const early = result['90|weekday_recorded_07_09'];
  const late = result['90|weekday_recorded_17_19'];
  result.prediction_checks = {
    station_61_nonwinter_low_bike_above_60pct: result['61|nonwinter_all'].low_bike_pct > 60,
    station_100_nonwinter_low_dock_above_30pct: result['100|nonwinter_all'].low_dock_pct > 30,
    station_90_evening_minus_morning_at_least_40pp: late.low_bike_pct - early.low_bike_pct >= 40,
    station_90_evening_minus_morning_pp: late.low_bike_pct - early.low_bike_pct,
  };
  fs.writeFileSync(path.join(root, 'data', 'processed', 'controlled_change_result_2025.json'), JSON.stringify(result, null, 2) + '\n');
  return result;
}
