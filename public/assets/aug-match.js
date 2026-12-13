// Gợi ý đội hình cho một lõi nâng cấp, chỉ dựa vào chữ trong chính lõi đó:
// tộc hệ lõi nhắc tới (vd. "tướng Pentakill"), tướng lõi tặng (vd. "Nhận 1 Olaf"), lõi riêng của tướng.
// Không có số liệu thắng thua của lõi (Riot không cho) → không bịa tỉ lệ nào; đội hình xếp theo hạng sẵn có.
// Dùng chung cho web (app.js) và trang admin (admin.js).

const esc = s => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// tìm nguyên cụm từ (không dính chữ cái hai bên), phân biệt hoa thường như cách Riot viết tên
const findIn = (text, name) => name && new RegExp(`(^|[^\\p{L}\\p{N}'])${esc(name)}(?=$|[^\\p{L}\\p{N}'])`, 'u').test(text);
const TIER = 'SABCD';

export function heroUnitId(a, unitById) {
  const m = String(a?.id || '').match(/^DA_([A-Za-z]+\d+)_HeroAugment$/i);
  return m && unitById[`da_${m[1].toLowerCase()}`] ? `da_${m[1].toLowerCase()}` : null;
}

// → { traits: [{id,name}], units: [{id,name}], hero: unitId|null }
export function augTargets(a, { units = [], traits = [], items = [] } = {}) {
  const unitById = Object.fromEntries(units.map(u => [u.id, u]));
  let text = `${a.name || ''}\n${String(a.desc || '').replace(/\\n/g, '\n')}`;
  // bỏ tên trang bị trước (vd. "Lời Thề Hộ Vệ" không phải tộc hệ Hộ Vệ); Ấn thì đổi thành tên tộc hệ
  const its = [...items].filter(i => i?.name).sort((x, y) => y.name.length - x.name.length);
  for (const it of its) {
    if (!findIn(text, it.name)) continue;
    const emb = /Emblem/i.test(it.id) ? it.name.replace(/^Ấn\s+/, '') : '';
    text = text.replace(new RegExp(`(^|[^\\p{L}\\p{N}'])${esc(it.name)}(?=$|[^\\p{L}\\p{N}'])`, 'gu'), `$1 ${emb} `);
  }
  const ts = traits.filter(t => t.name && t.name.length >= 3 && findIn(text, t.name)).sort((x, y) => y.name.length - x.name.length);
  // tên tộc hệ nằm trong tên tộc hệ dài hơn đã khớp thì bỏ
  const tKeep = ts.filter((t, i) => !ts.slice(0, i).some(o => o.name.includes(t.name)));
  const us = units.filter(u => u.name && u.cost && findIn(text, u.name));
  const uKeep = us.filter(u => !us.some(o => o !== u && o.name.includes(u.name) && findIn(text, o.name)));
  const hero = heroUnitId(a, unitById);
  // lõi riêng của tướng: chữ trong lõi nói tướng "trở thành Pháp Sư…" là vai trò mới, không phải tộc hệ cần đánh
  return { traits: hero ? [] : tKeep.map(t => ({ id: t.id, name: t.name })), units: uKeep.map(u => ({ id: u.id, name: u.name })), hero };
}

// Xếp đội hình theo mức khớp với lõi. comps: danh sách đội hình (kể cả đội tự soạn)
export function augComps(a, comps, lookups, limit = 6) {
  const tg = augTargets(a, lookups);
  if (!tg.traits.length && !tg.units.length && !tg.hero) return { list: [], targets: tg };
  const unitName = id => lookups.units.find(u => u.id === id)?.name || id;
  const traitById = Object.fromEntries((lookups.traits || []).map(t => [t.id, t]));
  // Mốc chính của tộc hệ = mốc thứ hai (vd. K/DA 5, Pentakill 5, Jazz 3). Đội chỉ "rắc" vài tướng
  // ở mốc thấp nhất (vd. 4 K/DA cho có) không phải đội đánh theo tộc hệ đó, giống cách metatft.gg chỉ xếp
  // lõi K/DA cho các đội K/DA dọc (Neeko K/DA Reroll, Kai'Sa Evelynn K/DA, Ahri K/DA).
  const mainBp = id => { const m = [...new Set((traitById[id]?.breakpoints || []).map(b => b.min).filter(Number.isFinite))].sort((x, y) => x - y); return m.length > 1 ? m[1] : (m[0] || 1); };
  const mainOf = c => (typeof c.main === 'string' ? c.main : c.main?.id) || null;
  const out = [];
  for (const c of comps) {
    let score = 0, traitHit = 0; const why = [];
    for (const t of tg.traits) {
      const ct = (c.traits || []).find(x => x.id === t.id);
      if (!ct || ct.style === 0) continue;
      const isMain = mainOf(c) === t.id, n = ct.num || 0, need = mainBp(t.id);
      // không phải tộc hệ chính: phải đạt mốc chính và sáng ngang tộc hệ chính của đội (đội "hai tộc dọc")
      const mainStyle = (c.traits || []).find(x => x.id === mainOf(c))?.style || 0;
      if (!isMain && (n < need || (ct.style || 0) < mainStyle)) continue;
      traitHit++;
      score += 3 + (isMain ? 4 : 0) + (ct.style || 0) * 0.5;
      why.push(n ? `${t.name} ${n}` : t.name);
    }
    // lõi tộc hệ: đội không đánh theo tộc hệ đó thì không gợi ý, dù có tướng lõi tặng kèm
    if (tg.traits.length && !traitHit) continue;
    for (const u of tg.units) {
      const cu = (c.units || []).find(x => x.id === u.id);
      if (!cu) continue;
      // lõi tộc hệ: tướng tặng kèm chỉ cộng nhẹ, thứ tự do tộc hệ quyết định
      score += tg.traits.length ? 0.3 + (cu.carry ? 0.3 : 0) : 1.5 + (cu.carry ? 2 : 0);
      if (!why.some(w => w === u.name)) why.push(u.name);
    }
    if (tg.hero) {
      const cu = (c.units || []).find(x => x.id === tg.hero);
      if (cu) { score += 4 + (cu.carry ? 4 : 0); const n = unitName(tg.hero); if (!why.includes(n)) why.unshift(n); }
    }
    // lõi có tộc hệ: đội chỉ dính một tướng lẻ (không phải chủ lực) thì bỏ qua
    if (score >= 3 || (!tg.traits.length && score > 0)) out.push({ c, score, why: why.slice(0, 3) });
  }
  out.sort((x, y) => (y.score - x.score) || (TIER.indexOf(x.c.tier) - TIER.indexOf(y.c.tier)) || (!!x.c.editor - !!y.c.editor) || ((x.c.avg ?? 9) - (y.c.avg ?? 9)));
  return { list: out.slice(0, limit), targets: tg };
}
