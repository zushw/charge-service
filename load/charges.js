// Load against the real service: new charges, repeated requests and reads, at a fixed arrival rate.
// Settings come from the environment so the same file serves the short check and the full run.
import http from 'k6/http';
import { check } from 'k6';
import { Counter } from 'k6/metrics';

const BASE = __ENV.BASE_URL || 'http://host.docker.internal:8080';
const KEY = __ENV.CLIENT_KEY || 'local-dev-key';
const RATE = Number(__ENV.RATE || 50);
const DURATION = __ENV.DURATION || '5m';
const RUN = __ENV.RUN || String(Date.now());

const created = new Counter('charges_created');
const repeated = new Counter('charges_repeated');
const read = new Counter('charges_read');

export const options = {
  summaryTrendStats: ['avg', 'min', 'med', 'p(90)', 'p(95)', 'p(99)', 'max'],
  scenarios: {
    charges: {
      executor: 'constant-arrival-rate',
      rate: RATE,
      timeUnit: '1s',
      duration: DURATION,
      preAllocatedVUs: 50,
      maxVUs: 400,
    },
  },
  thresholds: {
    // The goal of the Stage: 99% of the answers under 500 ms, nothing unexpected failing.
    http_req_duration: ['p(99)<500'],
    http_req_failed: ['rate<0.01'],
    checks: ['rate>0.99'],
  },
};

const headers = (extra) => Object.assign({ Authorization: `Bearer ${KEY}`, 'Content-Type': 'application/json' }, extra);

// What this virtual user has already sent, so it can repeat a key or read a charge back.
const sent = [];
let counter = 0;

function body(n) {
  return JSON.stringify({ amount: `${(n % 900) + 1}.${String(n % 100).padStart(2, '0')}`, currency: 'BRL', description: 'load' });
}

export default function () {
  const dice = Math.random();
  if (dice < 0.3 && sent.length > 0) {
    const known = sent[Math.floor(Math.random() * sent.length)];
    const res = http.get(`${BASE}/v1/charges/${known.id}`, { headers: headers(), tags: { kind: 'read' } });
    check(res, { 'read is 200': (r) => r.status === 200 });
    read.add(1);
  } else if (dice < 0.5 && sent.length > 0) {
    const known = sent[Math.floor(Math.random() * sent.length)];
    const res = http.post(`${BASE}/v1/charges`, known.body, {
      headers: headers({ 'Idempotency-Key': known.key }),
      tags: { kind: 'repeat' },
    });
    // The same answer as the first time, and not a new charge.
    check(res, { 'repeat answers the same charge': (r) => r.status === 201 && r.json('id') === known.id });
    repeated.add(1);
  } else {
    counter += 1;
    const key = `load-${RUN}-${__VU}-${counter}`;
    const payload = body(counter + __VU);
    const res = http.post(`${BASE}/v1/charges`, payload, {
      headers: headers({ 'Idempotency-Key': key }),
      tags: { kind: 'create' },
    });
    const ok = check(res, { 'create is 201': (r) => r.status === 201 });
    if (ok) {
      sent.push({ key, body: payload, id: res.json('id') });
      if (sent.length > 200) sent.shift();
    }
    created.add(1);
  }
}

export function handleSummary(data) {
  const out = __ENV.SUMMARY || '/load/last-summary.json';
  const m = data.metrics;
  const v = (name, key) => (m[name] && m[name].values[key] !== undefined ? m[name].values[key] : 0);
  const line = (label, value) => `${label.padEnd(26)}${value}\n`;
  const text =
    line('requests', `${v('http_reqs', 'count')} (${v('http_reqs', 'rate').toFixed(1)}/s)`) +
    line('created / repeated / read', `${v('charges_created', 'count')} / ${v('charges_repeated', 'count')} / ${v('charges_read', 'count')}`) +
    line('failed requests', `${(v('http_req_failed', 'rate') * 100).toFixed(2)}%`) +
    line('checks passed', `${(v('checks', 'rate') * 100).toFixed(2)}%`) +
    line('duration median (ms)', v('http_req_duration', 'med').toFixed(1)) +
    line('duration p95 (ms)', v('http_req_duration', 'p(95)').toFixed(1)) +
    line('duration p99 (ms)', v('http_req_duration', 'p(99)').toFixed(1)) +
    line('duration max (ms)', v('http_req_duration', 'max').toFixed(1)) +
    line('dropped iterations', v('dropped_iterations', 'count'));
  // The text is also written to a file: some Docker clients drop the output of a container.
  return { [out]: JSON.stringify(data, null, 2), [out.replace('.json', '.txt')]: text, stdout: text };
}
