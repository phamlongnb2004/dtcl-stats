// Chạy thử bot + webhook Discord trên máy, không cần mạng: node test/discord-test.js
// Tạo khoá Ed25519 giả, ký lệnh như Discord, gọi thẳng handleDiscord / runWebhook / syncCommands với dữ liệu mẫu.
import assert from 'node:assert/strict';
import { webcrypto as wc } from 'node:crypto';
import { handleDiscord, runWebhook, syncCommands, clearCache, findBest, validWebhook, COMMANDS, COMMANDS_VERSION, GOLD } from '../lib/discord.js';

const DATA = {
  'meta.json': { patch: '16.24', patchLabel: '19.2', matches: 12345, platform: 'vn2', updatedAt: Date.UTC(2026, 11, 17, 1, 0), patchLabels: { '16.24': '19.2' } },
  'comps.json': [
    { id: 'ahri-phap-su', name: 'Ahri Pháp Sư', carry: 'tft19_ahri', tier: 'S', avg: 3.1, top4: 70.2, win: 20.1, units: [{ id: 'tft19_ahri', name: 'Ahri', carry: true, star: 2, icon: 'https://example.com/ahri.png', items: [{ name: 'Mũ Phù Thủy Rabadon' }, { name: 'Găng Bảo Thạch' }] }, { id: 'tft19_leona', name: 'Leona', items: [] }] },
    { id: 'an-hien', name: 'Ẩn Hiện', carry: 'tft19_x', tier: 'A', avg: 3.8, top4: 60, win: 12, units: [] },
    { id: 'an-giau', name: 'Đội Ẩn Giấu', tier: 'A', avg: 4, top4: 55, win: 10, units: [] },
  ],
  'units.json': [
    { slug: 'ahri', name: 'Ahri', cost: 4, tier: 'A', avg: 3.9, top4: 58.1, win: 14.2, pick: 30.5, games: 4321, traits: [{ name: 'Pháp Sư' }], items: [{ name: 'Găng Bảo Thạch' }], icon: 'https://example.com/ahri.png' },
    { slug: 'kaisa', name: "Kai'Sa", cost: 2, avg: 4.4, top4: 50, win: 9, pick: 10, games: 900, traits: [], items: [] },
    { slug: 'kayle', name: 'Kayle', cost: 1, avg: 4.5, top4: 49, win: 8, pick: 9, games: 800, traits: [], items: [] },
  ],
  'items.json': [{ slug: 'cung-xanh', name: 'Cung Xanh', tier: 'B', avg: 4.2, top4: 53, pick: 20, holders: [{ name: 'Ahri', avg: 3 }] }],
  'augments.json': [{ slug: 'nhat-phu-thuy', name: 'Nhất Phù Thủy', desc: 'Nhận một Mũ Phù Thủy.', catalog: true }],
  'posts.json': { posts: [
    { type: 'post', slug: 'ban-cap-nhat-dtcl-19-2', title: 'Bản Cập Nhật DTCL 19.2', date: '2026-12-14', category: 'Cập Nhật', excerpt: 'Tóm tắt' },
    { type: 'post', slug: 'huong-dan-cu', title: 'Hướng dẫn cũ', date: '2026-10-01', category: 'Hướng Dẫn' },
  ] },
};
const kvMap = new Map([['site', JSON.stringify({ hidden: ['an-giau'] })]]);
const KV = { get: async k => kvMap.get(k) ?? null, put: async (k, v) => { kvMap.set(k, v); }, delete: async k => { kvMap.delete(k); } };
const ASSETS = { fetch: async req => { const f = new URL(req.url).pathname.replace('/data/', ''); return DATA[f] ? new Response(JSON.stringify(DATA[f])) : new Response('no', { status: 404 }); } };

const keys = await wc.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
const pubHex = Buffer.from(await wc.subtle.exportKey('raw', keys.publicKey)).toString('hex');
const env = { DISCORD_PUBLIC_KEY: pubHex, DISCORD_APPLICATION_ID: '123456789012345678', ASSETS, ADMIN_KV: KV };

