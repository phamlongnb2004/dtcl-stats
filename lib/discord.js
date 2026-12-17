// Bot Discord + webhook cho MetaCoVN. Xem hướng dẫn cài ở DISCORD-BOT.md.
//
// Bot: chỉ dùng lệnh gạch chéo qua HTTP (Discord gửi lệnh tới https://metacovn.com/api/discord), không kết nối gateway,
// không đọc tin nhắn thường. Mọi lệnh đều kiểm tra chữ ký Ed25519 của Discord; lệnh giả hoặc gửi lại lệnh cũ bị từ chối (401).
// Mỗi người và mỗi server bị giới hạn số lệnh mỗi phút (bộ đếm rate() có sẵn trong Durable Object SiteData).
// Câu trả lời không bao giờ ping ai (allowed_mentions rỗng). Bot chỉ chạy trong server, không chạy trong tin nhắn riêng.
//
// Webhook: lịch 15 phút có sẵn (worker/index.js) gọi discordCron(): đăng bài viết mới và báo khi có số liệu bản mới.
// Lần chạy đầu chỉ ghi nhớ những gì đang có, không đăng gì. Mỗi bài chỉ đăng một lần (nhớ trong KV discord:seen),
// mỗi lần chạy đăng tối đa 3 tin, bài cũ hơn 7 ngày không đăng.
//
// Khoá: dán ở admin › Discord (chỉ chủ web; lưu KV discord:cfg, không bao giờ trả về trình duyệt),
// hoặc đặt Secret trên Cloudflare (› metacovn › Settings › Variables and Secrets). Secret thắng khi có cả hai.
//   publicKey  / DISCORD_PUBLIC_KEY      khoá công khai của app (bật bot)
//   appId      / DISCORD_APPLICATION_ID  mã app (để tự đăng ký lệnh)
//   token      / DISCORD_BOT_TOKEN       token bot (chỉ dùng để đăng ký lệnh)
//   webhook    / DISCORD_WEBHOOK_URL     link webhook của kênh muốn đăng tin (bật webhook)
// Thiếu khoá nào thì phần đó tự tắt, web vẫn chạy bình thường.
//
// Riot đã bỏ lõi khỏi dữ liệu trận và dự án cam kết không thống kê lõi, nên /loi chỉ tra mô tả, không có số liệu.

export const SITE = 'https://metacovn.com';
export const GOLD = 0xF0B23E;
export const LOGO = `${SITE}/assets/brand/icon-512.png`;
const ICON = `${SITE}/assets/brand/icon-192.png`;
const API = 'https://discord.com/api/v10';
const EPHEMERAL = 64;
const NO_PING = { parse: [] };
const USER_LIMIT = [5, 60];    // mỗi người tối đa 5 lệnh / 60 giây
const GUILD_LIMIT = [40, 60];  // mỗi server tối đa 40 lệnh / 60 giây
const MAX_BODY = 64 * 1024;
const MAX_SKEW = 300;          // lệnh cũ hơn 5 phút coi như gửi lại → từ chối
const POST_MAX_AGE_DAYS = 7;
const PER_RUN = 3;
const SEEN_KEY = 'discord:seen';
const CFG_KEY = 'discord:cfg';

// ---------- Khoá: Secret Cloudflare thắng, không có thì lấy bản dán ở admin (KV). Giữ 60 giây trong bộ nhớ.
let cfgCache = new WeakMap(); // theo từng env
export async function discordConfig(env, { fresh = false } = {}) {
  const hit = cfgCache.get(env);
  if (!fresh && hit && hit.until > Date.now()) return hit.v;
  let kv = {};
  try { if (env.ADMIN_KV) kv = JSON.parse(await env.ADMIN_KV.get(CFG_KEY) || '{}') || {}; } catch { kv = {}; }
  const pick = (sec, k) => String(env[sec] || kv[k] || '').trim();
  const v = { publicKey: pick('DISCORD_PUBLIC_KEY', 'publicKey'), appId: pick('DISCORD_APPLICATION_ID', 'appId'), token: pick('DISCORD_BOT_TOKEN', 'token'), webhook: pick('DISCORD_WEBHOOK_URL', 'webhook') };
  cfgCache.set(env, { v, until: Date.now() + (v.publicKey ? 60_000 : 10_000) });
  return v;
}
export const clearConfigCache = () => { cfgCache = new WeakMap(); };

