// Capacity can't drop below seats taken; who may create events.
import { API, call, check, login, sleep } from '../lib.mjs';
// Checks for the bugs fixed in the audit.

const lead = await login('demo.lead@nitc.ac.in');
const member = await login('demo.member@nitc.ac.in');
const design = (await call('GET', '/clubs?limit=100', member)).data.data.find((c) => c.name === 'Design Club');
const demo = (await call('GET', '/clubs?limit=100', lead)).data.data.find((c) => c.name === 'Demo Club');

// Capacity can't go below seats taken, counting checked-in tickets too.
const start = Date.now() + 3600e3;
const ev = (await call('POST', '/events', lead, { clubId: demo.id, title: 'Capacity check', capacity: 5, startTime: new Date(start).toISOString(), endTime: new Date(start + 3600e3).toISOString(), venue: 'Lab', status: 'published' })).data;
const r1 = (await call('POST', '/registrations', member, { eventId: ev.id })).data;
await call('POST', `/scan/registrations/${r1.id}`, lead); // now ATTENDED, still holding a seat
const r2 = (await call('POST', '/registrations', lead, { eventId: ev.id })).data;
check('two seats taken (one checked in)', (await call('GET', `/events/${ev.id}`, lead)).data.registered_count === 2, r2?.status);
const low = await call('PUT', `/events/${ev.id}`, lead, { capacity: 1 });
check('capacity below seats taken is refused', low.status === 400, `(${low.status}) ${JSON.stringify(low.data?.message ?? low.data).slice(0, 90)}`);
check('capacity equal to seats taken is fine', (await call('PUT', `/events/${ev.id}`, lead, { capacity: 2 })).status === 200);
check('negative capacity refused', (await call('PUT', `/events/${ev.id}`, lead, { capacity: -1 })).status === 400);
await call('DELETE', `/events/${ev.id}`, lead);

// The core team can create events, as they can run them.
const coreEv = await call('POST', '/events', member, { clubId: design.id, title: 'Core-made event', capacity: 0, startTime: new Date(start).toISOString(), endTime: new Date(start + 3600e3).toISOString(), venue: 'Studio', status: 'draft' });
check('a lead of Design Club can create (sanity)', coreEv.status === 201, `(${coreEv.status})`);
if (coreEv.data?.id) await call('DELETE', `/events/${coreEv.data.id}`, member);
// Demo member is a volunteer in Demo Club: still not allowed.
check('volunteers still can’t create events', (await call('POST', '/events', member, { clubId: demo.id, title: 'Nope', capacity: 0, startTime: new Date(start).toISOString(), endTime: new Date(start + 3600e3).toISOString(), venue: 'x' })).status === 403);
