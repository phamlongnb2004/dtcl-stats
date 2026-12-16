// Lưu trận đấu dạng NDJSON (mỗi dòng 1 trận, đã rút gọn) — không cần database
import fs from 'node:fs';
import readline from 'node:readline';
import { paths } from './env.js';

// Chỉ giữ các trường cần cho thống kê để file nhỏ gọn
export function slimMatch(m) {
  const i = m.info;
  return {
    id: m.metadata.match_id,
    t: i.game_datetime,
    gl: i.game_length ? Math.round(i.game_length) : undefined, // độ dài trận (giây) → biết giờ bắt đầu, để tự nhận giờ ra bản
    v: i.game_version,
    q: i.queue_id ?? i.queueId,
    set: i.tft_set_number,
    core: i.tft_set_core_name,
    p: i.participants.map(p => ({
      pl: p.placement,
      pu: String(p.puuid || '').slice(0, 16), // 16 ký tự đầu PUUID, chỉ để ghép với bảng xếp hạng
      lv: p.level,
      r: p.last_round,
      a: (p.augments || []).slice(0, 4), // lõi nâng cấp theo thứ tự chọn (Riot có trả trong dữ liệu trận)
      tr: (p.traits || []).filter(t => t.style > 0).map(t => [t.name, t.num_units, t.style, t.tier_current, t.tier_total]),
      // tộc hệ có tướng nhưng chưa kích hoạt: cần để tự suy ra "tướng nào thuộc tộc hệ nào" khi mùa mới chưa có dữ liệu tĩnh
      ti: (p.traits || []).filter(t => !(t.style > 0)).map(t => [t.name, t.num_units]),
      u: (p.units || []).map(u => [u.character_id, u.tier, u.itemNames || [], u.rarity]),
    })),
  };
}

export async function readMatches(filter = () => true) {
  const out = [];
  if (!fs.existsSync(paths.matches)) return out;
  const rl = readline.createInterface({ input: fs.createReadStream(paths.matches, 'utf8'), crlfDelay: Infinity });
  for await (const line of rl) {
    if (!line.trim()) continue;
    try { const m = JSON.parse(line); if (filter(m)) out.push(m); } catch { /* bỏ dòng hỏng */ }
  }
  return out;
}

export async function knownIds() {
  const s = new Set();
  for (const m of await readMatches()) s.add(m.id);
  return s;
}

export function appendMatch(slim) {
  fs.appendFileSync(paths.matches, JSON.stringify(slim) + '\n');
}

// Bỏ trận cũ hơn N ngày để file không phình to
export async function prune(days) {
  const cut = Date.now() - days * 864e5;
  const keep = await readMatches(m => m.t >= cut);
  fs.writeFileSync(paths.matches, keep.map(m => JSON.stringify(m)).join('\n') + (keep.length ? '\n' : ''));
  return keep.length;
}

