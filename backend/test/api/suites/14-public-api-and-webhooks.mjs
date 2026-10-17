// The public API, club API keys and signed webhooks.
import { API, call, check, login, sleep } from '../lib.mjs';
import http from 'node:http';
import { createHmac } from 'node:crypto';


// A receiver that checks signatures the way the docs say to.
let secret = '';
let failNext = 0;
const received = [];
const server = http.createServer((req, res) => {
  let body = '';
  req.on('data', (c) => (body += c));
  req.on('end', () => {
    if (failNext > 0) {
      failNext--;
      res.writeHead(500).end();
      return;
    }
    const sig = String(req.headers['x-mesh-signature'] ?? '');
    const [, t, v1] = /^t=(\d+),v1=([0-9a-f]+)$/.exec(sig) ?? [];
    const expected = createHmac('sha256', secret).update(`${t}.${body}`).digest('hex');
    received.push({ type: req.headers['x-mesh-event'], valid: v1 === expected && Math.abs(Date.now() / 1000 - Number(t)) < 300, body: JSON.parse(body) });
    res.writeHead(200).end('ok');
  });
});
await new Promise((r) => server.listen(4545, r));
const waitFor = async (pred, ms = 8000) => {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const hit = received.find(pred);
    if (hit) return hit;
    await sleep(200);
  }
  return null;
};

const lead = await login('demo.lead@nitc.ac.in');
const member = await login('demo.member@nitc.ac.in');
const demo = (await call('GET', '/clubs?limit=100', lead)).data.data.find((c) => c.name === 'Demo Club');

// Start clean.
for (const h of (await call('GET', `/clubs/${demo.id}/webhooks`, lead)).data) await call('DELETE', `/webhooks/${h.id}`, lead);
for (const k of (await call('GET', `/clubs/${demo.id}/api-keys`, lead)).data) if (!k.revoked_at) await call('DELETE', `/api-keys/${k.id}`, lead);

// ── Open public API
const pub = await call('GET', '/public/events', null);
check('public events need no key', pub.status === 200 && pub.data.length > 0, `${pub.data?.length} events`);
const leak = JSON.stringify(pub.data);
check('no meeting links, emails or members-only events', !leak.includes('meeting_link') && !leak.includes('@nitc') && pub.data.every((e) => e.visibility === 'public'));
check('events link to the web app', pub.data[0].url?.startsWith('http://localhost:3001/events/'));
check('public clubs', (await call('GET', '/public/clubs', null)).data.some((c) => c.name === 'Demo Club'));
check('club page with upcoming events', Array.isArray((await call('GET', `/public/clubs/${demo.id}`, null)).data.upcoming_events));

// ── API keys
check('members can’t make keys', (await call('POST', `/clubs/${demo.id}/api-keys`, member, { name: 'x', scopes: [] })).status === 403);
const made = await call('POST', `/clubs/${demo.id}/api-keys`, lead, { name: 'Club website', scopes: ['events:read'] });
const key = made.data?.key;
check('lead makes a key, shown once', made.status === 201 && key?.startsWith('msh_'));
check('the list never shows it again', !JSON.stringify((await call('GET', `/clubs/${demo.id}/api-keys`, lead)).data).includes(key));
const who = await call('GET', '/public/club', null, null, { authorization: `Bearer ${key}` });
check('key identifies the club', who.data?.club?.name === 'Demo Club' && who.data.scopes.includes('events:read'));
const clubEvents = await call('GET', '/public/club/events', null, null, { 'x-api-key': key });
check('club events include members-only ones', clubEvents.data?.some((e) => e.visibility === 'members'), `(${clubEvents.status})`);
const hack = clubEvents.data.find((e) => e.title === 'Weekend Hackathon');
check('scopes are enforced', (await call('GET', `/public/club/events/${hack.id}/registrations`, null, null, { 'x-api-key': key })).status === 403);
check('a wrong key is refused', (await call('GET', '/public/club', null, null, { 'x-api-key': key + 'x' })).status === 401);
const full = (await call('POST', `/clubs/${demo.id}/api-keys`, lead, { name: 'Attendance sheet', scopes: ['registrations:read', 'members:read'] })).data;
const regs = await call('GET', `/public/club/events/${hack.id}/registrations`, null, null, { authorization: `Bearer ${full.key}` });
check('registrations with the right scope', regs.status === 200 && regs.data.every((r) => r.attendee?.email), `${regs.data?.length} registrations`);
check('members with the right scope', (await call('GET', '/public/club/members', null, null, { authorization: `Bearer ${full.key}` })).data.some((m) => m.role === 'lead'));
await call('DELETE', `/api-keys/${made.data.id}`, lead);
check('revoked keys stop working', (await call('GET', '/public/club', null, null, { 'x-api-key': key })).status === 401);

