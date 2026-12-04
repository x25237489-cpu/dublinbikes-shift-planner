import { evaluateDecisionPolicy } from './policy-core.js';

const LIVE_URL = 'https://data.smartdublin.ie/dublinbikes-api/bikes/dublin_bikes/current/stations.geojson';
const HISTORICAL_URL = 'https://data.smartdublin.ie/dataset/33ec9fe2-4957-4e9a-ab55-c5e917c7a9ab';

export const historicalFacts = {
  period: 'All twelve 2025 Dublinbikes station-status CSV files',
  raw_snapshots: 7376617,
  valid_snapshots: 7309767,
  definition: 'Low bikes or free docks means at or below 10% of reported capacity; rates divide by valid snapshots for the same station and period.',
  limits: 'Snapshots show availability exposure, not attempted rentals, lost journeys, trips or causal benefits. Historical clock hours are source-recorded; time zone is not publisher-confirmed.',
  york_street_west: { station_id: '51', raw_snapshots: 52333, valid_snapshots: 0, consequence: 'No usable history-based rate; exclude from pilot.' },
  benson_street_weekdays: { station_id: '90', recorded_07_09: { low_bike: 314, valid: 7930, pct: 3.96 }, recorded_17_19: { low_bike: 5669, valid: 7014, pct: 80.82 } },
  heuston_bridge_south_weekdays: { station_id: '100', recorded_07_09: { low_bike: 3943, valid: 6391, pct: 61.70 }, recorded_17_19: { low_bike: 18, low_dock: 4813, valid: 5877, low_bike_pct: 0.31, low_dock_pct: 81.90 } },
  season_comparison: { winter: { low_bike: 407972, valid: 1749918, pct: 23.31 }, autumn: { low_bike: 495965, valid: 1861623, pct: 26.64 } },
  rank_correction: { new_central_bank: { station_id: '66', raw_count_rank: 46, share_rank: 54 }, heuston_car_park: { station_id: '94', raw_count_rank: 68, share_rank: 62 }, coverage_screen: '113 stations with at least 300 valid observed days' },
};

function parseCsv(text) {
  const rows = [];
  let row = [];
  let value = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '"') {
      if (quoted && text[i + 1] === '"') { value += '"'; i++; }
      else quoted = !quoted;
    } else if (ch === ',' && !quoted) { row.push(value); value = ''; }
    else if ((ch === '\n' || ch === '\r') && !quoted) {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(value); value = '';
      if (row.some(cell => cell !== '')) rows.push(row);
      row = [];
    } else value += ch;
  }
  if (quoted) throw new Error('Unclosed quote in Sheet CSV');
  row.push(value);
  if (row.some(cell => cell !== '')) rows.push(row);
  return rows;
}

function parseSheet(stationsCsv, controlsCsv) {
  const stationGrid = parseCsv(stationsCsv);
  // Accept the original labels during migration and the submitted snake_case schema.
  const normalizeHeader = value => String(value).trim().toLowerCase().replace(/\s+/g, '_');
  const headerRow = stationGrid.findIndex(row => {
    const names = row.map(normalizeHeader);
    return names.includes('station_id') && names.includes('station_name');
  });
  if (headerRow < 0) throw new Error('Pilot stations header missing');
  const headers = stationGrid[headerRow].map(normalizeHeader);
  const column = name => {
    const normalized = normalizeHeader(name);
    const index = headers.indexOf(normalized);
    if (index < 0) throw new Error(`Missing Sheet column: ${name}`);
    if (headers.lastIndexOf(normalized) !== index) throw new Error(`Duplicate Sheet column: ${name}`);
    return index;
  };
  const c = Object.fromEntries(['Station ID', 'Station name', 'Enabled', 'Dispatcher hold', 'Dispatcher note', 'Max pickup', 'Max delivery', 'Rehearsal bikes', 'Rehearsal free docks'].map(name => [name, column(name)]));
  const bool = value => String(value).trim().toUpperCase() === 'TRUE';
  const rows = stationGrid.slice(headerRow + 1).filter(row => String(row[c['Station ID']] ?? '').trim()).map(row => ({
    station_id: String(row[c['Station ID']] ?? '').trim(), name: String(row[c['Station name']] ?? '').trim(),
    enabled: bool(row[c.Enabled]), dispatcher_hold: bool(row[c['Dispatcher hold']]),
    note: String(row[c['Dispatcher note']] ?? '').trim(),
    max_pickup: row[c['Max pickup']] ?? '', max_delivery: row[c['Max delivery']] ?? '',
    rehearsal_bikes: row[c['Rehearsal bikes']] ?? '', rehearsal_docks: row[c['Rehearsal free docks']] ?? '',
  }));
  const controlGrid = parseCsv(controlsCsv);
  const find = label => {
    for (const row of controlGrid) {
      const at = row.indexOf(label);
      if (at >= 0) return row[at + 1] ?? '';
    }
    throw new Error(`Missing Sheet control: ${label}`);
  };
  const limitText = find('Shift move limit (bikes)');
  const shiftMoveLimit = Number(limitText);
  if (limitText === '' || !Number.isInteger(shiftMoveLimit) || shiftMoveLimit < 0) throw new Error('Invalid Sheet shift limit');
  return { rows, shiftMoveLimit, sheetRehearsalMode: bool(find('Rehearsal mode')) };
}

