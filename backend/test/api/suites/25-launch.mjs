// Getting ready to launch: consent to the terms, limits on bulk sign-ups, operators' review lists.
import { call, check, dbQuery, login, newStudent } from '../lib.mjs';

const stamp = Date.now().toString(36);
const meta = (await call('GET', '/meta')).data;
check('the app knows the current terms and who runs this Mesh', /^\d{4}-\d{2}-\d{2}$/.test(meta.terms_version) && meta.operator?.contact_email === 'privacy@mesh.test', JSON.stringify(meta.operator));

// ── Consent
const college = { name: `Launch College ${stamp}`, short_name: `LC${stamp.slice(-4)}`, city: 'Delhi', state: 'Delhi' };
const signup = (extra) => call('POST', '/auth/signup', null, { name: 'New Person', email: `new@lc${stamp}.ac.in`, password: 'Str0ng!passw0rd-for-tests', college, ...extra });
check('signing up needs agreeing to the terms', (await signup({})).status === 400);
check('saying no is not agreeing', (await signup({ accept_terms: false })).status === 400);
const student = await newStudent(`agreed@lc${stamp}.ac.in`, college);
const me = (await call('GET', '/auth/me', student)).data;
check('agreeing at sign-up is recorded with the version', me.terms_version === meta.terms_version && !!me.terms_accepted_at);

// People who joined another way (Google, or before the terms) are asked once.
await dbQuery(`UPDATE users SET terms_version = NULL, terms_accepted_at = NULL WHERE id = $1`, [me.id]);
check('someone who has not agreed shows as such', (await call('GET', '/auth/me', student)).data.terms_version === null);
check('agreeing to an old version is refused', (await call('POST', '/users/me/accept-terms', student, { version: '2000-01-01' })).status === 400);
const agreed = await call('POST', '/users/me/accept-terms', student, { version: meta.terms_version });
check('they agree to the current version', agreed.status === 201 && agreed.data.terms_version === meta.terms_version);
check('their data download says when they agreed', !!(await call('GET', '/users/me/export', student)).data.profile.terms_accepted_at);

// ── Starting clubs in bulk
const first = (await call('POST', '/clubs', student, { name: `Launch Club ${stamp}`, description: 'First.' })).data;
await dbQuery(
  `WITH made AS (
     INSERT INTO clubs (name, description, college_id)
     SELECT 'Bulk ' || g || ' ${stamp}', 'x', college_id FROM clubs, generate_series(1, 9) g WHERE id = $1
     RETURNING id)
   INSERT INTO club_memberships (club_id, user_id, role) SELECT id, $2, 'lead' FROM made`,
  [first.id, me.id],
);
const tooMany = await call('POST', '/clubs', student, { name: `One more ${stamp}`, description: 'Too many.' });
check('one person can start only so many clubs a day', tooMany.status === 429 && /a day/.test(tooMany.data.message), `(${tooMany.status})`);

// ── Operators look over new clubs
const operator = await login('demo.lead@nitc.ac.in');
check('only operators see clubs to review', (await call('GET', '/operators/clubs', student)).status === 403);
const review = (await call('GET', '/operators/clubs', operator)).data;
const row = review.find((c) => c.id === first.id);
check('operators see new clubs with who started them', !!row && row.lead_email === `agreed@lc${stamp}.ac.in` && row.college === `LC${stamp.slice(-4)}` && Number(row.members) === 1, JSON.stringify(row));
await call('POST', `/operators/clubs/${first.id}/verify`, operator, { verified: true });
check('a verified club leaves the list', !(await call('GET', '/operators/clubs', operator)).data.some((c) => c.id === first.id));
