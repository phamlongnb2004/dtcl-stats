// Tải dữ liệu tĩnh (tên tiếng Việt, ảnh, chỉ số, mô tả) cho mùa hiện tại.
//   1. CommunityDragon: danh sách tướng/tộc hệ/trang bị của mùa, chỉ số, mô tả kỹ năng (Data Dragon không có các phần này).
//   2. Data Dragon của Riot (nguồn chính thức): ghi đè tên và ảnh cho mọi tướng/tộc hệ/trang bị mà nó có.
// Không ghi cứng bản hay mùa: bản Data Dragon lấy từ danh sách phiên bản của Riot, mùa tự nhận như trước.
// Mạng lỗi ở nguồn nào thì dùng nguồn còn lại hoặc bản đã lưu lần trước, không làm hỏng cả lần cập nhật.
import fs from 'node:fs';
import { config, paths } from '../lib/env.js';
import { readMatches } from '../lib/store.js';
import path from 'node:path';
import { traitKey, unitKey, chooseSet } from '../lib/util.js';
import { inferFromMatches } from '../lib/infer-traits.js';
import { syncHotfixes } from '../lib/hotfix-sync.js';

const DD = 'https://ddragon.leagueoflegends.com';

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
    .replace(/\\n/g, '\n')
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

// Lấy danh sách mùa chính (bỏ chế độ phụ), số lớn nhất trước. CommunityDragon có 2 kiểu: setData[] và sets{}
function listSets(raw) {
  const out = [];
  for (const s of raw.setData || []) {
    if (!/^TFTSet\d+$/i.test(s.mutator || '')) continue;
    out.push({ number: +s.number, mutator: s.mutator, name: s.name, champions: s.champions || [], traits: s.traits || [] });
  }
  for (const [k, s] of Object.entries(raw.sets || {})) {
    const n = +k;
    if (!n || out.some(x => x.number === n)) continue;
    out.push({ number: n, mutator: `TFTSet${n}`, name: s.name, champions: s.champions || [], traits: s.traits || [] });
  }
  return out.filter(s => s.champions.length).sort((a, b) => b.number - a.number);
}

async function fromCDragon() {
  const raw = await loadRaw();
  // Xác định mùa (không ghi cứng số mùa):
  //   1. SET_NUMBER trong .env (nếu muốn ép)
  //   2. mùa mới nhất có đủ trận trong dữ liệu thật đã crawl
  //   3. mùa có số lớn nhất mà CommunityDragon đang có (khi chưa có trận thật, ví dụ lúc xem thử dữ liệu mẫu)
  let setNumber = config.setNumber;
  const isDemo = fs.existsSync(path.join(paths.data, '.demo'));
  if (!setNumber && !isDemo) {
    const count = {};
    for (const m of await readMatches()) count[m.set] = (count[m.set] || 0) + 1;
    setNumber = chooseSet(count);
  }
  const sets = listSets(raw);
  if (!sets.length) throw new Error('Dữ liệu CommunityDragon không có mùa nào');
  let set = (setNumber && sets.find(s => s.number === setNumber)) || null;
  if (!set) {
    set = sets[0];
    if (setNumber) console.warn(`! CommunityDragon chưa có mùa ${setNumber}, tạm dùng mùa ${set.number}. Tên/icon tướng mới có thể thiếu — chạy lại sau vài giờ.`);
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
    // Mùa 19 trở đi Riot ghi đồ thường bằng mã DA_... (DA_Deathblade) cả trong trận lẫn CommunityDragon
    if (!/(^TFT_Item_|^TFT\d+_Item_|^DA_|Emblem|Artifact|Ornn|Radiant)/i.test(it.apiName)) continue;
    // Lõi tộc hệ cũng mang mã DA_ (DA_Jazz19_DigOnThis) nhưng ảnh nằm trong thư mục augment: không phải trang bị
    if (/^DA_/i.test(it.apiName) && (/Augment/i.test(it.apiName) || /augment/i.test(it.icon) || !(it.name || '').trim())) continue;
    items[it.apiName] = {
      id: it.apiName, name: (it.name || '').trim(), icon: icon(it.icon),
      desc: clean(subst(it.desc || '', it.effects || {})),
      from: (it.composition || []).filter(x => x !== it.apiName),
      tags: it.tags || [],
    };
  }

  // Lõi nâng cấp: giữ hết (trận thật chỉ dùng những lõi có xuất hiện), kèm bậc Bạc/Vàng/Kim Cương và cờ "Huyền Thoại"
  const augments = {};
  for (const it of raw.items || []) {
    if (!it.apiName || !/Augment/i.test(it.apiName) || !(it.name || '').trim()) continue;
    augments[it.apiName] = augmentRec(it.apiName, it.name, icon(it.icon), clean(subst(it.desc || '', it.effects || {})));
  }

  const out = { set: set.number, mutator: set.mutator, setName: set.name, channel: config.cdragonChannel, units, traits, items, augments, wantSet: setNumber || null, fetchedAt: Date.now() };
  await addTeamPlanner(out);
  return out;
}

