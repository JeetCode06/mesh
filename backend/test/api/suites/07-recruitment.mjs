// Recruitment rounds, applications and the review board.
import { API, call, check, login, sleep } from '../lib.mjs';
const lead = await login('demo.lead@nitc.ac.in');
const member = await login('demo.member@nitc.ac.in');
const me = { email: 'demo.member@nitc.ac.in' };

// A fresh club so membership state is predictable.
const name = `Recruit Club ${Date.now().toString(36)}`;
const club = (await call('POST', '/clubs', lead, { name, description: 'Testing recruitment' })).data;
check('lead creates a club', !!club?.id, club?.id ? '' : JSON.stringify(club));

const form = [
  { id: 'why', label: 'Why join?', type: 'long_text', required: true },
  { id: 'team', label: 'Team', type: 'single_choice', required: true, options: ['Design', 'Code'] },
];
const opens_at = new Date(Date.now() - 60e3).toISOString();
const closes_at = new Date(Date.now() + 7 * 86400e3).toISOString();

check('broken forms are refused', (await call('POST', `/clubs/${club.id}/recruitment`, lead, { title: 'Bad', application_form: [{ id: 'x', label: 'X', type: 'single_choice', options: ['one'] }], opens_at, closes_at })).status === 400);
check('non-core cannot open a round', (await call('POST', `/clubs/${club.id}/recruitment`, member, { title: 'Nope', application_form: [], opens_at, closes_at })).status === 403);

const period = (await call('POST', `/clubs/${club.id}/recruitment`, lead, { title: 'Intake', application_form: form, opens_at, closes_at })).data;
check('lead opens a round', period?.status === 'OPEN', JSON.stringify(period).slice(0, 120));

const listed = (await call('GET', `/clubs/${club.id}/recruitment`, member)).data.data;
check('anyone sees the round and its questions', listed.some((p) => p.id === period.id && p.application_form.length === 2));

check('incomplete answers are refused', (await call('POST', `/recruitment/${period.id}/apply`, member, { answers: { why: 'x' } })).status === 400);
check('invalid choice is refused', (await call('POST', `/recruitment/${period.id}/apply`, member, { answers: { why: 'x', team: 'Marketing' } })).status === 400);
const app = await call('POST', `/recruitment/${period.id}/apply`, member, { answers: { why: ' I like robots ', team: 'Code', junk: 'x' } });
check('member applies', app.status === 201, `(${app.status})`);
check('answers are cleaned', JSON.stringify(app.data.answers) === JSON.stringify({ why: 'I like robots', team: 'Code' }), JSON.stringify(app.data.answers));
check('second application is refused', (await call('POST', `/recruitment/${period.id}/apply`, member, { answers: { why: 'again', team: 'Code' } })).status === 409);

const mine = (await call('GET', '/recruitment/my-applications', member)).data.data;
check('applicant sees their application with club', mine.some((a) => a.id === app.data.id && a.period?.club?.name === name));

check('applicants cannot see the board', (await call('GET', `/recruitment/${period.id}/applications`, member)).status === 403);
const board = (await call('GET', `/recruitment/${period.id}/applications`, lead)).data.data;
const row = board.find((a) => a.id === app.data.id);
check('lead sees the application', !!row);
check('applicant shape is trimmed', row && row.applicant.email === me.email && !('failed_login_attempts' in row.applicant) && !('token_version' in row.applicant), Object.keys(row?.applicant ?? {}).join(','));

check('applicant cannot review themselves', (await call('PATCH', `/applications/${app.data.id}/status`, member, { status: 'ACCEPTED' })).status === 403);
await call('POST', '/inbox/read', member, {});
const acc = await call('PATCH', `/applications/${app.data.id}/status`, lead, { status: 'ACCEPTED', reviewer_note: 'Welcome aboard' });
check('lead accepts', acc.data?.status === 'ACCEPTED', `(${acc.status})`);
const mem = (await call('GET', `/clubs/${club.id}/my-membership`, member)).data;
check('accepted applicant is now a member', mem?.role === 'member', JSON.stringify(mem));
await sleep(500);
const inbox = (await call('GET', '/inbox', member)).data.data;
check('applicant is told', inbox.some((i) => i.kind === 'application_accepted' && i.title.includes('Intake')));

check('close the round', (await call('PATCH', `/recruitment/${period.id}/status`, lead, { status: 'CLOSED' })).data?.status === 'CLOSED');
check('closed rounds refuse applications', (await call('POST', `/recruitment/${period.id}/apply`, lead, { answers: { why: 'x', team: 'Code' } })).status === 400);
check('bad transition refused', (await call('PATCH', `/recruitment/${period.id}/status`, lead, { status: 'CLOSED' })).status === 400);

const settings = (await call('GET', `/clubs/${club.id}`, lead)).data.settings ?? {};
const off = await call('PATCH', `/clubs/${club.id}/settings`, lead, { ...settings, modules: { ...(settings.modules ?? {}), recruitment: false } });
check('lead turns recruitment off', off.status === 200, `(${off.status}) ${JSON.stringify(off.data).slice(0, 120)}`);
check('no new rounds while off', (await call('POST', `/clubs/${club.id}/recruitment`, lead, { title: 'Later', application_form: [], opens_at, closes_at })).status === 400);