// ── Webhooks
check('only https or local in development', (await call('POST', `/clubs/${demo.id}/webhooks`, lead, { url: 'ftp://example.com', events: ['event.published'] })).status === 400);
const hook = await call('POST', `/clubs/${demo.id}/webhooks`, lead, { url: 'http://localhost:4545/mesh', events: ['event.published', 'registration.created', 'recruitment.application'] });
secret = hook.data?.secret;
check('lead adds a webhook, secret shown once', hook.status === 201 && secret?.startsWith('whsec_'));
check('secret not listed later', !JSON.stringify((await call('GET', `/clubs/${demo.id}/webhooks`, lead)).data).includes(secret));

await call('POST', `/webhooks/${hook.data.id}/ping`, lead);
const ping = await waitFor((r) => r.type === 'ping');
check('ping arrives, signed', ping?.valid === true);

const start = Date.now() + 9 * 86400e3;
const ev = (await call('POST', '/events', lead, { clubId: demo.id, title: 'Webhook demo night', capacity: 0, startTime: new Date(start).toISOString(), endTime: new Date(start + 7200e3).toISOString(), venue: 'Club room', status: 'published' })).data;
const pubHook = await waitFor((r) => r.type === 'event.published' && r.body.data.event.id === ev.id);
check('event.published arrives', pubHook?.valid === true && pubHook.body.data.event.title === 'Webhook demo night');

await call('POST', '/registrations', member, { eventId: ev.id });
const regHook = await waitFor((r) => r.type === 'registration.created' && r.body.data.event.id === ev.id);
check('registration.created arrives with the attendee', regHook?.valid === true && regHook.body.data.attendee.email === 'demo.member@nitc.ac.in');

// A failing receiver is retried.
failNext = 1;
await call('POST', `/webhooks/${hook.data.id}/ping`, lead);
const before = received.filter((r) => r.type === 'ping').length;
const retried = await waitFor(() => received.filter((r) => r.type === 'ping').length > before, 30000);
check('a failed delivery is retried', !!retried);
// The receiver sees the retry a moment before the server logs it.
let log = [];
for (let i = 0; i < 25; i++) {
  log = (await call('GET', `/webhooks/${hook.data.id}/deliveries`, lead)).data;
  if (log.some((d) => d.ok && d.attempt === 2)) break;
  await sleep(200);
}
check('delivery log shows the failure and the retry', log.some((d) => !d.ok && d.status_code === 500) && log.some((d) => d.ok && d.attempt === 2), JSON.stringify(log.slice(0, 3).map((d) => [d.event, d.attempt, d.status_code])));

check('pause', (await call('PATCH', `/webhooks/${hook.data.id}`, lead, { active: false })).data?.active === false);
check('members can’t manage webhooks', (await call('GET', `/clubs/${demo.id}/webhooks`, member)).status === 403);

// Tidy: drop the demo event; keep the webhook paused and the read key for the user to see.
await call('DELETE', `/events/${ev.id}`, lead);
await call('DELETE', `/webhooks/${hook.data.id}`, lead);
server.close();
