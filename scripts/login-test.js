/**
 * API Login Test Script
 * Usage: node scripts/login-test.js [email] [password]
 */
const https = require('https');
const http = require('http');

const email = process.argv[2] || 'super@hms.dev';
const password = process.argv[3] || 'Password@123';
const baseUrl = process.argv[4] || 'https://naveenkarthim.site';

console.log(`\n--- Logging in as ${email} ---`);
console.log(`Target: ${baseUrl}/hostel/api/v1/auth/login\n`);

const postData = JSON.stringify({ email, password });

const url = new URL(`${baseUrl}/hostel/api/v1/auth/login`);
const client = url.protocol === 'https:' ? https : http;

const req = client.request(
  url,
  {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Content-Length': Buffer.byteLength(postData),
      Origin: baseUrl,
    },
  },
  (res) => {
    let raw = '';
    res.on('data', (chunk) => (raw += chunk));
    res.on('end', () => {
      console.log(`Status Code: ${res.statusCode} ${res.statusMessage}`);
      console.log('\nCookies Received:');
      (res.headers['set-cookie'] || []).forEach((c) => console.log('  -', c.split(';')[0]));

      try {
        const json = JSON.parse(raw);
        console.log('\nUser Profile:');
        console.dir(json.data?.user || json, { depth: null });
      } catch {
        console.log('\nRaw Body:\n', raw);
      }
    });
  }
);

req.on('error', (err) => console.error('Request failed:', err.message));
req.write(postData);
req.end();
