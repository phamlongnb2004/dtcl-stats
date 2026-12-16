// Ghi lại lúc Riot báo bảo trì máy chủ VN2 (bắt đầu / xong) để biết chính xác giờ lên bản mới.
// Trang trạng thái công khai của Riot (không cần key) chỉ giữ thông báo đang mở, xong là xoá, nên Worker hỏi 15 phút/lần
// và lưu các mốc vào KV riot:status-log. Bước build đọc nhật ký này (lib/release-detect.js).
export const STATUS_URL = 'https://lol.secure.dyn.riotcdn.net/channels/public/x/status/vn2.json';
export const STATUS_KEY = 'riot:status-log';
const KEEP = 40;

const titleOf = e => {
  const t = e?.titles || [];
  return (t.find(x => x.locale === 'vi_VN') || t.find(x => x.locale === 'en_US') || t[0] || {}).content || '';
};

// log: [{ id, kind, title, seen: { scheduled, in_progress, complete }, gone }]; feed: JSON trang trạng thái
// Trả { log, changed }. Chỉ ghi mốc lần đầu thấy mỗi trạng thái và lúc thông báo biến mất.
export function mergeStatus(log, feed, now = Date.now()) {
  const list = Array.isArray(log) ? log.map(r => ({ ...r, seen: { ...(r.seen || {}) } })) : [];
  let changed = false;
  const live = new Set();
  const items = [
    ...(feed?.maintenances || []).map(e => ['maintenance', e]),
    ...(feed?.incidents || []).map(e => ['incident', e]),
  ];
  for (const [kind, e] of items) {
    if (e?.id == null) continue;
    const id = `${kind}:${e.id}`;
    live.add(id);
    let r = list.find(x => x.id === id);
    if (!r) {
      r = { id, kind, title: titleOf(e), created: Date.parse(e.created_at) || now, seen: {} };
      list.push(r); changed = true;
    }
    const st = String(e.maintenance_status || (kind === 'incident' ? 'open' : 'scheduled'));
    if (!r.seen[st]) { r.seen[st] = now; changed = true; }
    if (r.gone) { delete r.gone; changed = true; }
  }
  for (const r of list) if (!live.has(r.id) && !r.gone) { r.gone = now; changed = true; }
  return { log: list.slice(-KEEP), changed };
}

// Worker (cron 15 phút): đọc trang trạng thái, ghi KV khi có thay đổi
export async function pollStatus(kv, { now = Date.now(), fetchFn = fetch } = {}) {
  if (!kv) return { ok: false, msg: 'không có KV' };
  const r = await fetchFn(STATUS_URL, { headers: { accept: 'application/json' }, cf: { cacheTtl: 0 } });
  if (!r.ok) return { ok: false, msg: 'trạng thái Riot trả ' + r.status };
  const feed = await r.json();
  let log = [];
  try { log = JSON.parse(await kv.get(STATUS_KEY) || '[]'); } catch { log = []; }
  const res = mergeStatus(log, feed, now);
  if (res.changed) await kv.put(STATUS_KEY, JSON.stringify(res.log));
  return { ok: true, changed: res.changed, n: res.log.length };
}
