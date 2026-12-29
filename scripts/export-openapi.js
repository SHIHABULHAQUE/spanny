// Saves the running API's OpenAPI spec to docs/openapi.json (to send to the frontend team).
// Usage: start the api (npm run start:api), then: npm run docs:export [-- http://host:port]
const fs = require('node:fs');
const path = require('node:path');

const base = process.argv[2] || `http://localhost:${process.env.API_PORT || 3000}`;
const out = path.join(__dirname, '..', 'docs', 'openapi.json');

fetch(`${base}/docs-json`)
  .then((res) => {
    if (!res.ok) throw new Error(`${res.status} ${res.statusText}`);
    return res.json();
  })
  .then((spec) => {
    fs.mkdirSync(path.dirname(out), { recursive: true });
    fs.writeFileSync(out, JSON.stringify(spec, null, 2) + '\n');
    console.log(`Saved ${Object.keys(spec.paths).length} paths to ${out}`);
  })
  .catch((err) => {
    console.error(`Could not read ${base}/docs-json — is the api running? (${err.message})`);
    process.exit(1);
  });
