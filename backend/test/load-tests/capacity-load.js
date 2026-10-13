import http from 'k6/http';
import { check, group, sleep } from 'k6';

export const options = {
  stages: [
    { duration: '1m', target: 50 }, // Ramp up to 50 concurrent users
    { duration: '3m', target: 200 }, // Ramp up to 200 concurrent users
    { duration: '5m', target: 200 }, // Hold at 200 for 5 minutes
    { duration: '2m', target: 0 }, // Ramp down
  ],
  thresholds: {
    http_req_duration: ['p(95)<200', 'p(99)<500'],
    http_req_failed: ['rate<0.05'],
    'group_duration{staticContentType:html}': ['p(99)<1000'],
  },
};

const BASE_URL = __ENV.BASE_URL || 'http://localhost:3000';
const EVENT_ID = __ENV.EVENT_ID || 'test-event-id';
const LEAD_TOKEN = __ENV.LEAD_TOKEN || 'test-token';

export default function () {
  // Each user tries to register for the same event
  group(`Capacity Load Test - Event ${EVENT_ID}`, () => {
    const signupRes = http.post(
      `${BASE_URL}/auth/signup`,
      JSON.stringify({
        email: `capacity-test-${Date.now()}-${Math.random()}@example.com`,
        password: 'TestPass123!',
        name: 'Capacity User',
        phone: `${Math.floor(Math.random() * 10000000000)}`,
      }),
      {
        headers: { 'Content-Type': 'application/json' },
      },
    );

    let userToken;
    if (signupRes.status === 201) {
      const loginRes = http.post(
        `${BASE_URL}/auth/login`,
        JSON.stringify({
          email: signupRes.json('user.email'),
          password: 'TestPass123!',
        }),
        {
          headers: { 'Content-Type': 'application/json' },
        },
      );
      userToken = loginRes.json('access_token');
    }

    if (userToken) {
      const regRes = http.post(
        `${BASE_URL}/registrations`,
        JSON.stringify({
          event_id: EVENT_ID,
          team_id: null,
        }),
        {
          headers: {
            Authorization: `Bearer ${userToken}`,
            'Content-Type': 'application/json',
          },
        },
      );

      check(regRes, {
        'registration succeeded or hit capacity': (r) => [201, 409, 429].includes(r.status),
        'response time < 500ms': (r) => r.timings.duration < 500,
      });

      // If registered, try to get pending verifications (lead operation)
      if (regRes.status === 201) {
        sleep(0.5);

        const verifyRes = http.get(
          `${BASE_URL}/registrations/events/${EVENT_ID}/pending-verifications`,
          {
            headers: {
              Authorization: `Bearer ${LEAD_TOKEN}`,
            },
          },
        );

        check(verifyRes, {
          'verification list retrieved': (r) => [200, 403].includes(r.status),
        });
      }
    }

    sleep(Math.random() * 2);
  });
}