// Bậc lõi đoán từ tên ảnh (…-i / -ii / -iii, t1/t2/t3, _1/_2/_3). Không đoán được thì để 0.
function augmentTier(s) {
  const f = String(s || '').toLowerCase().split('/').pop().replace(/\.(png|tex|dds)$/, '');
  if (/(^|[-_])(iii|t3|3)$|prismatic|hexcore/.test(f)) return 3;
  if (/(^|[-_])(ii|t2|2)$|gold/.test(f)) return 2;
  if (/(^|[-_])(i|t1|1)$|silver/.test(f)) return 1;
  return 0;
}
function augmentRec(id, name, img, desc) {
  // "Legend" = lõi gắn với Huyền Thoại: Riot không cho hiện tỉ lệ thắng của loại này
  return { id, name: String(name || '').trim(), icon: img, desc: desc || '', tier: augmentTier(img || id), legend: /Legend/i.test(id) };
}

// Mã Team Planner trong game: mỗi tướng có một số thứ tự riêng của mùa.
// CommunityDragon có file tftchampions-teamplanner.json; thiếu thì xếp theo character_id (A→Z) như cách game đánh số.
async function addTeamPlanner(out) {
  const ids = Object.keys(out.units).sort((a, b) => a.localeCompare(b, 'en'));
  ids.forEach((k, i) => { out.units[k].tp = i + 1; });
  out.teamPlannerSet = out.mutator;
  out.teamPlannerSrc = 'sorted';
  if (config.staticFixture) return;
  try {
    const res = await fetch(`${CD}/plugins/rcp-be-lol-game-data/global/default/v1/tftchampions-teamplanner.json`, { signal: AbortSignal.timeout(20000) });
    if (!res.ok) throw new Error(String(res.status));
    const tp = await res.json();
    const list = tp[out.mutator];
    if (!Array.isArray(list) || !list.length) throw new Error(`không có ${out.mutator}`);
    const byKey = {};
    for (const u of Object.values(out.units)) for (const k of [u.id, ...(u.aliases || [])]) byKey[unitKey(k)] = u;
    const recs = list.map(e => e.character_record || e).filter(r => r.character_id);
    const sorted = [...recs].sort((a, b) => a.character_id.localeCompare(b.character_id, 'en'));
    let n = 0;
    sorted.forEach((r, i) => {
      const u = byKey[unitKey(r.character_id)];
      if (!u) return;
      u.tp = +r.team_planner_code || i + 1; n++;
    });
    out.teamPlannerSrc = 'cdragon';
    console.log(`Team Planner: ${n} tướng có mã`);
  } catch (e) {
    // CommunityDragon chưa có mùa này → dùng bảng mã có sẵn trong data/team-planner/<mùa>.json (đã thử dán trong game)
    try {
      const local = JSON.parse(fs.readFileSync(path.join(paths.data, 'team-planner', `${out.mutator}.json`), 'utf8'));
      const codes = Object.fromEntries(Object.entries(local.codes || {}).map(([k, v]) => [unitKey(k), +v]));
      let n = 0;
      for (const u of Object.values(out.units)) {
        const c = [u.id, ...(u.aliases || [])].map(k => codes[unitKey(k)]).find(Boolean);
        u.tp = c || null; if (c) n++;
      }
      out.teamPlannerSrc = 'local';
      console.log(`Team Planner: ${n}/${Object.keys(out.units).length} tướng có mã (bảng mã có sẵn, CommunityDragon chưa có ${out.mutator})`);
    } catch {
      console.warn(`! Không tải được danh sách Team Planner (${e.message}), mã đội hình tạm đánh số theo tên tướng.`);
    }
  }
}

// ---------- Data Dragon (Riot)
const getJson = async url => {
  const res = await fetch(url, { signal: AbortSignal.timeout(20000) });
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  return res.json();
};
// Riot dùng dạng vi_VN, en_US; .env có thể ghi vi_vn
const ddLocale = l => { const [a, b] = String(l || 'vi_vn').split(/[_-]/); return `${a.toLowerCase()}_${(b || a).toUpperCase()}`; };

