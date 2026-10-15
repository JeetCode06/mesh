// Volunteer stations, live polls and event feedback.
import { API, call, check, login, sleep } from '../lib.mjs';
const lead = await login('demo.lead@nitc.ac.in');
const member = await login('demo.member@nitc.ac.in');
const memberMe = (await call('GET', '/auth/me', member)).data;

const club = (await call('POST', '/clubs', lead, { name: `Console Club ${Date.now().toString(36)}`, description: 'Console checks' })).data;
await call('POST', `/clubs/${club.id}/join`, member);
const start = Date.now() + 2 * 3600e3;
const ev = (await call('POST', '/events', lead, { clubId: club.id, title: 'Console night', capacity: 0, startTime: new Date(start).toISOString(), endTime: new Date(start + 3 * 3600e3).toISOString(), venue: 'Lab', status: 'published' })).data;
check('event created', !!ev?.id, ev?.id ? '' : JSON.stringify(ev).slice(0, 200));

// ── Volunteers
const st = await call('POST', `/events/${ev.id}/stations`, lead, { name: 'Front desk', capacity: 1, startTime: new Date(start).toISOString(), endTime: new Date(start + 3600e3).toISOString() });
check('lead adds a station', st.status === 201, `(${st.status})`);
check('member cannot add a station', (await call('POST', `/events/${ev.id}/stations`, member, { name: 'X', startTime: new Date(start).toISOString(), endTime: new Date(start + 3600e3).toISOString() })).status === 403);
check('plain members cannot be placed', (await call('POST', `/stations/${st.data.id}/assign`, lead, { userId: memberMe.id })).status === 400);
await call('PATCH', `/clubs/${club.id}/members/${memberMe.id}/role`, lead, { role: 'volunteer' });
await call('POST', '/inbox/read', member, {});
const as = await call('POST', `/stations/${st.data.id}/assign`, lead, { userId: memberMe.id });
check('volunteer placed', as.status === 201, `(${as.status}) ${JSON.stringify(as.data).slice(0, 100)}`);
await sleep(400);
check('volunteer told in inbox', (await call('GET', '/inbox', member)).data.data.some((i) => i.kind === 'volunteer_assigned'));
const stations = (await call('GET', `/events/${ev.id}/stations`, lead)).data.data;
const person = stations[0]?.assignments[0]?.user;
check('station list shows a trimmed person', person && Object.keys(person).sort().join() === 'avatar_url,id,name', JSON.stringify(person));
const shifts = (await call('GET', `/events/${ev.id}/my-assignment`, member)).data;
check('volunteer sees their shift', shifts.length === 1 && shifts[0].station.name === 'Front desk');
await call('PATCH', `/assignments/${shifts[0].id}/confirm`, member);
check('volunteer confirms', (await call('GET', `/events/${ev.id}/my-assignment`, member)).data[0].confirmed === true);
check('volunteer cannot remove assignments', (await call('DELETE', `/assignments/${shifts[0].id}`, member)).status === 403);
check('lead removes assignment', (await call('DELETE', `/assignments/${shifts[0].id}`, lead)).status === 204);
check('lead deletes station', (await call('DELETE', `/stations/${st.data.id}`, lead)).status === 204);

// ── Polls
const reg = await call('POST', '/registrations', member, { eventId: ev.id });
check('member registers', reg.status === 201, `(${reg.status})`);
const poll = await call('POST', '/polls', lead, { eventId: ev.id, question: 'Pizza or biryani?', options: ['Pizza', 'Biryani'] });
check('lead writes a poll', poll.status === 201, `(${poll.status})`);
check('no active poll yet', (await call('GET', `/events/${ev.id}/polls/active`, member)).data === null);
await call('PATCH', `/polls/${poll.data.id}/activate`, lead);
const act = (await call('GET', `/events/${ev.id}/polls/active`, member)).data;
check('attendee sees the running poll, no results before voting', act?.id === poll.data.id && act.results === null);
check('lead (not registered) sees no attendee poll', (await call('GET', `/events/${ev.id}/polls/active`, lead)).data === null);
await call('POST', `/polls/${poll.data.id}/vote`, member, { optionIndex: 1 });
const after = (await call('GET', `/events/${ev.id}/polls/active`, member)).data;
check('after voting, results show', after.my_vote === 1 && after.results.total_votes === 1);
const list = (await call('GET', `/events/${ev.id}/polls`, lead)).data;
check('console list carries results', list[0]?.results?.options[1]?.votes === 1);
check('member cannot list console polls', (await call('GET', `/events/${ev.id}/polls`, member)).status === 403);
check('lead deletes poll', (await call('DELETE', `/polls/${poll.data.id}`, lead)).status === 204);

// ── Feedback
const mineBefore = (await call('GET', `/feedback/event/${ev.id}/mine`, member)).data;
check('not attended yet, cannot rate', mineBefore.attended === false && mineBefore.feedback === null);
check('rating before check-in refused', (await call('POST', '/feedback', member, { eventId: ev.id, rating: 5 })).status === 400);
const ci = await call('POST', `/scan/registrations/${reg.data.id}`, lead);
check('checked in', ci.status === 200 || ci.status === 201, `(${ci.status})`);
check('now can rate', (await call('GET', `/feedback/event/${ev.id}/mine`, member)).data.attended === true);
const fb = await call('POST', '/feedback', member, { eventId: ev.id, rating: 4, comment: 'Good fun' });
check('member rates', fb.status === 201 && fb.data.rating === 4 && !('user' in fb.data), JSON.stringify(fb.data));
check('second rating refused', (await call('POST', '/feedback', member, { eventId: ev.id, rating: 5 })).status === 409);
const summary = (await call('GET', `/feedback/event/${ev.id}`, lead)).data;
check('lead sees summary with distribution', summary.avg_rating === 4 && summary.distribution[3] === 1, JSON.stringify(summary.distribution));
check('feedback is anonymous', !JSON.stringify(summary.feedbacks).includes('demo'));
check('member cannot read feedback', (await call('GET', `/feedback/event/${ev.id}`, member)).status === 403);

// ── Module toggles
const cl = (await call('GET', `/clubs/${club.id}`, lead)).data;
await call('PATCH', `/clubs/${club.id}/settings`, lead, { ...(cl.settings ?? {}), modules: { ...(cl.settings?.modules ?? {}), polls: false, volunteers: false } });
check('polls off refuses new polls', (await call('POST', '/polls', lead, { eventId: ev.id, question: 'Q?', options: ['a', 'b'] })).status === 400);
check('volunteers off refuses stations', (await call('POST', `/events/${ev.id}/stations`, lead, { name: 'X', startTime: new Date(start).toISOString(), endTime: new Date(start + 3600e3).toISOString() })).status === 400);
