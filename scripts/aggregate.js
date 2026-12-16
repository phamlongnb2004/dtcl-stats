// Tổng hợp thống kê từ các trận đã crawl → public/data/*.json cho website
import fs from 'node:fs';
import path from 'node:path';
import { config, paths } from '../lib/env.js';
import { readMatches } from '../lib/store.js';
import { traitKey, unitKey, prettifyId, slugify, patchOf, cmpPatch, round, smoothAvg, assignTiers, chooseSet, platformOf } from '../lib/util.js';
import { patchLabels, loadHotfixes, withHotfix, loadMainPatches, makeTimedPatch, fixProvisionalHistory, readBanVa } from '../lib/patch-label.js';
import { detectReleases, RANK } from '../lib/release-detect.js';

// tên đội hình = tướng chủ lực + tộc chính, bỏ tộc nếu tên tướng đã có (vd. "Lux (Tiên Hắc Ám)")
const joinCompName = (unit, trait, reroll) => {
  const t = trait && !String(unit).toLowerCase().includes(String(trait).toLowerCase()) ? ' ' + trait : '';
  return `${unit}${t}${reroll ? ' Reroll' : ''}`;
};

// Đồ chống chịu: tướng cầm các món này thường là đỡ đòn, không phải chủ lực
const TANK_ITEM = /Warmog|BrambleVest|Gargoyle|DragonsClaw|SpiritVisage|Redemption|Sunfire|SteadfastHeart|ProtectorsVow|Evenshroud|FrozenHeart|RedBuff|NightHarvester|TacticiansShield|Randuin|Component_|TFT_Item_(ChainVest|NegatronCloak|GiantsBelt|BFSword|RecurveBow|NeedlesslyLargeRod|TearOfTheGoddess|SparringGloves|Spatula|FryingPan)$/i;
// Đồ đặc trưng của tướng đánh cận chiến (đấu sĩ, sát thủ)
const MELEE_ITEM = /SteraksGage|Bloodthirster|TitansResolve|EdgeOfNight|Quicksilver/i;
const offensive = it => !/Emblem/i.test(it) && !TANK_ITEM.test(it);
function carryScore(c) {
  const items = c.items.reduce((s, it) => s + (/Emblem/i.test(it) ? 0.3 : TANK_ITEM.test(it) ? 0.6 : 2), 0);
  return items + (c.star === 3 && c.u.cost <= 4 ? 2.5 : 0) + c.u.cost * 0.3 + (c.star - 1) * 0.3;
}

// Đồ trên tướng lấy từ dữ liệu Riot, đã làm sạch:
//   - Găng Đạo Tặc: mỗi vòng tạo 2 món ngẫu nhiên, Riot ghi cả 2 món đó vào ô đồ → chỉ giữ Găng Đạo Tặc
//   - bỏ vật phẩm dùng một lần / đồ nhiệm vụ / mã tạm của Riot (vd "TFT_Emblem_CHANGEME")
function cleanItems(items) {
  const list = (items || []).filter(it => it && !/CHANGEME/i.test(it) && !['other', 'trait'].includes(itemType(it)));
  const tg = list.find(it => /ThiefsGloves/i.test(it));
  return tg ? [tg] : list;
}

const COMPONENTS = new Set(['TFT_Item_BFSword', 'TFT_Item_RecurveBow', 'TFT_Item_NeedlesslyLargeRod', 'TFT_Item_TearOfTheGoddess',
  'TFT_Item_ChainVest', 'TFT_Item_NegatronCloak', 'TFT_Item_GiantsBelt', 'TFT_Item_SparringGloves', 'TFT_Item_Spatula', 'TFT_Item_FryingPan']);
const RARITY_COST = { 0: 1, 1: 2, 2: 3, 4: 4, 6: 5, 8: 6, 9: 7 };

const writeJson = (name, data) => fs.writeFileSync(path.join(paths.out, name), JSON.stringify(data));
const pct = (a, b) => (b ? round((a / b) * 100, 1) : 0);

