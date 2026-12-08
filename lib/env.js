// Đọc file .env (không cần thư viện ngoài)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function loadEnv() {
  const file = path.join(ROOT, '.env');
  if (!fs.existsSync(file)) return;
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (!m) continue;
    let v = m[2];
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
    if (process.env[m[1]] === undefined) process.env[m[1]] = v;
  }
}
loadEnv();

const e = process.env;
export const config = {
  apiKey: e.RIOT_API_KEY || '',
  platform: (e.PLATFORM || 'vn2').toLowerCase(),
  region: (e.REGION || 'sea').toLowerCase(),
  tiers: (e.TIERS || 'CHALLENGER,GRANDMASTER,MASTER').split(',').map(s => s.trim().toUpperCase()).filter(Boolean),
  maxPlayers: +(e.MAX_PLAYERS || 300),
  matchesPerPlayer: +(e.MATCHES_PER_PLAYER || 20),
  days: +(e.DAYS || 7),
  ratePerSec: +(e.RATE_PER_SEC || 20),
  ratePer2Min: +(e.RATE_PER_2MIN || 100),
  cdragonChannel: e.CDRAGON_CHANNEL || 'latest',
  locale: e.LOCALE || 'vi_vn',
  setNumber: e.SET_NUMBER ? +e.SET_NUMBER : null,
  latestPatchOnly: (e.LATEST_PATCH_ONLY || 'true') !== 'false',
  siteName: e.SITE_NAME || 'DTCL Stats',
  siteTagline: e.SITE_TAGLINE || 'Guides & Stats',
  announcement: e.ANNOUNCEMENT || '',
  staticFixture: e.STATIC_FIXTURE || '',
};

export const paths = {
  data: path.join(ROOT, 'data'),
  matches: path.join(ROOT, 'data', 'matches.ndjson'),
  players: path.join(ROOT, 'data', 'players.json'),
  staticRaw: path.join(ROOT, 'data', 'static.json'),
  public: path.join(ROOT, 'public'),
  out: path.join(ROOT, 'public', 'data'),
  content: path.join(ROOT, 'content'),
};
fs.mkdirSync(paths.data, { recursive: true });
fs.mkdirSync(paths.out, { recursive: true });
