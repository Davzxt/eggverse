#!/usr/bin/env node
/* Puts the game server's current public address into site/js/config.js on GitHub,
 * so the site (Vercel deploys every push to main) always points to the right place.
 * Needs in server/.env:  GITHUB_TOKEN=<fine-grained token, Contents: read and write, only this repo>
 *                        GITHUB_REPO=Davzxt/eggverse   (optional, this is the default)
 * Usage: node src/publish-url.js https://name.trycloudflare.com
 */
'use strict';
const fs = require('fs');
const path = require('path');

function env() {
  const out = {};
  try {
    for (const line of fs.readFileSync(path.join(__dirname, '..', '.env'), 'utf8').split('\n')) {
      const m = line.match(/^\s*([A-Z_]+)\s*=\s*(.*)\s*$/);
      if (m) out[m[1]] = m[2].replace(/^['"]|['"]$/g, '');
    }
  } catch (e) { /* no .env */ }
  return Object.assign(out, process.env);
}

async function main() {
  const url = String(process.argv[2] || '').trim().replace(/\/$/, '');
  if (!/^https:\/\/[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(url)) { console.error('usage: node src/publish-url.js https://your-address'); process.exit(2); }
  const E = env();
  const token = E.GITHUB_TOKEN, repo = E.GITHUB_REPO || 'Davzxt/eggverse', branch = E.GITHUB_BRANCH || 'main';
  if (!token) { console.error('GITHUB_TOKEN is not set in server/.env: put the address in site/js/config.js by hand: ' + url); process.exit(3); }
  const api = 'https://api.github.com/repos/' + repo + '/contents/site/js/config.js';
  const headers = { Authorization: 'Bearer ' + token, Accept: 'application/vnd.github+json', 'User-Agent': 'eggverse-server', 'X-GitHub-Api-Version': '2022-11-28' };
  const cur = await fetch(api + '?ref=' + encodeURIComponent(branch), { headers });
  if (!cur.ok) throw new Error('read config.js: HTTP ' + cur.status + ' ' + (await cur.text()).slice(0, 200));
  const j = await cur.json();
  const text = Buffer.from(j.content, 'base64').toString('utf8');
  if (!/server:\s*'[^']*'/.test(text)) throw new Error('config.js has no server: line');
  const next = text.replace(/server:\s*'[^']*'/, "server: '" + url + "'");
  if (next === text) { console.log('config.js already points to ' + url); return; }
  const put = await fetch(api, { method: 'PUT', headers: Object.assign({ 'Content-Type': 'application/json' }, headers),
    body: JSON.stringify({ message: 'Game server moved to ' + url + ' (automatic)', content: Buffer.from(next).toString('base64'), sha: j.sha, branch }) });
  if (!put.ok) throw new Error('write config.js: HTTP ' + put.status + ' ' + (await put.text()).slice(0, 200));
  console.log('Published ' + url + ' to ' + repo + ' (' + branch + '). Vercel will deploy it in about a minute.');
}
main().catch((e) => { console.error('publish-url failed: ' + e.message); process.exit(1); });
