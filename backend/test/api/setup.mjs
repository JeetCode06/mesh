// Demo data the suites run against: the seed (two users, Demo Club, two
// events), then a richer scenario for the later suites.
import { API, call, login } from './lib.mjs';

export async function seed() {
  const res = await fetch(`${API}/seed`, {
    headers: { 'x-seed-secret': process.env.SEED_SECRET ?? 'local_seed_secret_change_me' },
  });
  if (!res.ok) throw new Error(`Seeding failed (${res.status}): ${await res.text()}`);
}

const at = (days, hour) => {
  const d = new Date(Date.now() + days * 86400e3);
  d.setHours(hour, 0, 0, 0);
  return d.toISOString();
};

/**
 * Demo Club with a recruitment round, a team event with a registration
 * form, a members-only event that needs approval, a finished event, and a
 * second club (Design Club) led by the demo member.
 */
export async function scenario() {
  const lead = await login('demo.lead@nitc.ac.in');
  const member = await login('demo.member@nitc.ac.in');
  const memberMe = (await call('GET', '/auth/me', member)).data;
  const demo = (await call('GET', '/clubs?limit=100', lead)).data.data.find((c) => c.name === 'Demo Club');

  await call('PATCH', `/clubs/${demo.id}/members/${memberMe.id}/role`, lead, { role: 'volunteer' });

  const managed = (await call('GET', '/events/managed', lead)).data;
  const has = (title) => managed.some((e) => e.title === title);

  if (!has('Line Follower Challenge')) {
    await call('POST', '/events', lead, {
      clubId: demo.id, title: 'Line Follower Challenge', status: 'published', capacity: 40,
      description: 'Build a robot that follows a black line around the track.',
      startTime: at(12, 10), endTime: at(12, 16), venue: 'Main Auditorium',
      allowTeams: true, maxTeamSize: 3,
      registrationForm: [
        { id: 'level', label: 'Your experience', type: 'single_choice', required: true, options: ['First time', 'Built one before', 'Competed before'] },
        { id: 'diet', label: 'Food preference', type: 'single_choice', required: true, options: ['Veg', 'Non-veg'] },
      ],
    });
  }
  if (!has('Robotics Lab Tour')) {
    const tour = (await call('POST', '/events', lead, {
      clubId: demo.id, title: 'Robotics Lab Tour', status: 'published', capacity: 15,
      startTime: at(5, 15), endTime: at(5, 16), venue: 'ECE Department',
      visibility: 'members', requiresApproval: true,
    })).data;
    await call('POST', '/registrations', member, { eventId: tour.id });
  }

  const clubs = (await call('GET', '/clubs?limit=100', member)).data.data;
  if (!clubs.some((c) => c.name === 'Design Club')) {
    await call('POST', '/clubs', member, { name: 'Design Club', description: 'Posters, branding and UI for campus events.' });
  }
}
