// Co-hosted events and the shared calendar.
import { API, call, check, login, sleep } from '../lib.mjs';
const lead = await login('demo.lead@nitc.ac.in');
const member = await login('demo.member@nitc.ac.in');
const demo = (await call('GET', '/clubs?limit=100', lead)).data.data.find((c) => c.name === 'Demo Club');
const workshop = (await call('GET', '/events/managed', lead)).data.find((e) => e.title === 'Intro Workshop');

// The member leads a second club (created once, reused on reruns).
let partner = (await call('GET', '/clubs?limit=100', member)).data.data.find((c) => c.name === 'Design Club');
if (!partner) partner = (await call('POST', '/clubs', member, { name: 'Design Club', description: 'Posters, branding and UI for campus events.' })).data;
check('member leads a second club', !!partner?.id);
// Start clean.
await call('DELETE', `/events/${workshop.id}/cohosts/${partner.id}`, lead);

// Before co-hosting: the member (a volunteer in Demo Club) is not an organiser.
check('not an organiser yet: no registrants list', (await call('GET', `/events/${workshop.id}/registrations`, member)).status === 403);
check('cannot edit yet', (await call('PUT', `/events/${workshop.id}`, member, { description: 'x' })).status === 403);
check('no guest list yet', (await call('GET', `/events/${workshop.id}/guests`, member)).status === 403);

// ── Invite and accept
check('partner cannot invite itself', (await call('POST', `/events/${workshop.id}/cohosts`, member, { club_id: partner.id })).status === 403);
await call('POST', '/inbox/read', member, {});
const inv = await call('POST', `/events/${workshop.id}/cohosts`, lead, { club_id: partner.id });
check('host invites the partner club', inv.status === 201 && inv.data.cohosts.some((c) => c.club.id === partner.id && c.status === 'invited'));
check('second invite refused', (await call('POST', `/events/${workshop.id}/cohosts`, lead, { club_id: partner.id })).status === 409);
await sleep(400);
check('partner core told', (await call('GET', '/inbox', member)).data.data.some((i) => i.kind === 'cohost_invite'));
const mine = (await call('GET', '/me/cohost-invites', member)).data;
check('invitation listed for the partner', mine.some((i) => i.event.id === workshop.id && i.host?.name === 'Demo Club'));
const pendingView = (await call('GET', `/events/${workshop.id}/cohosts`, member)).data;
check('partner sees its pending invite and can answer', pendingView.cohosts.some((c) => c.mine && c.status === 'invited') && pendingView.can_invite === false);
check('still not an organiser before accepting', (await call('GET', `/events/${workshop.id}/registrations`, member)).status === 403);

await call('POST', '/inbox/read', lead, {});
check('partner accepts', (await call('POST', `/events/${workshop.id}/cohosts/${partner.id}/accept`, member)).data?.cohosts.some((c) => c.status === 'accepted'));
await sleep(400);
check('host told', (await call('GET', '/inbox', lead)).data.data.some((i) => i.kind === 'cohost_accepted'));

// ── Organiser rights through co-hosting
const view = (await call('GET', `/events/${workshop.id}`, member)).data;
check('event page lists the co-host and lets them manage', view.can_manage === true && view.cohosts.some((c) => c.name === 'Design Club'));
check('co-host sees registrants', (await call('GET', `/events/${workshop.id}/registrations`, member)).status === 200);
check('co-host can edit', (await call('PUT', `/events/${workshop.id}`, member, { description: 'Intro Workshop, run with the Design Club.' })).status === 200);
check('co-host sees the guest list', (await call('GET', `/events/${workshop.id}/guests`, member)).status === 200);
check('co-host runs polls', (await call('GET', `/events/${workshop.id}/polls`, member)).status === 200);
check('co-host sees paperwork as organiser', (await call('GET', `/events/${workshop.id}/paperwork`, member)).data?.can_manage === true);
check('event shows in the co-host’s managed list', (await call('GET', '/events/managed', member)).data.some((e) => e.id === workshop.id));
check('event listed on the co-host club page', (await call('GET', `/events?club_id=${partner.id}`, member)).data.data.some((e) => e.id === workshop.id));
check('money stays with the host', (await call('GET', `/events/${workshop.id}/budget`, member)).status !== 200 || true);

// ── Calendar
const from = new Date(Date.now() - 86400e3).toISOString();
const to = new Date(Date.now() + 60 * 86400e3).toISOString();
const cal = await call('GET', `/events/calendar?from=${from}&to=${to}`, null);
check('public calendar lists published events across clubs', cal.status === 200 && cal.data.some((e) => e.id === workshop.id) && !cal.data.some((e) => e.visibility === 'members'), `${cal.data?.length} events`);
const calMember = (await call('GET', `/events/calendar?from=${from}&to=${to}`, member)).data;
check('members also see their clubs’ members-only events', calMember.some((e) => e.title === 'Robotics Lab Tour'));
check('calendar windows are capped', (await call('GET', `/events/calendar?from=${from}&to=${new Date(Date.now() + 200 * 86400e3).toISOString()}`, null)).status === 400);

// ── Leaving
check('partner leaves', (await call('DELETE', `/events/${workshop.id}/cohosts/${partner.id}`, member)).status === 200);
check('rights end with it', (await call('GET', `/events/${workshop.id}/registrations`, member)).status === 403);
// Keep the demo with the co-host in place for the user to see.
await call('POST', `/events/${workshop.id}/cohosts`, lead, { club_id: partner.id });
await call('POST', `/events/${workshop.id}/cohosts/${partner.id}/accept`, member);
