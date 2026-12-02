import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';
import { parseCsvLine, expectedHeader } from './auditDublinbikes2025.mjs';

// Exploratory definition only. Final action thresholds belong in the Decision Policy.
const LOW_FRACTION = 0.10;
const MAX_INTERVAL_MINUTES = 15;
const MS_PER_MINUTE = 60_000;
const MS_PER_HOUR = 3_600_000;

function season(monthNumber) {
  if ([12, 1, 2].includes(monthNumber)) return 'winter';
  if ([3, 4, 5].includes(monthNumber)) return 'spring';
  if ([6, 7, 8].includes(monthNumber)) return 'summer';
  return 'autumn';
}

function newExposure() {
  return {
    snapshots: 0, low_bike_snapshots: 0, low_dock_snapshots: 0,
    zero_bike_snapshots: 0, zero_dock_snapshots: 0,
    minutes: 0, low_bike_minutes: 0, low_dock_minutes: 0,
    zero_bike_minutes: 0, zero_dock_minutes: 0,
  };
}

function addSnapshot(target, row) {
  target.snapshots++;
  if (row.lowBikes) target.low_bike_snapshots++;
  if (row.lowDocks) target.low_dock_snapshots++;
  if (row.bikes === 0) target.zero_bike_snapshots++;
  if (row.docks === 0) target.zero_dock_snapshots++;
}

function addExposure(target, minutes, row) {
  target.minutes += minutes;
  if (row.lowBikes) target.low_bike_minutes += minutes;
  if (row.lowDocks) target.low_dock_minutes += minutes;
  if (row.bikes === 0) target.zero_bike_minutes += minutes;
  if (row.docks === 0) target.zero_dock_minutes += minutes;
}