async function getText(fetcher, url) {
  const response = await fetcher(url, { cache: 'no-store' });
  if (!response.ok) throw new Error(`Source fetch failed (${response.status}): ${new URL(url).hostname}`);
  return response.text();
}

function responseJson(value, status, origin) {
  return new Response(JSON.stringify(value), { status, headers: {
    'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store',
    ...(origin ? { 'Access-Control-Allow-Origin': origin, 'Vary': 'Origin' } : {}),
  } });
}

function extractText(response) {
  return (response.output ?? []).flatMap(item => item.content ?? []).filter(item => item.type === 'output_text').map(item => item.text ?? '').join('\n').trim();
}

export async function handleRequest(request, env, services = {}) {
  const fetcher = services.fetch ?? fetch;
  const now = services.now ?? Date.now;
  const url = new URL(request.url);
  const requestOrigin = request.headers.get('Origin');
  const allowedOrigin = env.ALLOWED_ORIGIN ?? '';
  const corsOrigin = requestOrigin === allowedOrigin ? allowedOrigin : null;
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: corsOrigin ? { 'Access-Control-Allow-Origin': corsOrigin, 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Max-Age': '600' } : {} });
  if (url.pathname === '/health' && request.method === 'GET') return responseJson({ status: 'ok', policy: 'v1', sheet_schema: 'snake_case_v1', ai_configured: Boolean(env.OPENAI_API_KEY) }, 200, corsOrigin);
  if (url.pathname !== '/api/answer' || request.method !== 'POST') return responseJson({ error: 'Route not found' }, 404, corsOrigin);
  if (requestOrigin && !corsOrigin) return responseJson({ error: 'Origin not allowed' }, 403, null);
  let body;
  try { body = await request.json(); } catch { return responseJson({ error: 'Invalid JSON body' }, 400, corsOrigin); }
  const question = String(body.question ?? '').trim();
  if (!question || question.length > 300) return responseJson({ error: 'Question must be 1–300 characters' }, 400, corsOrigin);
  if (!env.SHEET_ID) return responseJson({ error: 'Worker Sheet ID is not configured' }, 503, corsOrigin);
  const suffix = `&refresh=${now()}`;
  const sheetBase = `https://docs.google.com/spreadsheets/d/${encodeURIComponent(env.SHEET_ID)}/export?format=csv&gid=`;
  let plan;
  try {
    const [liveText, stationText, controlText] = await Promise.all([
      getText(fetcher, `${LIVE_URL}?refresh=${now()}`),
      getText(fetcher, `${sheetBase}0${suffix}`),
      getText(fetcher, `${sheetBase}846943150${suffix}`),
    ]);
    const live = JSON.parse(liveText);
    if (!Array.isArray(live.features)) throw new Error('Live GeoJSON has no features');
    const sheet = parseSheet(stationText, controlText);
    const rehearsalMode = sheet.sheetRehearsalMode;
    plan = evaluateDecisionPolicy({ liveFeatures: live.features, sheetRows: sheet.rows, shiftMoveLimit: sheet.shiftMoveLimit, nowEpochSeconds: Math.floor(now() / 1000), rehearsalMode });
  } catch (error) {
    return responseJson({ error: 'Could not produce a checked plan', detail: String(error.message ?? error), historical_source: HISTORICAL_URL, live_source: LIVE_URL }, 503, corsOrigin);
  }
  const result = { question, checked_at_utc: new Date(now()).toISOString(), historical_source: HISTORICAL_URL, live_source: LIVE_URL, sheet_url: `https://docs.google.com/spreadsheets/d/${env.SHEET_ID}/edit`, plan, historical_facts: historicalFacts, ai: { status: 'unavailable', text: null, model: env.OPENAI_MODEL ?? 'gpt-6-luna', usage: null } };
  if (env.OPENAI_API_KEY) {
    try {
      const aiResponse = await fetcher('https://api.openai.com/v1/responses', { method: 'POST', headers: { Authorization: `Bearer ${env.OPENAI_API_KEY}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ model: env.OPENAI_MODEL ?? 'gpt-6-luna', store: false, reasoning: { effort: 'none' }, max_output_tokens: 300, instructions: 'You explain a deterministic Dublinbikes shift-plan calculation. Answer the user question only from the supplied checked plan and historical facts. Do not invent demand, lost journeys, routes, costs, or causal benefits. Do not alter move quantities. If the question is not supported by these facts, say so plainly. Keep the answer under 110 words.', input: JSON.stringify({ question, plan, historical_facts: historicalFacts }) }) });
      if (!aiResponse.ok) throw new Error(`OpenAI returned ${aiResponse.status}`);
      const aiJson = await aiResponse.json();
      if (aiJson.status === 'incomplete') throw new Error(`OpenAI response incomplete: ${aiJson.incomplete_details?.reason ?? 'unknown reason'}`);
      const text = extractText(aiJson);
      if (text.length < 20) throw new Error('OpenAI returned no usable explanation');
      result.ai = { status: 'answered', text, model: aiJson.model ?? env.OPENAI_MODEL ?? 'gpt-6-luna', usage: aiJson.usage ?? null };
    } catch (error) { result.ai = { status: 'error', text: null, model: env.OPENAI_MODEL ?? 'gpt-6-luna', usage: null, error: String(error.message ?? error) }; }
  }
  return responseJson(result, 200, corsOrigin);
}

export default { fetch(request, env) { return handleRequest(request, env); } };
