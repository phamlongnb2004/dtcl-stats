// Sinh trận đấu GIẢ LẬP để xem thử giao diện khi chưa có Riot API key.
// Số liệu tạo ra là ngẫu nhiên — KHÔNG phải meta thật. Chạy "npm run update" để lấy dữ liệu thật.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { ROOT, paths } from '../lib/env.js';
import { traitKey } from '../lib/util.js';

if (!fs.existsSync(paths.staticRaw)) {
  const r = spawnSync(process.execPath, [path.join(ROOT, 'scripts', 'static.js')], { stdio: 'inherit' });
  if (r.status !== 0) process.exit(1);
}
const S = JSON.parse(fs.readFileSync(paths.staticRaw, 'utf8'));
let seed = 42;
const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
const pick = a => a[Math.floor(rnd() * a.length)];

const units = Object.values(S.units).filter(u => !u.unknown);
const traits = Object.values(S.traits).filter(t => t.levels.length > 1);
const CARRY_ITEMS = ['TFT_Item_InfinityEdge', 'TFT_Item_RabadonsDeathcap', 'TFT_Item_JeweledGauntlet', 'TFT_Item_SpearOfShojin', 'TFT_Item_GuinsoosRageblade',
  'TFT_Item_LastWhisper', 'TFT_Item_Bloodthirster', 'TFT_Item_HextechGunblade', 'TFT_Item_ArchangelsStaff', 'TFT_Item_BlueBuff', 'TFT_Item_Deathblade',
  'TFT_Item_MadredsBloodrazor', 'TFT_Item_TitansResolve'].filter(i => S.items[i]);
const TANK_ITEMS = ['TFT_Item_WarmogsArmor', 'TFT_Item_DragonsClaw', 'TFT_Item_GargoyleStoneplate', 'TFT_Item_BrambleVest', 'TFT_Item_Redemption',
  'TFT_Item_SteraksGage', 'TFT_Item_IonicSpark', 'TFT_Item_NightHarvester', 'TFT_Item_Crownguard'].filter(i => S.items[i]);

// Tạo ~16 "đội hình mẫu"
const archetypes = [];
for (let k = 0; k < 16; k++) {
  const t = traits[k % traits.length];
  const members = units.filter(u => u.traits.includes(t.id));
  if (members.length < 2) continue;
  const reroll = k % 4 === 1;
  const sorted = [...members].sort((a, b) => b.cost - a.cost);
  const carry = reroll ? (members.find(u => u.cost <= 3) || sorted[0]) : sorted[0];
  const tank = members.find(u => u !== carry) || pick(units);
  const core = [...new Set([carry, tank, ...members, ...Array.from({ length: 6 }, () => pick(units))])].slice(0, 10);
  const ci = [...CARRY_ITEMS].sort(() => rnd() - 0.5).slice(0, 4);
  const ti = [...TANK_ITEMS].sort(() => rnd() - 0.5).slice(0, 4);
  archetypes.push({ carry, tank, core, ci, ti, reroll, strength: rnd() * 1.6, weight: 0.4 + rnd() });
}
const totalW = archetypes.reduce((s, a) => s + a.weight, 0);
const chooseArch = () => { let r = rnd() * totalW; for (const a of archetypes) { if ((r -= a.weight) <= 0) return a; } return archetypes[0]; };

function board(a, level) {
  const list = a.core.slice(0, level);
  return list.map(u => {
    let items = [];
    if (u === a.carry) items = [...a.ci].sort(() => rnd() - 0.5).slice(0, 3);
    else if (u === a.tank) items = [...a.ti].sort(() => rnd() - 0.5).slice(0, 2 + (rnd() > 0.5 ? 1 : 0));
    else if (rnd() < 0.15) items = [pick(TANK_ITEMS)];
    const star = a.reroll && u.cost <= 3 && rnd() < 0.75 ? 3 : rnd() < 0.7 ? 2 : 1;
    return [u.id, star, items, u.cost];
  });
}
function traitsOf(b) {
  const count = {};
  for (const [id] of new Map(b.map(x => [x[0], x]))) for (const t of S.units[id].traits) count[t] = (count[t] || 0) + 1;
  const out = [];
  for (const [id, n] of Object.entries(count)) {
    const t = S.traits[id]; if (!t) continue;
    const reached = t.levels.filter(l => n >= (l.min ?? 99));
    if (!reached.length) continue;
    out.push([t.api || id, n, reached[reached.length - 1].style, reached.length, t.levels.length]);
  }
  return out;
}

const N = +(process.argv[2] || 1500);
const now = Date.now();
const lines = [];
for (let m = 0; m < N; m++) {
  const ps = Array.from({ length: 8 }, () => {
    const a = chooseArch();
    const level = a.reroll ? 7 + (rnd() < 0.3 ? 1 : 0) : 8 + (rnd() < 0.4 ? 1 : 0);
    return { a, level, power: a.strength + rnd() * 2.2 };
  }).sort((x, y) => y.power - x.power);
  lines.push(JSON.stringify({
    id: `DEMO_${m}`, t: now - Math.floor(rnd() * 5 * 864e5), v: 'Version 16.24.700.1 [PUBLIC] <Releases/16.24>', q: 1100, set: S.set, core: S.mutator,
    p: ps.map((p, i) => { const b = board(p.a, p.level); return { pl: i + 1, lv: p.level, r: 30 + (8 - i) * 2, tr: traitsOf(b), u: b }; }),
  }));
}
fs.writeFileSync(paths.matches, lines.join('\n') + '\n');
fs.writeFileSync(path.join(paths.data, '.demo'), '1');
console.log(`Đã tạo ${N} trận giả lập (mùa ${S.set}) → data/matches.ndjson`);
void traitKey;
