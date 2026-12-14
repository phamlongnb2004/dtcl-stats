// Crawl: bảng xếp hạng → PUUID → ID trận → chi tiết trận (chỉ trận xếp hạng)
import fs from 'node:fs';
import { config, paths } from '../lib/env.js';
import { tft } from '../lib/riot.js';
import { slimMatch, knownIds, appendMatch, prune } from '../lib/store.js';
import { patchOf } from '../lib/util.js';

// Phiên bản hiện tại theo Data Dragon (vd 16.24), dùng khi trận không ghi rõ phiên bản
let ddPatch = null;
try {
  const r = await fetch('https://ddragon.leagueoflegends.com/api/versions.json', { signal: AbortSignal.timeout(15000) });
  ddPatch = String((await r.json())[0]).split('.').slice(0, 2).join('.');
} catch { /* không có mạng tới Data Dragon thì bỏ qua */ }

const RANKED_QUEUES = new Set([1100]); // 1100 = Xếp hạng TFT
const T0 = Date.now();
const RESULT = { at: T0, servers: {} };
const writeResult = extra => { try { fs.writeFileSync(paths.data + '/crawl-last.json', JSON.stringify({ ...RESULT, ...extra, ms: Date.now() - T0 })); } catch { /* bỏ qua */ } };
const DEADLINE = config.crawlMinutes > 0 ? T0 + config.crawlMinutes * 60e3 : Infinity;
const readCursor = () => { try { return JSON.parse(fs.readFileSync(paths.crawlCursor, 'utf8')); } catch { return {}; } };
const writeCursor = c => fs.writeFileSync(paths.crawlCursor, JSON.stringify(c));

async function getPlayers(pf, max) {
  const players = [];
  for (const tier of config.tiers) {
    if (['CHALLENGER', 'GRANDMASTER', 'MASTER'].includes(tier)) {
      const league = await tft.league(tier, pf);
      const entries = (league?.entries || []).sort((a, b) => b.leaguePoints - a.leaguePoints);
      console.log(`  ${tier}: ${entries.length} người chơi`);
      for (const e of entries) players.push({ tier, lp: e.leaguePoints, w: e.wins, l: e.losses, puuid: e.puuid, summonerId: e.summonerId });
    } else {
      // DIAMOND/EMERALD...: lấy trang đầu của division I
      const entries = (await tft.entries(tier, 'I', 1, pf)) || [];
      console.log(`  ${tier} I: ${entries.length} người chơi`);
      for (const e of entries) players.push({ tier, lp: e.leaguePoints, w: e.wins, l: e.losses, puuid: e.puuid, summonerId: e.summonerId });
    }
    if (players.length >= max) break;
  }
  const list = players.slice(0, max);
  // Dự phòng: endpoint cũ chỉ trả summonerId → đổi sang puuid
  for (const p of list) {
    if (!p.puuid && p.summonerId) p.puuid = (await tft.summoner(p.summonerId, pf))?.puuid;
  }
  return list.filter(p => p.puuid);
}

