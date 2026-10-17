// Inter-college events: who can come, co-hosting across colleges, and
// finding events across colleges.
import { call, check, login, newStudent } from '../lib.mjs';

const stamp = Date.now().toString(36);
const at = (days, hour) => {
  const d = new Date(Date.now() + days * 86400e3);
  d.setHours(hour, 0, 0, 0);
  return d.toISOString();
};

// Two colleges students add, plus NITC.
const xLead = await newStudent(`lead@x${stamp}.ac.in`, { name: 'X Institute of Technology', short_name: `XIT${stamp.slice(-3)}`, city: 'Thrissur', state: 'Kerala' });
const yLead = await newStudent(`lead@y${stamp}.edu.in`, { name: 'Y College of Engineering', short_name: `YCE${stamp.slice(-3)}`, city: 'Chennai', state: 'Tamil Nadu' });
const yStudent = await newStudent(`student@y${stamp}.edu.in`);
const nitc = await login('demo.member@nitc.ac.in');
const xCollege = (await call('GET', '/meta', xLead)).data.college;
const yCollege = (await call('GET', '/meta', yLead)).data.college;

const xClub = (await call('POST', '/clubs', xLead, { name: `X Robotics ${stamp}`, description: 'Robots.' })).data;
const yClub = (await call('POST', '/clubs', yLead, { name: `Y Coding ${stamp}`, description: 'Code.' })).data;
const make = async (title, extra = {}) =>
  (await call('POST', '/events', xLead, { clubId: xClub.id, title, startTime: at(30, 10), endTime: at(30, 13), capacity: 100, status: 'published', venue: 'Main lawn', ...extra })).data;

// ── Its own college only (the default)
const own = await make('X robotics meetup');
check('events are for their own college by default', own.audience === 'college', own.audience);
const refused = await call('POST', '/registrations', yStudent, { eventId: own.id });
check('a student from another college cannot register', refused.status === 403, `(${refused.status})`);
check('nor join its waitlist', (await call('POST', '/waitlist', yStudent, { eventId: own.id })).status === 403);
const ownPage = (await call('GET', `/events/${own.id}`, yStudent)).data;
check('the event page says they cannot', ownPage.can_attend === false && ownPage.audience_colleges.some((c) => c.slug === xCollege.slug));
const yList = (await call('GET', '/events?limit=100', yStudent)).data.data;
check("it's not in another college's list", !yList.some((e) => e.id === own.id));

// ── Open to every college
const open = await make('Open hackathon', { audience: 'open' });
check('an event can be open to everyone', open.audience === 'open');
check('a student from another college registers', (await call('POST', '/registrations', yStudent, { eventId: open.id })).status === 201);
check('so does an NITC student', (await call('POST', '/registrations', nitc, { eventId: open.id })).status === 201);
check('it shows in their lists', (await call('GET', '/events?limit=100', nitc)).data.data.some((e) => e.id === open.id));

// ── Chosen colleges
check('chosen colleges need at least one', (await call('POST', '/events', xLead, { clubId: xClub.id, title: 'x', startTime: at(31, 10), endTime: at(31, 12), capacity: 10, venue: 'x', audience: 'colleges' })).status === 400);
const chosen = await make('X and Y quiz', { audience: 'colleges', audienceCollegeIds: [yCollege.id] });
check('an event can be open to chosen colleges', chosen.audience === 'colleges' && chosen.audience_college_ids?.includes(yCollege.id));
check('a chosen college can come', (await call('POST', '/registrations', yStudent, { eventId: chosen.id })).status === 201);
check('others cannot', (await call('POST', '/registrations', nitc, { eventId: chosen.id })).status === 403);
check('the change sticks when editing', (await call('PUT', `/events/${chosen.id}`, xLead, { audience: 'open' })).data?.audience === 'open');

// ── Co-hosting across colleges brings the co-host's college along
await call('POST', `/events/${own.id}/cohosts`, xLead, { club_id: yClub.id });
const accepted = await call('POST', `/events/${own.id}/cohosts/${yClub.id}/accept`, yLead);
check('a club from another college co-hosts', accepted.status === 201 && accepted.data.cohosts.some((c) => c.status === 'accepted'), `(${accepted.status})`);
check("the co-host's students can now come", (await call('POST', '/registrations', yStudent, { eventId: own.id })).status === 201);
check('the co-host organises it', (await call('GET', `/events/${own.id}/registrations`, yLead)).status === 200);
check('NITC still cannot', (await call('POST', '/registrations', nitc, { eventId: own.id })).status === 403);

// ── Finding events across colleges
const kerala = (await call('GET', `/events?state=Kerala&limit=100`, yStudent)).data.data;
check('filter by state', kerala.some((e) => e.id === open.id) && kerala.every((e) => e.club.college?.state === 'Kerala'));
check('filter by city', (await call('GET', `/events?city=Chennai&limit=100`, yStudent)).data.data.every((e) => e.club.college?.city === 'Chennai'));
const openOnly = (await call('GET', '/events?open=true&limit=100', yStudent)).data.data;
check('only events open to everyone', openOnly.some((e) => e.id === open.id) && openOnly.every((e) => e.audience === 'open'));
const pub = (await call('GET', `/public/events?state=Kerala&open=true`)).data;
check('the public API filters the same way, and says who can come', pub.some((e) => e.id === open.id && e.audience === 'open'));
const found = (await call('GET', `/clubs?q=${encodeURIComponent(`Y Coding ${stamp}`)}`, xLead)).data.data;
check('clubs from any college can be found by name to co-host', found.length === 1 && found[0].college?.slug === yCollege.slug);
