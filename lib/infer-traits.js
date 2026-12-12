// Khi CommunityDragon chưa có mùa mới, Data Dragon chỉ có tên + ảnh, không có "tướng nào thuộc tộc hệ nào"
// và mốc kích hoạt. Hai thứ này suy ra từ chính dữ liệu trận của Riot:
//   - Mốc: với mỗi tộc hệ, số tướng nhỏ nhất từng thấy ở từng bậc (tier_current) và màu (style) hay gặp nhất.
//   - Tướng ↔ tộc hệ: mỗi đội có "số tướng của tộc hệ T" = tổng các tướng thuộc T trên bàn.
//     Giải bình phương tối thiểu trên hàng nghìn đội → hệ số ≈ 1 là thuộc, ≈ 0 là không.
//     Đội có Ấn của tộc hệ đó bị bỏ ra để không lệch.
//   - Trận crawl từ bản mới có cả tộc hệ chưa kích hoạt (p.ti) → dùng phép giao, chính xác tuyệt đối.
import { traitKey, unitKey } from './util.js';

function solve(A, b) {
  // Gauss có chọn trụ, A vuông n×n
  const n = b.length, M = A.map((r, i) => [...r, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    [M[c], M[p]] = [M[p], M[c]];
    const d = M[c][c] || 1e-9;
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const f = M[r][c] / d;
      if (f) for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k];
    }
  }
  return M.map((r, i) => r[n] / (r[i] || 1e-9));
}

export function inferFromMatches(matches, unitIds) {
  const idx = Object.fromEntries(unitIds.map((u, i) => [u, i]));
  const n = unitIds.length;
  const levels = {}, rows = {};
  const inter = {}, full = {};
  for (const m of matches) for (const p of m.p) {
    const present = [...new Set(p.u.map(u => unitKey(u[0])).filter(k => k in idx))];
    if (Array.isArray(p.ti)) {
      const all = new Set([...p.tr.map(t => traitKey(t[0])), ...p.ti.map(t => traitKey(t[0]))]);
      for (const u of present) {
        full[u] = (full[u] || 0) + 1;
        inter[u] = inter[u] ? new Set([...inter[u]].filter(t => all.has(t))) : all;
      }
    }
    const emblems = new Set();
    for (const u of p.u) for (const it of u[2] || []) if (/Emblem/i.test(it)) emblems.add(traitKey(it.replace(/_?Emblem.*$/i, '')));
    for (const [name, num, style, cur, total] of p.tr) {
      const k = traitKey(name);
      const L = (levels[k] ||= { total: 0, tiers: {} });
      L.total = Math.max(L.total, total || 0);
      const t = (L.tiers[cur] ||= { min: 99, styles: {} });
      t.min = Math.min(t.min, num); t.styles[style] = (t.styles[style] || 0) + 1;
      if (!emblems.has(k)) (rows[k] ||= []).push([present.map(u => idx[u]), num]);
    }
  }
  const traitLevels = {};
  for (const [k, L] of Object.entries(levels)) {
    traitLevels[k] = Object.keys(L.tiers).map(Number).sort((a, b) => a - b).map(cur => {
      const t = L.tiers[cur];
      return { min: t.min, max: null, style: +Object.entries(t.styles).sort((a, b) => b[1] - a[1])[0][0] };
    });
  }
  const unitTraits = Object.fromEntries(unitIds.map(u => [u, []]));
  // Tộc hệ riêng ("DA_Rell19_UniqueTrait") gắn thẳng cho tướng trùng tên, không cần đoán
  const uniq = {};
  for (const k of Object.keys(levels)) {
    const m = k.match(/^(.+?)uniquetrait$/);
    if (!m) continue;
    const owner = unitIds.find(u => u.replace(/[^a-z]/g, '').replace(/^da/, '') === m[1]) || unitIds.find(u => u.replace(/[^a-z]/g, '').includes(m[1]));
    if (owner) { unitTraits[owner].push(k); uniq[k] = owner; }
  }
  for (const [k, list] of Object.entries(rows)) {
    if (uniq[k] || list.length < 5) continue;
    const AtA = Array.from({ length: n }, () => new Float64Array(n)), Atb = new Float64Array(n);
    for (const [cols, y] of list) {
      for (const i of cols) { Atb[i] += y; for (const j of cols) AtA[i][j] += 1; }
    }
    for (let i = 0; i < n; i++) AtA[i][i] += 0.5; // chống suy biến cho tướng hiếm gặp
    const x = solve(AtA.map(r => [...r]), [...Atb]);
    // Tinh chỉnh: thêm/bớt từng tướng nếu làm tăng số đội khớp CHÍNH XÁC số tướng của tộc hệ
    let set = new Set(x.map((v, i) => (v > 0.7 ? i : -1)).filter(i => i >= 0));
    const cand = x.map((v, i) => (v > 0.25 ? i : -1)).filter(i => i >= 0);
    const score = S => list.reduce((a, [cols, y]) => a + (cols.reduce((c, i) => c + (S.has(i) ? 1 : 0), 0) === y ? 1 : 0), 0);
    let best = score(set);
    for (let round = 0; round < 4; round++) {
      let improved = false;
      for (const i of cand) {
        const t = new Set(set); t.has(i) ? t.delete(i) : t.add(i);
        const sc = score(t);
        if (sc > best) { best = sc; set = t; improved = true; }
      }
      if (!improved) break;
    }
    for (const i of set) unitTraits[unitIds[i]].push(k);
  }
  // Tướng có ≥8 đội mang danh sách tộc hệ đầy đủ: dùng phép giao (chính xác), bỏ kết quả ước lượng
  for (const u of unitIds) {
    if ((full[u] || 0) >= 8 && inter[u]) unitTraits[u] = [...inter[u]];
  }
  return { traitLevels, unitTraits };
}
