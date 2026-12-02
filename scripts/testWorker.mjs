import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { handleRequest } from '../site/worker/index.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const live = fs.readFileSync(path.join(root, 'data', 'audit', 'live_station_snapshot_2026-12-02.geojson'), 'utf8');
const features = JSON.parse(live).features;
const ids = ['10', '61', '65', '86', '89', '90', '93', '100'];
const pilot = [',Dublinbikes pilot station controls', ',Pilot stations', '', ',Station ID,Station name,Enabled,Dispatcher hold,Dispatcher note,Max pickup,Max delivery,Rehearsal bikes,Rehearsal free docks',
  ...ids.map(id => `,${id},${features.find(feature => String(feature.properties.station_id) === id).properties.name},TRUE,FALSE,,12,12,,`)].join('\n');
const controls = [',Dublinbikes shift controls', ',Controls', '', ',Shift move limit (bikes),12', ',Rehearsal mode,FALSE'].join('\n');
const calls = [];
const mockFetch = async (url, options) => {
  calls.push({ url: String(url), method: options?.method ?? 'GET' });
  if (String(url).includes('stations.geojson')) return new Response(live, { status: 200 });
  if (String(url).includes('gid=0')) return new Response(pilot, { status: 200 });
  if (String(url).includes('gid=846943150')) return new Response(controls, { status: 200 });
  if (String(url).includes('/v1/responses')) return new Response(JSON.stringify({ model: 'gpt-6-luna', output: [{ content: [{ type: 'output_text', text: 'Review the balanced 12-bike plan and check aging station reports.' }] }], usage: { input_tokens: 300, output_tokens: 20 } }), { status: 200 });
  throw new Error(`Unexpected fetch ${url}`);
};
const request = new Request('https://example.workers.dev/api/answer', { method: 'POST', headers: { Origin: 'https://x25237489-cpu.github.io', 'Content-Type': 'application/json' }, body: JSON.stringify({ question: 'Should the dispatcher review a transfer plan now?' }) });
const env = { SHEET_ID: 'test-sheet', ALLOWED_ORIGIN: 'https://x25237489-cpu.github.io', OPENAI_API_KEY: 'test-only', OPENAI_MODEL: 'gpt-6-luna' };
const response = await handleRequest(request, env, { fetch: mockFetch, now: () => 1796246249000 });
assert.equal(response.status, 200);
const answer = await response.json();
assert.equal(answer.plan.moves, 12);
assert.equal(answer.plan.pickups, answer.plan.deliveries);
assert.equal(answer.ai.status, 'answered');
assert.equal(answer.ai.usage.input_tokens, 300);
assert.equal(calls.length, 4);
assert.ok(calls.slice(0, 3).every(call => call.method === 'GET'));
assert.equal(calls[3].method, 'POST');
assert.equal(response.headers.get('Access-Control-Allow-Origin'), env.ALLOWED_ORIGIN);
const forbidden = await handleRequest(new Request('https://example.workers.dev/api/answer', { method: 'POST', headers: { Origin: 'https://unrelated.example', 'Content-Type': 'application/json' }, body: '{}' }), env, { fetch: mockFetch, now: () => 1796246249000 });
assert.equal(forbidden.status, 403);
if (typeof process !== 'undefined') process.stdout.write('Worker integration test passed\n');
export { answer };