async function send(payload, { sign = true, ts = Math.floor(Date.now() / 1000), tamper = false } = {}) {
  const body = JSON.stringify(payload);
  const sig = Buffer.from(await wc.subtle.sign({ name: 'Ed25519' }, keys.privateKey, new TextEncoder().encode(ts + body))).toString('hex');
  const req = new Request('https://metacovn.com/api/discord', { method: 'POST', body: tamper ? body.replace('doihinh', 'tuong') : body,
    headers: sign ? { 'X-Signature-Ed25519': sig, 'X-Signature-Timestamp': String(ts) } : {} });
  const res = await handleDiscord(req, env, {});
  return { status: res.status, json: await res.json().catch(() => null) };
}
let uidN = 0;
const cmd = (name, options = [], extra = {}) => ({ type: 2, application_id: env.DISCORD_APPLICATION_ID, guild_id: '999', member: { user: { id: `u${++uidN}` } }, data: { name, options }, ...extra });
const ok = (name, fn) => fn().then(() => console.log('✓', name), e => { console.error('✗', name, '\n', e); process.exitCode = 1; });

await ok('PING của Discord trả type 1', async () => { const r = await send({ type: 1 }); assert.equal(r.status, 200); assert.deepEqual(r.json, { type: 1 }); });
await ok('Không chữ ký → 401', async () => assert.equal((await send({ type: 1 }, { sign: false })).status, 401));
await ok('Sửa nội dung sau khi ký → 401', async () => assert.equal((await send(cmd('doihinh'), { tamper: true })).status, 401));
await ok('Lệnh cũ hơn 5 phút (gửi lại) → 401', async () => assert.equal((await send({ type: 1 }, { ts: Math.floor(Date.now() / 1000) - 600 })).status, 401));
await ok('Sai mã app → 401', async () => assert.equal((await send({ ...cmd('banva'), application_id: '1' })).status, 401));
await ok('Chưa đặt khoá → 404 (bot tắt)', async () => {
  const res = await handleDiscord(new Request('https://metacovn.com/api/discord', { method: 'POST', body: '{}' }), { ASSETS }, {});
  assert.equal(res.status, 404);
});
await ok('/doihinh: top, ẩn đội admin đã ẩn, không ping ai', async () => {
  const { json } = await send(cmd('doihinh', [{ name: 'so', value: 3 }]));
  assert.equal(json.type, 4);
  const e = json.data.embeds[0];
  assert.equal(e.color, GOLD);
  assert.match(e.description, /Ahri Pháp Sư/);
  assert.doesNotMatch(e.description, /Ẩn Giấu/);
  assert.deepEqual(json.data.allowed_mentions, { parse: [] });
  assert.equal(json.data.flags, undefined);
  assert.equal(json.data.components[0].components[0].url, 'https://metacovn.com/comps/');
});
await ok('/doihinh ten:ahri → chi tiết đội', async () => {
  const { json } = await send(cmd('doihinh', [{ name: 'ten', value: 'ahri' }]));
  assert.equal(json.data.embeds[0].url, 'https://metacovn.com/comps/ahri-phap-su/');
  assert.match(json.data.embeds[0].fields[3].value, /\*\*Ahri\*\*.*Rabadon/);
});
await ok('/tuong không dấu, gõ sai 1 chữ', async () => {
  let { json } = await send(cmd('tuong', [{ name: 'ten', value: 'KAISA' }]));
  assert.equal(json.data.embeds[0].url, 'https://metacovn.com/units/kaisa/');
  ({ json } = await send(cmd('tuong', [{ name: 'ten', value: 'ahrii' }])));
  assert.equal(json.data.embeds[0].url, 'https://metacovn.com/units/ahri/');
  assert.equal(json.data.embeds[0].fields[0].value, '3,9');
});
await ok('/tuong không thấy → báo riêng (ephemeral), có gợi ý', async () => {
  const { json } = await send(cmd('tuong', [{ name: 'ten', value: 'ka' }]));
  assert.equal(json.data.flags, 64);
  assert.match(json.data.content, /Kai'Sa|Kayle/);
});
await ok('/trangbi', async () => { const { json } = await send(cmd('trangbi', [{ name: 'ten', value: 'cung xanh' }])); assert.equal(json.data.embeds[0].url, 'https://metacovn.com/items/cung-xanh/'); });
await ok('/loi chỉ có mô tả, không số liệu', async () => {
  const { json } = await send(cmd('loi', [{ name: 'ten', value: 'nhat phu thuy' }]));
  const e = json.data.embeds[0];
  assert.equal(e.fields, undefined);
  assert.match(e.description, /Mũ Phù Thủy/);
});
await ok('/banva', async () => { const { json } = await send(cmd('banva')); assert.match(json.data.embeds[0].description, /19\.2/); assert.match(json.data.embeds[0].description, /ban-cap-nhat-dtcl-19-2/); });
await ok('Tin nhắn riêng (không có server) → từ chối riêng', async () => { const p = cmd('banva'); delete p.guild_id; const { json } = await send(p); assert.equal(json.data.flags, 64); });
await ok('Một người gọi quá 5 lệnh/phút → bị chặn', async () => {
  const p = { ...cmd('banva'), member: { user: { id: 'spammer' } } };
  const res = [];
  for (let i = 0; i < 7; i++) res.push((await send(p)).json);
  assert.equal(res.filter(r => r.data.flags === 64 && /nhanh/.test(r.data.content)).length, 2);
});
await ok('Tìm tên: không đoán bừa khi mơ hồ', async () => {
  const L = [{ name: 'Kayle' }, { name: 'Kai\'Sa' }];
  assert.equal(findBest(L, 'ka', x => [x.name]).hit, null);
  assert.equal(findBest(L, 'kayle', x => [x.name]).hit.name, 'Kayle');
});
await ok('Lệnh: tên hợp lệ, chỉ trong server', async () => {
  for (const c of COMMANDS) { assert.match(c.name, /^[a-z]{2,32}$/); assert.ok(c.description.length <= 100); assert.deepEqual(c.contexts, [0]); }
});

// ---------- ảnh vẽ sẵn (/dc/…)
await ok('Ảnh: chưa có dc-anh.json → trả lời bằng chữ + ảnh nhỏ như cũ', async () => {
  clearCache();
  const e = (await send(cmd('doihinh', [{ name: 'ten', value: 'ahri phap su' }]))).json.data.embeds[0];
  assert.equal(e.image, undefined); assert.equal(e.thumbnail.url, 'https://example.com/ahri.png');
});
await ok('Ảnh: có ảnh → gắn ảnh lớn, bỏ ảnh nhỏ (đội, tướng, trang bị, tier)', async () => {
  DATA['dc-anh.json'] = { v: '12345678', hid: ['an-giau'], c: ['ahri-phap-su'], u: ['ahri'], i: ['cung-xanh'], tier: true }; clearCache();
  const c = (await send(cmd('doihinh', [{ name: 'ten', value: 'ahri phap su' }]))).json.data.embeds[0];
  assert.equal(c.image.url, 'https://metacovn.com/dc/c/ahri-phap-su.webp?v=12345678'); assert.equal(c.thumbnail, undefined);
  const u = (await send(cmd('tuong', [{ name: 'ten', value: 'ahri' }]))).json.data.embeds[0];
  assert.equal(u.image.url, 'https://metacovn.com/dc/u/ahri.webp?v=12345678'); assert.equal(u.thumbnail, undefined);
  const i = (await send(cmd('trangbi', [{ name: 'ten', value: 'cung xanh' }]))).json.data.embeds[0];
  assert.equal(i.image.url, 'https://metacovn.com/dc/i/cung-xanh.webp?v=12345678');
  const top = (await send(cmd('doihinh'))).json.data.embeds[0];
  assert.equal(top.image.url, 'https://metacovn.com/dc/tier.webp?v=12345678');
  assert.equal((await send(cmd('banva'))).json.data.embeds[0].image.url, 'https://metacovn.com/dc/tier.webp?v=12345678');
});
await ok('Ảnh: tướng chưa vẽ ảnh → giữ ảnh nhỏ', async () => {
  const e = (await send(cmd('tuong', [{ name: 'ten', value: 'kayle' }]))).json.data.embeds[0];
  assert.equal(e.image, undefined);
});
await ok('Ảnh: admin ẩn/hiện đội sau khi build → bỏ ảnh tier list (ảnh cũ sai)', async () => {
  kvMap.set('site', JSON.stringify({ hidden: ['an-giau', 'an-hien'] })); clearCache();
  assert.equal((await send(cmd('doihinh'))).json.data.embeds[0].image, undefined);
  kvMap.set('site', JSON.stringify({ hidden: ['an-giau'] })); clearCache();
  delete DATA['dc-anh.json'];
});

// ---------- webhook
const posted = [];
const fakeFetch = async (url, init) => { posted.push({ url, body: JSON.parse(init.body) }); return new Response('{}', { status: 200 }); };
const wenv = { ...env, DISCORD_WEBHOOK_URL: 'https://discord.com/api/webhooks/123456789012345678/abcdefghijklmnopqrstuvwxyz_ABC-123' };
await ok('Webhook: link lạ bị bỏ qua', async () => { assert.equal(validWebhook('https://evil.com/api/webhooks/1/2'), false); assert.ok(validWebhook(wenv.DISCORD_WEBHOOK_URL)); });
await ok('Webhook lần đầu: chỉ ghi nhớ, không đăng', async () => {
  clearCache();
  const r = await runWebhook(wenv, fakeFetch);
  assert.equal(r.seeded, true); assert.equal(posted.length, 0);
  assert.ok(JSON.parse(kvMap.get('discord:seen')).posts.includes('ban-cap-nhat-dtcl-19-2'));
});
await ok('Webhook: không có gì mới → không đăng, không ghi KV', async () => {
  const before = kvMap.get('discord:seen');
  await runWebhook(wenv, fakeFetch);
  assert.equal(posted.length, 0); assert.equal(kvMap.get('discord:seen'), before);
});
await ok('Webhook: bài mới trong admin → đăng 1 lần, màu vàng, không ping', async () => {
  const today = new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10);
  kvMap.set('posts', JSON.stringify([
    { slug: 'bai-moi', title: 'Bài mới @everyone', date: today, published: true, type: 'post', category: 'Tin Tức', cover: '/api/img/abc.webp', excerpt: 'Mở đầu' },
    { slug: 'nhap', title: 'Bản nháp', date: today, published: false, type: 'post' },
  ]));
  await runWebhook(wenv, fakeFetch);
  await runWebhook(wenv, fakeFetch);
  assert.equal(posted.length, 1);
  const b = posted[0].body;
  assert.match(posted[0].url, /\?wait=true$/);
  assert.equal(b.embeds[0].url, 'https://metacovn.com/bai-moi/');
  assert.equal(b.embeds[0].color, GOLD);
  assert.equal(b.embeds[0].image.url, 'https://metacovn.com/api/img/abc.webp');
  assert.deepEqual(b.allowed_mentions, { parse: [] });
  assert.equal(b.username, 'MetaCoVN');
  assert.equal(b.avatar_url, 'https://metacovn.com/assets/brand/icon-512.png');
  assert.match(b.embeds[0].author?.icon_url || '', /^https:\/\/metacovn\.com\/assets\/brand\/icon-192\.png$/);
});
await ok('Webhook: nhiều bài cùng lúc → tối đa 3 tin mỗi lần, phần còn lại lần sau', async () => {
  posted.length = 0;
  const today = new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10);
  kvMap.set('posts', JSON.stringify(Array.from({ length: 5 }, (_, i) => ({ slug: `loat-${i}`, title: `Loạt ${i}`, date: today, published: true, type: 'post' }))));
  await runWebhook(wenv, fakeFetch); assert.equal(posted.length, 3);
  await runWebhook(wenv, fakeFetch); assert.equal(posted.length, 5);
  await runWebhook(wenv, fakeFetch); assert.equal(posted.length, 5);
});
await ok('Webhook: bài cũ hơn 7 ngày mới thêm → không đăng', async () => {
  posted.length = 0;
  kvMap.set('posts', JSON.stringify([{ slug: 'cu-lam', title: 'Cũ', date: '2025-01-01', published: true, type: 'post' }]));
  await runWebhook(wenv, fakeFetch); assert.equal(posted.length, 0);
});
await ok('Webhook: số liệu bản mới → báo 1 lần kèm top đội', async () => {
  posted.length = 0;
  DATA['meta.json'] = { ...DATA['meta.json'], patch: '16.25', patchLabel: '19.3' }; clearCache();
  await runWebhook(wenv, fakeFetch); await runWebhook(wenv, fakeFetch);
  assert.equal(posted.length, 1);
  assert.match(posted[0].body.embeds[0].title, /19\.3/);
  assert.doesNotMatch(posted[0].body.embeds[0].description, /Ẩn Giấu/);
});
await ok('Webhook: Discord lỗi → không đánh dấu, lần sau đăng lại', async () => {
  posted.length = 0;
  const today = new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10);
  kvMap.set('posts', JSON.stringify([{ slug: 'loi-mang', title: 'Lỗi mạng', date: today, published: true, type: 'post' }]));
  await runWebhook(wenv, async () => new Response('', { status: 429 }));
  await runWebhook(wenv, fakeFetch);
  assert.equal(posted.length, 1);
});

