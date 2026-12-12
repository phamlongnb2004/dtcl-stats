// Điều kiện mở khoá tướng (cơ chế "tướng phải mở khoá" từ Mùa 16, quay lại ở Mùa 19).
// Nguồn: content/unlocks.json (chép từ ghi chú bản cập nhật của Riot + wiki), sửa thêm được trên trang admin.
// Nếu dữ liệu game (CommunityDragon) có sẵn câu điều kiện tiếng Việt cho tướng thì web ưu tiên câu đó.
// Kết quả: public/data/unlocks.json — mỗi tướng kèm ảnh, giá, và số liệu trận từ Riot API (units.json) nếu có.
import fs from 'node:fs';
import path from 'node:path';
import { paths } from '../lib/env.js';

const read = (f, fb) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return fb; } };
const letters = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/[^a-z0-9]/g, '');
// "tft19_akali_kda" → "akalikda"
const idTail = id => letters(String(id || '').toLowerCase().replace(/^(tft|set)\d+_?/, ''));

export function buildUnlocks() {
  const src = read(path.join(paths.content, 'unlocks.json'), null);
  const outFile = path.join(paths.out, 'unlocks.json');
  if (!src?.champions?.length) { fs.rmSync(outFile, { force: true }); return null; }
  const units = read(path.join(paths.out, 'units.json'), []);
  const traits = read(path.join(paths.out, 'traits.json'), []);
  const items = read(path.join(paths.out, 'items.json'), []);
  const meta = read(path.join(paths.out, 'meta.json'), {});
  const stat = read(path.join(paths.data, 'static.json'), {});
  const gameText = {};
  for (const u of Object.values(stat.units || {})) if (u.unlock) gameText[u.id] = u.unlock;

  // Khác mùa (ví dụ web còn số liệu mùa cũ) thì không ghép tướng/tộc hệ, tránh ghép nhầm tướng trùng tên của mùa trước
  const setMatch = meta.set == null || +meta.set === +src.set;
  const findUnit = (keys, name) => !setMatch ? null : units.find(u => keys.includes(idTail(u.id))) || units.find(u => letters(u.name) === letters(name));
  const findTrait = k => !setMatch ? null : traits.find(t => letters(t.id) === k) || traits.find(t => letters(t.name) === k);
  const findItem = k => items.find(i => letters(i.id).endsWith(k));
  const unitRef = u => (u ? { slug: u.slug, name: u.name, icon: u.icon, cost: u.cost } : null);

  // "{u:ziggs|Ziggs}" → phần có liên kết; chữ thường giữ nguyên
  function parts(text) {
    const out = [];
    let last = 0;
    for (const m of String(text).matchAll(/\{([uti]):([a-z0-9_]+)\|([^}]*)\}/g)) {
      if (m.index > last) out.push({ text: text.slice(last, m.index) });
      const [, kind, key, label] = m;
      const k = letters(key);
      if (kind === 'u') { const u = findUnit([k], label); out.push(u ? { unit: unitRef(u) } : { text: label, em: 1 }); }
      if (kind === 't') { const t = findTrait(k); out.push(t ? { trait: { slug: t.slug, name: t.name, icon: t.icon } } : { text: label, em: 1 }); }
      if (kind === 'i') { const i = findItem(k); out.push(i ? { item: { slug: i.slug, name: i.name, icon: i.icon } } : { text: label, em: 1 }); }
      last = m.index + m[0].length;
    }
    if (last < text.length) out.push({ text: text.slice(last) });
    return out;
  }
  const plain = ps => ps.map(p => p.text ?? p.unit?.name ?? p.trait?.name ?? p.item?.name ?? '').join('');

  let matched = 0;
  const champions = src.champions.map(c => {
    const keys = [letters(c.key), ...(c.match || []).map(letters)];
    const u = findUnit(keys, c.name);
    if (u) matched++;
    const p = parts(c.cond || '');
    const game = u && gameText[u.id] ? String(gameText[u.id]) : null;
    return {
      key: letters(c.key), name: u?.name || c.name, en: c.name, cost: u?.cost || c.cost, level: c.level || null,
      parts: p, text: game || plain(p), game: !!game, note: c.note || null,
      unit: u ? { slug: u.slug, icon: u.icon, tile: u.tile, tier: u.tier || null, avg: u.avg ?? null, top4: u.top4 ?? null, win: u.win ?? null, pick: u.pick ?? null, games: u.games || 0 } : null,
    };
  });
  const data = {
    set: src.set, setName: src.setName, patch: src.patch, updated: src.updated, total: src.total || null,
    siteSet: meta.set ?? null, setMatch,
    rules: src.rules || [], sources: (src.sources || []).filter(s => /^https:\/\//.test(s.url || '')),
    matched, champions,
  };
  fs.writeFileSync(outFile, JSON.stringify(data));
  console.log(`Mở khoá tướng: ${champions.length} tướng (Mùa ${src.set}), ghép được ${matched} tướng với dữ liệu mùa ${meta.set ?? '?'}${data.setMatch ? '' : ' — KHÁC MÙA, sửa content/unlocks.json khi sang mùa mới'}`);
  return data;
}
