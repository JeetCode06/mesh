// The inbox, and reporting events to operators.
import { API, call, check, login, sleep } from '../lib.mjs';
const lead = await login('demo.lead@nitc.ac.in');
const member = await login('demo.member@nitc.ac.in');
const club = (await call('GET', '/clubs', lead)).data.data.find((c) => c.name === 'Demo Club');

await call('POST', '/inbox/read', member, {});
const before = (await call('GET', '/inbox/unread-count', member)).data.unread;
check('starts with nothing unread', before === 0, `(${before})`);

await call('POST', '/announcements', lead, { club_id: club.id, title: 'Meeting moved to Friday' });
await sleep(500);
const inbox = (await call('GET', '/inbox', member)).data.data;
const ann = inbox.find((i) => i.kind === 'announcement');
check('members hear about announcements', ann?.title.includes('Meeting moved'), ann?.title);
check('unread count goes up', (await call('GET', '/inbox/unread-count', member)).data.unread >= 1);
check('the author is not notified', !(await call('GET', '/inbox', lead)).data.data.some((i) => i.title.includes('Meeting moved')));

await call('POST', '/inbox/read', member, { ids: [ann.id] });
check('mark one read', (await call('GET', '/inbox', member)).data.data.find((i) => i.id === ann.id).read_at !== null);
check('cannot read someone else’s items', (await call('DELETE', `/inbox/${ann.id}`, lead)).status === 204 && (await call('GET', '/inbox', member)).data.data.some((i) => i.id === ann.id));

const ev = (await call('GET', '/events/managed', lead)).data.find((e) => e.status === 'published');
const rep = await call('POST', `/events/${ev.id}/report`, member, { reason: 'This looks like spam to me.' });
check('member reports an event', rep.status === 201 || rep.status === 409, `(${rep.status})`);
check('a second report is refused', (await call('POST', `/events/${ev.id}/report`, member, { reason: 'Again, spam.' })).status === 409);
await sleep(500);
check('operators are told', (await call('GET', '/inbox', lead)).data.data.some((i) => i.kind === 'event_reported'));
const open = (await call('GET', '/operators/reports', lead)).data;
check('operator sees open reports', open.some((r) => r.event?.id === ev.id));
check('members cannot see reports', (await call('GET', '/operators/reports', member)).status === 403);
const target = open.find((r) => r.event?.id === ev.id);
await call('POST', `/operators/reports/${target.id}/resolve`, lead);
check('resolved reports drop off', !(await call('GET', '/operators/reports', lead)).data.some((r) => r.id === target.id));
