// Many colleges on one Mesh: joining by email domain, adding a college,
// fixing its details, and operators verifying it.
import { call, check, dbQuery, login } from '../lib.mjs';

const PASSWORD = 'Str0ng!passw0rd-for-tests';
const stamp = Date.now().toString(36);
const domain = `uce${stamp}.ac.in`;
const college = { name: 'Unknown Colege of Engineering', short_name: `UCE${stamp.slice(-4)}`, city: 'Thrissur', state: 'Kerala' };

/** Signs up with a password and verifies the email the way a person would. */
async function signUpAndVerify(email, extra = {}) {
  const res = await call('POST', '/auth/signup', null, { name: 'Test Student', email, password: PASSWORD, ...extra });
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
const personal = await call('POST', '/auth/signup', null, { name: 'X', email: `someone.${stamp}@gmail.com`, password: PASSWORD, college });
check('a personal address never makes a college', personal.status === 403, `(${personal.status})`);

const unknown = await call('POST', '/auth/signup', null, { name: 'X', email: `first@${domain}`, password: PASSWORD });
check('an unknown college domain asks to add the college', unknown.status === 422 && unknown.data?.errorCode === 'COLLEGE_NOT_FOUND', JSON.stringify(unknown.data).slice(0, 120));

// ── The first student adds it; it only exists once their email is verified
const first = await call('POST', '/auth/signup', null, { name: 'First Student', email: `first@${domain}`, password: PASSWORD, college });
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
