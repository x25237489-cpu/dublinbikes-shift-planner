import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { analyzeDublinbikes2025 } from './analyzeDublinbikes2025.mjs';
import { combineDublinbikes2025 } from './combineDublinbikes2025.mjs';
import { checkThresholdSensitivity2025 } from './checkThresholdSensitivity2025.mjs';
import { deriveRiskThresholds2025 } from './deriveRiskThresholds2025.mjs';
import { checkControlledChange2025 } from './checkControlledChange2025.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const input = path.join(root, 'data', 'raw', 'dublinbikes_2025');
const monthly = path.join(root, 'data', 'processed', 'monthly');
const annual = path.join(root, 'data', 'processed');

for (let monthNumber = 1; monthNumber <= 12; monthNumber++) {
  const month = `2025-${String(monthNumber).padStart(2, '0')}`;
  const result = await analyzeDublinbikes2025(input, path.join(monthly, month), month);
  if (typeof process !== 'undefined') {
    process.stdout.write(`${month}: ${result.report.reconciliation.valid_rows} valid records\n`);
  }
}

const combined = await combineDublinbikes2025(monthly, annual);
const sensitivity = await checkThresholdSensitivity2025();
const risk = deriveRiskThresholds2025();
const controlled = checkControlledChange2025();
if (typeof process !== 'undefined') {
  process.stdout.write(`2025: ${combined.summary.reconciliation.raw_rows} raw records, ` +
    `${combined.summary.reconciliation.valid_rows} valid records\n`);
  process.stdout.write(`Cutoff check: ${sensitivity.valid_snapshots} valid records\n`);
  process.stdout.write(`Risk calibration: ${risk.eligible_bins} station-time bins\n`);
  process.stdout.write(`Controlled-change checks: ${Object.values(controlled.prediction_checks).filter(x => x === true).length}/3 passed\n`);
}