// ---------- Định nghĩa lệnh (đổi ở đây là lịch 15 phút tự đăng ký lại với Discord)
const str = (name, description, required, extra = {}) => ({ type: 3, name, description, required, max_length: 40, ...extra });
const only = { contexts: [0], integration_types: [0] }; // chỉ trong server, chỉ khi bot được mời vào server
export const COMMANDS = [
  { name: 'doihinh', description: 'Đội hình mạnh nhất bản hiện tại trên MetaCoVN', ...only,
    options: [str('ten', 'Tên đội hình hoặc tướng chủ lực (bỏ trống để xem top)', false), { type: 4, name: 'so', description: 'Số đội hình muốn xem (3–10)', required: false, min_value: 3, max_value: 10 }] },
  { name: 'tuong', description: 'Số liệu một tướng: hạng trung bình, top 4, trang bị hay dùng', ...only, options: [str('ten', 'Tên tướng, ví dụ: Ahri', true)] },
  { name: 'trangbi', description: 'Số liệu một trang bị và tướng hợp nhất', ...only, options: [str('ten', 'Tên trang bị, ví dụ: Cung Xanh', true)] },
  { name: 'loi', description: 'Tra mô tả một lõi nâng cấp (không có số liệu)', ...only, options: [str('ten', 'Tên lõi', true)] },
  { name: 'banva', description: 'Bản cập nhật đang có số liệu và bài cập nhật mới nhất', ...only },
];
export const COMMANDS_VERSION = (() => {
  let h = 5381;
  for (const c of JSON.stringify(COMMANDS)) h = ((h * 33) ^ c.charCodeAt(0)) >>> 0;
  return h.toString(36);
})();

// ---------- Kiểm tra chữ ký Discord (Ed25519)
const hexBytes = h => {
  if (typeof h !== 'string' || !/^(?:[0-9a-f]{2})+$/i.test(h)) return null;
  const out = new Uint8Array(h.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(h.substr(i * 2, 2), 16);
  return out;
};
const keyCache = new Map();
async function importKey(hex) {
  if (keyCache.has(hex)) return keyCache.get(hex);
  const raw = hexBytes(hex);
  if (!raw || raw.length !== 32) throw new Error('DISCORD_PUBLIC_KEY sai định dạng');
  let key;
  try { key = await crypto.subtle.importKey('raw', raw, { name: 'Ed25519' }, false, ['verify']); }
  catch { key = await crypto.subtle.importKey('raw', raw, { name: 'NODE-ED25519', namedCurve: 'NODE-ED25519' }, false, ['verify']); }
  const out = { key, alg: key.algorithm?.name === 'NODE-ED25519' ? { name: 'NODE-ED25519', namedCurve: 'NODE-ED25519' } : { name: 'Ed25519' } };
  keyCache.set(hex, out);
  return out;
}
export async function verifyDiscord(publicKey, signature, timestamp, body, nowSec = Math.floor(Date.now() / 1000)) {
  const sig = hexBytes(signature);
  if (!sig || sig.length !== 64 || !/^\d{9,11}$/.test(String(timestamp || ''))) return false;
  if (Math.abs(nowSec - Number(timestamp)) > MAX_SKEW) return false;
  try {
    const { key, alg } = await importKey(publicKey);
    return await crypto.subtle.verify(alg, key, sig, new TextEncoder().encode(timestamp + body));
  } catch { return false; }
}

// ---------- Đọc số liệu của web (file tĩnh public/data/*.json), giữ 5 phút trong bộ nhớ
const cache = new Map();
const TTL = 5 * 60_000;
async function asset(env, name) {
  const hit = cache.get(name);
  if (hit && hit.until > Date.now()) return hit.v;
  let v = null;
  try {
    const r = await env.ASSETS.fetch(new Request(`${SITE}/data/${name}`));
    v = r.ok ? await r.json() : null;
  } catch { v = null; }
  cache.set(name, { v, until: Date.now() + (v ? TTL : 30_000) });
  return v;
}
async function kvJson(env, key, fallback, memo = true) {
  const ck = 'kv:' + key, hit = memo && cache.get(ck);
  if (hit && hit.until > Date.now()) return hit.v;
  let v = fallback;
  try { if (env.ADMIN_KV) v = JSON.parse(await env.ADMIN_KV.get(key) || 'null') ?? fallback; } catch { v = fallback; }
  if (memo) cache.set(ck, { v, until: Date.now() + TTL });
  return v;
}
export function clearCache() { cache.clear(); }

// ---------- Tìm theo tên: không dấu, không phân biệt hoa thường, chịu gõ sai 1–2 chữ
export const fold = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'd').toLowerCase().replace(/[^a-z0-9]/g, '');
function lev(a, b) {
  if (Math.abs(a.length - b.length) > 2) return 9;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[b.length];
}
// keys(x) → các tên để so; trả { hit, near: [gợi ý] }
export function findBest(list, query, keys) {
  const q = fold(query);
  if (!q) return { hit: null, near: [] };
  const scored = [];
  for (const x of list || []) {
    let best = 99;
    for (const k of keys(x).map(fold).filter(Boolean)) {
      const s = k === q ? 0 : k.startsWith(q) ? 1 : k.includes(q) ? 2 : q.length >= 4 && lev(k, q) <= (q.length >= 7 ? 2 : 1) ? 3 : 99;
      if (s < best) best = s;
    }
    if (best < 99) scored.push([best, x]);
  }
  scored.sort((a, b) => a[0] - b[0]);
  const top = scored[0];
  // nhận ngay khi: khớp đúng tên, chỉ có một kết quả, hoặc chỉ một tên bắt đầu bằng chữ đã gõ
  if (top && (top[0] === 0 || scored.length === 1 || (top[0] === 1 && scored[1][0] > 1))) return { hit: top[1], near: [] };
  return { hit: null, near: scored.slice(0, 5).map(s => s[1]) };
}

