// Đội hình do ban biên tập soạn tay trong admin + lối chơi sửa tay cho đội hình từ số liệu.
// Dùng chung cho web (app.js) và trang admin (admin.js). Không có số liệu trận nào được bịa ra:
// đội hình tự soạn không có vị trí TB, top 4, số trận…

// Lối chơi admin chọn được. type = lớp màu/bộ lọc có sẵn trên web (reroll, fast8, fast9, standard)
export const STYLE_PICKS = [
  ['reroll', 'Reroll'],
  ['lv7', 'Lên cấp 7'],
  ['fast8', 'Lên cấp 8'],
  ['fast9', 'Lên cấp 9'],
  ['fast10', 'Lên cấp 10'],
  ['standard', 'Lên cấp đều'],
];
const PICK = Object.fromEntries(STYLE_PICKS);
export const ROLL_LEVELS = [4, 5, 6, 7, 8];
export const TIERS = ['S', 'A', 'B', 'C', 'D'];

// { pick, level } → phần lối chơi hiển thị trên web
export function styleOf(o, auto = null) {
  const pick = PICK[o?.pick] ? o.pick : 'fast8';
  const lv = Math.round(+o?.level);
  const rollLv = ROLL_LEVELS.includes(lv) ? lv : 7;
  const map = {
    reroll: { type: 'reroll', mode: rollLv, roll: rollLv, label: `Reroll cấp ${rollLv}`, path: [rollLv] },
    lv7: { type: 'standard', mode: 7, label: 'Lên cấp 7', path: [6, 7] },
    fast8: { type: 'fast8', mode: 8, label: 'Lên cấp 8', path: [8] },
    fast9: { type: 'fast9', mode: 9, label: 'Lên cấp 9', path: [8, 9] },
    fast10: { type: 'fast9', mode: 10, label: 'Lên cấp 10', path: [8, 9, 10] },
    standard: { type: 'standard', mode: 8, label: 'Lên cấp đều', path: [7, 8] },
  }[pick];
  // giữ lại phần tự tính (biểu đồ cấp cuối trận) để vẫn xem được số liệu thật
  return { ...(auto || {}), ...map, roll: map.roll || null, pick, override: true, auto: auto ? { type: auto.type, label: auto.label, mode: auto.mode } : null };
}
const styleTags = (tags, type) => [...(tags || []).filter(t => !['reroll', 'fast8', 'fast9'].includes(t)), ...(type === 'reroll' ? ['reroll'] : type === 'fast8' ? ['fast8'] : type === 'fast9' ? ['fast8', 'fast9'] : [])];
const diffOf = type => (type === 'reroll' ? 'Dễ' : type === 'fast9' ? 'Khó' : 'Trung Bình');

// Lối chơi sửa tay (admin › Hướng dẫn đội hình › Lối chơi): thắng phần tự tính
export function applyStyle(c, ov) {
  if (!ov?.pick) return c;
  c.style = styleOf(ov, c.style?.override ? null : c.style);
  c.level = c.style.mode;
  c.tags = styleTags(c.tags, c.style.type);
  c.difficulty = diffOf(c.style.type);
  for (const u of c.units || []) { const s = ov.stars?.[u.id]; if (s >= 1 && s <= 3) u.star = s; }
  return c;
}

// Tộc hệ đang kích hoạt từ danh sách tướng (mỗi tướng tính một lần như trong game) + Ấn trên tướng
export function activeTraits(list, unitById, traitById, itemById = {}) {
  const count = {};
  const seen = new Set();
  const emblemTrait = it => {
    const x = itemById[it]; if (!x || !/Emblem/i.test(x.id)) return null;
    const nm = String(x.name || '').replace(/^Ấn\s+/i, '').trim().toLowerCase();
    return Object.values(traitById).find(t => String(t.name || '').toLowerCase() === nm)?.id || null;
  };
  for (const x of list) {
    const u = unitById[x.id]; if (!u) continue;
    const own = new Set((u.traits || []).map(t => t.id || t));
    if (!seen.has(u.id)) for (const t of own) count[t] = (count[t] || 0) + 1;
    seen.add(u.id);
    for (const it of x.items || []) { const t = emblemTrait(it); if (t && !own.has(t)) { count[t] = (count[t] || 0) + 1; own.add(t); } }
  }
  return Object.entries(count).map(([id, num]) => {
    const t = traitById[id] || { id, name: id };
    const bp = (t.breakpoints || []).filter(b => num >= b.min).sort((a, b) => b.min - a.min)[0];
    return { id, name: t.name, icon: t.icon, num, style: bp ? bp.style : 0 };
  }).filter(t => t.style >= 1).sort((a, b) => (b.style - a.style) || (b.num - a.num) || String(a.name).localeCompare(String(b.name), 'vi'));
}

// Định nghĩa lưu trong KV "custom" → đội hình dạng giống comps.json (không có số liệu)
export function buildCustom(def, { unitById, traitById, itemById = {} }) {
  const itemRef = id => { const it = itemById[id]; return it ? { id: it.id, name: it.name, icon: it.icon } : null; };
  const units = (def.units || []).map(x => {
    const u = unitById[x.id]; if (!u) return null;
    return { id: u.id, name: u.name, icon: u.icon, tile: u.tile, cost: u.cost, tp: u.tp || null, star: x.star >= 1 && x.star <= 3 ? x.star : 2, rate: null, items: (x.items || []).map(itemRef).filter(Boolean), carry: !!x.carry };
  }).filter(Boolean);
  if (!units.some(u => u.carry) && units.length) [...units].sort((a, b) => (b.items.length - a.items.length) || (b.cost - a.cost))[0].carry = true;
  units.sort((a, b) => (a.cost - b.cost) || String(a.name).localeCompare(String(b.name), 'vi'));
  const traits = activeTraits(def.units || [], unitById, traitById, itemById);
  const carry = units.find(u => u.carry);
  const mainT = (def.main && traitById[def.main]) || traits.find(t => (traitById[t.id]?.breakpoints || []).length > 1) || traits[0] || null;
  const style = styleOf(def.style);
  return {
    id: def.id, name: def.name, key: `ed|${def.id}`, editor: true, tier: TIERS.includes(def.tier) ? def.tier : 'B',
    carry: carry?.id || null, main: mainT ? { id: mainT.id, name: mainT.name, icon: mainT.icon } : null,
    games: 0, pick: null, avg: null, top4: null, win: null, placements: [], augments: [], stages: [], swaps: [], emblems: [], contest: null, related: [],
    level: style.mode, style, tags: styleTags([], style.type), difficulty: diffOf(style.type), units, traits,
    by: def.by || null, updatedAt: def.updatedAt || null,
  };
}
