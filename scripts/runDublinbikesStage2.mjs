import { derivePilotInventoryTargets2025 } from './derivePilotInventoryTargets2025.mjs';

const targets = await derivePilotInventoryTargets2025();
const { result } = await import('./validateDecisionPolicy.mjs');
if (typeof process !== 'undefined') {
  process.stdout.write(`Stage 2: ${targets.bins} target bins, ${targets.valid_pilot_snapshots} pilot snapshots; ${result.baseline.moves} balanced example moves\n`);
}