let CUR_SET = null; // số mùa đang tính (gán trong main)
function itemType(id) {
  if (COMPONENTS.has(id) || /^DA_Component_/i.test(id)) return 'component';
  // Đồ riêng của tộc hệ mùa này (Bùa Ionic Spark, Cuộn Cổ Phong, Tù Và của Bard…): dùng một lần hoặc chỉ một tướng, không tính vào đồ đội hình
  const ts = String(id).match(/^DA_[A-Za-z]+(\d+)_/);
  if (ts && !/Emblem/i.test(id)) return +ts[1] === CUR_SET && !/PrismaticQuestItem/i.test(id) ? 'trait' : 'other';
  if (/^DA_(Consumable|LuckyItemChest|RadiantLuckyItemChest|Reforger|ScissorSalvager|MasterworkUpgrade)|_(Consumable|QuestItem|UniqueItem|DangerousItem|HeavenlyPrayer|GreaterEncore|LesserEncore)/i.test(id)) return 'other';
  // Đồ hỗ trợ (cho cả đội)
  if (/^DA_(ChaliceOfPower|RanduinsOmen|ZZRotPortal|ZekesHerald|LocketOfTheIronSolari|AegisOfTheLegion|BansheesVeil|VirtueOfTheMartyr|NeedlesslyBigGem|Moonstone|ObsidianCleaver|ShroudOfStillness|SupportKnightsVow|Spite|UnstableTreasureChest|RadiantVirtue)$/i.test(id)) return 'support';
  if (/Emblem/i.test(id)) return 'emblem';
  if (/Radiant/i.test(id)) return 'radiant';
  if (/Artifact|Ornn/i.test(id)) return 'artifact';
  if (/^(TFT_Item_|DA_)/.test(id) && !/Corrupted|Grant|Debug|Blank|Empty|Augment/i.test(id)) return 'completed';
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

  let all = await readMatches();
  if (!all.length) throw new Error('Chưa có trận nào — chạy "npm run crawl" (hoặc "npm run demo" để thử)');
  const isDemo = fs.existsSync(path.join(paths.data, '.demo'));
  // Máy chủ chính (VN2) và máy chủ so sánh (KR). Mã trận có dạng "VN2_..." / "KR_..."
  const mainPf = config.platform, cmpPf = config.comparePlatform;
  const isMain = m => { const pf = platformOf(m.id); return !pf || pf === mainPf; };
  // Mùa: .env SET_NUMBER, nếu không thì mùa mới nhất đã có đủ trận (không ghi cứng)
  const setCount = {};
  for (const m of all.filter(isMain)) setCount[m.set] = (setCount[m.set] || 0) + 1;
  const curSet = config.setNumber || chooseSet(setCount) || S.set;
  // Tự nhận giờ ra mắt từng bản (Riot báo bảo trì / khoảng nghỉ / nội dung trận đổi) trước khi chia trận theo bản.
  // Chạy cả với bản đã nhập tay để so (giờ nhập tay vẫn thắng); chi tiết ghi public/data/ban-va-nhan-dien.json
  if (!isDemo) {
    let raw = {};
    try { raw = JSON.parse(fs.readFileSync(path.join(paths.data, 'ban-va.json'), 'utf8')); } catch { raw = {}; }
    try { fs.writeFileSync(path.join(paths.out, 'ban-va-nhan-dien.json'), JSON.stringify(detectReleases(raw, all, { platform: mainPf }))); }
    catch (e) { console.log('! Không tự nhận được giờ ra mắt: ' + e.message); }
  }
  all = all.filter(m => m.set === curSet);
  CUR_SET = +curSet;
  let matches = all.filter(isMain);
  if (!matches.length) throw new Error(`Chưa có trận mùa ${curSet} của máy chủ ${mainPf.toUpperCase()}`);
  // Trận mới của Riot ghi phiên bản "TFT Unreal Version ?.?.?.?": dùng phiên bản Data Dragon ghi lúc crawl (dv), rồi tới bản Data Dragon hiện tại
  const ddNow = String(S.sources?.ddragon || '').split('.').slice(0, 2).join('.') || null;
  const mpBase = m => { const p = patchOf(m.v); return p !== 'unknown' ? p : (m.dv || ddNow || 'unknown'); };
  const baseLabels = patchLabels(curSet, [...new Set(matches.map(mpBase))], { persist: !isDemo, force: config.patchLabel });
  const hotfixes = isDemo ? [] : loadHotfixes(curSet);
  // Bản lớn theo giờ đánh (khi biết giờ ra mắt), không theo ngày tải trận. Chưa biết giờ ra mắt thì giữ cách cũ.
  const mains = isDemo ? [] : loadMainPatches(curSet);
  let savedKeys = {};
  if (!isDemo) { try { savedKeys = JSON.parse(fs.readFileSync(path.join(paths.data, 'patch-labels.json'), 'utf8'))[curSet] || {}; } catch { /* chưa có */ } }
  const timed = makeTimedPatch(curSet, mains, { ...savedKeys, ...baseLabels });
  const keyLabel = { ...baseLabels };
  const mpCache = new Map();
  const mp = m => {
    if (mpCache.has(m)) return mpCache.get(m);
    const b0 = mpBase(m);
    let b = b0, L = baseLabels[b0];
    if (mains.length) {
      const L2 = timed.labelOf(m.t || 0, L), k = L2 && timed.keyOf(L2);
      if (k) { b = k; L = L2; keyLabel[k] ||= L2; }
    }
    const r = withHotfix(b, L, m.t || 0, hotfixes);
    mpCache.set(m, r); return r;
  };
  if (mains.length) console.log(`Bản lớn chia theo giờ đánh: ${mains.map(r => `${r.ban} từ ${new Date(r.t + 7 * 3600e3).toISOString().slice(0, 16).replace('T', ' ')}`).join(', ')} (giờ VN)`);
  const patches = [...new Set(matches.map(mp))].sort(cmpPatch);
  const labels = Object.fromEntries(patches.map(p => { const b = p.replace(/[a-z]$/, ''), suf = p.slice(b.length).toUpperCase(); return [p, keyLabel[b] ? keyLabel[b] + suf : p]; }));
  const patchCount = {};
  for (const m of matches) { const p = mp(m); patchCount[p] = (patchCount[p] || 0) + 1; }
  console.log('Số trận theo bản: ' + patches.map(p => `${labels[p] || p} (${p}) ${patchCount[p]}`).join(', '));
  // Bản mới ra chưa đủ trận (mặc định 500) thì vẫn hiện bản trước, tránh số liệu nhiễu; đủ trận sẽ tự chuyển
  const minPatch = +(process.env.MIN_PATCH_MATCHES || 500);
  let pi = patches.length - 1, pendingPatch = null;
  if (config.latestPatchOnly && !isDemo && pi > 0 && (patchCount[patches[pi]] || 0) < minPatch && (patchCount[patches[pi - 1]] || 0) >= minPatch) {
    pendingPatch = { v: patches[pi], label: labels[patches[pi]] || patches[pi], matches: patchCount[patches[pi]] || 0, need: minPatch };
    console.log(`Bản ${pendingPatch.label} mới có ${pendingPatch.matches} trận (< ${minPatch}) → tạm hiện bản ${labels[patches[pi - 1]] || patches[pi - 1]}`);
    pi--;
  }
  const patch = patches[pi];
  const prevPatch = pi > 0 ? patches[pi - 1] : null;
  const prevMatches = prevPatch ? matches.filter(m => mp(m) === prevPatch) : [];
  if (config.latestPatchOnly) matches = matches.filter(m => mp(m) === patch);
  const cmpMatches = cmpPf ? all.filter(m => platformOf(m.id) === cmpPf && (!config.latestPatchOnly || mp(m) === patch)) : [];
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

  // Đọc một đội: tướng (bỏ vật thể), tộc hệ đang kích hoạt, chủ lực (nhiều đồ nhất) + tộc hệ chính → khoá đội hình
  function readBoard(p) {
    const copies = [];
    for (const [raw, star, items, rarity] of p.u) {
      const u = unitInfo(raw, rarity);
      if (!u) continue;
      copies.push({ u, star, items: cleanItems(items) });
    }
    const active = p.tr.map(([name, num, style, cur, total]) => ({ t: traitInfo(name), num, style, cur, total }));
    if (!copies.length) return { copies, active, key: null, carry: null, main: null };
    // Chủ lực: tướng cầm đồ tấn công (đồ chống chịu tính ít điểm), tướng rẻ lên 3 sao được cộng thêm (bài reroll)
    const carry = [...copies].sort((a, b) => carryScore(b) - carryScore(a) || (b.u.cost - a.u.cost))[0];
    const main = active.filter(a => a.total > 1)
      .sort((a, b) => (b.style - a.style) || ((carry.u.traits || []).includes(b.t.id) - (carry.u.traits || []).includes(a.t.id)) || (b.num - a.num))[0];
    return { copies, active, carry, main, key: `${carry.u.id}|${main ? main.t.id : '-'}` };
  }
  // Số liệu gọn (dùng cho bản trước và máy chủ so sánh): đội hình theo khoá, tướng, trang bị
  function quickStats(list) {
    const Q = { boards: 0, matches: list.length, comps: {}, units: {}, items: {} };
    const add = (o, k, pl) => { const x = (o[k] ||= { n: 0, sum: 0, t4: 0 }); x.n++; x.sum += pl; x.t4 += pl <= 4 ? 1 : 0; return x; };
    for (const m of list) for (const p of m.p) {
      Q.boards++;
      const b = readBoard(p);
      if (b.key) { const c = add(Q.comps, b.key, p.pl); c.carry = b.carry.u.id; c.main = b.main?.t.id || null; c.reroll = (c.reroll || 0) + (b.carry.star === 3 ? 1 : 0); }
      const seen = new Set();
      for (const c of b.copies) {
        if (!seen.has(c.u.id)) { seen.add(c.u.id); add(Q.units, c.u.id, p.pl); }
        for (const it of c.items) add(Q.items, it, p.pl);
      }
    }
    return Q;
  }

  // Lõi nâng cấp: Riot trả theo thứ tự chọn (2-1, 3-2, 4-2). Lõi gắn với Huyền Thoại bị bỏ hẳn (Riot không cho hiện tỉ lệ thắng)
  const augInfo = id => (S.augments || {})[id] || S.items[id] || null;
  const isLegendAug = id => /Legend/i.test(id) || !!augInfo(id)?.legend;
  const U = {}, I = {}, T = {}, C = {}, A = {};
  let boards = 0;

  for (const m of matches) {
    const read = m.p.map(readBoard);
    const carryCount = {};
    for (const b of read) if (b.carry) carryCount[b.carry.u.id] = (carryCount[b.carry.u.id] || 0) + 1;
    for (let pi = 0; pi < m.p.length; pi++) {
      const p = m.p[pi], rb = read[pi];
      boards++;
      const pl = p.pl, t4 = pl <= 4 ? 1 : 0, w = pl === 1 ? 1 : 0;
      const copies = rb.copies;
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
      // --- Lõi nâng cấp
      const augs = (p.a || []).filter(id => id && !isLegendAug(id));
      (p.a || []).forEach((id, slot) => {
        if (!id || isLegendAug(id) || slot > 2) return;
        const s = (A[id] ||= { n: 0, sum: 0, t4: 0, w: 0, plc: Array(8).fill(0), slot: [0, 1, 2].map(() => ({ n: 0, sum: 0, t4: 0 })), comps: {} });
        s.n++; s.sum += pl; s.t4 += t4; s.w += w; s.plc[pl - 1]++;
        const sl = s.slot[slot]; sl.n++; sl.sum += pl; sl.t4 += t4;
        if (rb.key) { const c = (s.comps[rb.key] ||= { n: 0, sum: 0, t4: 0 }); c.n++; c.sum += pl; c.t4 += t4; }
      });
      // --- Tộc hệ
      const active = rb.active;
      for (const a of active) {
        const s = (T[a.t.id] ||= { n: 0, sum: 0, t4: 0, w: 0, lv: {} });
        s.n++; s.sum += pl; s.t4 += t4; s.w += w;
        const l = (s.lv[a.cur] ||= { n: 0, sum: 0, t4: 0, num: {}, style: a.style });
        l.n++; l.sum += pl; l.t4 += t4; l.num[a.num] = (l.num[a.num] || 0) + 1;
      }
      // --- Đội hình: chủ lực (nhiều đồ nhất) + tộc hệ chính
      if (!rb.key) continue;
      const carry = rb.carry, main = rb.main, key = rb.key;
      const cl = (C[key] ||= { carry: carry.u.id, main: main?.t.id || null, n: 0, sum: 0, t4: 0, w: 0, lvl: 0, plc: Array(8).fill(0), units: {}, traits: {}, carry3: 0,
        solo: { n: 0, sum: 0, t4: 0 }, shared: { n: 0, sum: 0, t4: 0 }, lvd: {}, low3: 0, augs: {}, byLv: {} });
      // Độ đụng hàng: trong cùng trận có người khác cũng lấy tướng này làm chủ lực
      const ct = carryCount[carry.u.id] > 1 ? cl.shared : cl.solo;
      ct.n++; ct.sum += pl; ct.t4 += t4;
      cl.n++; cl.sum += pl; cl.t4 += t4; cl.w += w; cl.lvl += p.lv; cl.plc[pl - 1]++;
      if (carry.star === 3) cl.carry3++;
      // Lối chơi: cấp cuối trận và số tướng rẻ (≤3 vàng) lên 3 sao — đều có trong dữ liệu trận của Riot
      cl.lvd[p.lv] = (cl.lvd[p.lv] || 0) + 1;
      if (copies.some(c => c.star === 3 && c.u.cost <= 3)) cl.low3++;
      for (const id of augs) { const x = (cl.augs[id] ||= { n: 0, sum: 0, t4: 0 }); x.n++; x.sum += pl; x.t4 += t4; }
      const inBoard = new Set();
      // Đội hình theo cấp cuối trận: dùng để dựng bàn cờ giữa trận / đầu trận và tướng thay thế khi lên cấp
      const lvB = (cl.byLv[p.lv] ||= { n: 0, sum: 0, units: {} }); lvB.n++; lvB.sum += pl;
      for (const c of copies) {
        const x = (cl.units[c.u.id] ||= { n: 0, s3: 0, items: {}, builds: {} });
        if (!inBoard.has(c.u.id)) { inBoard.add(c.u.id); x.n++; if (c.star === 3) x.s3++; lvB.units[c.u.id] = (lvB.units[c.u.id] || 0) + 1; }
        for (const it of c.items) x.items[it] = (x.items[it] || 0) + 1;
        if (c.items.length === 3) {
          const k = [...c.items].sort().join('|');
          const bd = (x.builds[k] ||= { n: 0, sum: 0, t4: 0 }); bd.n++; bd.sum += pl; bd.t4 += t4;
        }
      }
      for (const a of active) {
        const x = (cl.traits[a.t.id] ||= { n: 0, num: {} });
        x.n++; x.num[`${a.num}:${a.style}`] = (x.num[`${a.num}:${a.style}`] || 0) + 1;
      }
    }
  }

  const traitRef = id => { const t = S.traits[id]; return t ? { id, name: t.name, icon: t.icon } : { id, name: prettifyId(id), icon: null }; };
  const itemRef = id => { const it = itemInfo(id); return { id, name: it.name, icon: it.icon }; };
  const augRef = id => { const a = augInfo(id); return { id, slug: slugify(a?.name || prettifyId(id)), name: a?.name || prettifyId(id), icon: a?.icon || null, grade: a?.tier || 0 }; };
  // Cấp roll của đội Reroll: theo giá chủ lực (1 vàng → cấp 5, 2 vàng → 6, 3 vàng → 7), trừ các chủ lực ghi trong content/roll-levels.json
  const rollFix = (() => { try { return JSON.parse(fs.readFileSync(path.join(paths.content, 'roll-levels.json'), 'utf8')).carry || {}; } catch { return {}; } })();
  const rollLevel = u => { const f = Math.round(+rollFix[u?.id]); return f >= 4 && f <= 8 ? f : u?.cost >= 1 && u.cost <= 3 ? 4 + u.cost : 8; };
  // Gọi tên lối chơi từ số liệu: cấp cuối trận + tỉ lệ có tướng rẻ 3 sao
  function playStyle(c, carryU) {
    const share = lv => Object.entries(c.lvd).filter(([l]) => +l >= lv).reduce((s2, [, v]) => s2 + v, 0) / c.n;
    const avgLevel = round(c.lvl / c.n, 1);
    const low3 = c.low3 / c.n, carry3 = c.carry3 / c.n;
    const mode = +Object.entries(c.lvd).sort((a, b) => b[1] - a[1])[0][0];
    let type = 'standard';
    if ((carryU.cost <= 3 && carry3 >= 0.5) || (low3 >= 0.6 && share(8) < 0.5)) type = 'reroll';
    else if (share(9) >= 0.5) type = 'fast9';
    else if (share(8) >= 0.6) type = 'fast8';
    const roll = type === 'reroll' ? rollLevel(carryU) : null;
    const label = { reroll: `Reroll cấp ${roll}`, fast9: 'Lên cấp 9', fast8: 'Lên cấp 8', standard: 'Lên cấp đều' }[type];
    const levels = Object.entries(c.lvd).map(([l, v]) => ({ level: +l, pct: pct(v, c.n) })).filter(x => x.pct >= 1).sort((a, b) => a.level - b.level);
    return { type, label, avgLevel, mode, ...(roll ? { roll } : {}), levels, low3: pct(c.low3, c.n), carry3: pct(c.carry3, c.n), lv8: pct(share(8) * c.n, c.n), lv9: pct(share(9) * c.n, c.n) };
  }

  // ===== Gộp các nhóm gần như cùng một đội hình (chỉ khác người cầm đồ / tộc hệ nổi bật nhất)
  {
    const core = c => new Set(Object.entries(c.units).filter(([, x]) => x.n / c.n >= 0.5).map(([id]) => id));
    const jac = (a, b) => { let i = 0; for (const x of a) if (b.has(x)) i++; return i / (a.size + b.size - i || 1); };
    const addNum = (a, b) => { for (const k of Object.keys(b)) a[k] = (a[k] || 0) + b[k]; };
    const mergeInto = (A, B) => {
      for (const k of ['n', 'sum', 't4', 'w', 'lvl', 'carry3', 'low3']) A[k] += B[k] || 0;
      B.plc.forEach((v, i) => { A.plc[i] += v; });
      for (const k of ['solo', 'shared']) for (const f of ['n', 'sum', 't4']) A[k][f] += B[k][f];
      addNum(A.lvd, B.lvd);
      for (const [id, x] of Object.entries(B.units)) {
        const y = (A.units[id] ||= { n: 0, s3: 0, items: {}, builds: {} }); y.n += x.n; y.s3 += x.s3; addNum(y.items, x.items);
        for (const [k, b] of Object.entries(x.builds || {})) { const z = (y.builds[k] ||= { n: 0, sum: 0, t4: 0 }); z.n += b.n; z.sum += b.sum; z.t4 += b.t4; }
      }
      for (const [lv, b] of Object.entries(B.byLv)) { const y = (A.byLv[lv] ||= { n: 0, sum: 0, units: {} }); y.n += b.n; y.sum += b.sum; addNum(y.units, b.units); }
      for (const [id, x] of Object.entries(B.traits)) { const y = (A.traits[id] ||= { n: 0, num: {} }); y.n += x.n; addNum(y.num, x.num); }
      for (const [id, x] of Object.entries(B.augs)) { const y = (A.augs[id] ||= { n: 0, sum: 0, t4: 0 }); y.n += x.n; y.sum += x.sum; y.t4 += x.t4; }
    };
    const list = Object.entries(C).sort((a, b) => b[1].n - a[1].n);
    const cores = Object.fromEntries(list.map(([k, c]) => [k, core(c)]));
    for (let i = list.length - 1; i > 0; i--) {
      const [k, c] = list[i];
      let best = null, bestJ = 0;
      for (let j = 0; j < i; j++) {
        const [bk, b] = list[j];
        if (!C[bk]) continue;
        const J = jac(cores[k], cores[bk]);
        if (J > bestJ && (b.carry === c.carry || cores[bk].has(c.carry))) { best = bk; bestJ = J; }
      }
      if (best && bestJ >= 0.6) { mergeInto(C[best], c); delete C[k]; }
    }
  }

  // ===== Đội hình
  const minGames = Math.max(8, Math.round(boards * 0.002));
  let comps = Object.values(C).filter(c => c.n >= minGames).sort((a, b) => b.n - a.n).slice(0, 80).map(c => {
    const level = Math.min(10, Math.max(5, Math.round(c.lvl / c.n)));
    const carryU = S.units[c.carry];
    const style = playStyle(c, carryU);
    const reroll = style.type === 'reroll';
    // Bàn cờ đủ số tướng theo cấp hay lên nhất (lên 9 → 9 tướng): lấy tướng có mặt ≥40% trước,
    // còn thiếu thì lấp bằng tướng hay đi kèm tiếp theo (≥12%) và đánh dấu "linh hoạt"
    const slots = Math.max(level, 7);
    const ranked = Object.entries(c.units).map(([id, x]) => ({ id, rate: x.n / c.n, x })).sort((a, b) => b.rate - a.rate);
    const coreList = ranked.filter(e => e.rate >= 0.4).slice(0, slots);
    const flexList = ranked.filter(e => e.rate < 0.4 && e.rate >= 0.12).slice(0, Math.max(0, slots - coreList.length));
    flexList.forEach(e => { e.flex = true; });
    const unitList = [...coreList, ...flexList];
    // Người cầm đồ chính (như metatft.gg chỉ phân tích 2–3 tướng): tướng cầm trung bình ≥1,8 món đồ thật mỗi trận.
    // Tướng khác chỉ cầm đồ thừa nhét vào cuối trận (vd. Găng Đạo Tặc) → không hiện đồ.
    const realItems = it => !['component', 'other', 'trait'].includes(itemType(it)) && !/ThiefsGloves/i.test(it);
    const perGameOf = x => Object.entries(x.items).filter(([it]) => realItems(it)).reduce((a, [, n]) => a + n, 0) / x.n;
    const holderIds = new Set(unitList.map(e => ({ id: e.id, pg: perGameOf(e.x) }))
      .filter(e => e.pg >= 1.8 || e.id === c.carry).sort((a, b) => b.pg - a.pg).slice(0, 4).map(e => e.id));
    const units = unitList.map(({ id, rate, x, flex }) => {
      const u = S.units[id];
      let items = [], alt = [];
      if (holderIds.has(id)) {
        const ranked = Object.entries(x.items).filter(([it]) => realItems(it)).sort((a, b) => b[1] - a[1]);
        // Core: 3 món đồ thường hay cầm nhất (Ấn, Tạo tác, Ánh sáng chỉ có khi may mắn → để ở Thay thế)
        items = ranked.filter(([it, n]) => itemType(it) === 'completed' && n / x.n >= 0.08).slice(0, 3).map(([it]) => it);
        // Thay thế: 3 món hay cầm tiếp theo
        alt = ranked.filter(([it, n]) => !items.includes(it) && n / x.n >= 0.05).slice(0, 3).map(([it]) => it);
      }
      // Build khác: các bộ 3 món đầy đủ hay gặp nhất của người cầm đồ (khác bộ core), kèm vị trí TB
      let builds = [];
      if (holderIds.has(id)) {
        const coreKey = [...items].sort().join('|');
        builds = Object.entries(x.builds || {}).filter(([k, b]) => k !== coreKey && b.n >= Math.max(4, x.n * 0.03) && k.split('|').every(realItems))
          .map(([k, b]) => ({ items: k.split('|').map(itemRef), games: b.n, avg: round(b.sum / b.n), top4: pct(b.t4, b.n), sc: smoothAvg(b.sum, b.n, c.sum / c.n, 10) }))
          .sort((a, b) => a.sc - b.sc).slice(0, 3).map(({ sc, ...b }) => b);
      }
      return { id, name: u.name, icon: u.icon, tile: u.tile, cost: u.cost, tp: u.tp || null, star: x.s3 / x.n >= 0.5 ? 3 : 2, rate: round(rate * 100, 0), items: items.map(itemRef), ...(alt.length ? { alt: alt.map(itemRef) } : {}), ...(builds.length ? { builds } : {}), carry: id === c.carry, ...(flex ? { flex: true } : {}) };
    }).sort((a, b) => (a.cost - b.cost) || a.name.localeCompare(b.name));
    const traits = Object.entries(c.traits).filter(([, x]) => x.n / c.n >= 0.5).map(([id, x]) => {
      const [num, style] = Object.entries(x.num).sort((a, b) => b[1] - a[1])[0][0].split(':').map(Number);
      return { ...traitRef(id), num, style };
    }).sort((a, b) => (b.style - a.style) || (b.num - a.num));
    const mainName = c.main ? (S.traits[c.main]?.name || prettifyId(c.main)) : '';
    // Đặt tên kiểu người chơi hay gọi: "Jax Reroll", "Jhin Cổ Điển", "Vayne Graves" (2 chủ lực)
    const second = coreList.filter(e => e.id !== c.carry)
      .map(e => ({ id: e.id, off: Object.entries(e.x.items).reduce((s2, [it, k]) => s2 + (offensive(it) ? k : 0), 0) / e.x.n }))
      .sort((a, b) => b.off - a.off)[0];
    const carryHasMain = !c.main || (carryU.traits || []).includes(c.main);
    let name;
    if (reroll) name = `${carryU.name} Reroll`;
    else if (second && second.off >= 1.5 && (!carryHasMain || !mainName)) name = `${carryU.name} ${S.units[second.id].name}`;
    else name = joinCompName(carryU.name, mainName, false);
    const altName = joinCompName(carryU.name, mainName, reroll);
    const tags = [];
    if (reroll) tags.push('reroll');
    if (style.type === 'fast8' || style.type === 'fast9') tags.push('fast8');
    if (style.type === 'fast9') tags.push('fast9');
    // ===== Theo từng giai đoạn: Riot chỉ trả bàn cờ cuối trận, nên lấy các ván kết thúc ở cấp thấp hơn
    // (người chơi đội hình này bị loại sớm) làm hình mẫu đội hình lúc ở cấp đó.
    const lvKeys = Object.keys(c.byLv).map(Number).sort((a, b) => a - b);
    const enough = lv => (c.byLv[lv]?.n || 0) >= Math.max(5, c.n * 0.04);
    const boardAt = lv => {
      const b = c.byLv[lv];
      return Object.entries(b.units).map(([id, n]) => ({ id, r: n / b.n })).filter(e => e.r >= 0.2 && S.units[e.id])
        .sort((a, b2) => b2.r - a.r).slice(0, lv).map(e => ({ id: e.id, rate: round(e.r * 100, 0) }));
    };
    const stageLv = [...new Set([...lvKeys.filter(l => enough(l) && l < style.mode && l >= 5).slice(-2), style.mode])].filter(l => c.byLv[l]);
    const stages = stageLv.map(l => ({ level: l, games: c.byLv[l].n, avg: round(c.byLv[l].sum / c.byLv[l].n), units: boardAt(l) }))
      .filter(st => st.units.length >= 3);
    // Tướng thay thế khi lên cấp: tướng tụt nhiều nhất ↔ tướng tăng nhiều nhất giữa cấp trước và cấp cuối
    const swaps = [];
    const lo = stageLv.filter(l => l < style.mode).slice(-1)[0];
    if (lo && enough(lo) && enough(style.mode)) {
      const A0 = c.byLv[lo], B0 = c.byLv[style.mode];
      const delta = id => (B0.units[id] || 0) / B0.n - (A0.units[id] || 0) / A0.n;
      const ids = [...new Set([...Object.keys(A0.units), ...Object.keys(B0.units)])].filter(id => S.units[id]);
      const down = ids.filter(id => delta(id) <= -0.2).sort((a, b) => delta(a) - delta(b));
      const up = ids.filter(id => delta(id) >= 0.2).sort((a, b) => delta(b) - delta(a));
      for (let i = 0; i < Math.min(3, Math.max(down.length, up.length)); i++) {
        if (up[i]) swaps.push({ from: down[i] || null, to: up[i], level: style.mode });
      }
    }
    // Ấn: Ấn nào hay xuất hiện trong đội hình và tướng nào hay cầm (Ấn thường nằm ở tướng phụ,
    // nên không hiện trong đồ của người cầm đồ chính)
    const emb = {};
    for (const [uid, x] of Object.entries(c.units)) {
      if (!S.units[uid]) continue;
      for (const [it, n] of Object.entries(x.items)) if (itemType(it) === 'emblem') { const e = (emb[it] ||= { n: 0, by: {} }); e.n += n; e.by[uid] = (e.by[uid] || 0) + n; }
    }
    const emblems = Object.entries(emb).filter(([, e]) => e.n / c.n >= 0.05).sort((a, b) => b[1].n - a[1].n).slice(0, 4)
      .map(([it, e]) => ({ item: itemRef(it), rate: round(e.n / c.n * 100, 0),
        holders: Object.entries(e.by).sort((a, b) => b[1] - a[1]).slice(0, 3).filter(([, n]) => n / e.n >= 0.15).map(([uid, n]) => ({ unit: uid, share: round(n / e.n * 100, 0) })) }));
    const compAugs = Object.entries(c.augs).filter(([, x]) => x.n >= Math.max(3, c.n * 0.03))
      .map(([id, x]) => ({ ...augRef(id), games: x.n, avg: round(x.sum / x.n), top4: pct(x.t4, x.n), score: smoothAvg(x.sum, x.n, c.sum / c.n, 8) }))
      .sort((a, b) => a.score - b.score).slice(0, 6).map(({ score, ...x }) => x);
    return {
      id: slugify(name), name, altName, carry: c.carry, main: c.main ? traitRef(c.main) : null,
      games: c.n, pick: pct(c.n, boards), avg: round(c.sum / c.n), top4: pct(c.t4, c.n), win: pct(c.w, c.n),
      score: smoothAvg(c.sum, c.n), level, tags, style, augments: compAugs, stages, swaps, emblems,
      difficulty: reroll ? 'Dễ' : style.type === 'fast9' ? 'Khó' : 'Trung Bình',
      placements: c.plc.map(v => pct(v, c.n)), units, traits, key: `${c.carry}|${c.main || '-'}`,
      contest: c.shared.n >= 5 && c.solo.n >= 5 ? {
        rate: pct(c.shared.n, c.n),
        solo: { games: c.solo.n, avg: round(c.solo.sum / c.solo.n), top4: pct(c.solo.t4, c.solo.n) },
        shared: { games: c.shared.n, avg: round(c.shared.sum / c.shared.n), top4: pct(c.shared.t4, c.shared.n) },
      } : null,
    };
  });
  // Hai đội hình trùng tên (vd. hai bài "Pyke ..."): đội ít trận hơn dùng tên đầy đủ có tộc hệ
  { const seenName = {};
    for (const c of [...comps].sort((a, b) => b.games - a.games)) {
      if (seenName[c.name] && c.altName && c.altName !== c.name) { c.name = c.altName; c.id = slugify(c.name); }
      seenName[c.name] = 1;
    }
    comps.forEach(c => delete c.altName); }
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
  // Vai trò tướng để xếp vị trí: Riot không trả vị trí trên bàn cờ, nên đoán từ đồ tướng đó hay cầm ở mọi trận
  // (đồ chống chịu nhiều → đỡ đòn, đứng hàng trước; đồ sát thương → chủ lực/pháp sư, đứng hàng sau)
  function unitRole(s) {
    let tank = 0, melee = 0, all = 0;
    for (const [it, x] of Object.entries(s.items)) {
      const t = itemType(it);
      if (!['completed', 'radiant', 'artifact', 'support'].includes(t) || /ThiefsGloves/i.test(it)) continue;
      all += x.n;
      if (TANK_ITEM.test(it) && !/RedBuff/i.test(it)) tank += x.n;
      else if (MELEE_ITEM.test(it)) melee += x.n;
    }
    if (all < 15) return { role: null };
    const share = tank / all, ms = melee / all;
    // front: đỡ đòn · fighter: đánh cận chiến (đứng ngay sau hàng đỡ đòn) · back: bắn xa / pháp sư
    const role = share >= 0.5 ? 'front' : ms >= 0.22 || (share + ms >= 0.45 && ms >= 0.15) ? 'fighter' : share <= 0.3 ? 'back' : 'mid';
    return { role, tankShare: round(share * 100, 0), meleeShare: round(ms * 100, 0) };
  }
  let units = Object.entries(U).map(([id, s]) => {
    const u = S.units[id];
    const builds = Object.entries(s.builds).filter(([, b]) => b.n >= 3).map(([k, b]) => ({
      items: k.split('|').map(itemRef), games: b.n, avg: round(b.sum / b.n), top4: pct(b.t4, b.n), pick: pct(b.n, s.n), score: smoothAvg(b.sum, b.n, s.sum / s.n, 10),
    })).sort((a, b) => a.score - b.score).slice(0, 8).map(({ score, ...b }) => b);
    const items = Object.entries(s.items).filter(([it, x]) => x.n >= 3 && itemType(it) !== 'component').map(([it, x]) => ({
      ...itemRef(it), games: x.n, avg: round(x.sum / x.n), pick: pct(x.n, s.n), score: smoothAvg(x.sum, x.n, s.sum / s.n, 15),
    })).sort((a, b) => a.score - b.score).slice(0, 10).map(({ score, ...x }) => x);
    return {
      id, slug: slugify(u.name), name: u.name, cost: u.cost, icon: u.icon, tile: u.tile, tp: u.tp || null,
      traits: (u.traits || []).map(traitRef), stats: u.stats || null, ability: u.ability || null,
      games: s.n, pick: pct(s.n, boards), avg: round(s.sum / s.n), top4: pct(s.t4, s.n), win: pct(s.w, s.n),
      star3: pct(s.s3, s.n), placements: s.plc.map(v => pct(v, s.n)), score: smoothAvg(s.sum, s.n),
      items, builds, comps: comps.filter(c => c.units.some(x => x.id === id)).map(c => c.id).slice(0, 8),
      ...unitRole(s),
    };
  });
  // thêm tướng chưa xuất hiện trong trận (để danh sách đủ)
  if (staticMatchesSet) for (const u of Object.values(S.units)) if (!U[u.id] && !u.unknown) {
    units.push({ id: u.id, slug: slugify(u.name), name: u.name, cost: u.cost, icon: u.icon, tile: u.tile, tp: u.tp || null, traits: (u.traits || []).map(traitRef),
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
  // Đồ hỗ trợ / đồ tộc hệ chưa xuất hiện trong trận (đồ tiêu hao thường biến mất trước khi hết trận): vẫn liệt kê để tra cứu
  for (const [id, it] of Object.entries(S.items)) {
    const t = itemType(id);
    if (!['trait', 'support'].includes(t) || I[id] || !/^DA_/.test(id) || !it.name) continue;
    items.push({ id, slug: slugify(it.name), name: it.name, icon: it.icon, desc: it.desc || '', type: t, from: (it.from || []).map(itemRef), games: 0, pick: 0, avg: null, top4: null, win: null, holders: [], catalog: true });
  }
  const islug = {};
  for (const x of items) { if (islug[x.slug]) x.slug += '-' + (++islug[x.slug]); else islug[x.slug] = 1; }
  for (const type of ['completed', 'emblem', 'artifact', 'radiant', 'component', 'support', 'trait']) { const g = items.filter(x => x.type === type && !x.catalog); if (g.length) assignTiers(g); }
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

  // ===== Lõi nâng cấp
  const compByKey0 = Object.fromEntries(comps.map(c => [c.key, c]));
  const minAug = Math.max(5, Math.round(boards * 0.001));
  const augments = Object.entries(A).filter(([, s]) => s.n >= minAug).map(([id, s]) => {
    const a = augInfo(id);
    return {
      ...augRef(id), desc: a?.desc || '',
      games: s.n, pick: pct(s.n, boards), avg: round(s.sum / s.n), top4: pct(s.t4, s.n), win: pct(s.w, s.n),
      placements: s.plc.map(v => pct(v, s.n)), score: smoothAvg(s.sum, s.n),
      slots: s.slot.map((x, i) => ({ slot: i + 1, stage: ['2-1', '3-2', '4-2'][i], games: x.n, avg: x.n ? round(x.sum / x.n) : null, top4: x.n ? pct(x.t4, x.n) : null })),
      comps: Object.entries(s.comps).filter(([k, x]) => compByKey0[k] && x.n >= 3)
        .map(([k, x]) => ({ id: compByKey0[k].id, name: compByKey0[k].name, carry: compByKey0[k].carry, icon: S.units[compByKey0[k].carry]?.icon || null, cost: S.units[compByKey0[k].carry]?.cost || 1,
          games: x.n, avg: round(x.sum / x.n), top4: pct(x.t4, x.n), score: smoothAvg(x.sum, x.n, s.sum / s.n, 8) }))
        .sort((a2, b2) => a2.score - b2.score).slice(0, 6).map(({ score, ...x }) => x),
    };
  });
  // Riot không còn trả lõi trong dữ liệu trận (từ cuối 2024) → không có số liệu thì xuất bảng tra cứu lõi của mùa
  const augCatalog = !augments.length;
  if (augCatalog) {
    for (const [id, a] of Object.entries(S.augments || {})) if (/^DA_/.test(id) && a.name) augments.push({ ...augRef(id), desc: a.desc || '', catalog: true });
    augments.sort((a, b) => a.name.localeCompare(b.name, 'vi'));
  }
  const aslug = {};
  for (const x of augments) { if (aslug[x.slug]) x.slug += '-' + (++aslug[x.slug]); else aslug[x.slug] = 1; }
  if (!augCatalog) {
    assignTiers(augments);
    augments.forEach(x => delete x.score);
    augments.sort((a, b) => b.games - a.games);
  }

  // ===== Ai lên, ai xuống: so bản này với bản trước
  // Dữ liệu trận chỉ giữ 14 ngày nên lưu lại bản tóm tắt mỗi bản cập nhật (data/patch-history/) để so sánh về sau
  const histDir = path.join(paths.data, isDemo ? 'patch-history-demo' : 'patch-history');
  fs.mkdirSync(histDir, { recursive: true });
  if (!isDemo && mains.length) { const mv = fixProvisionalHistory(histDir, curSet, mains, { ...savedKeys, ...baseLabels }); if (mv.length) console.log('Lịch sử bản: đổi mã tạm sang mã thật ' + mv.join(', ')); }
  const curQ = quickStats(matches);
  fs.writeFileSync(path.join(histDir, `${curSet}-${patch}.json`), JSON.stringify(curQ));
  let prevQ = prevMatches.length ? quickStats(prevMatches) : null;
  if (prevPatch) {
    try {
      const saved = JSON.parse(fs.readFileSync(path.join(histDir, `${curSet}-${prevPatch}.json`), 'utf8'));
      if (!prevQ || saved.boards > prevQ.boards) prevQ = saved;
    } catch { /* chưa lưu bản trước */ }
  }
  const patchLabelOf = v => { try { const L = JSON.parse(fs.readFileSync(path.join(paths.data, 'patch-labels.json'), 'utf8'))[curSet] || {}; const b = v.replace(/[a-z]$/, ''); return L[v] || (L[b] ? L[b] + (v === b ? '' : v.slice(-1).toUpperCase()) : v); } catch { return v; } };
  // Bản liền trước quá ít trận (ví dụ bản vá chỉ chạy vài ngày) thì so với bản gần nhất đủ trận
  let cmpPrev = prevPatch, skippedPrev = null;
  if (prevPatch && (!prevQ || prevQ.boards < 1600)) {
    const older = fs.readdirSync(histDir).map(f => f.match(/^(\d+)-(\d+\.\d+[a-z]?)\.json$/)).filter(m => m && m[1] === String(curSet) && cmpPatch(m[2], patch) < 0 && m[2] !== prevPatch).map(m => m[2]).sort(cmpPatch).reverse();
    for (const v of older) {
      try { const Q = JSON.parse(fs.readFileSync(path.join(histDir, `${curSet}-${v}.json`), 'utf8')); if (Q.boards >= 1600) { skippedPrev = labels[prevPatch] || prevPatch; prevQ = Q; cmpPrev = v; break; } } catch { /* bỏ qua */ }
    }
  }
  // ===== Lịch sử qua các bản (biểu đồ ở trang đội hình, trang tướng)
  // Đọc mọi bản tóm tắt của mùa này; bản nào ít hơn 400 đội thì bỏ để biểu đồ không bị nhiễu
  try {
    let savedLabels = {};
    try { savedLabels = JSON.parse(fs.readFileSync(path.join(paths.data, 'patch-labels.json'), 'utf8'))[curSet] || {}; } catch { /* chưa có */ }
    const hp = [];
    for (const f of fs.readdirSync(histDir)) {
      const m = f.match(/^(\d+)-(\d+\.\d+[a-z]?)\.json$/);
      if (!m || m[1] !== String(curSet)) continue;
      const Q = m[2] === patch ? curQ : JSON.parse(fs.readFileSync(path.join(histDir, f), 'utf8'));
      if ((Q.boards || 0) >= 400) hp.push({ v: m[2], Q });
    }
    hp.sort((a, b) => cmpPatch(a.v, b.v));
    const recent = hp.slice(-12);
    const label = v => labels[v] || savedLabels[v] || (savedLabels[v.replace(/[a-z]$/, '')] ? savedLabels[v.replace(/[a-z]$/, '')] + v.slice(-1).toUpperCase() : v);
    const series = (get) => {
      const pts = [];
      recent.forEach(({ Q }, i) => { const x = get(Q); if (x && x.n >= 8) pts.push([i, round(x.n / Q.boards * 100, 2), round(x.sum / x.n, 2), round(x.t4 / x.n * 100, 1), x.n]); });
      return pts.length >= 2 ? pts : null;
    };
    const hist = { patches: recent.map(({ v, Q }) => ({ v, label: label(v), boards: Q.boards })), comps: {}, units: {} };
    for (const c of comps) { const s2 = series(Q => Q.comps[c.key]); if (s2) hist.comps[c.id] = s2; }
    for (const u of units) { const s2 = series(Q => Q.units[u.id]); if (s2) hist.units[u.slug] = s2; }
    writeJson('history.json', hist);
  } catch (e) { console.warn('Không tạo được lịch sử qua các bản:', e.message); }

  const compName = (carryId, mainId, reroll) => {
    const u = S.units[carryId]; const t = mainId ? (S.traits[mainId]?.name || prettifyId(mainId)) : '';
    return joinCompName(u?.name || prettifyId(carryId), t, reroll);
  };
  const compByKey = Object.fromEntries(comps.map(c => [c.key, c]));
  function diffList(now, prev, minN, info) {
    const out = [];
    for (const [k, a] of Object.entries(now)) {
      const b = prev[k];
      if (!b || a.n < minN || b.n < minN) continue;
      const avgNow = a.sum / a.n, avgPrev = b.sum / b.n;
      out.push({ ...info(k, a), avgNow: round(avgNow), avgPrev: round(avgPrev), delta: round(avgNow - avgPrev),
        pickNow: pct(a.n, curQ.boards), pickPrev: pct(b.n, prevQ.boards), top4Now: pct(a.t4, a.n), top4Prev: pct(b.t4, b.n) });
    }
    return out.sort((x, y) => x.delta - y.delta);
  }
  let movers = null;
  // Bản trước phải đủ ~200 trận (1600 đội) mới so, tránh "ai lên ai xuống" ảo từ vài chục trận
  if (prevQ && prevQ.boards >= 1600) {
    const minN = Math.max(10, Math.round(Math.min(curQ.boards, prevQ.boards) * 0.004));
    const uRef = id => { const u = units.find(x => x.id === id) || S.units[id] || {}; return { id, slug: u.slug || slugify(u.name || id), name: u.name || prettifyId(id), icon: u.icon || null, cost: u.cost || 1 }; };
    const iRef = id => { const it = items.find(x => x.id === id) || itemInfo(id); return { id, slug: it.slug || slugify(it.name || id), name: it.name, icon: it.icon }; };
    movers = {
      from: labels[cmpPrev] || patchLabelOf(cmpPrev), to: labels[patch] || patch, fromVersion: cmpPrev, toVersion: patch, skipped: skippedPrev,
      boardsNow: curQ.boards, boardsPrev: prevQ.boards,
      comps: diffList(curQ.comps, prevQ.comps, minN, (k, a) => {
        const c = compByKey[k];
        return { key: k, id: c?.id || null, name: c?.name || compName(a.carry, a.main, a.reroll / a.n >= 0.5), carry: a.carry, icon: S.units[a.carry]?.icon || null, cost: S.units[a.carry]?.cost || 1 };
      }),
      units: diffList(curQ.units, prevQ.units, minN, id => uRef(id)),
      items: diffList(Object.fromEntries(Object.entries(curQ.items).filter(([id]) => ['completed', 'emblem', 'artifact', 'radiant'].includes(itemType(id)))), prevQ.items, minN, id => iRef(id)),
      newComps: Object.entries(curQ.comps).filter(([k, a]) => a.n >= minN * 2 && !(prevQ.comps[k]?.n >= minN / 2))
        .map(([k, a]) => ({ key: k, id: compByKey[k]?.id || null, name: compByKey[k]?.name || compName(a.carry, a.main), avgNow: round(a.sum / a.n), pickNow: pct(a.n, curQ.boards), icon: S.units[a.carry]?.icon || null, cost: S.units[a.carry]?.cost || 1 }))
        .sort((a, b) => a.avgNow - b.avgNow).slice(0, 8),
    };
  }
  writeJson('movers.json', movers || { none: true, to: labels[patch] || patch, reason: prevPatch ? 'Bản trước chưa đủ trận để so sánh' : 'Mới có một bản cập nhật trong dữ liệu' });

  // ===== So sánh máy chủ (mặc định VN2 với KR)
  let regions = null;
  if (cmpPf && cmpMatches.length >= 100) {
    const cmpQ = quickStats(cmpMatches);
    const minN = Math.max(8, Math.round(Math.min(curQ.boards, cmpQ.boards) * 0.003));
    const keys = new Set([...Object.keys(curQ.comps), ...Object.keys(cmpQ.comps)]);
    const side = (x, total) => (x ? { games: x.n, pick: pct(x.n, total), avg: round(x.sum / x.n), top4: pct(x.t4, x.n) } : { games: 0, pick: 0, avg: null, top4: null });
    const rc = [];
    for (const k of keys) {
      const a = curQ.comps[k], b = cmpQ.comps[k];
      if ((a?.n || 0) < minN && (b?.n || 0) < minN) continue;
      const any = a || b, c = compByKey[k];
      rc.push({ key: k, id: c?.id || null, name: c?.name || compName(any.carry, any.main, any.reroll / any.n >= 0.5),
        icon: S.units[any.carry]?.icon || null, cost: S.units[any.carry]?.cost || 1, a: side(a, curQ.boards), b: side(b, cmpQ.boards) });
    }
    const ru = [];
    for (const id of new Set([...Object.keys(curQ.units), ...Object.keys(cmpQ.units)])) {
      const a = curQ.units[id], b = cmpQ.units[id];
      if ((a?.n || 0) < minN && (b?.n || 0) < minN) continue;
      const u = units.find(x => x.id === id) || S.units[id] || {};
      ru.push({ id, slug: u.slug || slugify(u.name || id), name: u.name || prettifyId(id), icon: u.icon || null, cost: u.cost || 1, a: side(a, curQ.boards), b: side(b, cmpQ.boards) });
    }
    regions = { a: { platform: mainPf, matches: curQ.matches }, b: { platform: cmpPf, matches: cmpQ.matches }, patch: labels[patch] || patch, comps: rc, units: ru };
  }
  writeJson('regions.json', regions || { none: true, a: { platform: mainPf }, b: { platform: cmpPf || null }, matchesB: cmpMatches.length });

  // ===== Bảng xếp hạng máy chủ chính: bậc/LP công khai + đội hình hay chơi trong mẫu trận của trang
  let hasLeaderboard = false;
  if (!isDemo && config.leaderboard) {
    try {
      const P = JSON.parse(fs.readFileSync(paths.players, 'utf8'));
      let ids = {}; try { ids = JSON.parse(fs.readFileSync(paths.riotIds, 'utf8')); } catch { /* chưa có Riot ID */ }
      let hide = []; try { hide = JSON.parse(fs.readFileSync(path.join(paths.content, 'bxh-an.json'), 'utf8')); } catch { /* không ai xin ẩn */ }
      const hidden = new Set(hide.map(x => String(x).toLowerCase().replace(/\s+/g, '')));
      const TIER_RANK = { CHALLENGER: 3, GRANDMASTER: 2, MASTER: 1 };
      const ladder = (P.players || []).filter(p => !P.platform || P.platform === mainPf)
        .sort((a, b) => (TIER_RANK[b.tier] || 0) - (TIER_RANK[a.tier] || 0) || b.lp - a.lp).slice(0, 100);
      const want = new Map(ladder.map(p => [p.puuid.slice(0, 16), { n: 0, sum: 0, t4: 0, comps: {} }]));
      for (const m of matches) for (const pp of m.p) {
        const x = pp.pu && want.get(pp.pu); if (!x) continue;
        x.n++; x.sum += pp.pl; x.t4 += pp.pl <= 4 ? 1 : 0;
        const b = readBoard(pp); if (b.key) x.comps[b.key] = (x.comps[b.key] || 0) + 1;
      }
      const byKey = Object.fromEntries(comps.map(c => [c.key, c]));
      const rows = [];
      ladder.forEach((p, i) => {
        const id = ids[p.puuid];
        const name = id ? `${id.n}#${id.t}` : null;
        if (name && (hidden.has(name.toLowerCase().replace(/\s+/g, '')) || hidden.has(p.puuid.slice(0, 16).toLowerCase()))) return;
        const x = want.get(p.puuid.slice(0, 16));
        const fav = Object.entries(x.comps).sort((a, b) => b[1] - a[1]).slice(0, 2).map(([k, n]) => { const c = byKey[k]; return c ? { id: c.id, name: c.name, carry: c.carry, n } : null; }).filter(Boolean);
        rows.push({ rank: i + 1, name, tier: p.tier, lp: p.lp, games: (p.w || 0) + (p.l || 0) || null, wins: p.w ?? null,
          sample: x.n, avg: x.n >= 5 ? round(x.sum / x.n, 2) : null, top4: x.n >= 5 ? round(x.t4 / x.n * 100, 1) : null, fav });
      });
      writeJson('leaderboard.json', { updatedAt: P.updatedAt, platform: mainPf, patch: labels[patch] || patch, players: rows });
      hasLeaderboard = rows.some(r => r.name);
    } catch (e) { console.warn('Không tạo được bảng xếp hạng:', e.message); }
  }

  if (!hasLeaderboard) writeJson('leaderboard.json', { none: true });
  const meta = {
    hasLeaderboard,
    siteName: config.siteName, tagline: config.siteTagline, announcement: config.announcement, contactEmail: config.contactEmail,
    sources: S.sources || null,
    set: curSet, setName: S.setName, seasonName: config.seasonName || ({ 17: 'Vũ Trụ Kỳ Ảo', 18: 'Đại Ngàn Kỳ Bí', 19: 'Nhạc Hội Muôn Màu' })[curSet] || '', patch, patches, pendingPatch, latestPatchOnly: config.latestPatchOnly,
    patchLabel: labels[patch] || patch, patchLabels: labels, comparePlatform: cmpPf || null,
    releases: isDemo ? [] : (readBanVa()[curSet] || []).filter(h => Number.isFinite(Date.parse(h.tu))).map(h => ({
      ban: String(h.ban).trim().toUpperCase(), tu: h.tu,
      nguon: h.gio_nguon || (!h.nguon ? 'nhap-tay' : /T00:00/.test(h.tu) ? 'doan' : 'chu'),
    })).filter(h => RANK[h.nguon] != null).sort((a, b) => Date.parse(a.tu) - Date.parse(b.tu)),
    hasMovers: !!movers, hasRegions: !!regions,
    platform: config.platform, tiers: config.tiers, matches: matches.length, boards,
    updatedAt: Date.now(), demo: fs.existsSync(path.join(paths.data, '.demo')),
    staticSet: S.set,
    author: config.authorName,
    hasAugments: !augCatalog && augments.length > 0, augmentCatalog: augCatalog, augmentBoards: Object.values(A).reduce((s2, x) => s2 + x.n, 0),
    teamPlannerSet: S.teamPlannerSet || S.mutator || null, teamPlannerSrc: S.teamPlannerSrc || null,
    // Ảnh Linh Thú chính thức (Data Dragon) để trang trí; không có thì trang dùng ảnh tướng
    // Ảnh Linh Thú: Tí Nị mới nhất làm ảnh chính trang chủ, rồi Linh Thú mới, Pengu, còn lại
    ...(() => {
      const idOf = t => t.id || +((String(t.img).match(/(\d+)\.png$/) || [])[1] || 0);
      const tac = [...(S.tacticians || [])].map(t => ({ ...t, id: idOf(t), chibi: t.chibi ?? /Tí Nị|Chibi/i.test(t.name) })).sort((a, b) => b.id - a.id);
      const chibis = tac.filter(t => t.chibi).slice(0, 8), fresh = tac.filter(t => !t.chibi).slice(0, 16), pengus = tac.filter(t => /cánh cụt|pengu/i.test(t.name)).slice(0, 24);
      const art = [...chibis, ...fresh, ...pengus, ...tac.slice(0, 60)].filter((t, k, a) => a.findIndex(x => x.img === t.img) === k).map(({ name, img, chibi }) => ({ name, img, chibi: !!chibi }));
      return { art, artLead: chibis[0] ? { name: chibis[0].name, img: chibis[0].img, chibi: true } : (art[0] || null) };
    })(),
  };
  writeJson('meta.json', meta);
  writeJson('comps.json', comps);
  writeJson('units.json', units);
  writeJson('items.json', items);
  writeJson('traits.json', traits);
  writeJson('augments.json', augments);
  console.log(`Bản ${labels[patch] || patch} (${patch}) mùa ${curSet}: so sánh bản trước ${movers ? 'có' : 'chưa'}, máy chủ ${cmpPf ? cmpPf.toUpperCase() : '-'} ${regions ? cmpMatches.length + ' trận' : 'chưa đủ trận'} · ${matches.length} trận / ${boards} đội → ${comps.length} đội hình, ${units.length} tướng, ${items.length} trang bị, ${traits.length} tộc hệ, ${augments.length} lõi${augCatalog ? ' (tra cứu)' : ''}`);
}

main().catch(e => { console.error('Lỗi:', e.message); process.exit(1); });

