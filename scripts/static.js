// Tải dữ liệu tĩnh (tên tiếng Việt, icon, chỉ số, mô tả) từ CommunityDragon cho mùa hiện tại
import fs from 'node:fs';
import { config, paths } from '../lib/env.js';
import { readMatches } from '../lib/store.js';
import { traitKey, unitKey } from '../lib/util.js';

const CD = `https://raw.communitydragon.org/${config.cdragonChannel}`;
const icon = p => (p ? `${CD}/game/${p.toLowerCase().replace(/\.(tex|dds)$/, '.png')}` : null);

function fmt(v) {
  if (typeof v !== 'number') return v ?? '?';
  return Number.isInteger(v) ? String(v) : String(Math.round(v * 100) / 100);
}
function lookup(vars, name) {
  if (!vars) return undefined;
  const k = Object.keys(vars).find(x => x.toLowerCase() === name.toLowerCase());
  return k === undefined ? undefined : vars[k];
}
function subst(text, vars) {
  return text.replace(/@([A-Za-z0-9_.]+)(\*(\d+))?@/g, (_, name, __, mul) => {
    let v = lookup(vars, name);
    if (v === undefined) return '?';
    if (Array.isArray(v)) return v.map(x => fmt(mul ? x * +mul : x)).join('/');
    return fmt(mul ? v * +mul : v);
  });
}
function clean(html) {
  return String(html || '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/%i:[a-zA-Z]+%/g, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function traitDesc(t) {
  const desc = t.desc || '';
  const first = desc.search(/<(row|expandRow)>/);
  const base = first >= 0 ? desc.slice(0, first) : desc;
  const baseVars = { ...(t.effects?.[0]?.variables || {}), MinUnits: t.effects?.[0]?.minUnits };
  return clean(subst(base, baseVars));
}

function abilityDesc(c) {
  const a = c.ability || {};
  const vars = {};
  for (const v of a.variables || []) vars[v.name] = Array.isArray(v.value) ? v.value.slice(1, 4) : v.value;
  return { name: a.name || '', desc: clean(subst(a.desc || '', vars)) };
}

async function loadRaw() {
  if (config.staticFixture) return JSON.parse(fs.readFileSync(config.staticFixture, 'utf8'));
  const url = `${CD}/cdragon/tft/${config.locale}.json`;
  console.log('Tải', url);
  const res = await fetch(url);
  if (!res.ok) throw new Error(`CommunityDragon ${res.status}`);
  return res.json();
}

async function main() {
  const raw = await loadRaw();
  // Xác định mùa: ưu tiên .env, sau đó mùa xuất hiện nhiều nhất trong trận đã crawl, cuối cùng là mùa số lớn nhất
  let setNumber = config.setNumber;
  if (!setNumber) {
    const count = {};
    for (const m of await readMatches()) count[m.set] = (count[m.set] || 0) + 1;
    const best = Object.entries(count).sort((a, b) => b[1] - a[1])[0];
    if (best) setNumber = +best[0];
  }
  const mains = raw.setData.filter(s => /^TFTSet\d+$/.test(s.mutator));
  let set = mains.find(s => s.number === setNumber) || null;
  if (!set) {
    set = mains.sort((a, b) => b.number - a.number)[0];
    if (setNumber) console.warn(`! CommunityDragon chưa có mùa ${setNumber}, tạm dùng mùa ${set.number}. Tên/icon tướng mới có thể thiếu.`);
  }
  console.log(`Mùa: ${set.number} (${set.mutator}) — ${set.champions.length} tướng, ${set.traits.length} tộc hệ`);

  const traitByName = {};
  const traits = {};
  for (const t of set.traits) {
    const key = traitKey(t.apiName);
    traits[key] = {
      id: key, api: t.apiName, name: t.name, icon: icon(t.icon), desc: traitDesc(t),
      levels: (t.effects || []).map(e => ({ min: e.minUnits, max: e.maxUnits, style: e.style })),
    };
    traitByName[t.name] = key;
  }

  const units = {};
  for (const c of set.champions) {
    if (!c.cost || !c.traits?.length) continue;
    const iconPath = c.tileIcon || c.squareIcon || c.icon;
    const folder = (String(iconPath || '').toLowerCase().match(/characters\/([^/]+)\//) || [])[1];
    // Riot trả character_id dạng "TFT18_Ahri" ≈ tên thư mục icon; characterName của CDragon có thể là "DA_18_Ahri"
    let key = unitKey(folder || c.characterName || c.apiName);
    if (units[key]) key = unitKey(c.characterName || c.apiName);
    const ab = abilityDesc(c);
    units[key] = {
      id: key, api: c.apiName, name: c.name, cost: c.cost,
      traits: c.traits.map(n => traitByName[n] || traitKey(n)),
      icon: icon(c.squareIcon || iconPath), tile: icon(c.tileIcon || iconPath),
      stats: c.stats ? {
        hp: c.stats.hp, mana: c.stats.mana, initialMana: c.stats.initialMana, armor: c.stats.armor,
        mr: c.stats.magicResist, as: c.stats.attackSpeed, range: c.stats.range, ad: c.stats.damage,
      } : null,
      ability: ab,
      aliases: [c.apiName, c.characterName, folder, String(c.apiName || '').replace(/^DA_(\d+)_/i, 'TFT$1_')].filter(Boolean).map(unitKey),
    };
  }

  const items = {};
  for (const it of raw.items || []) {
    if (!it.apiName || !it.icon) continue;
    if (!/(^TFT_Item_|^TFT\d+_Item_|Emblem|Artifact|Ornn|Radiant)/i.test(it.apiName)) continue;
    items[it.apiName] = {
      id: it.apiName, name: (it.name || '').trim(), icon: icon(it.icon),
      desc: clean(subst(it.desc || '', it.effects || {})),
      from: (it.composition || []).filter(x => x !== it.apiName),
      tags: it.tags || [],
    };
  }

  const out = { set: set.number, mutator: set.mutator, setName: set.name, channel: config.cdragonChannel, units, traits, items, fetchedAt: Date.now() };
  fs.writeFileSync(paths.staticRaw, JSON.stringify(out));
  console.log(`Đã lưu ${Object.keys(units).length} tướng, ${Object.keys(traits).length} tộc hệ, ${Object.keys(items).length} trang bị → data/static.json`);
}

main().catch(e => { console.error('Lỗi:', e.message); process.exit(1); });
