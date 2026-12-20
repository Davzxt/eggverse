#!/usr/bin/env node
'use strict';
/*
 * Eggverse staff tool. Run it ON THE VPS, in the server folder, while the server is running:
 *
 *   node src/admin.js create-owner Eggverse      create the official owner account (asks for a password)
 *   node src/admin.js create-admin SomeName      create a new admin account
 *   node src/admin.js promote SomeName mod       give a role: user, mod, admin or owner
 *   node src/admin.js demote SomeName            back to a normal user
 *   node src/admin.js reset-password SomeName    set a new password (signs them out everywhere)
 *   node src/admin.js unban SomeName
 *
 * It talks to the running server on 127.0.0.1 with the secret key in data/admin.key,
 * so passwords never leave the VPS.
 */
const fs = require('fs');
const path = require('path');
const http = require('http');
const readline = require('readline');

const HERE = path.join(__dirname, '..');
const env = {};
try { fs.readFileSync(path.join(HERE, '.env'), 'utf8').split('\n').forEach((l) => { const m = /^\s*([A-Z_]+)=(.*)$/.exec(l); if (m) env[m[1]] = m[2].trim(); }); } catch (e) { /* no .env */ }
const PORT = +(process.env.PORT || env.PORT || 8080);
const DATA_DIR = path.resolve(process.env.DATA_DIR || env.DATA_DIR || path.join(HERE, 'data'));

function askHidden(q) {
  if (process.env.EGG_PASSWORD) return Promise.resolve(process.env.EGG_PASSWORD);
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    rl._writeToOutput = (s) => { if (s.includes(q)) rl.output.write(s); else rl.output.write('*'); };
    rl.question(q, (a) => { rl.close(); process.stdout.write('\n'); resolve(a); });
  });
}
function call(body) {
  let key; try { key = fs.readFileSync(path.join(DATA_DIR, 'admin.key'), 'utf8').trim(); } catch (e) { console.error('Could not read ' + path.join(DATA_DIR, 'admin.key') + '. Start the server first.'); process.exit(1); }
  return new Promise((resolve, reject) => {
    const data = JSON.stringify(body);
    const req = http.request({ host: '127.0.0.1', port: PORT, path: '/api/_admin', method: 'POST', headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(data), 'X-Admin-Key': key } }, (res) => {
      let s = ''; res.on('data', (c) => { s += c; }); res.on('end', () => { try { resolve({ status: res.statusCode, body: JSON.parse(s) }); } catch (e) { reject(new Error('Bad answer: ' + s)); } });
    });
    req.on('error', (e) => reject(new Error('The server is not answering on port ' + PORT + ' (' + e.message + ')')));
    req.end(data);
  });
}

(async () => {
  const [cmd, name, arg] = process.argv.slice(2);
  const usage = () => { console.log(fs.readFileSync(__filename, 'utf8').split('*/')[0].split('\n').filter((l) => /node src/.test(l)).map((l) => l.replace(/^\s*\*\s?/, '')).join('\n')); process.exit(1); };
  if (!cmd || !name) usage();
  let body;
  if (cmd === 'create-owner' || cmd === 'create-admin' || cmd === 'reset-password') {
    const pw = await askHidden('Password for ' + name + ' (8+ characters): ');
    const pw2 = process.env.EGG_PASSWORD ? pw : await askHidden('Type it again: ');
    if (pw !== pw2) { console.error('The passwords are different.'); process.exit(1); }
    body = { cmd, name, password: pw };
  } else if (cmd === 'promote') body = { cmd, name, role: arg };
  else if (cmd === 'demote') body = { cmd: 'promote', name, role: 'user' };
  else if (cmd === 'unban') body = { cmd, name };
  else usage();
  try {
    const r = await call(body);
    if (r.status === 200) console.log('Done:', JSON.stringify(r.body));
    else { console.error('Error:', r.body.error || r.status); process.exit(1); }
  } catch (e) { console.error(e.message); process.exit(1); }
})();