// ---------- Định dạng
const num = v => (v == null || !Number.isFinite(+v) ? '–' : String(+v).replace('.', ','));
const pct = v => (v == null || !Number.isFinite(+v) ? '–' : `${num(v)}%`);
const clip = (s, n) => { s = String(s ?? '').replace(/[ \t\r]+/g, ' ').replace(/ *\n */g, '\n').trim(); return s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s; };
const md = s => String(s ?? '').replace(/([\\*_~`|>[\]()])/g, '\\$1'); // chữ lấy từ dữ liệu: không cho thành định dạng / link
const abs = u => (typeof u === 'string' && /^https:\/\//.test(u) ? u : typeof u === 'string' && /^\/(?!\/)/.test(u) ? SITE + u : null);
const vnTime = ts => { const d = new Date(+ts + 7 * 3600_000); const p = n => String(n).padStart(2, '0'); return `${p(d.getUTCHours())}:${p(d.getUTCMinutes())} ${p(d.getUTCDate())}/${p(d.getUTCMonth() + 1)}`; };
const footerOf = meta => ({ icon_url: ICON, text: clip(`MetaCoVN · Bản ${meta?.patchLabel || '?'} · ${meta?.matches ? `${meta.matches.toLocaleString('vi-VN')} trận ` : ''}${(meta?.platform || 'vn2').toUpperCase()}`, 200) });
const button = (url, label = 'Xem trên MetaCoVN') => [{ type: 1, components: [{ type: 2, style: 5, label, url }] }];

const reply = (data, ephemeral = false) => ({ type: 4, data: { allowed_mentions: NO_PING, ...data, ...(ephemeral ? { flags: EPHEMERAL } : {}) } });
const say = (text, ephemeral = true) => reply({ content: clip(text, 1900) }, ephemeral);
const notFound = (what, { q, list }, nameOf) => say(list.length
  ? `Không thấy ${what} "${md(clip(q, 40))}". Có phải bạn muốn tìm: ${list.map(x => md(nameOf(x))).join(', ')}?`
  : `Không thấy ${what} "${md(clip(q, 40))}". Thử gõ tên khác, ví dụ không cần dấu.`);

// ---------- Các lệnh
async function compsOf(env) {
  const [comps, site] = await Promise.all([asset(env, 'comps.json'), kvJson(env, 'site', {})]);
  const hidden = new Set(site?.hidden || []);
  return (comps || []).filter(c => !hidden.has(c.id));
}
// Ảnh vẽ sẵn lúc build (scripts/discord-images.js) ở /dc/…, danh sách trong data/dc-anh.json.
// File tĩnh: Discord tải ảnh thẳng từ web, Worker không phải vẽ gì. Chưa có ảnh thì trả lời bằng chữ như cũ.
async function dcImg(env, kind, key) {
  const idx = await asset(env, 'dc-anh.json');
  if (!idx?.v || !/^[0-9a-z]{1,16}$/.test(String(idx.v))) return undefined;
  if (kind === 'tier') {
    if (!idx.tier) return undefined;
    // tier list vẽ lúc build; admin ẩn/hiện đội sau đó thì ảnh không còn đúng → bỏ ảnh
    const site = await kvJson(env, 'site', {});
    if ([...(site?.hidden || [])].map(String).sort().join('|') !== (idx.hid || []).join('|')) return undefined;
    return { url: `${SITE}/dc/tier.webp?v=${idx.v}` };
  }
  if (!/^[a-z0-9-]{1,80}$/.test(String(key || '')) || !(idx[kind] || []).includes(key)) return undefined;
  return { url: `${SITE}/dc/${kind}/${key}.webp?v=${idx.v}` };
}
async function cmdDoihinh(env, opt) {
  const [comps, meta] = await Promise.all([compsOf(env), asset(env, 'meta.json')]);
  if (!comps.length) return say('Chưa có số liệu đội hình. Thử lại sau nhé.');
  if (opt.ten) {
    const r = findBest(comps, opt.ten, c => [c.name, c.id, c.units?.find(u => u.id === c.carry)?.name]);
    if (!r.hit) return notFound('đội hình', { q: opt.ten, list: r.near }, c => c.name);
    const c = r.hit, url = `${SITE}/comps/${c.id}/`;
    // tướng cầm đồ mỗi tướng một dòng (chủ lực in đậm, đứng đầu), các tướng còn lại gom một dòng
    const us = (c.units || []).slice(0, 12), withItems = us.filter(u => u.items?.length).sort((a, b) => (b.carry ? 1 : 0) - (a.carry ? 1 : 0));
    const lines = withItems.map(u => `${u.carry ? `**${md(u.name)}**` : md(u.name)}${u.star === 3 ? ' 3★' : ''} · ${md(u.items.slice(0, 3).map(i => i.name).join(', '))}`);
    const rest = us.filter(u => !u.items?.length).map(u => `${md(u.name)}${u.star === 3 ? ' 3★' : ''}`);
    if (rest.length) lines.push(`${withItems.length ? 'Cùng: ' : ''}${rest.join(', ')}`);
    const image = await dcImg(env, 'c', c.id);
    return reply({
      embeds: [{
        title: clip(`${c.tier ? `[${c.tier}] ` : ''}${c.name}`, 250), url, color: GOLD, image,
        description: clip([c.style?.label, c.difficulty ? `Độ khó: ${c.difficulty}` : ''].filter(Boolean).join(' · '), 300) || undefined,
        fields: [
          { name: 'Hạng TB', value: num(c.avg), inline: true }, { name: 'Top 4', value: pct(c.top4), inline: true }, { name: 'Thắng', value: pct(c.win), inline: true },
          { name: 'Đội hình', value: clip(lines.join('\n') || '–', 1024) },
        ],
        thumbnail: !image && abs(c.units?.find(u => u.id === c.carry)?.icon) ? { url: abs(c.units.find(u => u.id === c.carry).icon) } : undefined,
        footer: footerOf(meta),
      }],
      components: button(url),
    });
  }
  const n = Math.min(10, Math.max(3, +opt.so || 5));
  const lines = comps.slice(0, n).map((c, i) => `${i + 1}. ${c.tier ? `**${c.tier}** ` : ''}[${md(c.name)}](${SITE}/comps/${c.id}/) · TB ${num(c.avg)} · Top 4 ${pct(c.top4)}`);
  return reply({
    embeds: [{ title: `Top ${n} đội hình bản ${meta?.patchLabel || ''}`.trim(), url: `${SITE}/comps/`, color: GOLD, description: clip(lines.join('\n'), 4000), image: await dcImg(env, 'tier'), footer: footerOf(meta) }],
    components: button(`${SITE}/comps/`, 'Tất cả đội hình'),
  });
}
async function cmdTuong(env, opt) {
  const [units, meta] = await Promise.all([asset(env, 'units.json'), asset(env, 'meta.json')]);
  const r = findBest(units, opt.ten, u => [u.name, u.slug]);
  if (!r.hit) return notFound('tướng', { q: opt.ten, list: r.near }, u => u.name);
  const u = r.hit, url = `${SITE}/units/${u.slug}/`;
  // giống ảnh: món có biểu tượng (bỏ ấn chưa có tên Việt), nhiều trận nhất trước — tránh món chỉ vài trận đứng đầu
  const items = (u.items || []).filter(i => i?.name && i.icon !== null).sort((a, b) => (b.games || 0) - (a.games || 0)).slice(0, 3).map(i => i.name).join(', ');
  const image = await dcImg(env, 'u', u.slug);
  return reply({
    embeds: [{
      title: clip(`${u.name} · ${u.cost} vàng${u.tier ? ` · bậc ${u.tier}` : ''}`, 250), url, color: GOLD, image,
      description: clip((u.traits || []).map(t => t.name).join(' · '), 300) || undefined,
      thumbnail: !image && abs(u.icon) ? { url: abs(u.icon) } : undefined,
      fields: [
        { name: 'Hạng TB', value: num(u.avg), inline: true }, { name: 'Top 4', value: pct(u.top4), inline: true }, { name: 'Thắng', value: pct(u.win), inline: true },
        { name: 'Tỉ lệ chọn', value: pct(u.pick), inline: true }, { name: 'Số trận', value: u.games ? u.games.toLocaleString('vi-VN') : '–', inline: true },
        ...(items ? [{ name: 'Trang bị hay dùng', value: clip(md(items), 1024) }] : []),
      ],
      footer: footerOf(meta),
    }],
    components: button(url),
  });
}
async function cmdTrangbi(env, opt) {
  const [items, meta] = await Promise.all([asset(env, 'items.json'), asset(env, 'meta.json')]);
  const r = findBest(items, opt.ten, i => [i.name, i.slug]);
  if (!r.hit) return notFound('trang bị', { q: opt.ten, list: r.near }, i => i.name);
  const it = r.hit, url = `${SITE}/items/${it.slug}/`;
  // tướng cầm món này: chỉ tính tướng có ít nhất 20 trận rồi xếp theo hạng TB (giống ảnh), ít trận quá thì dùng tất cả
  const hs = (it.holders || []).filter(h => h?.name);
  const sure = hs.filter(h => (h.games || 0) >= 20);
  const holders = (sure.length ? sure : hs).sort((a, b) => (a.avg ?? 9) - (b.avg ?? 9)).slice(0, 4).map(h => `${md(h.name)} (TB ${num(h.avg)})`).join(', ');
  const image = await dcImg(env, 'i', it.slug);
  return reply({
    embeds: [{
      title: clip(`${it.name}${it.tier ? ` · bậc ${it.tier}` : ''}`, 250), url, color: GOLD, image,
      description: it.desc ? clip(it.desc, 300) : undefined,
      thumbnail: !image && abs(it.icon) ? { url: abs(it.icon) } : undefined,
      fields: [
        { name: 'Hạng TB', value: num(it.avg), inline: true }, { name: 'Top 4', value: pct(it.top4), inline: true }, { name: 'Tỉ lệ chọn', value: pct(it.pick), inline: true },
        ...(holders ? [{ name: 'Tướng hợp nhất', value: clip(holders, 1024) }] : []),
      ],
      footer: footerOf(meta),
    }],
    components: button(url),
  });
}
async function cmdLoi(env, opt) {
  const [augs, meta] = await Promise.all([asset(env, 'augments.json'), asset(env, 'meta.json')]);
  const r = findBest(augs, opt.ten, a => [a.name, a.slug]);
  if (!r.hit) return notFound('lõi', { q: opt.ten, list: r.near }, a => a.name);
  const a = r.hit, url = `${SITE}/augments/${a.slug}/`;
  // Chỉ mô tả: không đưa hạng, tỉ lệ hay bất kỳ số liệu trận nào của lõi
  return reply({
    embeds: [{
      title: clip(a.name, 250), url, color: GOLD,
      description: clip(a.desc || 'Chưa có mô tả.', 1500),
      thumbnail: abs(a.icon) ? { url: abs(a.icon) } : undefined,
      footer: { icon_url: ICON, text: `MetaCoVN · Bản ${meta?.patchLabel || '?'} · Tra cứu, không có số liệu lõi` },
    }],
    components: button(url),
  });
}
async function cmdBanva(env) {
  const [meta, built, kvPosts] = await Promise.all([asset(env, 'meta.json'), asset(env, 'posts.json'), kvJson(env, 'posts', [])]);
  if (!meta) return say('Chưa đọc được số liệu. Thử lại sau nhé.');
  const patchPost = mergePosts(built, kvPosts).filter(p => /cập nhật/i.test(p.category || '')).sort(byDateDesc)[0];
  const lines = [
    `Số liệu đang hiện: **bản ${md(meta.patchLabel || meta.patch)}**, ${(meta.matches || 0).toLocaleString('vi-VN')} trận ${(meta.platform || 'vn2').toUpperCase()}.`,
    meta.pendingPatch ? `Bản ${md(meta.patchLabels?.[meta.pendingPatch] || meta.pendingPatch)} đã ra nhưng chưa đủ trận, web sẽ tự chuyển khi đủ.` : '',
    meta.updatedAt ? `Cập nhật lúc ${vnTime(meta.updatedAt)} (giờ Việt Nam).` : '',
    patchPost ? `Bài mới nhất: [${md(patchPost.title)}](${SITE}/${patchPost.slug}/)` : '',
  ].filter(Boolean);
  return reply({
    embeds: [{ title: `Bản cập nhật DTCL ${meta.patchLabel || ''}`.trim(), url: patchPost ? `${SITE}/${patchPost.slug}/` : `${SITE}/category/cap-nhat/`, color: GOLD, description: clip(lines.join('\n'), 2000), image: await dcImg(env, 'tier'), footer: footerOf(meta) }],
    components: button(patchPost ? `${SITE}/${patchPost.slug}/` : `${SITE}/category/cap-nhat/`, patchPost ? 'Đọc bài cập nhật' : 'Xem trên MetaCoVN'),
  });
}
const HANDLERS = { doihinh: cmdDoihinh, tuong: cmdTuong, trangbi: cmdTrangbi, loi: cmdLoi, banva: cmdBanva };

// ---------- Giới hạn tần suất. rate(key, max, giây) → true nếu còn được phép. Không có Durable Object thì đếm trong bộ nhớ.
const mem = new Map();
function memRate(key, max, sec) {
  const now = Date.now(), r = mem.get(key);
  if (r && r.until > now) { if (r.n >= max) return false; r.n++; return true; }
  if (mem.size > 5000) mem.clear();
  mem.set(key, { n: 1, until: now + sec * 1000 });
  return true;
}

const json = (obj, status = 200) => new Response(JSON.stringify(obj), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });

// POST /api/discord. deps.rate(key, max, sec) → Promise<boolean>
export async function handleDiscord(request, env, deps = {}) {
  const cfg = await discordConfig(env);
  if (!cfg.publicKey) return json({ error: 'Không tìm thấy' }, 404); // chưa bật bot
  if (request.method !== 'POST') return json({ error: 'Chỉ nhận POST' }, 405);
  const len = +request.headers.get('Content-Length') || 0;
  if (len > MAX_BODY) return json({ error: 'Quá lớn' }, 413);
  const body = await request.text();
  if (body.length > MAX_BODY) return json({ error: 'Quá lớn' }, 413);
  const ok = await verifyDiscord(cfg.publicKey, request.headers.get('X-Signature-Ed25519'), request.headers.get('X-Signature-Timestamp'), body);
  if (!ok) return json({ error: 'Chữ ký không hợp lệ' }, 401);
  let it;
  try { it = JSON.parse(body); } catch { return json({ error: 'Sai dữ liệu' }, 400); }
  if (cfg.appId && it.application_id && String(it.application_id) !== cfg.appId) return json({ error: 'Sai app' }, 401);
  if (it.type === 1) return json({ type: 1 }); // Discord kiểm tra địa chỉ
  if (it.type !== 2) return json(say('Bot chỉ nhận lệnh gạch chéo.'));
  const name = it.data?.name;
  const handler = HANDLERS[name];
  if (!handler) return json(say('Lệnh này không còn nữa. Gõ / để xem các lệnh của MetaCoVN.'));
  if (!it.guild_id) return json(say('Bot chỉ dùng được trong server.'));
  const uid = it.member?.user?.id || it.user?.id || 'x';
  const rate = deps.rate || (async (k, m, s) => memRate(k, m, s));
  const allowed = async (k, [max, sec]) => { try { return await rate(k, max, sec); } catch { return memRate(k, max, sec); } };
  if (!(await allowed(`dc:u:${uid}`, USER_LIMIT))) return json(say('Bạn gọi lệnh hơi nhanh. Đợi khoảng 1 phút rồi thử lại nhé.'));
  if (!(await allowed(`dc:g:${it.guild_id}`, GUILD_LIMIT))) return json(say('Server đang gọi bot quá nhiều. Đợi khoảng 1 phút rồi thử lại nhé.'));
  const opt = {};
  for (const o of it.data?.options || []) if (o && typeof o.name === 'string') opt[o.name] = typeof o.value === 'string' ? o.value.slice(0, 60) : o.value;
  try { return json(await handler(env, opt)); }
  catch { return json(say('Bot đang gặp lỗi khi đọc số liệu. Thử lại sau ít phút nhé.')); }
}

// ---------- Bài viết: bài build sẵn (posts.json) + bài soạn trong admin (KV "posts", chỉ bài đã đăng), bài admin thắng khi trùng đường dẫn
export function mergePosts(built, kvPosts) {
  const map = new Map();
  for (const p of built?.posts || []) if (p?.slug && (p.type || 'post') === 'post') map.set(p.slug, p);
  for (const p of kvPosts || []) {
    if (!p?.slug) continue;
    if (p.published && p.type !== 'page') map.set(p.slug, p); else map.delete(p.slug);
  }
  return [...map.values()];
}
const byDateDesc = (a, b) => String(b.date || '').localeCompare(String(a.date || ''));

export function postEmbed(p) {
  return {
    title: clip(p.title, 250), url: `${SITE}/${p.slug}/`, color: GOLD,
    description: clip(p.excerpt || '', 400) || undefined,
    image: abs(p.cover) ? { url: abs(p.cover) } : undefined,
    author: { name: clip(`MetaCoVN · ${p.category || 'Tin Tức'}`, 200), url: SITE, icon_url: ICON },
    timestamp: /^\d{4}-\d{2}-\d{2}$/.test(p.date || '') ? new Date(`${p.date}T00:00:00+07:00`).toISOString() : undefined,
  };
}
export function patchEmbed(meta, comps) {
  const top = (comps || []).slice(0, 3).map((c, i) => `${i + 1}. [${md(c.name)}](${SITE}/comps/${c.id}/) · TB ${num(c.avg)} · Top 4 ${pct(c.top4)}`);
  return {
    title: `Đã có số liệu bản ${meta.patchLabel || meta.patch}`, url: `${SITE}/comps/`, color: GOLD,
    description: clip([`MetaCoVN đã chuyển sang số liệu bản **${md(meta.patchLabel || meta.patch)}** (${(meta.matches || 0).toLocaleString('vi-VN')} trận ${(meta.platform || 'vn2').toUpperCase()}).`, top.length ? `\n**Đội hình mạnh nhất lúc này**\n${top.join('\n')}` : ''].join('\n'), 2000),
    footer: { icon_url: ICON, text: 'MetaCoVN · số liệu cập nhật mỗi 6 giờ' },
  };
}

// Chọn tin cần đăng. Trả { send: [{kind, key, embed}], seen, changed }
export function planWebhook({ seen, posts, meta, comps, now = Date.now() }) {
  const today = new Date(now + 7 * 3600_000).toISOString().slice(0, 10);
  const oldest = new Date(now + 7 * 3600_000 - POST_MAX_AGE_DAYS * 86400_000).toISOString().slice(0, 10);
  const live = posts.filter(p => !p.date || p.date <= today); // bài hẹn ngày sau chưa tính
  const patch = meta && !meta.demo && meta.matches > 0 ? String(meta.patchLabel || meta.patch || '') : '';
  if (!seen || !Array.isArray(seen.posts)) {
    // lần đầu: chỉ ghi nhớ những gì đang có, không đăng gì
    return { send: [], seen: { v: 1, posts: live.map(p => p.slug).slice(-500), patch: patch || null, at: now }, changed: true, seeded: true };
  }
  const known = new Set(seen.posts);
  const next = { ...seen, posts: [...seen.posts] };
  let changed = false;
  const send = [];
  const fresh = live.filter(p => !known.has(p.slug)).sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')));
  for (const p of fresh) {
    if (p.date && p.date < oldest) { next.posts.push(p.slug); changed = true; continue; } // bài cũ mới thêm: nhớ, không đăng
    if (send.length < PER_RUN) send.push({ kind: 'post', key: p.slug, embed: postEmbed(p) });
  }
  if (patch && patch !== seen.patch) {
    if (!seen.patch) { next.patch = patch; changed = true; }
    else if (send.length < PER_RUN) send.unshift({ kind: 'patch', key: patch, embed: patchEmbed(meta, comps) });
    else send[send.length - 1] = { kind: 'patch', key: patch, embed: patchEmbed(meta, comps) };
  }
  return { send: send.slice(0, PER_RUN), seen: next, changed };
}
export function markSent(seen, item) {
  if (item.kind === 'post') seen.posts = [...seen.posts.filter(s => s !== item.key), item.key].slice(-500);
  else seen.patch = item.key;
  return seen;
}

const WEBHOOK_RE = /^https:\/\/(?:canary\.|ptb\.)?discord(?:app)?\.com\/api\/webhooks\/\d{15,22}\/[\w-]{20,100}$/;
export const validWebhook = u => WEBHOOK_RE.test(String(u || '').trim());

export async function runWebhook(env, fetchFn = fetch) {
  const url = (await discordConfig(env)).webhook;
  if (!validWebhook(url) || !env.ADMIN_KV) return { skipped: true };
  const [seen, built, kvPosts, meta, comps] = await Promise.all([
    kvJson(env, SEEN_KEY, null, false), asset(env, 'posts.json'), kvJson(env, 'posts', [], false), asset(env, 'meta.json'), compsOf(env),
  ]);
  if (!built && !kvPosts.length) return { skipped: true, reason: 'no-posts' }; // chưa đọc được bài: không đánh dấu gì
  const plan = planWebhook({ seen, posts: mergePosts(built, kvPosts), meta, comps });
  let state = plan.seen, changed = plan.changed, sent = 0, err = null;
  for (const item of plan.send) {
    const r = await sendWebhook(url, { embeds: [item.embed] }, fetchFn);
    if (!r.ok) { err = r.msg; break; } // lỗi hoặc Discord bảo chậm lại (429): để lần sau
    state = markSent(state, item); changed = true; sent++;
  }
  if (changed) await env.ADMIN_KV.put(SEEN_KEY, JSON.stringify(state));
  // ghi kết quả cho trang admin: chỉ khi có đăng hoặc lỗi mới (đỡ tốn lượt ghi KV)
  if (sent || plan.seeded || err) {
    const prev = await kvJson(env, 'discord:last', null, false);
    if (!err || prev?.err !== err) await env.ADMIN_KV.put('discord:last', JSON.stringify({ at: Date.now(), sent, seeded: !!plan.seeded, err, titles: plan.send.slice(0, sent).map(x => x.embed.title) }));
  }
  return { sent, seeded: !!plan.seeded, err };
}
export async function sendWebhook(url, payload, fetchFn = fetch) {
  if (!validWebhook(url)) return { ok: false, msg: 'Link webhook không đúng' };
  const r = await fetchFn(`${url.trim()}?wait=true`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'MetaCoVN', avatar_url: LOGO, allowed_mentions: NO_PING, ...payload }),
  }).catch(() => null);
  if (!r) return { ok: false, msg: 'Không gọi được Discord' };
  if (r.ok) return { ok: true };
  return { ok: false, msg: r.status === 404 ? 'Webhook đã bị xoá trong Discord' : r.status === 429 ? 'Discord bảo gửi chậm lại' : `Discord trả lỗi ${r.status}` };
}

// ---------- Tự đăng ký lệnh với Discord khi danh sách lệnh đổi (cần DISCORD_APPLICATION_ID + DISCORD_BOT_TOKEN)
export async function syncCommands(env, fetchFn = fetch) {
  const { appId: app, token } = await discordConfig(env);
  if (!/^\d{15,22}$/.test(app) || !token || !env.ADMIN_KV) return { skipped: true };
  if (await env.ADMIN_KV.get('discord:cmdv') === COMMANDS_VERSION) return { skipped: true, current: true };
  if (await env.ADMIN_KV.get('discord:cmd-try')) return { skipped: true, waiting: true }; // lỗi gần đây: đợi 1 giờ mới thử lại
  await env.ADMIN_KV.put('discord:cmd-try', String(Date.now()), { expirationTtl: 3600 });
  const r = await fetchFn(`${API}/applications/${app}/commands`, {
    method: 'PUT', headers: { Authorization: `Bot ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(COMMANDS),
  }).catch(() => null);
  if (!r || !r.ok) { await env.ADMIN_KV.put('discord:cmd-err', JSON.stringify({ at: Date.now(), status: r?.status || 0 })); return { ok: false, status: r?.status || 0 }; }
  await env.ADMIN_KV.put('discord:cmdv', COMMANDS_VERSION);
  await env.ADMIN_KV.delete('discord:cmd-err');
  return { ok: true };
}

