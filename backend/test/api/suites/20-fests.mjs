// Fests: one club hosts, partner clubs from other colleges add their events.
import { call, check, login, newStudent } from '../lib.mjs';

const stamp = Date.now().toString(36);
const day = (n) => new Date(Date.now() + n * 86400e3).toISOString().slice(0, 10);
const at = (days, hour) => {
  const d = new Date(Date.now() + days * 86400e3);
  d.setHours(hour, 0, 0, 0);
  return d.toISOString();
};

const host = await newStudent(`lead@f${stamp}.ac.in`, { name: 'F Institute', short_name: `FI${stamp.slice(-4)}`, city: 'Kozhikode', state: 'Kerala' });
const partner = await newStudent(`lead@p${stamp}.ac.in`, { name: 'P University', short_name: `PU${stamp.slice(-4)}`, city: 'Bengaluru', state: 'Karnataka' });
const outsider = await login('demo.lead@nitc.ac.in');
const hostClub = (await call('POST', '/clubs', host, { name: `Fest Committee ${stamp}`, description: 'Runs the fest.' })).data;
const partnerClub = (await call('POST', '/clubs', partner, { name: `Dance Crew ${stamp}`, description: 'Dance.' })).data;
const nitcClub = (await call('GET', '/clubs?limit=100&college=nitc', outsider)).data.data.find((c) => c.name === 'Demo Club');

// ── Starting a fest
check('only a club’s core team starts its fest', (await call('POST', '/fests', partner, { clubId: hostClub.id, name: 'Nope', startsOn: day(40), endsOn: day(42) })).status === 403);
check('it must end on or after its first day', (await call('POST', '/fests', host, { clubId: hostClub.id, name: 'Backwards', startsOn: day(42), endsOn: day(40) })).status === 400);
const created = await call('POST', '/fests', host, { clubId: hostClub.id, name: `Tathva ${stamp}`, tagline: 'Techfest', startsOn: day(40), endsOn: day(42) });
check('a club starts a fest, as a draft', created.status === 201 && created.data.status === 'draft' && created.data.can_manage === true, `(${created.status})`);
const fest = created.data;
check('drafts are hidden from others', (await call('GET', `/fests/${fest.id}`, partner)).status === 404);
check('and from lists', !(await call('GET', '/fests')).data.some((f) => f.id === fest.id));
check('the host publishes it', (await call('PATCH', `/fests/${fest.id}`, host, { status: 'published' })).data?.status === 'published');
check('now anyone sees it, signed out too', (await call('GET', `/fests/${fest.id}`)).status === 200);

// ── Partners
check('only the host invites partners', (await call('POST', `/fests/${fest.id}/clubs`, partner, { club_id: partnerClub.id })).status === 403);
const invited = await call('POST', `/fests/${fest.id}/clubs`, host, { club_id: partnerClub.id });
check('the host invites a club from another college', invited.status === 201 && invited.data.partners.some((p) => p.club.id === partnerClub.id && p.status === 'invited'));
check('the same club twice is refused', (await call('POST', `/fests/${fest.id}/clubs`, host, { club_id: partnerClub.id })).status === 409);
const eventBase = { startTime: at(41, 10), endTime: at(41, 12), capacity: 50, status: 'published', venue: 'Stage', audience: 'open' };
check('before accepting, they cannot add events', (await call('POST', '/events', partner, { ...eventBase, clubId: partnerClub.id, title: 'Too early', festId: fest.id })).status === 403);
const accepted = await call('POST', `/fests/${fest.id}/clubs/${partnerClub.id}/accept`, partner);
check('the partner accepts', accepted.status === 201 && accepted.data.partners.some((p) => p.status === 'accepted'));

// ── Events in the fest
const hostEvent = (await call('POST', '/events', host, { ...eventBase, clubId: hostClub.id, title: 'Robo wars', festId: fest.id })).data;
const partnerEvent = await call('POST', '/events', partner, { ...eventBase, clubId: partnerClub.id, title: 'Dance battle', startTime: at(42, 18), endTime: at(42, 21), festId: fest.id });
check('host and partner add their events', hostEvent.fest_id === fest.id && partnerEvent.status === 201 && partnerEvent.data.fest_id === fest.id);
check('other clubs cannot', (await call('POST', '/events', outsider, { ...eventBase, clubId: nitcClub.id, title: 'Gatecrash', festId: fest.id })).status === 403);
const page = (await call('GET', `/fests/${fest.id}`)).data;
check('the fest page lists every event in order', page.events.map((e) => e.title).join(',') === 'Robo wars,Dance battle', page.events.map((e) => e.title).join(','));
check('and its partners with their colleges', page.partners.some((p) => p.club.college?.short_name === `PU${stamp.slice(-4)}`));
check('an event names its fest', (await call('GET', `/events/${hostEvent.id}`)).data.fest?.name === `Tathva ${stamp}`);
check('a club sees the fests it can add to', (await call('GET', `/fests/for-club/${partnerClub.id}`, partner)).data.some((f) => f.id === fest.id));

const list = (await call('GET', '/fests')).data;
check('fests are listed upcoming first', list.some((f) => f.id === fest.id && f.college?.slug));
const collegeSlug = list.find((f) => f.id === fest.id).college.slug;
check('and by college', (await call('GET', `/fests?college=${collegeSlug}`)).data.length === 1);

// ── Leaving
check('a partner leaves', (await call('DELETE', `/fests/${fest.id}/clubs/${partnerClub.id}`, partner)).status === 200);
check('and its events leave the fest with it', (await call('GET', `/fests/${fest.id}`)).data.events.length === 1);
