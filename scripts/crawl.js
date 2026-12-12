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
  let i = 0;
  for (const p of players) {
    i++;
    const ids = (await tft.matchIds(p.puuid, perPlayer, startTime, rg)) || [];
    for (const id of ids) if (!known.has(id)) queue.add(id);
    if (i % 25 === 0) console.log(`  đã quét ${i}/${players.length} người, ${queue.size} trận mới`);
  }
  console.log(`→ ${queue.size} trận mới cần tải`);

  let saved = 0, skipped = 0, n = 0;
  for (const id of queue) {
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
}

async function main() {
  await crawlServer({ pf: config.platform, rg: config.region, max: config.maxPlayers, perPlayer: config.matchesPerPlayer, label: 'Máy chủ chính', savePlayers: true });
  if (config.comparePlatform && config.comparePlatform !== config.platform) {
    try {
      await crawlServer({ pf: config.comparePlatform, rg: config.compareRegion, max: config.compareMaxPlayers, perPlayer: config.compareMatchesPerPlayer, label: 'Máy chủ so sánh' });
    } catch (e) {
      console.warn(`! Bỏ qua máy chủ so sánh ${config.comparePlatform.toUpperCase()}: ${e.message}`);
    }
  }
  const total = await prune(Math.max(config.days, 14));
  console.log(`Xong. Tổng đang giữ: ${total} trận`);
}

main().catch(e => { console.error('Lỗi:', e.message); process.exit(1); });