async function loadDDragon() {
  if (config.ddragonFixture) return JSON.parse(fs.readFileSync(config.ddragonFixture, 'utf8'));
  const version = config.ddragonVersion || (await getJson(`${DD}/api/versions.json`))[0];
  const files = ['tft-champion', 'tft-trait', 'tft-item'];
  const get = loc => Promise.all(files.map(f => getJson(`${DD}/cdn/${version}/data/${loc}/${f}.json`)));
  let locale = ddLocale(config.locale), data, namesOk = true;
  try { data = await get(locale); }
  catch (e) {
    // Thiếu bản tiếng Việt thì vẫn lấy ảnh từ bản tiếng Anh, tên giữ của CommunityDragon
    console.warn(`! Data Dragon chưa có ${locale} (${e.message}), lấy ảnh từ en_US, tên giữ theo CommunityDragon.`);
    locale = 'en_US'; namesOk = false; data = await get(locale);
  }
  const [champion, trait, item] = data;
  // Lõi nâng cấp và Linh Thú: không bắt buộc, lỗi thì bỏ qua
  const opt = f => getJson(`${DD}/cdn/${version}/data/${locale}/${f}.json`).catch(() => getJson(`${DD}/cdn/${version}/data/en_US/${f}.json`)).catch(() => null);
  const [augment, tactician] = await Promise.all([opt('tft-augments'), opt('tft-tactician')]);
  return { version, locale, namesOk, champion, trait, item, augment, tactician };
}

// Gom dữ liệu Data Dragon thành bảng tra theo mã (không phân biệt hoa thường)
function ddIndex(file, keyFn, defGroup, version) {
  const out = {};
  const entries = Array.isArray(file?.data) ? file.data.map(v => [v.id, v]) : Object.entries(file?.data || {});
  for (const [k, v] of entries) {
    if (!v) continue;
    const id = v.id || String(k).split('/').pop();
    // Tướng có 2 ảnh: image.icon = ảnh vuông (dùng cho ô tướng), image.full = ảnh nền/splash (dùng cho ảnh lớn)
    const file = v.image?.icon || v.image?.full, full = v.image?.full;
    const base = `${DD}/cdn/${version}/img/${v.image?.group || defGroup}/`;
    const rec = { name: (v.name || '').trim(), img: file ? base + file : null, splash: full && full !== file ? base + full : null };
    for (const key of new Set([id, String(k).split('/').pop()].filter(Boolean).map(keyFn))) if (!out[key]) out[key] = rec;
  }
  return out;
}


// Trang bị và lõi mã DA_... mà Data Dragon có nhưng bản đang dựng chưa có: thêm vào (không ghi đè cái đã có).
// Chạy mọi lần, kể cả khi CommunityDragon đã có mùa này: CommunityDragon có thể chưa đủ đồ/lõi theo mã DA_,
// thiếu thì trang web hiện mã tiếng Anh ("DA Deathblade") và không có ảnh.
function fillDDragonExtras(out, dd) {
  const list = f => (Array.isArray(f?.data) ? f.data : Object.values(f?.data || {}));
  const img = (group, file) => (file ? `${DD}/cdn/${dd.version}/img/${group}/${file}` : null);
  const clean = t => String(t || '').replace(/\r/g, '').replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, '').replace(/%i:[^%]+%/g, '').replace(/@[^@]+@/g, '?').replace(/[ \t]+/g, ' ').trim();
  let items = 0, augs = 0;
  for (const it of list(dd.item)) {
    if (!it?.id || out.items[it.id] || !/^DA_/.test(it.id) || !(it.name || '').trim()) continue;
    out.items[it.id] = { id: it.id, name: it.name.trim(), icon: img(it.image?.group || 'tft-item', it.image?.full), desc: clean(it.description), from: [], tags: [], src: 'ddragon' };
    items++;
  }
  out.augments = out.augments || {};
  for (const a of list(dd.augment)) {
    if (!a?.id || out.augments[a.id] || !/^DA_/.test(a.id) || !(a.name || '').trim()) continue;
    out.augments[a.id] = { ...augmentRec(a.id, a.name, img(a.image?.group || 'tft-augment', a.image?.full), clean(a.description)), src: 'ddragon' };
    augs++;
  }
  if (items || augs) console.log(`Data Dragon: thêm ${items} trang bị, ${augs} lõi mã DA_ còn thiếu`);
}

