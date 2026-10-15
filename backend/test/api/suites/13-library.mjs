// The shared template library.
import { API, call, check, login, sleep } from '../lib.mjs';
const lead = await login('demo.lead@nitc.ac.in');
const member = await login('demo.member@nitc.ac.in');
const demo = (await call('GET', '/clubs?limit=100', lead)).data.data.find((c) => c.name === 'Demo Club');
const design = (await call('GET', '/clubs?limit=100', member)).data.data.find((c) => c.name === 'Design Club');
const managed = (await call('GET', '/events/managed', lead)).data;
const challenge = managed.find((e) => e.title === 'Line Follower Challenge');

// Start clean: earlier runs' templates.
for (const t of (await call('GET', '/library', lead)).data) {
  if (t.club?.id === demo.id || t.club?.id === design?.id) await call('DELETE', `/library/${t.id}`, t.club.id === demo.id ? lead : member);
}

// ── Publish
const fmt = await call('POST', `/clubs/${demo.id}/library`, lead, { kind: 'event_format', name: 'Robot race day', description: 'A team build-and-race competition with kits provided.', event_id: challenge.id });
check('event format shared', fmt.status === 201 && fmt.data.summary.includes('teams of 3'), JSON.stringify(fmt.data?.summary));
check('no title, date or place in it', !('title' in fmt.data.content) && !('start_time' in fmt.data.content) && fmt.data.content.duration_minutes === 360);
const form = await call('POST', `/clubs/${demo.id}/library`, lead, { kind: 'form', name: 'Experience and food', questions: challenge.registration_form?.length ? challenge.registration_form : [{ id: 'level', label: 'Your experience', type: 'single_choice', required: true, options: ['First time', 'Some'] }] });
check('registration form shared', form.status === 201 && /question/.test(form.data.summary));
const kits = (await call('GET', `/clubs/${demo.id}/paperwork-kits`, lead)).data;
let kitId = kits.club[0]?.id;
if (!kitId) kitId = (await call('POST', `/clubs/${demo.id}/paperwork-kits`, lead, { name: 'Lab session', items: [{ title: 'Lab access', signer: 'Lab in-charge', lead_days: 4 }] })).data.id;
const kit = await call('POST', `/clubs/${demo.id}/library`, lead, { kind: 'paperwork_kit', name: 'Lab session kit', kit_id: kitId });
check('paperwork kit shared', kit.status === 201);
check('members can’t publish', (await call('POST', `/clubs/${demo.id}/library`, member, { kind: 'form', name: 'x', questions: [{ id: 'a', label: 'A', type: 'short_text' }] })).status === 403);
check('can’t share another club’s kit', (await call('POST', `/clubs/${design.id}/library`, member, { kind: 'paperwork_kit', name: 'stolen', kit_id: kitId })).status === 404);
check('certificate needs a design on the event', (await call('POST', `/clubs/${demo.id}/library`, lead, { kind: 'certificate', name: 'x', event_id: challenge.id })).status === 404);

// ── Browse
const all = (await call('GET', '/library', member)).data;
check('anyone signed in can browse', all.some((t) => t.id === fmt.data.id) && all.some((t) => t.id === kit.data.id));
check('filter by kind', (await call('GET', '/library?kind=paperwork_kit', member)).data.every((t) => t.kind === 'paperwork_kit'));
check('search', (await call('GET', '/library?q=race', member)).data.some((t) => t.id === fmt.data.id));
check('signed-out cannot browse', (await call('GET', '/library', null)).status === 401);

// ── Use from another club
const used = await call('POST', `/library/${kit.data.id}/use`, member, { club_id: design.id });
check('Design Club copies the kit', !!used.data?.kit_id && (await call('GET', `/clubs/${design.id}/paperwork-kits`, member)).data.club.some((k) => k.id === used.data.kit_id));
await call('POST', `/library/${kit.data.id}/use`, member, { club_id: design.id });
check('used by 1 club, however often', (await call('GET', `/library/${kit.data.id}`, member)).data.used_by_clubs === 1);
check('only core team can use for a club', (await call('POST', `/library/${kit.data.id}/use`, member, { club_id: demo.id })).status === 403);
const f = await call('POST', `/library/${fmt.data.id}/use`, member, { club_id: design.id });
check('format comes back to prefill a new event', f.data?.format?.allow_teams === true && f.data.format.max_team_size === 3);

// Form onto an event the member co-hosts (Intro Workshop).
const workshop = managed.find((e) => e.title === 'Intro Workshop');
const onEvent = await call('POST', `/library/${form.data.id}/use`, member, { club_id: design.id, event_id: workshop.id });
check('form applied to a co-hosted event', onEvent.status === 200 && (await call('GET', `/events/${workshop.id}`, member)).data.registration_form.length > 0, `(${onEvent.status})`);
// Undo that on the demo event.
await call('PUT', `/events/${workshop.id}`, lead, { registrationForm: [] });

// ── Take down
check('others can’t take it down', (await call('DELETE', `/library/${kit.data.id}`, member)).status === 403);
check('publisher takes it down', (await call('DELETE', `/library/${kit.data.id}`, lead)).status === 204);
check('copies stay', (await call('GET', `/clubs/${design.id}/paperwork-kits`, member)).data.club.some((k) => k.id === used.data.kit_id));