function csvEscape(value) {
  const text = String(value ?? '');
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

function writeCsv(file, rows, columns) {
  const stream = fs.createWriteStream(file, { encoding: 'utf8' });
  stream.write(columns.join(',') + '\n');
  for (const row of rows) stream.write(columns.map(key => csvEscape(row[key])).join(',') + '\n');
  stream.end();
  return new Promise((resolve, reject) => {
    stream.on('finish', resolve);
    stream.on('error', reject);
  });
}

export async function analyzeDublinbikes2025(inputDirectory, outputDirectory, selectedMonth = null) {
  const allFiles = JSON.parse(fs.readFileSync(path.join(inputDirectory, 'download_manifest.json'), 'utf8').replace(/^\uFEFF/, ''));
  if (allFiles.length !== 12) throw new Error('Expected twelve monthly CSV files.');
  const manifest = selectedMonth ? allFiles.filter(x => x.month === selectedMonth) : allFiles;
  if (selectedMonth && manifest.length !== 1) throw new Error(`Unknown month: ${selectedMonth}`);
  fs.mkdirSync(outputDirectory, { recursive: true });

  const report = {
    created_utc: new Date().toISOString(),
    source_files: manifest.map(x => x.filename),
    metric_definition: {
      primary_metric: 'For each station and period, valid low-availability snapshots divided by all valid snapshots. Report valid snapshot count and observed-day coverage beside the rate.',
      secondary_metric: 'Time-weighted exposure is retained only as a sensitivity check.',
      low_fraction_of_reported_capacity: LOW_FRACTION,
      interval_max_minutes: MAX_INTERVAL_MINUTES,
      interval_method: 'A valid snapshot is carried forward to the next reading of the same station only when the interval is >0 and <=15 minutes. Intervals are split at recorded clock-hour boundaries. No time is imputed across longer gaps.',
      timezone: 'CSV timestamps lack an explicit timezone. Hour/day/season are derived from the recorded clock time. Confirm timezone before final interpretation.',
      meaning: 'Exposure to low bike or dock availability, not observed unmet demand, trips, or causal benefit.',
    },
    reconciliation: {
      raw_rows: 0, raw_bike_total: 0, raw_dock_total: 0,
      invalid_status_rows: 0, invalid_capacity_rows: 0,
      invalid_bike_or_dock_rows: 0, invalid_total_exceeds_capacity_rows: 0,
      zero_bikes_and_docks_rows: 0,
      excluded_rows_union: 0,
      valid_rows: 0, valid_bike_total: 0, valid_dock_total: 0,
      by_month: [],
    },
    intervals: {
      eligible_intervals: 0, eligible_minutes: 0,
      skipped_long_intervals: 0, skipped_long_minutes: 0,
      skipped_invalid_prior_intervals: 0,
      skipped_nonpositive_intervals: 0,
      interval_minutes_histogram: {},
    },
  };

  const stationMap = new Map();
  const previousByStation = new Map();
  const stationBins = new Map();
  const networkBins = new Map();

  function getStation(id, name, capacity, lat, lon) {
    let s = stationMap.get(id);
    if (!s) {
      s = {
        station_id: id, name, reported_capacity: capacity,
        raw_rows: 0, valid_rows: 0, valid_days: new Set(),
        raw_low_bike_snapshots: 0, raw_low_dock_snapshots: 0,
        names: new Set(), coordinates: new Set(),
        exposure: newExposure(),
      };
      stationMap.set(id, s);
    }
    s.names.add(name);
    s.coordinates.add(`${lat},${lon}`);
    return s;
  }

  function applyInterval(previous, nextMs, station) {
    const minutes = (nextMs - previous.timeMs) / MS_PER_MINUTE;
    if (minutes <= 0) { report.intervals.skipped_nonpositive_intervals++; return; }
    const bucket = String(minutes);
    report.intervals.interval_minutes_histogram[bucket] = (report.intervals.interval_minutes_histogram[bucket] ?? 0) + 1;
    if (!previous.valid) { report.intervals.skipped_invalid_prior_intervals++; return; }
    if (minutes > MAX_INTERVAL_MINUTES) {
      report.intervals.skipped_long_intervals++;
      report.intervals.skipped_long_minutes += minutes;
      return;
    }
    report.intervals.eligible_intervals++;
    report.intervals.eligible_minutes += minutes;
    let cursor = previous.timeMs;
    while (cursor < nextMs) {
      const end = Math.min(nextMs, (Math.floor(cursor / MS_PER_HOUR) + 1) * MS_PER_HOUR);
      const partMinutes = (end - cursor) / MS_PER_MINUTE;
      const recordedTime = new Date(cursor);
      const hour = recordedTime.getUTCHours();
      const day = recordedTime.getUTCDay();
      const dayType = day === 0 || day === 6 ? 'weekend' : 'weekday';
      const seasonName = season(recordedTime.getUTCMonth() + 1);
      const stationKey = `${previous.id}|${seasonName}|${dayType}|${hour}`;
      const networkKey = `${seasonName}|${dayType}|${hour}`;
      if (!stationBins.has(stationKey)) stationBins.set(stationKey, newExposure());
      if (!networkBins.has(networkKey)) networkBins.set(networkKey, newExposure());
      addExposure(stationBins.get(stationKey), partMinutes, previous);
      addExposure(networkBins.get(networkKey), partMinutes, previous);
      addExposure(station.exposure, partMinutes, previous);
      cursor = end;
    }
  }

  for (const entry of manifest) {
    const month = {
      month: entry.month,
      raw_rows: 0, raw_bike_total: 0, raw_dock_total: 0,
      excluded_rows_union: 0,
      valid_rows: 0, valid_bike_total: 0, valid_dock_total: 0,
    };
    const file = path.join(inputDirectory, entry.filename);
    const lines = readline.createInterface({ input: fs.createReadStream(file, { encoding: 'utf8' }), crlfDelay: Infinity });
    let headerSeen = false;
    for await (const line of lines) {
      if (!headerSeen) {
        headerSeen = true;
        const header = parseCsvLine(line.replace(/^\uFEFF/, '')).fields;
        if (header.join('|') !== expectedHeader.join('|')) throw new Error(`Unexpected header: ${entry.filename}`);
        continue;
      }
      if (!line) continue;
      const parsed = parseCsvLine(line);
      if (parsed.quoted || parsed.fields.length !== expectedHeader.length) throw new Error(`Malformed data row in ${entry.filename}`);
      const x = parsed.fields;
      const id = x[2];
      const timestamp = x[1];
      const timeMs = Date.parse(timestamp.replace(' ', 'T') + 'Z');
      const bikes = Number(x[3]);
      const docks = Number(x[4]);
      const capacity = Number(x[14]);
      if (!Number.isFinite(timeMs) || !id) throw new Error(`Missing timestamp or station in ${entry.filename}`);
      const station = getStation(id, x[8], capacity, x[11], x[12]);
      const raw = report.reconciliation;
      raw.raw_rows++; month.raw_rows++; station.raw_rows++;
      raw.raw_bike_total += bikes; month.raw_bike_total += bikes;
      raw.raw_dock_total += docks; month.raw_dock_total += docks;

      const badStatus = x[5] !== 'true' || x[6] !== 'true' || x[7] !== 'true';
      const badCapacity = !Number.isInteger(capacity) || capacity <= 0;
      const badCount = !Number.isInteger(bikes) || !Number.isInteger(docks) || bikes < 0 || docks < 0 || bikes > capacity || docks > capacity;
      const badTotal = bikes + docks > capacity;
      const zeroBikesAndDocks = bikes === 0 && docks === 0;
      if (badStatus) raw.invalid_status_rows++;
      if (badCapacity) raw.invalid_capacity_rows++;
      if (badCount) raw.invalid_bike_or_dock_rows++;
      if (badTotal) raw.invalid_total_exceeds_capacity_rows++;
      if (zeroBikesAndDocks) raw.zero_bikes_and_docks_rows++;
      const valid = !(badStatus || badCapacity || badCount || badTotal || zeroBikesAndDocks);
      if (!valid) { raw.excluded_rows_union++; month.excluded_rows_union++; }
      else {
        raw.valid_rows++; month.valid_rows++; station.valid_rows++;
        raw.valid_bike_total += bikes; month.valid_bike_total += bikes;
        raw.valid_dock_total += docks; month.valid_dock_total += docks;
        station.valid_days.add(timestamp.slice(0, 10));
        if (bikes / capacity <= LOW_FRACTION) station.raw_low_bike_snapshots++;
        if (docks / capacity <= LOW_FRACTION) station.raw_low_dock_snapshots++;
        const recordedTime = new Date(timeMs);
        const hour = recordedTime.getUTCHours();
        const day = recordedTime.getUTCDay();
        const dayType = day === 0 || day === 6 ? 'weekend' : 'weekday';
        const seasonName = season(recordedTime.getUTCMonth() + 1);
        const stationKey = `${id}|${seasonName}|${dayType}|${hour}`;
        const networkKey = `${seasonName}|${dayType}|${hour}`;
        if (!stationBins.has(stationKey)) stationBins.set(stationKey, newExposure());
        if (!networkBins.has(networkKey)) networkBins.set(networkKey, newExposure());
        const snapshot = {
          bikes, docks,
          lowBikes: bikes / capacity <= LOW_FRACTION,
          lowDocks: docks / capacity <= LOW_FRACTION,
        };
        addSnapshot(stationBins.get(stationKey), snapshot);
        addSnapshot(networkBins.get(networkKey), snapshot);
        addSnapshot(station.exposure, snapshot);
      }

      const previous = previousByStation.get(id);
      if (previous) applyInterval(previous, timeMs, station);
      previousByStation.set(id, {
        id, timeMs, bikes, docks, valid,
        lowBikes: valid && bikes / capacity <= LOW_FRACTION,
        lowDocks: valid && docks / capacity <= LOW_FRACTION,
      });
    }
    report.reconciliation.by_month.push(month);
  }

  const stationRows = [...stationMap.values()].map(s => ({
    station_id: s.station_id, name: s.name, reported_capacity: s.reported_capacity,
    raw_rows: s.raw_rows, valid_rows: s.valid_rows, valid_days: s.valid_days.size,
    valid_day_coverage_pct: 100 * s.valid_days.size / 365,
    valid_snapshot_coverage_pct: s.raw_rows ? 100 * s.valid_rows / s.raw_rows : 0,
    names_seen: [...s.names].join(' | '), coordinates_seen: [...s.coordinates].join(' | '),
    valid_minutes: s.exposure.minutes,
    raw_low_bike_snapshots: s.raw_low_bike_snapshots,
    raw_low_dock_snapshots: s.raw_low_dock_snapshots,
    zero_bike_snapshots: s.exposure.zero_bike_snapshots,
    zero_dock_snapshots: s.exposure.zero_dock_snapshots,
    low_bike_minutes: s.exposure.low_bike_minutes,
    low_dock_minutes: s.exposure.low_dock_minutes,
    zero_bike_minutes: s.exposure.zero_bike_minutes,
    zero_dock_minutes: s.exposure.zero_dock_minutes,
    low_bike_snapshot_pct: s.valid_rows ? 100 * s.raw_low_bike_snapshots / s.valid_rows : null,
    low_dock_snapshot_pct: s.valid_rows ? 100 * s.raw_low_dock_snapshots / s.valid_rows : null,
    low_bike_pct: s.exposure.minutes ? 100 * s.exposure.low_bike_minutes / s.exposure.minutes : null,
    low_dock_pct: s.exposure.minutes ? 100 * s.exposure.low_dock_minutes / s.exposure.minutes : null,
  })).sort((a, b) => Number(a.station_id) - Number(b.station_id));

  const timeRows = [...networkBins].map(([key, exposure]) => {
    const [seasonName, dayType, hour] = key.split('|');
    return { season: seasonName, day_type: dayType, hour: Number(hour), ...exposure,
      low_bike_snapshot_pct: exposure.snapshots ? 100 * exposure.low_bike_snapshots / exposure.snapshots : 0,
      low_dock_snapshot_pct: exposure.snapshots ? 100 * exposure.low_dock_snapshots / exposure.snapshots : 0,
      low_bike_pct: exposure.minutes ? 100 * exposure.low_bike_minutes / exposure.minutes : 0,
      low_dock_pct: exposure.minutes ? 100 * exposure.low_dock_minutes / exposure.minutes : 0 };
  }).sort((a, b) => `${a.season}|${a.day_type}|${a.hour}`.localeCompare(`${b.season}|${b.day_type}|${b.hour}`));

  const stationTimeRows = [...stationBins].map(([key, exposure]) => {
    const [stationId, seasonName, dayType, hour] = key.split('|');
    return { station_id: stationId, season: seasonName, day_type: dayType, hour: Number(hour), ...exposure,
      low_bike_snapshot_pct: exposure.snapshots ? 100 * exposure.low_bike_snapshots / exposure.snapshots : 0,
      low_dock_snapshot_pct: exposure.snapshots ? 100 * exposure.low_dock_snapshots / exposure.snapshots : 0,
      low_bike_pct: exposure.minutes ? 100 * exposure.low_bike_minutes / exposure.minutes : 0,
      low_dock_pct: exposure.minutes ? 100 * exposure.low_dock_minutes / exposure.minutes : 0 };
  }).sort((a, b) => Number(a.station_id) - Number(b.station_id) ||
    `${a.season}|${a.day_type}|${a.hour}`.localeCompare(`${b.season}|${b.day_type}|${b.hour}`));

  const stationFile = path.join(outputDirectory, 'station_exposure_2025.csv');
  const networkTimeFile = path.join(outputDirectory, 'network_time_exposure_2025.csv');
  const stationTimeFile = path.join(outputDirectory, 'station_time_exposure_2025.csv');
  const reportFile = path.join(outputDirectory, 'preparation_reconciliation_2025.json');
  await writeCsv(stationFile, stationRows, Object.keys(stationRows[0]));
  await writeCsv(networkTimeFile, timeRows, Object.keys(timeRows[0]));
  await writeCsv(stationTimeFile, stationTimeRows, Object.keys(stationTimeRows[0]));
  fs.writeFileSync(reportFile, JSON.stringify(report, null, 2));
  return { report, stationRows, timeRows, stationTimeRows, files: [stationFile, networkTimeFile, stationTimeFile, reportFile] };
}

if (typeof process !== 'undefined' && process.argv[1] &&
    path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const input = path.resolve(process.argv[2] ?? path.join('data', 'raw', 'dublinbikes_2025'));
  const output = path.resolve(process.argv[3] ?? path.join('data', 'processed'));
  const result = await analyzeDublinbikes2025(input, output);
  process.stdout.write(`Prepared ${result.report.reconciliation.valid_rows} valid rows; saved ${result.files.join(', ')}\n`);
}