// Gọi từ lịch 15 phút có sẵn. Không có secret nào thì không làm gì.
export async function discordCron(env) {
  const out = {};
  try { out.commands = await syncCommands(env); } catch (e) { out.commands = { error: e.message }; }
  try { out.webhook = await runWebhook(env); } catch (e) { out.webhook = { error: e.message }; }
  return out;
}

// ---------- Trang admin › Discord (chỉ chủ web). Khoá chỉ gửi lên, không bao giờ trả về trình duyệt.
const PUBKEY_RE = /^[0-9a-f]{64}$/i, APPID_RE = /^\d{15,22}$/, TOKEN_RE = /^[\w-]{20,}\.[\w-]{4,}\.[\w-]{20,}$/;
export async function discordStatus(env) {
  const cfg = await discordConfig(env, { fresh: true });
  const [kv, cmdv, cmdErr, last] = await Promise.all([kvJson(env, CFG_KEY, {}, false), env.ADMIN_KV?.get('discord:cmdv'), kvJson(env, 'discord:cmd-err', null, false), kvJson(env, 'discord:last', null, false)]);
  const from = (sec, k) => env[sec] ? 'secret' : kv?.[k] ? 'admin' : null;
  return {
    hasPublicKey: !!cfg.publicKey, hasToken: !!cfg.token, hasWebhook: !!cfg.webhook, appId: cfg.appId || null,
    src: { publicKey: from('DISCORD_PUBLIC_KEY', 'publicKey'), appId: from('DISCORD_APPLICATION_ID', 'appId'), token: from('DISCORD_BOT_TOKEN', 'token'), webhook: from('DISCORD_WEBHOOK_URL', 'webhook') },
    savedAt: kv?.savedAt || null, endpoint: `${SITE}/api/discord`,
    invite: cfg.appId ? `https://discord.com/oauth2/authorize?client_id=${cfg.appId}&scope=applications.commands` : null,
    commands: cmdv === COMMANDS_VERSION ? 'ok' : cmdErr ? 'error' : cfg.appId && cfg.token ? 'pending' : 'off', commandsError: cmdErr?.status || null,
    last, names: COMMANDS.map(c => '/' + c.name),
  };
}
// body: { publicKey, appId, token, webhook } (ô trống = giữ nguyên) hoặc { clear: true }. Trả { ok, changed: [..] } hoặc ném lỗi tiếng Việt.
export async function saveDiscordConfig(env, body, fetchFn = fetch) {
  if (!env.ADMIN_KV) throw new Error('Chưa có kho KV');
  if (body?.clear) {
    await env.ADMIN_KV.delete(CFG_KEY); await env.ADMIN_KV.delete('discord:cmdv'); await env.ADMIN_KV.delete('discord:cmd-try');
    clearConfigCache();
    return { ok: true, changed: ['clear'] };
  }
  const val = k => String(body?.[k] ?? '').trim().slice(0, 300);
  const cur = (await kvJson(env, CFG_KEY, {}, false)) || {};
  const next = { ...cur }, changed = [];
  const publicKey = val('publicKey'), appId = val('appId'), token = val('token'), webhook = val('webhook');
  if (publicKey) { if (!PUBKEY_RE.test(publicKey)) throw new Error('Public Key phải là 64 ký tự 0–9, a–f (chép ở General Information)'); next.publicKey = publicKey.toLowerCase(); changed.push('publicKey'); }
  if (appId) { if (!APPID_RE.test(appId)) throw new Error('Application ID chỉ gồm chữ số (chép ở General Information)'); next.appId = appId; changed.push('appId'); }
  if (token) {
    if (!TOKEN_RE.test(token)) throw new Error('Token bot không đúng dạng (chép ở mục Bot › Reset Token)');
    // thử token với Discord trước khi lưu, và khớp với Application ID
    const r = await fetchFn(`${API}/applications/@me`, { headers: { Authorization: `Bot ${token}` } }).catch(() => null);
    if (r && (r.status === 401 || r.status === 403)) throw new Error('Discord từ chối token này. Vào mục Bot bấm Reset Token rồi dán token mới.');
    const me = r?.ok ? await r.json().catch(() => null) : null;
    const wantApp = next.appId || env.DISCORD_APPLICATION_ID;
    if (me?.id && wantApp && String(me.id) !== String(wantApp)) throw new Error('Token này thuộc app khác với Application ID đã dán');
    if (me?.id && !next.appId && !env.DISCORD_APPLICATION_ID) { next.appId = String(me.id); changed.push('appId'); }
    next.token = token; changed.push('token');
  }
  if (webhook) {
    if (!validWebhook(webhook)) throw new Error('Link webhook phải bắt đầu bằng https://discord.com/api/webhooks/');
    const r = await fetchFn(webhook, { method: 'GET' }).catch(() => null); // xem webhook còn sống (không đăng gì)
    if (r && (r.status === 401 || r.status === 404)) throw new Error('Discord báo webhook này không tồn tại. Tạo webhook mới rồi dán lại.');
    next.webhook = webhook; changed.push('webhook');
  }
  if (!changed.length) throw new Error('Chưa dán khoá nào');
  next.savedAt = Date.now();
  await env.ADMIN_KV.put(CFG_KEY, JSON.stringify(next));
  clearConfigCache();
  let commands = null;
  if (changed.includes('token') || changed.includes('appId')) {
    await env.ADMIN_KV.delete('discord:cmdv'); await env.ADMIN_KV.delete('discord:cmd-try');
    commands = await syncCommands(env, fetchFn).catch(e => ({ ok: false, msg: e.message }));
  }
  return { ok: true, changed, commands };
}
export async function testWebhook(env, fetchFn = fetch) {
  const { webhook } = await discordConfig(env, { fresh: true });
  if (!webhook) return { ok: false, msg: 'Chưa có link webhook' };
  const r = await sendWebhook(webhook, { embeds: [{ title: 'Kết nối MetaCoVN thành công', url: SITE, color: GOLD, description: 'Kênh này sẽ nhận tin khi MetaCoVN có bài viết mới hoặc số liệu bản mới.' }] }, fetchFn);
  return r.ok ? { ok: true, msg: 'Đã gửi tin thử vào kênh Discord' } : r;
}
