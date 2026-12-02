import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';
import { parseCsvLine, expectedHeader } from './auditDublinbikes2025.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const input = path.join(root, 'data', 'raw', 'dublinbikes_2025');
const output = path.join(root, 'data', 'processed');
const fractions = [0, 0.05, 0.10, 0.15, 0.20];
const windows = ['all', 'weekday_07_09', 'weekday_17_19'];

export async function checkThresholdSensitivity2025() {
  const manifest = JSON.parse(fs.readFileSync(path.join(input, 'download_manifest.json'), 'utf8').replace(/^\uFEFF/, ''));
  const exposure = new Map();
  let validTotal = 0;
  for (const entry of manifest) {
    const stream = readline.createInterface({ input: fs.createReadStream(path.join(input, entry.filename), { encoding: 'utf8' }), crlfDelay: Infinity });
    let first = true;
    for await (const line of stream) {
      if (first) {
        first = false;
        if (parseCsvLine(line.replace(/^\uFEFF/, '')).fields.join('|') !== expectedHeader.join('|')) throw new Error(`Unexpected header: ${entry.filename}`);
        continue;
      }
      if (!line) continue;
      const parsed = parseCsvLine(line);
      if (parsed.quoted || parsed.fields.length !== expectedHeader.length) throw new Error(`Malformed row: ${entry.filename}`);
      const x = parsed.fields;
      const bikes = Number(x[3]);
      const docks = Number(x[4]);
      const capacity = Number(x[14]);
      const badStatus = x[5] !== 'true' || x[6] !== 'true' || x[7] !== 'true';
      const badCapacity = !Number.isInteger(capacity) || capacity <= 0;
      const badCount = !Number.isInteger(bikes) || !Number.isInteger(docks) || bikes < 0 || docks < 0 || bikes > capacity || docks > capacity;
      if (badStatus || badCapacity || badCount || bikes + docks > capacity || (bikes === 0 && docks === 0)) continue;
      validTotal++;
      const timestamp = new Date(x[1].replace(' ', 'T') + 'Z');
      if (Number.isNaN(timestamp.getTime())) throw new Error(`Bad timestamp: ${x[1]}`);
      const weekday = timestamp.getUTCDay() > 0 && timestamp.getUTCDay() < 6;
      const hour = timestamp.getUTCHours();
      const applicable = ['all'];
      if (weekday && hour >= 7 && hour <= 9) applicable.push('weekday_07_09');
      if (weekday && hour >= 17 && hour <= 19) applicable.push('weekday_17_19');
      for (const window of applicable) {
        const key = `${x[2]}|${window}`;
        if (!exposure.has(key)) exposure.set(key, { station_id: x[2], window, valid_snapshots: 0, low_bikes: fractions.map(() => 0), low_docks: fractions.map(() => 0) });
        const item = exposure.get(key);
        item.valid_snapshots++;
        for (let i = 0; i < fractions.length; i++) {
          if (bikes / capacity <= fractions[i]) item.low_bikes[i]++;
          if (docks / capacity <= fractions[i]) item.low_docks[i]++;
        }
      }
    }
  }
  const allCount = [...exposure.values()].filter(x => x.window === 'all').reduce((n, x) => n + x.valid_snapshots, 0);
  if (validTotal !== 7_309_767 || allCount !== validTotal) throw new Error(`Reconciliation failed: ${validTotal}, ${allCount}`);
  const rows = [...exposure.values()].sort((a, b) => Number(a.station_id) - Number(b.station_id) || windows.indexOf(a.window) - windows.indexOf(b.window));
  const columns = ['station_id', 'window', 'valid_snapshots'];
  for (const fraction of fractions) columns.push(`low_bikes_${Math.round(fraction * 100)}pct_n`, `low_bikes_${Math.round(fraction * 100)}pct_share`, `low_docks_${Math.round(fraction * 100)}pct_n`, `low_docks_${Math.round(fraction * 100)}pct_share`);
  const lines = [columns.join(',')];
  for (const item of rows) {
    const record = [item.station_id, item.window, item.valid_snapshots];
    for (let i = 0; i < fractions.length; i++) record.push(item.low_bikes[i], item.low_bikes[i] / item.valid_snapshots, item.low_docks[i], item.low_docks[i] / item.valid_snapshots);
    lines.push(record.join(','));
  }
  const result = path.join(output, 'threshold_sensitivity_2025.csv');
  fs.writeFileSync(result, lines.join('\n') + '\n');
  return { file: result, valid_snapshots: validTotal, station_windows: rows.length, fractions };
}
