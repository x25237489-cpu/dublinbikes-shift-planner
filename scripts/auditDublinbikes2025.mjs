import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';

export const expectedHeader = [
  'system_id', 'last_reported', 'station_id', 'num_bikes_available',
  'num_docks_available', 'is_installed', 'is_renting', 'is_returning',
  'name', 'short_name', 'address', 'lat', 'lon', 'region_id', 'capacity',
];

export function parseCsvLine(line) {
  const fields = [];
  let value = '';
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (quoted && line[i + 1] === '"') { value += '"'; i++; }
      else quoted = !quoted;
    } else if (ch === ',' && !quoted) {
      fields.push(value);
      value = '';
    } else {
      value += ch;
    }
  }
  fields.push(value);
  return { fields, quoted };
}

function numericValue(text) {
  if (text === '') return NaN;
  return Number(text);
}

function increment(object, key) {
  object[key] = (object[key] ?? 0) + 1;
}

export async function auditDublinbikes2025(directory) {
  const manifest = JSON.parse(fs.readFileSync(path.join(directory, 'download_manifest.json'), 'utf8').replace(/^\uFEFF/, ''));
  if (manifest.length !== 12) throw new Error(`Expected 12 files, got ${manifest.length}`);

  const months = [];
  const annualStations = new Map();
  let annualRows = 0;

  for (const entry of manifest) {
    const filePath = path.join(directory, entry.filename);
    const month = entry.month;
    const report = {
      month,
      filename: entry.filename,
      rows: 0,
      first_timestamp: null,
      last_timestamp: null,
      distinct_stations: 0,
      observed_days: 0,
      rows_by_day: {},
      malformed_rows: 0,
      malformed_timestamps: 0,
      out_of_month_rows: 0,
      missing_station_ids: 0,
      duplicate_station_timestamps: 0,
      out_of_order_station_timestamps: 0,
      gaps_over_30_minutes: 0,
      largest_station_gap_minutes: 0,
      negative_bike_or_dock_rows: 0,
      bike_or_dock_exceeds_capacity_rows: 0,
      bikes_plus_docks_exceeds_capacity_rows: 0,
      nonpositive_capacity_rows: 0,
      not_installed_rows: 0,
      not_renting_rows: 0,
      not_returning_rows: 0,
      stations: {},
    };

    const seenKeys = new Set();
    const stationLastTime = new Map();
    const stream = fs.createReadStream(filePath, { encoding: 'utf8' });
    const lines = readline.createInterface({ input: stream, crlfDelay: Infinity });
    let headerSeen = false;

    for await (const line of lines) {
      if (!headerSeen) {
        headerSeen = true;
        const header = parseCsvLine(line.replace(/^\uFEFF/, '')).fields;
        if (header.join('|') !== expectedHeader.join('|')) {
          throw new Error(`Unexpected header in ${entry.filename}: ${header.join(',')}`);
        }
        continue;
      }
      if (!line) continue;
      report.rows++;
      const { fields, quoted } = parseCsvLine(line);
      if (quoted || fields.length !== expectedHeader.length) {
        report.malformed_rows++;
        continue;
      }

      const timestamp = fields[1];
      const stationId = fields[2];
      const bikes = numericValue(fields[3]);
      const docks = numericValue(fields[4]);
      const capacity = numericValue(fields[14]);

      if (!/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(timestamp)) {
        report.malformed_timestamps++;
        continue;
      }
      if (timestamp.slice(0, 7) !== month) report.out_of_month_rows++;
      const day = timestamp.slice(0, 10);
      increment(report.rows_by_day, day);
      if (report.first_timestamp === null || timestamp < report.first_timestamp) report.first_timestamp = timestamp;
      if (report.last_timestamp === null || timestamp > report.last_timestamp) report.last_timestamp = timestamp;
      if (!stationId) { report.missing_station_ids++; continue; }

      const key = `${stationId}|${timestamp}`;
      if (seenKeys.has(key)) report.duplicate_station_timestamps++;
      else seenKeys.add(key);

      let station = report.stations[stationId];
      if (!station) {
        station = report.stations[stationId] = {
          id: stationId, name: fields[8], rows: 0,
          first_timestamp: timestamp, last_timestamp: timestamp,
          min_capacity: null, max_capacity: null,
          not_renting_rows: 0, not_returning_rows: 0,
        };
      }
      station.rows++;
      if (timestamp < station.first_timestamp) station.first_timestamp = timestamp;
      if (timestamp > station.last_timestamp) station.last_timestamp = timestamp;
      if (Number.isFinite(capacity)) {
        if (station.min_capacity === null || capacity < station.min_capacity) station.min_capacity = capacity;
        if (station.max_capacity === null || capacity > station.max_capacity) station.max_capacity = capacity;
      }

      const previous = stationLastTime.get(stationId);
      const currentMs = Date.parse(timestamp.replace(' ', 'T') + 'Z');
      if (previous !== undefined) {
        const gapMinutes = (currentMs - previous) / 60000;
        if (gapMinutes < 0) report.out_of_order_station_timestamps++;
        if (gapMinutes > 30) {
          report.gaps_over_30_minutes++;
          if (gapMinutes > report.largest_station_gap_minutes) report.largest_station_gap_minutes = gapMinutes;
        }
      }
      stationLastTime.set(stationId, currentMs);

      if (bikes < 0 || docks < 0) report.negative_bike_or_dock_rows++;
      if (!(capacity > 0)) report.nonpositive_capacity_rows++;
      if (Number.isFinite(capacity) && (bikes > capacity || docks > capacity)) report.bike_or_dock_exceeds_capacity_rows++;
      if (Number.isFinite(capacity) && bikes + docks > capacity) report.bikes_plus_docks_exceeds_capacity_rows++;
      if (fields[5].toLowerCase() !== 'true') report.not_installed_rows++;
      if (fields[6].toLowerCase() !== 'true') { report.not_renting_rows++; station.not_renting_rows++; }
      if (fields[7].toLowerCase() !== 'true') { report.not_returning_rows++; station.not_returning_rows++; }

      let annual = annualStations.get(stationId);
      if (!annual) {
        annual = { id: stationId, name: fields[8], rows: 0, months: [], min_capacity: null, max_capacity: null };
        annualStations.set(stationId, annual);
      }
      annual.rows++;
      if (!annual.months.includes(month)) annual.months.push(month);
      if (Number.isFinite(capacity)) {
        if (annual.min_capacity === null || capacity < annual.min_capacity) annual.min_capacity = capacity;
        if (annual.max_capacity === null || capacity > annual.max_capacity) annual.max_capacity = capacity;
      }
    }

    report.distinct_stations = Object.keys(report.stations).length;
    report.observed_days = Object.keys(report.rows_by_day).length;
    report.stations = Object.values(report.stations).sort((a, b) => Number(a.id) - Number(b.id));
    report.rows_by_day = Object.fromEntries(Object.entries(report.rows_by_day).sort(([a], [b]) => a.localeCompare(b)));
    months.push(report);
    annualRows += report.rows;
  }

  const annual = {
    audit_utc: new Date().toISOString(),
    source: 'Dublin City Council / Smart Dublin 2025 monthly station-status CSV files',
    note: 'Timestamp gaps are calculated as if the CSV wall-clock timestamps were UTC; confirm their timezone before final analysis.',
    total_rows: annualRows,
    distinct_stations: annualStations.size,
    months,
    stations: [...annualStations.values()].sort((a, b) => Number(a.id) - Number(b.id)),
  };
  return annual;
}

if (typeof process !== 'undefined' && process.argv[1] &&
    path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const directory = path.resolve(process.argv[2] ?? path.join('data', 'raw', 'dublinbikes_2025'));
  const output = path.resolve(process.argv[3] ?? path.join('data', 'audit', 'dublinbikes_2025_audit.json'));
  const audit = await auditDublinbikes2025(directory);
  fs.mkdirSync(path.dirname(output), { recursive: true });
  fs.writeFileSync(output, JSON.stringify(audit, null, 2));
  process.stdout.write(`Audited ${audit.total_rows} rows across ${audit.months.length} files; saved ${output}\n`);
}
