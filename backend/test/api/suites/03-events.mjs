// Registration forms, venues and clashes, online events, approvals, check-in.
import { API, call, check, login, sleep } from '../lib.mjs';
const at = (h) => new Date(Date.now() + h * 3600 * 1000).toISOString();

const lead = await login('demo.lead@nitc.ac.in');
const member = await login('demo.member@nitc.ac.in');
const memberMe = (await call('GET', '/auth/me', member)).data;
const demo = (await call('GET', '/clubs', lead)).data.data.find((c) => c.name === 'Demo Club');

// Venues
const venues = (await call('GET', '/venues', lead)).data;
const room = venues[0]?.rooms?.[0];
check('venues come from config', venues.length > 0 && !!room, `(${venues.map((v) => v.name).join(', ')})`);

const slot = Math.floor(Math.random() * 1000) + 48;
const base = { clubId: demo.id, capacity: 10, startTime: at(slot), endTime: at(slot + 2), price: 0, status: 'published' };
const form = [
  { id: 'year', label: 'Year', type: 'single_choice', required: true, options: ['1', '2', '3', '4'] },
  { id: 'why', label: 'Why come?', type: 'long_text', required: false },
];
const ev = await call('POST', '/events', lead, { ...base, title: 'Form event', venueRoomId: room.id, registrationForm: form, requiresApproval: true, contacts: [{ name: 'Demo Lead', phone: '+919876543210' }] });
check('event with room, form and approval', ev.status === 201 && ev.data.venue.includes(room.name), `(${ev.status} ${ev.data?.venue ?? JSON.stringify(ev.data)})`);

const clash = await call('POST', '/events', lead, { ...base, title: 'Clashing', venueRoomId: room.id, startTime: at(slot + 1), endTime: at(slot + 3) });
check('clashing room booking refused', clash.status === 409, `(${clash.status} ${clash.data?.message ?? ''})`);
const avail = (await call('GET', `/venues/availability?room_id=${room.id}&start=${base.startTime}&end=${base.endTime}`, lead)).data;
check('availability lists the clash', avail.available === false && avail.clashes.length === 1);

check('bad form refused', (await call('POST', '/events', lead, { ...base, title: 'Bad form', startTime: at(slot + 10), endTime: at(slot + 11), registrationForm: [{ id: 'a', label: 'A', type: 'single_choice', options: ['x'] }] })).status === 400);

// Registration with form + approval
const noAnswer = await call('POST', '/registrations', member, { eventId: ev.data.id, answers: {} });
check('required answer enforced', noAnswer.status === 400, `(${noAnswer.data?.message})`);
const reg = await call('POST', '/registrations', member, { eventId: ev.data.id, answers: { year: '3', why: 'Curious' } });
check('registration awaits approval', reg.data?.status === 'AWAITING_APPROVAL', `(${reg.status} ${reg.data?.status ?? JSON.stringify(reg.data)})`);
const list = (await call('GET', `/events/${ev.data.id}/registrations`, lead)).data;
check('organiser sees answers', list.registrations[0]?.answers?.year === '3' && list.form.length === 2);
check('members cannot see registrants', (await call('GET', `/events/${ev.data.id}/registrations`, member)).status === 403);
const approved = await call('PATCH', `/events/${ev.data.id}/registrations/${reg.data.id}/review`, lead, { approve: true });
check('approval confirms with a ticket', approved.data?.status === 'CONFIRMED' && !!approved.data.qr_code_hash, `(${approved.status} ${approved.data?.status ?? JSON.stringify(approved.data)})`);
const evAfter = (await call('GET', `/events/${ev.data.id}`, lead)).data;
check('approval took a seat', evAfter.registered_count === 1, `(${evAfter.registered_count})`);

// Plain free registration (real SQL path)
const free = await call('POST', '/events', lead, { ...base, title: 'Free open event', venue: 'Lawn', startTime: at(slot + 20), endTime: at(slot + 21) });
const freeReg = await call('POST', '/registrations', member, { eventId: free.data.id });
check('free registration confirms', freeReg.data?.status === 'CONFIRMED', `(${freeReg.status} ${freeReg.data?.message ?? freeReg.data?.status})`);

// Online + meeting link + members-only
const online = await call('POST', '/events', lead, { ...base, title: 'Online members meet', isOnline: true, meetingLink: 'https://meet.example.edu/abc', visibility: 'members', startTime: at(slot + 30), endTime: at(slot + 31) });
check('online event created', online.status === 201 && online.data.venue === 'Online');
const asLead = (await call('GET', `/events/${online.data.id}`, lead)).data;
check('organiser sees meeting link', asLead.meeting_link === 'https://meet.example.edu/abc' && asLead.can_manage === true);
const listed = (await call('GET', '/events?limit=50', member)).data.data;
check('members-only event not in public list', !listed.some((e) => e.id === online.data.id));
check('no meeting links in lists', listed.every((e) => e.meeting_link === null));
const asMember = await call('GET', `/events/${online.data.id}`, member);
check('member sees event but not link early', asMember.status === 200 && asMember.data.meeting_link === null && !!asMember.data.meeting_link_from);
const outsiderReg = await call('POST', '/auth/login', null, { email: 'nobody@nitc.ac.in', password: 'x' });
check('anonymous cannot see members-only event', (await call('GET', `/events/${online.data.id}`)).status === 404);

// Edit published event and cancel
const edit = await call('PUT', `/events/${free.data.id}`, lead, { title: 'Free open event (moved)', startTime: at(slot + 22), endTime: at(slot + 23) });
check('live event can be edited', edit.status === 200 && edit.data.title.includes('moved'), `(${edit.status} ${edit.data?.message ?? ''})`);
const cancel = await call('PUT', `/events/${free.data.id}`, lead, { status: 'cancelled' });
check('live event can be cancelled', cancel.data?.status === 'cancelled', `(${cancel.status} ${cancel.data?.message ?? ''})`);
check('cancelled event is locked', (await call('PUT', `/events/${free.data.id}`, lead, { title: 'x' })).status === 400);
