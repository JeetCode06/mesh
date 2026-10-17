// Helpers shared by the API test suites. Suites talk to a running Mesh API
// over HTTP as the two demo users, exactly as the web app does.

export const API = process.env.MESH_API_URL ?? 'http://localhost:3100/api/v1';
export const DEMO_PASSWORD = 'mesh-demo-password';

const totals = { pass: 0, fail: 0 };
export const results = () => ({ ...totals });

/** Records and prints one check. */
export function check(label, ok, detail = '') {
  totals[ok ? 'pass' : 'fail']++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? '  ' + detail : ''}`);
}

/**
 * One API call. `data` is the response envelope's data for JSON, the text
 * for CSV, and the raw bytes for anything else (PDFs, documents).
 */
export async function call(method, path, token, body, headers = {}) {
  // File uploads go as multipart; fetch sets that content type itself.
  const isForm = body instanceof FormData;
  const res = await fetch(path.startsWith('http') ? path : API + path, {
    method,
    headers: {
      ...(isForm ? {} : { 'content-type': 'application/json' }),
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...headers,
    },
    body: isForm ? body : body ? JSON.stringify(body) : undefined,
  });
  const type = res.headers.get('content-type') ?? '';
  let data;
  if (type.includes('json')) {
    const json = await res.json();
    data = json && typeof json === 'object' && 'data' in json ? json.data : json;
  } else if (type.includes('text/')) {
    data = await res.text();
  } else {
    data = await res.arrayBuffer();
  }
  return { status: res.status, data, headers: res.headers };
}

export async function login(email) {
  const res = await call('POST', '/auth/login', null, { email, password: DEMO_PASSWORD });
  if (!res.data?.access_token) throw new Error(`Could not sign in as ${email} (${res.status})`);
  return res.data.access_token;
}

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** The raw response, for downloads (PDFs, images). */
export function raw(path, token) {
  return fetch(path.startsWith('http') ? path : API + path, {
    headers: token ? { authorization: `Bearer ${token}` } : {},
  });
}

/**
 * Reads the test database directly, for what a person would get by email
 * (sign-up codes). Only for checks the API deliberately doesn't expose.
 */
export async function dbQuery(sql, params = []) {
  const { default: pg } = await import('pg');
  const client = new pg.Client({
    host: process.env.DB_HOST ?? 'localhost',
    port: Number(process.env.DB_PORT ?? 5432),
    user: process.env.DB_USERNAME ?? 'postgres',
    password: process.env.DB_PASSWORD ?? 'postgres',
    database: process.env.MESH_TEST_DB ?? 'mesh_api_test',
  });
  await client.connect();
  try {
    return (await client.query(sql, params)).rows;
  } finally {
    await client.end();
  }
}

export const TEST_PASSWORD = 'Str0ng!passw0rd-for-tests';

/**
 * A new student signed up with a password and verified the way a person
 * would (the code is read from the test database). Pass `college` the first
 * time a domain is used, to add that college. Returns their access token.
 */
export async function newStudent(email, college) {
  const res = await call('POST', '/auth/signup', null, { name: email.split('@')[0], email, password: TEST_PASSWORD, accept_terms: true, ...(college ? { college } : {}) });
  if (res.status !== 201) throw new Error(`Sign-up failed for ${email} (${res.status}): ${JSON.stringify(res.data)}`);
  const token = (await call('POST', '/auth/login', null, { email, password: TEST_PASSWORD })).data.access_token;
  const [{ token: otp }] = await dbQuery(
    `SELECT t.token FROM verification_tokens t JOIN users u ON u.id = t.user_id WHERE u.email = $1 ORDER BY t.created_at DESC LIMIT 1`,
    [email],
  );
  await call('POST', '/auth/verify-email', token, { otp });
  return (await call('POST', '/auth/login', null, { email, password: TEST_PASSWORD })).data.access_token;
}
