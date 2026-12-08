// Tổng hợp thống kê từ các trận đã crawl → public/data/*.json cho website
import fs from 'node:fs';
import path from 'node:path';
import { config, paths } from '../lib/env.js';
import { readMatches } from '../lib/store.js';
import { traitKey, unitKey, prettifyId, slugify, patchOf, cmpPatch, round, smoothAvg, assignTiers } from '../lib/util.js';

const COMPONENTS = new Set(['TFT_Item_BFSword', 'TFT_Item_RecurveBow', 'TFT_Item_NeedlesslyLargeRod', 'TFT_Item_TearOfTheGoddess',
  'TFT_Item_ChainVest', 'TFT_Item_NegatronCloak', 'TFT_Item_GiantsBelt', 'TFT_Item_SparringGloves', 'TFT_Item_Spatula', 'TFT_Item_FryingPan']);
const RARITY_COST = { 0: 1, 1: 2, 2: 3, 4: 4, 6: 5, 8: 6, 9: 7 };

const writeJson = (name, data) => fs.writeFileSync(path.join(paths.out, name), JSON.stringify(data));
const pct = (a, b) => (b ? round((a / b) * 100, 1) : 0);

function itemType(id) {
  if (COMPONENTS.has(id)) return 'component';
  if (/Emblem/i.test(id)) return 'emblem';
  if (/Radiant/i.test(id)) return 'radiant';
  if (/Artifact|Ornn/i.test(id)) return 'artifact';
  if (/^TFT_Item_/.test(id) && !/Corrupted|Grant|Debug|Blank|Empty/i.test(id)) return 'completed';
  return 'other';
}

