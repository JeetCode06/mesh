import http from 'k6/http';
import { check, group, sleep } from 'k6';

export const options = {
  stages: [
    { duration: '1m', target: 50 },
    { duration: '5m', target: 100 }, // Sustained 100 RPS auth load
    { duration: '1m', target: 0 },
  ],
  thresholds: {
    http_req_duration: ['p(95)<300', 'p(99)<1000'],
    http_req_failed: ['rate<0.1'],
  },
};

const BASE_URL = __ENV.BASE_URL || 'http://localhost:3000';

export default function () {
  // Test login endpoints under sustained load
  group('Auth Stress - Login', () => {
    const email = `stress-test-${Math.random()}@example.com`;
    const password = 'TestPass123!';

    // First, try to signup
    const signupRes = http.post(
      `${BASE_URL}/auth/signup`,
      JSON.stringify({
        email,
        password,
        name: 'Stress Test User',
        phone: `${Math.floor(Math.random() * 10000000000)}`,
      }),
      {
        headers: { 'Content-Type': 'application/json' },
      },
    );

    if (signupRes.status !== 201) {
      // User might already exist, skip to login
      loginAttempt(email, password);
      return;
    }

    sleep(0.1);

    // Login immediately after signup
    loginAttempt(email, password);
  });
}

function loginAttempt(email, password) {
  group('Login Attempt', () => {
    const loginRes = http.post(
      `${BASE_URL}/auth/login`,
      JSON.stringify({
        email,
        password,
      }),
      {
        headers: { 'Content-Type': 'application/json' },
      },
    );

    check(loginRes, {
      'login status valid': (r) => [200, 401, 429].includes(r.status),
      'login response < 300ms': (r) => r.timings.duration < 300,
    });

    if (loginRes.status === 200) {
      const token = loginRes.json('access_token');

      // Test token refresh under load
      sleep(0.2);

      const refreshRes = http.post(
        `${BASE_URL}/auth/refresh`,
        JSON.stringify({
          refresh_token: loginRes.json('refresh_token'),
        }),
        {
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
        },
      );

      check(refreshRes, {
        'refresh status valid': (r) => [200, 401].includes(r.status),
        'refresh response < 300ms': (r) => r.timings.duration < 300,
      });

      sleep(0.2);

      // Test accessing protected endpoint under load
      const meRes = http.get(`${BASE_URL}/auth/me`, {
        headers: { Authorization: `Bearer ${token}` },
      });

      check(meRes, {
        'profile fetch status 200': (r) => r.status === 200,
        'profile response < 200ms': (r) => r.timings.duration < 200,
      });
    }

    sleep(Math.random() * 1);
  });
}
