import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';
import { parseCsvLine } from './auditDublinbikes2025.mjs';

const months = Array.from({ length: 12 }, (_, i) => `2025-${String(i + 1).padStart(2, '0')}`);
const exposureFields = ['valid_minutes', 'low_bike_minutes', 'low_dock_minutes', 'zero_bike_minutes', 'zero_dock_minutes'];
const binFields = [
  'snapshots', 'low_bike_snapshots', 'low_dock_snapshots',
  'zero_bike_snapshots', 'zero_dock_snapshots',
  'minutes', 'low_bike_minutes', 'low_dock_minutes',
  'zero_bike_minutes', 'zero_dock_minutes',
];

async function readCsv(file) {
  const rows = [];
  const lines = readline.createInterface({ input: fs.createReadStream(file, { encoding: 'utf8' }), crlfDelay: Infinity });
  let header;
  for await (const line of lines) {
    if (!header) { header = parseCsvLine(line).fields; continue; }
    if (!line) continue;
    const values = parseCsvLine(line).fields;
    rows.push(Object.fromEntries(header.map((key, index) => [key, values[index]])));
  }
  return rows;
}

function quoteCsv(value) {
  const s = String(value ?? '');
  return /[",\r\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
}

function writeCsv(file, rows, columns) {
  fs.writeFileSync(file, [columns.join(','), ...rows.map(row => columns.map(x => quoteCsv(row[x])).join(','))].join('\n') + '\n');
}

function combineRows(map, rows, keys, numericFields, identityFields = []) {
  for (const row of rows) {
    const key = keys.map(k => row[k]).join('|');
    let combined = map.get(key);
    if (!combined) {
      combined = Object.fromEntries([...keys, ...identityFields].map(k => [k, row[k]]));
      for (const field of numericFields) combined[field] = 0;
      map.set(key, combined);
    }
    for (const field of numericFields) combined[field] += Number(row[field] || 0);
    for (const field of ['names_seen', 'coordinates_seen']) {
      if (identityFields.includes(field) && row[field]) {
        const values = new Set(String(combined[field] || '').split(' | ').filter(Boolean));
        for (const value of String(row[field]).split(' | ').filter(Boolean)) values.add(value);
        combined[field] = [...values].join(' | ');
      }
    }
  }
}

export async function combineDublinbikes2025(monthlyDirectory, outputDirectory) {
  fs.mkdirSync(outputDirectory, { recursive: true });
  const stations = new Map(), networkBins = new Map(), stationBins = new Map();
  const reconciliations = [];
  for (const month of months) {
    const folder = path.join(monthlyDirectory, month);
    if (!fs.existsSync(folder)) throw new Error(`Missing prepared month: ${month}`);
    const report = JSON.parse(fs.readFileSync(path.join(folder, 'preparation_reconciliation_2025.json'), 'utf8'));
    reconciliations.push(report);
    const stationRows = await readCsv(path.join(folder, 'station_exposure_2025.csv'));
    combineRows(stations, stationRows, ['station_id'],
      ['raw_rows', 'valid_rows', 'valid_days', 'raw_low_bike_snapshots', 'raw_low_dock_snapshots',
        'zero_bike_snapshots', 'zero_dock_snapshots', ...exposureFields],
      ['name', 'reported_capacity', 'names_seen', 'coordinates_seen']);
    const networkRows = await readCsv(path.join(folder, 'network_time_exposure_2025.csv'));
    combineRows(networkBins, networkRows, ['season', 'day_type', 'hour'], binFields);
    const stationTimeRows = await readCsv(path.join(folder, 'station_time_exposure_2025.csv'));
    combineRows(stationBins, stationTimeRows, ['station_id', 'season', 'day_type', 'hour'], binFields);
  }

  function rates(row, denominatorField) {
    const denominator = row[denominatorField];
    row.low_bike_pct = denominator ? 100 * row.low_bike_minutes / denominator : null;
    row.low_dock_pct = denominator ? 100 * row.low_dock_minutes / denominator : null;
    row.zero_bike_pct = denominator ? 100 * row.zero_bike_minutes / denominator : null;
    row.zero_dock_pct = denominator ? 100 * row.zero_dock_minutes / denominator : null;
    if (row.snapshots !== undefined) {
      row.low_bike_snapshot_pct = row.snapshots ? 100 * row.low_bike_snapshots / row.snapshots : null;
      row.low_dock_snapshot_pct = row.snapshots ? 100 * row.low_dock_snapshots / row.snapshots : null;
      row.zero_bike_snapshot_pct = row.snapshots ? 100 * row.zero_bike_snapshots / row.snapshots : null;
      row.zero_dock_snapshot_pct = row.snapshots ? 100 * row.zero_dock_snapshots / row.snapshots : null;
    }
    return row;
  }

  const stationRows = [...stations.values()].map(row => {
    rates(row, 'valid_minutes');
    row.valid_day_coverage_pct = 100 * row.valid_days / 365;
    row.valid_snapshot_coverage_pct = row.raw_rows ? 100 * row.valid_rows / row.raw_rows : 0;
    row.low_bike_snapshot_pct = row.valid_rows ? 100 * row.raw_low_bike_snapshots / row.valid_rows : null;
    row.low_dock_snapshot_pct = row.valid_rows ? 100 * row.raw_low_dock_snapshots / row.valid_rows : null;
    row.valid_low_bike_snapshots = row.raw_low_bike_snapshots;
    row.valid_low_dock_snapshots = row.raw_low_dock_snapshots;
    delete row.raw_low_bike_snapshots;
    delete row.raw_low_dock_snapshots;
    row.zero_bike_snapshot_pct = row.valid_rows ? 100 * row.zero_bike_snapshots / row.valid_rows : null;
    row.zero_dock_snapshot_pct = row.valid_rows ? 100 * row.zero_dock_snapshots / row.valid_rows : null;
    return row;
  })
    .sort((a, b) => Number(a.station_id) - Number(b.station_id));
  const networkRows = [...networkBins.values()].map(row => rates(row, 'minutes'))
    .sort((a, b) => `${a.season}|${a.day_type}|${a.hour}`.localeCompare(`${b.season}|${b.day_type}|${b.hour}`));
  const stationTimeRows = [...stationBins.values()].map(row => rates(row, 'minutes'))
    .sort((a, b) => Number(a.station_id) - Number(b.station_id) ||
      `${a.season}|${a.day_type}|${a.hour}`.localeCompare(`${b.season}|${b.day_type}|${b.hour}`));

  const fields = ['raw_rows', 'raw_bike_total', 'raw_dock_total', 'invalid_status_rows',
    'invalid_capacity_rows', 'invalid_bike_or_dock_rows', 'invalid_total_exceeds_capacity_rows',
    'zero_bikes_and_docks_rows',
    'excluded_rows_union', 'valid_rows', 'valid_bike_total', 'valid_dock_total'];
  const reconciliation = Object.fromEntries(fields.map(field => [field,
    reconciliations.reduce((sum, report) => sum + report.reconciliation[field], 0)]));
  reconciliation.by_month = reconciliations.map(report => report.reconciliation.by_month[0]);
  const intervalFields = ['eligible_intervals', 'eligible_minutes', 'skipped_long_intervals',
    'skipped_long_minutes', 'skipped_invalid_prior_intervals', 'skipped_nonpositive_intervals'];
  const intervals = Object.fromEntries(intervalFields.map(field => [field,
    reconciliations.reduce((sum, report) => sum + report.intervals[field], 0)]));
  intervals.interval_minutes_histogram = {};
  for (const report of reconciliations) {
    for (const [minutes, count] of Object.entries(report.intervals.interval_minutes_histogram)) {
      intervals.interval_minutes_histogram[minutes] = (intervals.interval_minutes_histogram[minutes] ?? 0) + count;
    }
  }

  const sumField = (rows, field) => rows.reduce((sum, row) => sum + Number(row[field] || 0), 0);
  if (sumField(stationRows, 'raw_rows') !== reconciliation.raw_rows ||
      sumField(stationRows, 'valid_rows') !== reconciliation.valid_rows ||
      sumField(networkRows, 'snapshots') !== reconciliation.valid_rows ||
      sumField(stationTimeRows, 'snapshots') !== reconciliation.valid_rows ||
      sumField(stationRows, 'valid_minutes') !== intervals.eligible_minutes ||
      sumField(networkRows, 'minutes') !== intervals.eligible_minutes ||
      sumField(stationTimeRows, 'minutes') !== intervals.eligible_minutes) {
    throw new Error('Station, time-bin and reconciliation totals do not agree.');
  }

  const summary = {
    created_utc: new Date().toISOString(),
    source: 'Twelve complete 2025 monthly Dublinbikes station-status CSV files',
    metric_definition: {
      primary_metric: 'For each station and period, valid low-availability snapshots divided by all valid snapshots. Show valid snapshot count and observed-day coverage beside it.',
      secondary_metric: 'Time-weighted exposure is retained only as a sensitivity check.',
      low_fraction_of_reported_capacity: 0.10,
      interval_max_minutes: 15,
      interval_method: 'Valid status carries forward to the next reading of the same station within the same monthly file if the interval is >0 and <=15 minutes. No time is imputed across longer gaps or month boundaries.',
      timezone: 'CSV timestamps lack an explicit timezone. Hour/day/season are based on the recorded clock time; confirm timezone before final interpretation.',
      meaning: 'Exposure to low availability, not observed unmet demand, trips, or causal benefit.',
    },
    reconciliation, intervals,
    distinct_stations: stationRows.length,
    station_time_bins: stationTimeRows.length,
  };

  writeCsv(path.join(outputDirectory, 'station_exposure_2025.csv'), stationRows, Object.keys(stationRows[0]));
  writeCsv(path.join(outputDirectory, 'network_time_exposure_2025.csv'), networkRows, Object.keys(networkRows[0]));
  writeCsv(path.join(outputDirectory, 'station_time_exposure_2025.csv'), stationTimeRows, Object.keys(stationTimeRows[0]));
  fs.writeFileSync(path.join(outputDirectory, 'preparation_reconciliation_2025.json'), JSON.stringify(summary, null, 2));
  return { summary, stationRows, networkRows, stationTimeRows };
}

if (typeof process !== 'undefined' && process.argv[1] &&
    path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const monthly = path.resolve(process.argv[2] ?? path.join('data', 'processed', 'monthly'));
  const output = path.resolve(process.argv[3] ?? path.join('data', 'processed'));
  const result = await combineDublinbikes2025(monthly, output);
  process.stdout.write(`Combined ${result.summary.reconciliation.raw_rows} rows across ${months.length} months\n`);
}