async function main() {
  if (!fs.existsSync(paths.staticRaw)) throw new Error('Chưa có data/static.json — chạy "npm run static" trước');
  const S = JSON.parse(fs.readFileSync(paths.staticRaw, 'utf8'));

  // Tra tướng theo id/alias
  const unitAlias = {};
  for (const u of Object.values(S.units)) unitAlias[u.id] = u.id;
  for (const u of Object.values(S.units)) for (const a of u.aliases || []) unitAlias[a] ??= u.id;
  const traitAlias = {};
  for (const t of Object.values(S.traits)) traitAlias[traitKey(t.api)] = t.id;

  let matches = await readMatches();
  if (!matches.length) throw new Error('Chưa có trận nào — chạy "npm run crawl" (hoặc "npm run demo" để thử)');
  const setCount = {};
  for (const m of matches) setCount[m.set] = (setCount[m.set] || 0) + 1;
  const curSet = +Object.entries(setCount).sort((a, b) => b[1] - a[1])[0][0];
  matches = matches.filter(m => m.set === curSet);
  const patches = [...new Set(matches.map(m => patchOf(m.v)))].sort(cmpPatch);
  const patch = patches[patches.length - 1];
  if (config.latestPatchOnly) matches = matches.filter(m => patchOf(m.v) === patch);
  const staticMatchesSet = S.set === curSet;

  const unitInfo = (raw, rarity) => {
    const id = unitAlias[unitKey(raw)];
    if (id) return S.units[id];
    if (staticMatchesSet) return null; // tướng triệu hồi / vật thể — bỏ qua
    const key = unitKey(raw);
    return (S.units[key] ||= { id: key, name: prettifyId(raw), cost: RARITY_COST[rarity] ?? 1, traits: [], icon: null, unknown: true });
  };
  const traitInfo = raw => {
    const k = traitKey(raw);
    const id = traitAlias[k] || k;
    return (S.traits[id] ||= { id, name: prettifyId(raw), icon: null, desc: '', levels: [], unknown: true });
  };
  const itemInfo = id => S.items[id] || { id, name: prettifyId(id), icon: null, desc: '', from: [] };

  const U = {}, I = {}, T = {}, C = {};
  let boards = 0;

  for (const m of matches) {
    for (const p of m.p) {
      boards++;
      const pl = p.pl, t4 = pl <= 4 ? 1 : 0, w = pl === 1 ? 1 : 0;
      const copies = [];
      for (const [raw, star, items, rarity] of p.u) {
        const u = unitInfo(raw, rarity);
        if (!u) continue;
        copies.push({ u, star, items: items.filter(Boolean) });
      }
      // --- Tướng
      const seen = new Set();
      for (const c of copies) {
        const s = (U[c.u.id] ||= { n: 0, sum: 0, t4: 0, w: 0, s3: 0, s2: 0, items: {}, builds: {}, plc: Array(8).fill(0) });
        if (!seen.has(c.u.id)) {
          seen.add(c.u.id);
          s.n++; s.sum += pl; s.t4 += t4; s.w += w; s.plc[pl - 1]++;
          if (c.star === 3) s.s3++; else if (c.star === 2) s.s2++;
        }
        for (const it of c.items) {
          const x = (s.items[it] ||= { n: 0, sum: 0, t4: 0 }); x.n++; x.sum += pl; x.t4 += t4;
          // --- Trang bị
          const g = (I[it] ||= { n: 0, sum: 0, t4: 0, w: 0, holders: {} });
          g.n++; g.sum += pl; g.t4 += t4; g.w += w;
          const h = (g.holders[c.u.id] ||= { n: 0, sum: 0 }); h.n++; h.sum += pl;
        }
        if (c.items.length === 3) {
          const k = [...c.items].sort().join('|');
          const b = (s.builds[k] ||= { n: 0, sum: 0, t4: 0 }); b.n++; b.sum += pl; b.t4 += t4;
        }
      }
      // --- Tộc hệ
      const active = p.tr.map(([name, num, style, cur, total]) => ({ t: traitInfo(name), num, style, cur, total }));
      for (const a of active) {
        const s = (T[a.t.id] ||= { n: 0, sum: 0, t4: 0, w: 0, lv: {} });
        s.n++; s.sum += pl; s.t4 += t4; s.w += w;
        const l = (s.lv[a.cur] ||= { n: 0, sum: 0, t4: 0, num: {}, style: a.style });
        l.n++; l.sum += pl; l.t4 += t4; l.num[a.num] = (l.num[a.num] || 0) + 1;
      }
      // --- Đội hình: chủ lực (nhiều đồ nhất) + tộc hệ chính
      if (!copies.length) continue;
      const carry = [...copies].sort((a, b) => (b.items.length - a.items.length) || (b.u.cost - a.u.cost) || (b.star - a.star))[0];
      const main = active.filter(a => a.total > 1)
        .sort((a, b) => (b.style - a.style) || ((carry.u.traits || []).includes(b.t.id) - (carry.u.traits || []).includes(a.t.id)) || (b.num - a.num))[0];
      const key = `${carry.u.id}|${main ? main.t.id : '-'}`;
      const cl = (C[key] ||= { carry: carry.u.id, main: main?.t.id || null, n: 0, sum: 0, t4: 0, w: 0, lvl: 0, plc: Array(8).fill(0), units: {}, traits: {}, carry3: 0 });
      cl.n++; cl.sum += pl; cl.t4 += t4; cl.w += w; cl.lvl += p.lv; cl.plc[pl - 1]++;
      if (carry.star === 3) cl.carry3++;
      const inBoard = new Set();
      for (const c of copies) {
        const x = (cl.units[c.u.id] ||= { n: 0, s3: 0, items: {} });
        if (!inBoard.has(c.u.id)) { inBoard.add(c.u.id); x.n++; if (c.star === 3) x.s3++; }
        for (const it of c.items) x.items[it] = (x.items[it] || 0) + 1;
      }
      for (const a of active) {
        const x = (cl.traits[a.t.id] ||= { n: 0, num: {} });
        x.n++; x.num[`${a.num}:${a.style}`] = (x.num[`${a.num}:${a.style}`] || 0) + 1;
      }
    }
  }

  const traitRef = id => { const t = S.traits[id]; return t ? { id, name: t.name, icon: t.icon } : { id, name: prettifyId(id), icon: null }; };
  const itemRef = id => { const it = itemInfo(id); return { id, name: it.name, icon: it.icon }; };

  // ===== Đội hình
  const minGames = Math.max(8, Math.round(boards * 0.002));
  let comps = Object.values(C).filter(c => c.n >= minGames).sort((a, b) => b.n - a.n).slice(0, 80).map(c => {
    const level = Math.min(10, Math.max(5, Math.round(c.lvl / c.n)));
    const carryU = S.units[c.carry];
    const reroll = carryU.cost <= 3 && c.carry3 / c.n >= 0.5;
    const unitList = Object.entries(c.units)
      .map(([id, x]) => ({ id, rate: x.n / c.n, x }))
      .filter(e => e.rate >= 0.4)
      .sort((a, b) => b.rate - a.rate)
      .slice(0, Math.max(level, 7));
    const units = unitList.map(({ id, rate, x }) => {
      const u = S.units[id];
      const items = Object.entries(x.items).filter(([, n]) => n / x.n >= 0.18).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([it]) => it);
      return { id, name: u.name, icon: u.icon, cost: u.cost, star: x.s3 / x.n >= 0.5 ? 3 : 2, rate: round(rate * 100, 0), items: items.map(itemRef), carry: id === c.carry };
    }).sort((a, b) => (a.cost - b.cost) || a.name.localeCompare(b.name));
    const traits = Object.entries(c.traits).filter(([, x]) => x.n / c.n >= 0.5).map(([id, x]) => {
      const [num, style] = Object.entries(x.num).sort((a, b) => b[1] - a[1])[0][0].split(':').map(Number);
      return { ...traitRef(id), num, style };
    }).sort((a, b) => (b.style - a.style) || (b.num - a.num));
    const mainName = c.main ? (S.traits[c.main]?.name || prettifyId(c.main)) : '';
    const name = `${carryU.name}${mainName ? ' ' + mainName : ''}${reroll ? ' Reroll' : ''}`;
    const tags = [];
    if (reroll) tags.push('reroll');
    if (!reroll && level >= 8) tags.push('fast8');
    if (level >= 9) tags.push('fast9');
    return {
      id: slugify(name), name, carry: c.carry, main: c.main ? traitRef(c.main) : null,
      games: c.n, pick: pct(c.n, boards), avg: round(c.sum / c.n), top4: pct(c.t4, c.n), win: pct(c.w, c.n),
      score: smoothAvg(c.sum, c.n), level, tags,
      difficulty: reroll ? 'Dễ' : level >= 9 ? 'Khó' : 'Trung Bình',
      placements: c.plc.map(v => pct(v, c.n)), units, traits,
    };
  });
  // trùng tên → thêm số
  const used = {};
  for (const c of comps) { if (used[c.id]) c.id += '-' + (++used[c.id]); else used[c.id] = 1; }
  assignTiers(comps);
  comps.sort((a, b) => a.score - b.score);
  for (const c of comps) {
    c.related = comps.filter(o => o !== c && (o.carry === c.carry || (c.main && o.main?.id === c.main.id))).slice(0, 4).map(o => o.id);
    delete c.score;
  }

  // ===== Tướng
  let units = Object.entries(U).map(([id, s]) => {
    const u = S.units[id];
    const builds = Object.entries(s.builds).filter(([, b]) => b.n >= 3).map(([k, b]) => ({
      items: k.split('|').map(itemRef), games: b.n, avg: round(b.sum / b.n), top4: pct(b.t4, b.n), pick: pct(b.n, s.n), score: smoothAvg(b.sum, b.n, s.sum / s.n, 10),
    })).sort((a, b) => a.score - b.score).slice(0, 8).map(({ score, ...b }) => b);
    const items = Object.entries(s.items).filter(([it, x]) => x.n >= 3 && itemType(it) !== 'component').map(([it, x]) => ({
      ...itemRef(it), games: x.n, avg: round(x.sum / x.n), pick: pct(x.n, s.n), score: smoothAvg(x.sum, x.n, s.sum / s.n, 15),
    })).sort((a, b) => a.score - b.score).slice(0, 10).map(({ score, ...x }) => x);
    return {
      id, slug: slugify(u.name), name: u.name, cost: u.cost, icon: u.icon, tile: u.tile,
      traits: (u.traits || []).map(traitRef), stats: u.stats || null, ability: u.ability || null,
      games: s.n, pick: pct(s.n, boards), avg: round(s.sum / s.n), top4: pct(s.t4, s.n), win: pct(s.w, s.n),
      star3: pct(s.s3, s.n), placements: s.plc.map(v => pct(v, s.n)), score: smoothAvg(s.sum, s.n),
      items, builds, comps: comps.filter(c => c.units.some(x => x.id === id)).map(c => c.id).slice(0, 8),
    };
  });
  // thêm tướng chưa xuất hiện trong trận (để danh sách đủ)
  if (staticMatchesSet) for (const u of Object.values(S.units)) if (!U[u.id] && !u.unknown) {
    units.push({ id: u.id, slug: slugify(u.name), name: u.name, cost: u.cost, icon: u.icon, tile: u.tile, traits: (u.traits || []).map(traitRef),
      stats: u.stats, ability: u.ability, games: 0, pick: 0, avg: null, top4: null, win: null, star3: 0, placements: [], score: 99, items: [], builds: [], comps: [] });
  }
  const slugSeen = {};
  for (const u of units) { if (slugSeen[u.slug]) u.slug += '-' + (++slugSeen[u.slug]); else slugSeen[u.slug] = 1; }
  assignTiers(units.filter(u => u.games > 0));
  units.forEach(u => { if (!u.games) u.tier = null; delete u.score; });
  units.sort((a, b) => b.games - a.games);

  // ===== Trang bị
  const items = Object.entries(I).map(([id, g]) => {
    const it = itemInfo(id);
    return {
      id, slug: slugify(it.name || id), name: it.name, icon: it.icon, desc: it.desc, type: itemType(id), from: (it.from || []).map(itemRef),
      games: g.n, pick: pct(g.n, boards), avg: round(g.sum / g.n), top4: pct(g.t4, g.n), win: pct(g.w, g.n), score: smoothAvg(g.sum, g.n),
      holders: Object.entries(g.holders).filter(([, h]) => h.n >= 3).map(([uid, h]) => ({ id: uid, name: S.units[uid]?.name, icon: S.units[uid]?.icon, games: h.n, avg: round(h.sum / h.n), score: smoothAvg(h.sum, h.n, g.sum / g.n, 10) }))
        .sort((a, b) => a.score - b.score).slice(0, 8).map(({ score, ...h }) => h),
    };
  }).filter(x => x.type !== 'other');
  const islug = {};
  for (const x of items) { if (islug[x.slug]) x.slug += '-' + (++islug[x.slug]); else islug[x.slug] = 1; }
  for (const type of ['completed', 'emblem', 'artifact', 'radiant', 'component']) assignTiers(items.filter(x => x.type === type));
  items.forEach(x => delete x.score);
  items.sort((a, b) => b.games - a.games);

  // ===== Tộc hệ
  const traits = Object.entries(T).map(([id, s]) => {
    const t = S.traits[id] || {};
    return {
      ...traitRef(id), slug: slugify(t.name || id), desc: t.desc || '', breakpoints: t.levels || [],
      games: s.n, pick: pct(s.n, boards), avg: round(s.sum / s.n), top4: pct(s.t4, s.n), win: pct(s.w, s.n),
      levels: Object.entries(s.lv).map(([cur, l]) => ({
        level: +cur, num: +Object.entries(l.num).sort((a, b) => b[1] - a[1])[0][0], style: l.style,
        games: l.n, pick: pct(l.n, boards), avg: round(l.sum / l.n), top4: pct(l.t4, l.n),
      })).sort((a, b) => a.level - b.level),
      comps: comps.filter(c => c.traits.some(x => x.id === id && x.style >= 1)).length,
    };
  }).sort((a, b) => b.games - a.games);

  const meta = {
    siteName: config.siteName, tagline: config.siteTagline, announcement: config.announcement,
    set: curSet, setName: S.setName, patch, patches, latestPatchOnly: config.latestPatchOnly,
    platform: config.platform, tiers: config.tiers, matches: matches.length, boards,
    updatedAt: Date.now(), demo: fs.existsSync(path.join(paths.data, '.demo')),
    staticSet: S.set,
  };
  writeJson('meta.json', meta);
  writeJson('comps.json', comps);
  writeJson('units.json', units);
  writeJson('items.json', items);
  writeJson('traits.json', traits);
  console.log(`Bản ${patch} mùa ${curSet}: ${matches.length} trận / ${boards} đội → ${comps.length} đội hình, ${units.length} tướng, ${items.length} trang bị, ${traits.length} tộc hệ`);
}

main().catch(e => { console.error('Lỗi:', e.message); process.exit(1); });
