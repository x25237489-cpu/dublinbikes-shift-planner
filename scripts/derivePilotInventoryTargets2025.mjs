import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';
import { parseCsvLine, expectedHeader } from './auditDublinbikes2025.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const raw = path.join(root, 'data', 'raw', 'dublinbikes_2025');
const processed = path.join(root, 'data', 'processed');
const pilotIds = new Set(['10', '61', '65', '86', '89', '90', '93', '100']);
const season = month => month === 12 || month <= 2 ? 'winter' : month <= 5 ? 'spring' : month <= 8 ? 'summer' : 'autumn';

export async function derivePilotInventoryTargets2025() {
  const manifest = JSON.parse(fs.readFileSync(path.join(raw, 'download_manifest.json'), 'utf8').replace(/^\uFEFF/, ''));
  const bins = new Map();
  let validPilotSnapshots = 0;
  for (const entry of manifest) {
    const lines = readline.createInterface({ input: fs.createReadStream(path.join(raw, entry.filename), { encoding: 'utf8' }), crlfDelay: Infinity });
    let first = true;
    for await (const line of lines) {
      if (first) {
        first = false;
        if (parseCsvLine(line.replace(/^\uFEFF/, '')).fields.join('|') !== expectedHeader.join('|')) throw new Error(`Unexpected header: ${entry.filename}`);
        continue;
      }
      if (!line) continue;
      const parsed = parseCsvLine(line);
      if (parsed.quoted || parsed.fields.length !== expectedHeader.length) throw new Error(`Malformed row: ${entry.filename}`);
      const x = parsed.fields;
      const id = x[2];
      if (!pilotIds.has(id)) continue;
      const bikes = Number(x[3]);
      const docks = Number(x[4]);
      const capacity = Number(x[14]);
      if (x[5] !== 'true' || x[6] !== 'true' || x[7] !== 'true' ||
          !Number.isInteger(capacity) || capacity <= 0 || !Number.isInteger(bikes) || !Number.isInteger(docks) ||
          bikes < 0 || docks < 0 || bikes > capacity || docks > capacity || bikes + docks > capacity ||
          (bikes === 0 && docks === 0)) continue;
      const time = new Date(x[1].replace(' ', 'T') + 'Z');
      if (Number.isNaN(time.getTime())) throw new Error(`Bad timestamp: ${x[1]}`);
      const key = `${id}|${season(time.getUTCMonth() + 1)}|${time.getUTCDay() === 0 || time.getUTCDay() === 6 ? 'weekend' : 'weekday'}|${time.getUTCHours()}`;
      if (!bins.has(key)) bins.set(key, { station_id: id, season: season(time.getUTCMonth() + 1), day_type: time.getUTCDay() === 0 || time.getUTCDay() === 6 ? 'weekend' : 'weekday', hour: time.getUTCHours(), capacity, valid_snapshots: 0, histogram: Array(capacity + 1).fill(0) });
      const bin = bins.get(key);
      if (bin.capacity !== capacity) throw new Error(`Capacity changed for ${key}`);
      bin.valid_snapshots++;
      bin.histogram[bikes]++;
      validPilotSnapshots++;
    }
  }
  const riskLines = fs.readFileSync(path.join(processed, 'pilot_risk_bins_2025.csv'), 'utf8').trimEnd().split(/\r?\n/);
  const riskHeader = parseCsvLine(riskLines.shift()).fields;
  const riskCounts = new Map(riskLines.map(line => {
    const cells = parseCsvLine(line).fields;
    const row = Object.fromEntries(riskHeader.map((h, i) => [h, cells[i]]));
    return [`${row.station_id}|${row.season}|${row.day_type}|${row.hour}`, Number(row.snapshots)];
  }));
  if (bins.size !== 1536 || riskCounts.size !== bins.size) throw new Error(`Missing bins: ${bins.size} targets vs ${riskCounts.size} risks`);
  const headers = ['station_id', 'season', 'day_type', 'hour', 'valid_snapshots', 'capacity', 'historical_median_bikes', 'judged_reserve_each_side', 'judged_half_width', 'target_min_bikes', 'target_max_bikes'];
  const rows = [headers.join(',')];
  for (const [key, bin] of [...bins].sort((a, b) => Number(a[1].station_id) - Number(b[1].station_id) || a[0].localeCompare(b[0]))) {
    if (bin.valid_snapshots !== riskCounts.get(key)) throw new Error(`Snapshot mismatch for ${key}`);
    const rank = Math.ceil(bin.valid_snapshots / 2);
    let cumulative = 0;
    let median = null;
    for (let bikes = 0; bikes < bin.histogram.length; bikes++) {
      cumulative += bin.histogram[bikes];
      if (cumulative >= rank) { median = bikes; break; }
    }
    const reserve = Math.ceil(0.20 * bin.capacity);
    const width = Math.max(1, Math.ceil(0.05 * bin.capacity));
    const center = Math.max(reserve, Math.min(bin.capacity - reserve, median));
    const low = Math.max(reserve, center - width);
    const high = Math.min(bin.capacity - reserve, center + width);
    rows.push([bin.station_id, bin.season, bin.day_type, bin.hour, bin.valid_snapshots, bin.capacity, median, reserve, width, low, high].join(','));
  }
  fs.writeFileSync(path.join(processed, 'pilot_inventory_targets_2025.csv'), rows.join('\n') + '\n');
  return { bins: bins.size, valid_pilot_snapshots: validPilotSnapshots };
}