// Mùa mới mà CommunityDragon chưa cập nhật: dựng danh sách tướng/tộc hệ từ Data Dragon (Riot đã có tên + ảnh tiếng Việt),
// còn "tướng thuộc tộc hệ nào" và mốc kích hoạt thì suy ra từ chính dữ liệu trận (lib/infer-traits.js).
async function rebuildFromDDragon(out, dd, setNo) {
  const re = new RegExp(`(^|[^0-9])${setNo}([^0-9]|$)`);
  const list = f => (Array.isArray(f?.data) ? f.data : Object.values(f?.data || {}));
  const img = (group, file) => (file ? `${DD}/cdn/${dd.version}/img/${group}/${file}` : null);
  const champs = list(dd.champion).filter(c => c?.id && re.test(c.id) && c.cost);
  if (champs.length < 20) return false;
  const matches = (await readMatches()).filter(m => m.set === setNo);
  const ids = champs.map(c => unitKey(c.id));
  const { traitLevels, unitTraits } = inferFromMatches(matches, ids);
  const traits = {};
  for (const t of list(dd.trait).filter(t => t?.id && re.test(t.id))) {
    const key = traitKey(t.id);
    traits[key] = { id: key, api: t.id, name: (t.name || '').trim(), icon: img(t.image?.group || 'tft-trait', t.image?.full), desc: '', levels: traitLevels[key] || [], src: 'ddragon' };
  }
  const units = {};
  for (const c of champs) {
    const key = unitKey(c.id);
    units[key] = {
      id: key, api: c.id, name: (c.name || '').trim(), cost: c.cost,
      traits: (unitTraits[key] || []).filter(k => traits[k]),
      icon: img(c.image?.group || 'tft-champion', c.image?.icon || c.image?.full), tile: img(c.image?.group || 'tft-champion', c.image?.full),
      stats: null, ability: null, aliases: [key], src: 'ddragon', inferredTraits: true,
    };
  }
  // Lõi nâng cấp mùa mới (mã DA_..., gồm cả lõi mùa trước còn dùng) — chỉ tên, ảnh, mô tả; Riot không trả lõi trong dữ liệu trận
  const augs = list(dd.augment).filter(a => a?.id && /^DA_/.test(a.id) && a.name);
  if (augs.length) {
    const clean = t => String(t || '').replace(/\r/g, '').replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, '').replace(/%i:[^%]+%/g, '').replace(/@[^@]+@/g, '?').replace(/[ \t]+/g, ' ').trim();
    out.augments = {};
    for (const a of augs) out.augments[a.id] = { ...augmentRec(a.id, a.name, img(a.image?.group || 'tft-augment', a.image?.full), clean(a.description)), src: 'ddragon' };
  }
  const withTraits = Object.values(units).filter(u => u.traits.length).length;
  Object.assign(out, { set: setNo, mutator: `TFTSet${setNo}`, setName: `Set${setNo}`, units, traits, inferred: { matches: matches.length, units: withTraits } });
  out.augments = out.augments || {};
  await addTeamPlanner(out);
  console.log(`Mùa ${setNo} lấy từ Data Dragon ${dd.version}: ${champs.length} tướng, ${Object.keys(traits).length} tộc hệ, ${augs.length} lõi. Tộc hệ của ${withTraits} tướng suy ra từ ${matches.length} trận.`);
  return true;
}

