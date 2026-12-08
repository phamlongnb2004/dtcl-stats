// Crawl: bảng xếp hạng → PUUID → ID trận → chi tiết trận (chỉ trận xếp hạng)
import fs from 'node:fs';
import { config, paths } from '../lib/env.js';
import { tft } from '../lib/riot.js';
import { slimMatch, knownIds, appendMatch, prune } from '../lib/store.js';

const RANKED_QUEUES = new Set([1100]); // 1100 = Xếp hạng TFT

async function getPlayers() {
  const players = [];
  for (const tier of config.tiers) {
    if (['CHALLENGER', 'GRANDMASTER', 'MASTER'].includes(tier)) {
      const league = await tft.league(tier);
      const entries = (league?.entries || []).sort((a, b) => b.leaguePoints - a.leaguePoints);
      console.log(`  ${tier}: ${entries.length} người chơi`);
      for (const e of entries) players.push({ tier, lp: e.leaguePoints, puuid: e.puuid, summonerId: e.summonerId });
    } else {
      // DIAMOND/EMERALD...: lấy trang đầu của division I
      const entries = (await tft.entries(tier, 'I', 1)) || [];
      console.log(`  ${tier} I: ${entries.length} người chơi`);
      for (const e of entries) players.push({ tier, lp: e.leaguePoints, puuid: e.puuid, summonerId: e.summonerId });
    }
    if (players.length >= config.maxPlayers) break;
  }
  const list = players.slice(0, config.maxPlayers);
  // Dự phòng: endpoint cũ chỉ trả summonerId → đổi sang puuid
  for (const p of list) {
    if (!p.puuid && p.summonerId) p.puuid = (await tft.summoner(p.summonerId))?.puuid;
  }
  return list.filter(p => p.puuid);
}

async function main() {
  console.log(`Crawl ${config.platform.toUpperCase()} / ${config.region} — hạng ${config.tiers.join(', ')}`);
  const players = await getPlayers();
  fs.writeFileSync(paths.players, JSON.stringify({ updatedAt: Date.now(), players }, null, 0));
  console.log(`→ ${players.length} người chơi`);

  const known = await knownIds();
  const startTime = Math.floor((Date.now() - config.days * 864e5) / 1000);
  const queue = new Set();
  let i = 0;
  for (const p of players) {
    i++;
    const ids = (await tft.matchIds(p.puuid, config.matchesPerPlayer, startTime)) || [];
    for (const id of ids) if (!known.has(id)) queue.add(id);
    if (i % 25 === 0) console.log(`  đã quét ${i}/${players.length} người, ${queue.size} trận mới`);
  }
  console.log(`→ ${queue.size} trận mới cần tải`);

  let saved = 0, skipped = 0, n = 0;
  for (const id of queue) {
    n++;
    const m = await tft.match(id);
    if (!m?.info) { skipped++; continue; }
    const q = m.info.queue_id ?? m.info.queueId;
    if (!RANKED_QUEUES.has(q)) { skipped++; continue; }
    appendMatch(slimMatch(m));
    saved++;
    if (n % 50 === 0) console.log(`  ${n}/${queue.size} (lưu ${saved}, bỏ ${skipped})`);
  }
  const total = await prune(Math.max(config.days, 14));
  console.log(`Xong: lưu thêm ${saved} trận, bỏ ${skipped}. Tổng đang giữ: ${total} trận`);
}

main().catch(e => { console.error('Lỗi:', e.message); process.exit(1); });
