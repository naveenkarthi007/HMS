/**
 * API login smoke test.
 *
 * Usage:
 *   LOGIN_TEST_PASSWORD=... node scripts/login-test.js <email> [baseUrl]
 *   (baseUrl defaults to http://localhost:5173, i.e. the Vite dev server)
 *
 * The password is read from the LOGIN_TEST_PASSWORD environment variable so it never appears in
 * shell history or the process list. Cookie values (tokens) are never printed, only their attributes.
 */
const https = require('https');
const http = require('http');

const email = process.argv[2];
const baseUrl = (process.argv[3] || process.env.LOGIN_TEST_URL || 'http://localhost:5173').replace(/\/+$/, '');
const password = process.env.LOGIN_TEST_PASSWORD;

if (!email || !password) {
  console.error('Usage: LOGIN_TEST_PASSWORD=<password> node scripts/login-test.js <email> [baseUrl]');
  process.exit(1);
}

const url = new URL(`${baseUrl}/hostel/api/v1/auth/login`);
const client = url.protocol === 'https:' ? https : http;
const postData = JSON.stringify({ email, password });

console.log(`\n--- Logging in as ${email} ---`);
console.log(`Target: ${url.href}\n`);

const req = client.request(
  url,
  {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Content-Length': Buffer.byteLength(postData),
      'X-Requested-With': 'XMLHttpRequest',
      Origin: url.origin,
    },
  },
  (res) => {
    let raw = '';
    res.on('data', (chunk) => (raw += chunk));
    res.on('end', () => {
      console.log(`Status Code: ${res.statusCode} ${res.statusMessage}`);
      console.log('\nCookies received (values hidden):');
      for (const cookie of res.headers['set-cookie'] || []) {
        const [pair, ...attributes] = cookie.split(';').map((part) => part.trim());
        const name = pair.split('=')[0];
        console.log(`  - ${name}; ${attributes.join('; ')}`);
      }
      try {
        const json = JSON.parse(raw);
        console.log('\nResponse:');
        console.dir(json.data?.user ? { user: json.data.user } : json, { depth: null });
      } catch {
        console.log('\nRaw body (first 500 characters):\n', raw.slice(0, 500));
      }
    });
  },
);

req.on('error', (err) => console.error('Request failed:', err.message));
req.write(postData);
req.end();
