import http from 'k6/http';
import { check, group, sleep } from 'k6';

export const options = {
  stages: [
    { duration: '30s', target: 50 }, // Ramp to 50 users (simulating burst of UPI submissions)
    { duration: '30s', target: 50 }, // Hold for 30 seconds
    { duration: '30s', target: 0 }, // Ramp down
  ],
  thresholds: {
    http_req_duration: ['p(95)<1000', 'p(99)<3000'],
    http_req_failed: ['rate<0.2'], // Allow higher failure rate for rate limiting
  },
};

const BASE_URL = __ENV.BASE_URL || 'http://localhost:3000';
const EVENT_ID = __ENV.EVENT_ID || 'test-upi-event-id';
const LEAD_TOKEN = __ENV.LEAD_TOKEN || 'test-lead-token';

export default function () {
  group('UPI Burst Test - Submission', () => {
    // Signup and login
    const signupRes = http.post(
      `${BASE_URL}/auth/signup`,
      JSON.stringify({
        email: `upi-burst-${Date.now()}-${Math.random()}@example.com`,
        password: 'TestPass123!',
        name: 'UPI Burst User',
        phone: `${Math.floor(Math.random() * 10000000000)}`,
      }),
      {
        headers: { 'Content-Type': 'application/json' },
      },
    );

    if (signupRes.status !== 201) return;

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

    const userToken = loginRes.json('access_token');
    const userId = loginRes.json('user.id');

    if (!userToken) return;

    // Register for the UPI event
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

    if (regRes.status !== 201) return;

    const registrationId = regRes.json('id');

    // Submit UPI payment with unique transaction ID
    const txnId = `txn-${userId}-${Date.now()}-${Math.random()}`;
    const upiRes = http.post(
      `${BASE_URL}/registrations/${registrationId}/upi-payment`,
      JSON.stringify({
        upi_txn_id: txnId,
      }),
      {
        headers: {
          Authorization: `Bearer ${userToken}`,
          'Content-Type': 'application/json',
        },
      },
    );

    check(upiRes, {
      'UPI submission status valid': (r) => [200, 201, 409, 429, 403].includes(r.status),
      'UPI response time < 2s': (r) => r.timings.duration < 2000,
    });

    if (upiRes.status === 200 || upiRes.status === 201) {
      // Attempt verification by lead
      sleep(0.5);

      const verifyRes = http.post(
        `${BASE_URL}/registrations/${registrationId}/verify-upi`,
        JSON.stringify({
          verified_amount: 100,
        }),
        {
          headers: {
            Authorization: `Bearer ${LEAD_TOKEN}`,
            'Content-Type': 'application/json',
          },
        },
      );

      check(verifyRes, {
        'verification status valid': (r) => [200, 403, 404].includes(r.status),
      });
    }

    sleep(Math.random() * 1);
  });
}
