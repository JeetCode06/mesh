// Many colleges on one Mesh: joining by email domain, adding a college,
// fixing its details, and operators verifying it.
import { call, check, dbQuery, login } from '../lib.mjs';

const PASSWORD = 'Str0ng!passw0rd-for-tests';
const stamp = Date.now().toString(36);
const domain = `uce${stamp}.ac.in`;
const college = { name: 'Unknown Colege of Engineering', short_name: `UCE${stamp.slice(-4)}`, city: 'Thrissur', state: 'Kerala' };

/** Signs up with a password and verifies the email the way a person would. */
async function signUpAndVerify(email, extra = {}) {
  const res = await call('POST', '/auth/signup', null, { name: 'Test Student', email, password: PASSWORD, accept_terms: true, ...extra });
  if (res.status !== 201) return { res };
  const token = (await call('POST', '/auth/login', null, { email, password: PASSWORD })).data.access_token;
  const [{ token: otp }] = await dbQuery(
    `SELECT t.token FROM verification_tokens t JOIN users u ON u.id = t.user_id WHERE u.email = $1 ORDER BY t.created_at DESC LIMIT 1`,
    [email],
  );
  const verified = await call('POST', '/auth/verify-email', token, { otp });
  return { res, verified, token: (await call('POST', '/auth/login', null, { email, password: PASSWORD })).data.access_token };
}

// ── Who can't make a college
const personal = await call('POST', '/auth/signup', null, { name: 'X', email: `someone.${stamp}@gmail.com`, password: PASSWORD, accept_terms: true, college });
check('a personal address never makes a college', personal.status === 403, `(${personal.status})`);

const unknown = await call('POST', '/auth/signup', null, { name: 'X', email: `first@${domain}`, password: PASSWORD, accept_terms: true });
check('an unknown college domain asks to add the college', unknown.status === 422 && unknown.data?.errorCode === 'COLLEGE_NOT_FOUND', JSON.stringify(unknown.data).slice(0, 120));

// ── The first student adds it; it only exists once their email is verified
const first = await call('POST', '/auth/signup', null, { name: 'First Student', email: `first@${domain}`, password: PASSWORD, accept_terms: true, college });
check('sign-up with the college details is accepted', first.status === 201, `(${first.status})`);
const before = (await call('GET', `/colleges?q=${college.short_name}`)).data;
check('the college waits for the email to be verified', before.length === 0, `(${before.length})`);

const firstToken = (await call('POST', '/auth/login', null, { email: `first@${domain}`, password: PASSWORD })).data.access_token;
const [{ token: otp }] = await dbQuery(
  `SELECT t.token FROM verification_tokens t JOIN users u ON u.id = t.user_id WHERE u.email = $1 ORDER BY t.created_at DESC LIMIT 1`,
  [`first@${domain}`],
);
check('email verified', [200, 201].includes((await call('POST', '/auth/verify-email', firstToken, { otp })).status));
const added = (await call('GET', `/colleges?q=${college.short_name}`)).data[0];
check('then the college exists, unverified', added?.name === college.name && added.is_verified === false, JSON.stringify(added));
const firstAgain = (await call('POST', '/auth/login', null, { email: `first@${domain}`, password: PASSWORD })).data.access_token;
const meta = (await call('GET', '/meta', firstAgain)).data;
check('the student is in it', meta.college?.slug === added?.slug, meta.college?.slug);

// ── A classmate just joins
const second = await signUpAndVerify(`second@${domain}`);
check('a classmate joins without being asked about the college', second.res.status === 201 && [200, 201].includes(second.verified?.status));
check('same college', (await call('GET', '/meta', second.token)).data.college?.slug === added.slug);

// ── Fixing the name: the student who added it, until it's verified
const fixed = await call('PATCH', `/colleges/${added.slug}`, firstAgain, { name: 'Unknown College of Engineering' });
check('the student who added it fixes a typo', fixed.status === 200 && fixed.data.name === 'Unknown College of Engineering', `(${fixed.status})`);
check('a classmate cannot', (await call('PATCH', `/colleges/${added.slug}`, second.token, { name: 'Something else' })).status === 403);

// ── Operators
const operator = await login('demo.lead@nitc.ac.in');
const review = (await call('GET', '/operators/colleges', operator)).data;
const row = review.find((c) => c.slug === added.slug);
check('operators see it, with who joined', row && row.students === 2 && row.domains === domain && row.is_verified === false, JSON.stringify(row));
check('a student is not an operator', (await call('GET', '/operators/colleges', second.token)).status === 403);
const verified = await call('POST', `/operators/colleges/${added.id}/verify`, operator, { verified: true });
check('an operator verifies it', verified.status === 200 && verified.data.is_verified === true, `(${verified.status})`);
check('once verified, only operators change it', (await call('PATCH', `/colleges/${added.slug}`, firstAgain, { city: 'Kochi' })).status === 403);
check('an operator can', (await call('PATCH', `/operators/colleges/${added.id}`, operator, { city: 'Kochi' })).data?.name === 'Unknown College of Engineering');