// ---------- đăng ký lệnh
await ok('Đăng ký lệnh: 1 lần mỗi phiên bản, lỗi thì đợi 1 giờ', async () => {
  const calls = [];
  const senv = { ...env, DISCORD_BOT_TOKEN: 'x'.repeat(30) };
  const r1 = await syncCommands(senv, async (u, i) => { calls.push(i); return new Response('', { status: 500 }); });
  assert.equal(r1.ok, false);
  assert.equal((await syncCommands(senv, async () => new Response('[]'))).waiting, true);
  kvMap.delete('discord:cmd-try');
  assert.equal((await syncCommands(senv, async (u, i) => { calls.push(i); assert.equal(i.method, 'PUT'); assert.equal(i.headers.Authorization, `Bot ${'x'.repeat(30)}`); return new Response('[]'); })).ok, true);
  assert.equal(kvMap.get('discord:cmdv'), COMMANDS_VERSION);
  assert.equal((await syncCommands(senv, async () => { throw new Error('không được gọi'); })).current, true);
  assert.equal(calls.length, 2);
});

// ---------- khoá dán ở trang admin (KV), không đặt secret
const { saveDiscordConfig, discordStatus, testWebhook, clearConfigCache } = await import('../lib/discord.js');
const kv2 = new Map();
const KV2 = { get: async k => kv2.get(k) ?? null, put: async (k, v) => { kv2.set(k, v); }, delete: async k => { kv2.delete(k); } };
const aenv = { ASSETS, ADMIN_KV: KV2 };
const TOKEN = ['MTIzNDU2Nzg5MDEyMzQ1Njc4', 'GabcDe', 'abcdefghijklmnopqrstuvwxyz0123456'].join('.'); // khoá giả để thử, ghép lúc chạy
const discordApi = async (url, init = {}) => {
  if (url.endsWith('/applications/@me')) return init.headers.Authorization === `Bot ${TOKEN}` ? new Response(JSON.stringify({ id: '123456789012345678' })) : new Response('', { status: 401 });
  if (url.includes('/commands')) return new Response('[]');
  if (url.includes('/webhooks/')) return new Response('{}');
  return new Response('', { status: 404 });
};
await ok('Admin: khoá sai dạng bị từ chối, không lưu gì', async () => {
  await assert.rejects(saveDiscordConfig(aenv, { publicKey: 'abc' }, discordApi), /Public Key/);
  await assert.rejects(saveDiscordConfig(aenv, { webhook: 'https://evil.com/x' }, discordApi), /webhook/);
  await assert.rejects(saveDiscordConfig(aenv, { token: TOKEN.replace('abc', 'zzz') }, discordApi), /từ chối token/);
  await assert.rejects(saveDiscordConfig(aenv, {}, discordApi), /Chưa dán/);
  assert.equal(kv2.get('discord:cfg'), undefined);
});
await ok('Admin: dán khoá → bot bật, tự lấy Application ID, đăng ký lệnh ngay', async () => {
  const r = await saveDiscordConfig(aenv, { publicKey: pubHex, token: TOKEN, webhook: wenv.DISCORD_WEBHOOK_URL }, discordApi);
  assert.deepEqual(r.changed.sort(), ['appId', 'publicKey', 'token', 'webhook']);
  assert.equal(r.commands.ok, true);
  const st = await discordStatus(aenv);
  assert.equal(st.hasPublicKey && st.hasToken && st.hasWebhook, true);
  assert.equal(st.commands, 'ok'); assert.equal(st.src.token, 'admin');
  assert.ok(st.invite.includes('client_id=123456789012345678&scope=applications.commands'));
  // trạng thái gửi về trình duyệt không chứa khoá
  const text = JSON.stringify(st);
  assert.ok(!text.includes(TOKEN) && !text.includes(pubHex) && !text.includes('abcdefghijklmnopqrstuvwxyz_ABC'));
});
await ok('Admin: bot chạy bằng khoá đã dán', async () => {
  const body = JSON.stringify({ type: 1 }), ts = Math.floor(Date.now() / 1000);
  const sig = Buffer.from(await wc.subtle.sign({ name: 'Ed25519' }, keys.privateKey, new TextEncoder().encode(ts + body))).toString('hex');
  const res = await handleDiscord(new Request('https://metacovn.com/api/discord', { method: 'POST', body, headers: { 'X-Signature-Ed25519': sig, 'X-Signature-Timestamp': String(ts) } }), aenv, {});
  assert.equal(res.status, 200);
});
await ok('Admin: gửi tin thử', async () => { const r = await testWebhook(aenv, discordApi); assert.equal(r.ok, true); });
await ok('Admin: secret Cloudflare thắng khoá dán ở admin', async () => {
  clearConfigCache();
  const st = await discordStatus({ ...aenv, DISCORD_WEBHOOK_URL: 'https://discord.com/api/webhooks/111111111111111111/zzzzzzzzzzzzzzzzzzzzzzzz' });
  assert.equal(st.src.webhook, 'secret');
});
await ok('Admin: Tắt Discord → bot trả 404', async () => {
  await saveDiscordConfig(aenv, { clear: true });
  const res = await handleDiscord(new Request('https://metacovn.com/api/discord', { method: 'POST', body: '{}' }), aenv, {});
  assert.equal(res.status, 404);
});
