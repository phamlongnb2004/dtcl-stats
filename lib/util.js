// Hàm dùng chung
export const norm = s => String(s || '').toLowerCase();

// "TFT18_Elderwood" / "DA_18_Elderwood" / "Set18_Elderwood" → "elderwood"
export function traitKey(s) {
  return norm(s)
    .replace(/^da_/, '')
    .replace(/^(tft|set)\d+_?/, '')
    .replace(/^\d+_/, '')
    .replace(/\d+$/, '')
    .replace(/[^a-z]/g, '');
}

// "TFT18_Jax" → "tft18_jax"; tên trong đường dẫn icon "assets/characters/tft18_jax/..." → "tft18_jax"
export function unitKey(s) { return norm(s); }

export function prettifyId(id) {
  return String(id || '')
    .replace(/^(TFT\d*_?Item_|TFT\d+_|Set\d+_|TFT_)/i, '')
    .replace(/_/g, ' ')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .trim();
}

// slug tiếng Việt cho URL
export function slugify(s) {
  return String(s || '')
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/đ/g, 'd').replace(/Đ/g, 'D')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}

// "Version 16.24.712.1234 (Dec 03 2026/...) [PUBLIC] <Releases/16.24>" → "16.24"
export function patchOf(v) {
  const m = String(v || '').match(/<Releases\/(\d+\.\d+)>/) || String(v || '').match(/(\d+)\.(\d+)/);
  if (!m) return 'unknown';
  return m[2] ? `${m[1]}.${m[2]}` : m[1];
}

// So sánh bản: "16.24" < "16.24b" < "16.24c" < "17.1"
export function cmpPatch(a, b) {
  const pa = String(a).match(/^(\d+)\.(\d+)([a-z]?)/i) || [], pb = String(b).match(/^(\d+)\.(\d+)([a-z]?)/i) || [];
  return ((+pa[1] || 0) - (+pb[1] || 0)) || ((+pa[2] || 0) - (+pb[2] || 0)) || String(pa[3] || '').toLowerCase().localeCompare(String(pb[3] || '').toLowerCase());
}

export const round = (x, d = 2) => Math.round(x * 10 ** d) / 10 ** d;

// Vị trí TB "làm mượt" (Bayesian) để mẫu nhỏ không lên top một cách ảo
export function smoothAvg(sum, n, prior = 4.5, weight = 30) {
  return (sum + prior * weight) / (n + weight);
}

// Gán tier theo phân vị (thấp = tốt)
export function assignTiers(list, scoreKey = 'score') {
  const sorted = [...list].sort((a, b) => a[scoreKey] - b[scoreKey]);
  const cuts = [['S', 0.1], ['A', 0.3], ['B', 0.6], ['C', 0.85], ['D', 1.01]];
  sorted.forEach((x, i) => {
    const q = (i + 1) / sorted.length;
    x.tier = cuts.find(([, c]) => q <= c)[0];
  });
  return list;
}


// Chọn mùa đang chơi từ số trận theo mùa: ưu tiên mùa MỚI NHẤT đã có đủ trận
// (khi mùa mới ra, trận mùa cũ vẫn còn trong dữ liệu vài ngày — không được kẹt ở mùa cũ)
export function chooseSet(counts, min = 20) {
  const entries = Object.entries(counts).map(([s, n]) => [+s, n]).filter(([s]) => Number.isFinite(s) && s > 0);
  if (!entries.length) return null;
  const total = entries.reduce((a, [, n]) => a + n, 0);
  const need = Math.min(min, Math.max(1, Math.round(total * 0.05)));
  const ok = entries.filter(([, n]) => n >= need).sort((a, b) => b[0] - a[0]);
  return (ok[0] || entries.sort((a, b) => b[1] - a[1])[0])[0];
}

// Mã trận "VN2_123..." → "vn2"
export const platformOf = id => (String(id || '').match(/^([A-Za-z0-9]+)_/) || [])[1]?.toLowerCase() || '';