// Riot ID cho bảng xếp hạng: chỉ lấy cho nhóm đầu bảng, lưu đệm 3 ngày để đỡ tốn lượt gọi API
async function refreshRiotIds(players, top = 100) {
  const file = paths.riotIds;
  let cache = {};
  try { cache = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { /* lần đầu */ }
  const keep = new Set(players.map(p => p.puuid));
  for (const k of Object.keys(cache)) if (!keep.has(k)) delete cache[k];
  const fresh = Date.now() - 3 * 864e5;
  let n = 0;
  for (const p of [...players].sort((a, b) => b.lp - a.lp).slice(0, top)) {
    if (cache[p.puuid]?.at > fresh) continue;
    try {
      const a = await tft.account(p.puuid);
      if (a?.gameName) { cache[p.puuid] = { n: a.gameName, t: a.tagLine, at: Date.now() }; n++; }
    } catch (e) { console.warn(`  ! Không lấy được Riot ID: ${e.message}`); break; }
  }
  fs.writeFileSync(file, JSON.stringify(cache));
  console.log(`→ Riot ID bảng xếp hạng: cập nhật ${n}, đang giữ ${Object.keys(cache).length}`);
}

// Dữ liệu trận lưu dạng rút gọn để thống kê chung; tên/Riot ID chỉ dùng cho bảng xếp hạng đầu bảng
async function crawlServer({ pf, rg, max, perPlayer, label, savePlayers }) {
  console.log(`\nCrawl ${label} ${pf.toUpperCase()} / ${rg} — hạng ${config.tiers.join(', ')}`);
  const players = await getPlayers(pf, max);
  if (savePlayers) {
    fs.writeFileSync(paths.players, JSON.stringify({ updatedAt: Date.now(), platform: pf, players }, null, 0));
    if (config.leaderboard) { try { await refreshRiotIds(players); } catch (e) { console.warn(`! Bỏ qua Riot ID: ${e.message}`); } }
  }
  console.log(`→ ${players.length} người chơi`);

  const known = await knownIds();
  const startTime = Math.floor((Date.now() - config.days * 864e5) / 1000);
  const queue = new Set();
  const cursors = readCursor();
  // trận đã tìm thấy lần trước nhưng chưa kịp tải → tải trước
  for (const id of (cursors._pending?.[pf] || [])) if (!known.has(id)) queue.add(id);
  if (queue.size) console.log(`  còn ${queue.size} trận chờ từ lần trước`);
  // Quét cuốn chiếu (Cloudflare Builds): mỗi lần một đoạn người chơi, nhớ chỗ dừng cho lần sau
  const n0 = players.length, slice = config.crawlSlice > 0 ? Math.min(config.crawlSlice, n0) : n0;
  const from = slice < n0 ? (cursors[pf] || 0) % n0 : 0;
  const idsUntil = DEADLINE === Infinity ? Infinity : T0 + (DEADLINE - T0) * 0.3; // 30% thời gian để tìm trận, còn lại để tải
  if (slice < n0) console.log(`  quét cuốn chiếu: người thứ ${from + 1} → ${((from + slice - 1) % n0) + 1} (trong ${n0})`);
  let i = 0;
  for (; i < slice; i++) {
    if (Date.now() > idsUntil) { console.log(`  hết thời gian tìm trận, dừng ở ${i}/${slice} người`); break; }
    const p = players[(from + i) % n0];
    const ids = (await tft.matchIds(p.puuid, perPlayer, startTime, rg)) || [];
    for (const id of ids) if (!known.has(id)) queue.add(id);
    if ((i + 1) % 25 === 0) console.log(`  đã quét ${i + 1}/${slice} người, ${queue.size} trận mới`);
  }
  if (slice < n0) cursors[pf] = (from + i) % n0;
  console.log(`→ ${queue.size} trận mới cần tải`);

  let saved = 0, skipped = 0, n = 0;
  for (const id of queue) {
    if (Date.now() > DEADLINE - 15000) { console.log(`  hết thời gian, còn ${queue.size - n} trận để lần sau`); break; }
    n++;
    const m = await tft.match(id, rg);
    if (!m?.info) { skipped++; continue; }
    const q = m.info.queue_id ?? m.info.queueId;
    if (!RANKED_QUEUES.has(q)) { skipped++; continue; }
    const slim = slimMatch(m);
    // Riot nay ghi phiên bản dạng "TFT Unreal Version ?.?.?.?" → đánh dấu bằng phiên bản Data Dragon lúc tải
    if (patchOf(slim.v) === 'unknown' && ddPatch) slim.dv = ddPatch;
    appendMatch(slim);
    saved++;
    if (n % 50 === 0) console.log(`  ${n}/${queue.size} (lưu ${saved}, bỏ ${skipped})`);
  }
  console.log(`${label}: lưu thêm ${saved} trận, bỏ ${skipped}`);
  RESULT.servers[pf] = { saved, scanned: i, players: n0, left: Math.max(0, queue.size - n) };
  if (DEADLINE !== Infinity) {
    const left = [...queue].slice(n).slice(0, 5000);
    const c = readCursor(); c._pending = { ...(c._pending || {}), [pf]: left };
    if (pf in cursors) c[pf] = cursors[pf];
    writeCursor(c);
  }
}

async function main() {
  const mainRun = () => crawlServer({ pf: config.platform, rg: config.region, max: config.maxPlayers, perPlayer: config.matchesPerPlayer, label: 'Máy chủ chính', savePlayers: true });
  const cmpRun = async () => {
    if (!config.comparePlatform || config.comparePlatform === config.platform) return;
    try {
      await crawlServer({ pf: config.comparePlatform, rg: config.compareRegion, max: config.compareMaxPlayers, perPlayer: config.compareMatchesPerPlayer, label: 'Máy chủ so sánh' });
    } catch (e) {
      console.warn(`! Bỏ qua máy chủ so sánh ${config.comparePlatform.toUpperCase()}: ${e.message}`);
    }
  };
  // Có giới hạn thời gian (Cloudflare) thì chạy song song: Riot tính giới hạn riêng từng khu vực (sea / asia)
  if (DEADLINE !== Infinity) await Promise.all([mainRun(), cmpRun()]);
  else { await mainRun(); await cmpRun(); }
  const total = await prune(Math.max(config.days, 14));
  console.log(`Xong. Tổng đang giữ: ${total} trận`);
  writeResult({ ok: true, total });
}

main().catch(e => { console.error('Lỗi:', e.message); writeResult({ ok: false, error: e.message }); process.exit(1); });
