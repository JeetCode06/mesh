import http from 'k6/http';
import { check, group, sleep } from 'k6';

export const options = {
  stages: [
    { duration: '2m', target: 100 }, // Ramp-up to 100 users over 2 minutes
    { duration: '5m', target: 200 }, // Ramp-up to 200 users over 5 minutes
    { duration: '10m', target: 200 }, // Stay at 200 users for 10 minutes
    { duration: '3m', target: 100 }, // Ramp-down to 100 users
    { duration: '2m', target: 0 }, // Ramp-down to 0 users
  ],
  thresholds: {
    http_req_duration: ['p(95)<500', 'p(99)<1000'], // 95th percentile < 500ms, 99th < 1s
    http_req_failed: ['rate<0.1'], // Error rate < 10%
  },
};

const BASE_URL = __ENV.BASE_URL || 'http://localhost:3000';

export default function () {
  // Setup: Create auth token
  const signupPayload = {
    email: `user${Math.random()}@example.com`,
    password: 'TestPass123!',
    name: 'Load Test User',
    phone: '1234567890',
  };

  // 1. Signup
  group('Auth Flow - Signup', () => {
    const signupRes = http.post(`${BASE_URL}/auth/signup`, JSON.stringify(signupPayload), {
      headers: { 'Content-Type': 'application/json' },
    });
    check(signupRes, {
      'signup status is 201': (r) => r.status === 201,
      'signup has user': (r) => r.json('user') !== null,
    });
  });

  sleep(1);

  // 2. Login
  let authToken;
  group('Auth Flow - Login', () => {
    const loginRes = http.post(
      `${BASE_URL}/auth/login`,
      JSON.stringify({
        email: signupPayload.email,
        password: signupPayload.password,
      }),
      {
        headers: { 'Content-Type': 'application/json' },
      },
    );
    check(loginRes, {
      'login status is 200': (r) => r.status === 200,
      'login has access_token': (r) => r.json('access_token') !== null,
    });
    authToken = loginRes.json('access_token');
  });

  sleep(1);

  // 3. Get colleges
  group('Browse Colleges', () => {
    const collegesRes = http.get(`${BASE_URL}/colleges`, {
      headers: { Authorization: `Bearer ${authToken}` },
    });
    check(collegesRes, {
      'colleges status is 200': (r) => r.status === 200,
      'colleges has data': (r) => r.json('data') !== null,
    });
  });

  sleep(1);

  // 4. Get events feed
  group('Browse Events Feed', () => {
    const eventsRes = http.get(`${BASE_URL}/events/feed/personalized`, {
      headers: { Authorization: `Bearer ${authToken}` },
    });
    check(eventsRes, {
      'events status is 200': (r) => r.status === 200,
      'events has data': (r) => r.json('data') !== null,
      'events response < 2s': (r) => r.timings.duration < 2000,
    });
  });

  sleep(2);

  // 5. Register for event (if events available)
  group('Register for Event', () => {
    const eventsRes = http.get(`${BASE_URL}/events/feed/personalized`, {
      headers: { Authorization: `Bearer ${authToken}` },
    });
    const events = eventsRes.json('data');

    if (events && events.length > 0) {
      const eventId = events[0].id;
      const regRes = http.post(
        `${BASE_URL}/registrations`,
        JSON.stringify({
          event_id: eventId,
          team_id: null,
        }),
        {
          headers: { Authorization: `Bearer ${authToken}`, 'Content-Type': 'application/json' },
        },
      );
      check(regRes, {
        'registration status is 201': (r) => r.status === 201,
        'registration has id': (r) => r.json('id') !== null,
      });
    }
  });

  sleep(1);

  // 6. Get user profile
  group('Get User Profile', () => {
    const profileRes = http.get(`${BASE_URL}/auth/me`, {
      headers: { Authorization: `Bearer ${authToken}` },
    });
    check(profileRes, {
      'profile status is 200': (r) => r.status === 200,
      'profile has user data': (r) => r.json('id') !== null,
    });
  });

  sleep(1);

  // 7. Get leaderboard
  group('View Leaderboard', () => {
    const leaderboardRes = http.get(`${BASE_URL}/leaderboard?limit=20`, {
      headers: { Authorization: `Bearer ${authToken}` },
    });
    check(leaderboardRes, {
      'leaderboard status is 200': (r) => r.status === 200,
    });
  });

  sleep(1);
}