// ── Clubs belong to their founder's college
const club = await call('POST', '/clubs', firstAgain, { name: `Robotics ${stamp}`, description: 'Robots.' });
check('a student starts a club in the new college', club.status === 201 && club.data.college_id === added.id, `(${club.status})`);
check('the public college page', (await call('GET', `/colleges/${added.slug}`)).data?.city === 'Kochi');

// ── Lists by college
const at = (days, hour) => {
  const d = new Date(Date.now() + days * 86400e3);
  d.setHours(hour, 0, 0, 0);
  return d.toISOString();
};
const clubsHere = (await call('GET', `/clubs?college=${added.slug}`)).data.data;
check('clubs filter by college', clubsHere.length === 1 && clubsHere[0].college?.slug === added.slug, `(${clubsHere.length})`);
check('and leave out other colleges', !(await call('GET', '/clubs?college=nitc&limit=100')).data.data.some((c) => c.college_id === added.id));
check('a club in a list says its college, and nothing private', clubsHere[0].college && !('settings' in clubsHere[0].college));

check('a new college has no rooms yet', (await call('GET', '/venues', firstAgain)).data.length === 0);
const nitcRooms = (await call('GET', '/venues', operator)).data;
const nitcRoom = nitcRooms[0]?.rooms?.[0];
check('NITC lists its own rooms', !!nitcRoom);
const base = { clubId: club.data.id, title: 'Line follower open', startTime: at(20, 10), endTime: at(20, 13), capacity: 50, status: 'published' };
const borrowed = await call('POST', '/events', firstAgain, { ...base, venueRoomId: nitcRoom.id });
check("a club can't book another college's room", borrowed.status === 400 && /own college/.test(borrowed.data?.message ?? ''), `(${borrowed.status})`);
const event = await call('POST', '/events', firstAgain, { ...base, venue: 'Main lawn' });
check('it can use a place by name', event.status === 201, `(${event.status})`);

const theirs = (await call('GET', `/events?college=${added.slug}`)).data.data;
check('events filter by college', theirs.length === 1 && theirs[0].id === event.data.id && theirs[0].club.college?.slug === added.slug);
check('and other colleges leave it out', !(await call('GET', '/events?college=nitc&limit=100')).data.data.some((e) => e.id === event.data.id));
const everywhere = (await call('GET', '/events?limit=100')).data.data;
check('every college together includes it', everywhere.some((e) => e.id === event.data.id));
const cal = (await call('GET', `/events/calendar?from=${at(19, 0)}&to=${at(22, 0)}&college=${added.slug}`)).data;
check('the calendar filters by college too', cal.length === 1 && cal[0].college?.slug === added.slug, `(${cal.length})`);
const pub = (await call('GET', `/public/events?college=${added.slug}`)).data;
check('so does the public API', pub.length === 1 && pub[0].college?.slug === added.slug);
const publicClub = (await call('GET', `/clubs/${club.data.id}`)).data;
check('a club page names its college, publicly only', publicClub.college?.slug === added.slug && !('settings' in publicClub.college));

// ── Students keep their college's room list
const roomBody = { building: 'Main Block', name: 'Seminar Hall 1', capacity: 120 };
const newRoom = await call('POST', '/venues/rooms', firstAgain, roomBody);
check('a club lead adds a room at their college', newRoom.status === 201 && newRoom.data.name === 'Seminar Hall 1', `(${newRoom.status})`);
check('a student who runs no club cannot', (await call('POST', '/venues/rooms', second.token, { ...roomBody, name: 'Lab 2' })).status === 403);
check('the same room twice is refused', (await call('POST', '/venues/rooms', firstAgain, roomBody)).status === 409);
const listed = (await call('GET', '/venues', second.token)).data;
check('everyone at the college sees it', listed[0]?.name === 'Main Block' && listed[0].rooms.some((r) => r.id === newRoom.data.id));
check("other colleges don't", !(await call('GET', '/venues', operator)).data.some((b) => b.rooms.some((r) => r.id === newRoom.data.id)));
const booked = await call('POST', '/events', firstAgain, { ...base, title: 'Seminar', startTime: at(21, 10), endTime: at(21, 12), venueRoomId: newRoom.data.id });
check('and it can be booked', booked.status === 201 && booked.data.venue?.includes('Seminar Hall 1'), `(${booked.status}) ${booked.data?.venue}`);
check('only operators remove rooms', (await call('DELETE', `/venues/rooms/${newRoom.data.id}`, firstAgain)).status === 403);
check('operators can', (await call('DELETE', `/venues/rooms/${newRoom.data.id}`, operator)).status === 204);