async function overlayDDragon(out) {
  const src = { ddragon: null, cdragon: out.channel || config.cdragonChannel, matched: { units: 0, traits: 0, items: 0 } };
  out.sources = src;
  if (config.ddragon === 'off') { console.log('Data Dragon: tắt (DDRAGON=off), chỉ dùng CommunityDragon'); return; }
  let dd;
  try { dd = await loadDDragon(); }
  catch (e) { console.warn(`! Không tải được Data Dragon (${e.message}). Dùng tên/ảnh của CommunityDragon cho lần này.`); return; }
  src.ddragon = dd.version; src.ddLocale = dd.locale;
  // CommunityDragon chưa có mùa đang chơi → dựng từ Data Dragon + dữ liệu trận
  let want = out.wantSet;
  if (want === undefined) {
    const count = {};
    if (!fs.existsSync(path.join(paths.data, '.demo'))) for (const m of await readMatches()) count[m.set] = (count[m.set] || 0) + 1;
    want = config.setNumber || chooseSet(count);
  }
  if (want && out.set !== want) await rebuildFromDDragon(out, dd, want);
  fillDDragonExtras(out, dd);
  const lower = x => String(x || '').toLowerCase();
  const U = ddIndex(dd.champion, unitKey, 'tft-champion', dd.version);
  const T = ddIndex(dd.trait, traitKey, 'tft-trait', dd.version);
  const I = ddIndex(dd.item, lower, 'tft-item', dd.version);
  const apply = (obj, rec, kind, useImg = true) => {
    if (!rec) return false;
    if (!obj.cdIcon && obj.icon) obj.cdIcon = obj.icon; // giữ ảnh CommunityDragon để dự phòng
    if (useImg && rec.img) obj.icon = rec.img;
    if (useImg && rec.splash && kind === 'units') obj.tile = rec.splash;
    if (dd.namesOk && rec.name) obj.name = rec.name;
    obj.src = 'ddragon'; src.matched[kind]++;
    return true;
  };
  const unitImg = config.ddragon !== 'items-traits';
  for (const u of Object.values(out.units)) {
    const rec = [u.id, ...(u.aliases || [])].map(k => U[unitKey(k)]).find(Boolean);
    apply(u, rec, 'units', unitImg);
  }
  for (const t of Object.values(out.traits)) apply(t, T[traitKey(t.api || t.id)] || T[traitKey(t.id)], 'traits');
  for (const it of Object.values(out.items)) apply(it, I[lower(it.id)], 'items');
  if (dd.augment) {
    src.matched.augments = 0;
    const A = ddIndex(dd.augment, lower, 'tft-augment', dd.version);
    for (const a of Object.values(out.augments || {})) {
      if (apply(a, A[lower(a.id)], 'augments')) a.tier = a.tier || augmentTier(a.cdIcon);
    }
  }
  // Ảnh Linh Thú (Little Legends) chính thức của Riot, dùng làm hình trang trí trên trang chủ
  if (dd.tactician) {
    const tac = ddIndex(dd.tactician, lower, 'tft-tactician', dd.version);
    // Xếp theo mã mới nhất trước (mã Linh Thú/Tí Nị tăng dần theo ngày ra mắt) để trang chủ luôn có con mới
    const idOf = t => +((String(t.img).match(/(\d+)\.png$/) || [])[1] || 0);
    out.tacticians = Object.values(tac).filter(t => t.img && t.name).sort((a, b) => idOf(b) - idOf(a)).slice(0, 400)
      .map(t => ({ id: idOf(t), name: t.name, img: t.img, chibi: /Tí Nị|Chibi/i.test(t.name) }));
    console.log(`Linh Thú: ${out.tacticians.length} ảnh`);
  }
  const n = k => `${src.matched[k]}/${Object.keys(out[k]).length}`;
  console.log(`Data Dragon ${dd.version} (${dd.locale}): khớp ${n('units')} tướng, ${n('traits')} tộc hệ, ${n('items')} trang bị. Phần còn lại lấy từ CommunityDragon.`);
}

async function main() {
  // Tên + giờ ra mắt bản vá giữa kỳ (19.1B, 19.1C…) — lỗi mạng thì giữ danh sách cũ
  try { await syncHotfixes(); } catch (e) { console.warn('! Bỏ qua cập nhật bản vá giữa kỳ: ' + e.message); }
  let out;
  try { out = await fromCDragon(); }
  catch (e) {
    // Không tải được CommunityDragon: dùng bản đã lưu lần trước (vẫn làm mới tên/ảnh từ Data Dragon)
    if (!fs.existsSync(paths.staticRaw)) throw e;
    console.warn(`! CommunityDragon lỗi (${e.message}), dùng data/static.json đã lưu lần trước.`);
    out = JSON.parse(fs.readFileSync(paths.staticRaw, 'utf8'));
    // trả lại ảnh CommunityDragon gốc trước khi áp Data Dragon lần nữa
    for (const k of ['units', 'traits', 'items', 'augments']) for (const x of Object.values(out[k] || {})) { if (x.cdIcon) x.icon = x.cdIcon; delete x.src; }
    // Bản lưu cũ chưa có lõi nâng cấp: lấy tạm những lõi nằm trong danh sách trang bị
    if (!out.augments || !Object.keys(out.augments).length) {
      out.augments = {};
      for (const it of Object.values(out.items)) if (/Augment/i.test(it.id)) out.augments[it.id] = augmentRec(it.id, it.name, it.cdIcon || it.icon, it.desc);
    }
    if (!out.teamPlannerSet || out.teamPlannerSrc !== 'cdragon') await addTeamPlanner(out);
  }
  await overlayDDragon(out);
  out.fetchedAt = Date.now();
  fs.writeFileSync(paths.staticRaw, JSON.stringify(out));
  console.log(`Đã lưu ${Object.keys(out.units).length} tướng, ${Object.keys(out.traits).length} tộc hệ, ${Object.keys(out.items).length} trang bị, ${Object.keys(out.augments || {}).length} lõi → data/static.json`);
}

main().catch(e => { console.error('Lỗi:', e.message); process.exit(1); });

