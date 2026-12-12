// Cài (hoặc đổi mật khẩu) trang admin trên Cloudflare — gọi từ 7-CAI-DAT-TRANG-ADMIN.bat
//   1. Tạo kho lưu KV "ADMIN_KV" (miễn phí) và ghi vào wrangler.toml
//   2. Đẩy web lên lần đầu để Worker có kho lưu
//   3. Đặt mật khẩu admin + khoá phiên bằng "wrangler secret" (lưu trên Cloudflare, KHÔNG lưu trong máy hay mã nguồn)
// Chạy lại file này bất cứ lúc nào để đổi mật khẩu (mọi phiên đăng nhập cũ sẽ bị đăng xuất).
import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline/promises';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TOML = path.join(ROOT, 'wrangler.toml');
const isWin = process.platform === 'win32';
let rl = null; // chỉ mở khi cần (để không giành bàn phím của bước đẩy web)
const question = q => (rl ||= readline.createInterface({ input: process.stdin, output: process.stdout })).question(q);
const step = t => console.log(`\n\x1b[36m▶ ${t}\x1b[0m`);
const ok = t => console.log(`\x1b[32m✔ ${t}\x1b[0m`);
const warn = t => console.log(`\x1b[33m! ${t}\x1b[0m`);

try {
  const t = JSON.parse(fs.readFileSync(path.join(ROOT, '.cloudflare-token.json'), 'utf8'));
  if (t.token) process.env.CLOUDFLARE_API_TOKEN = t.token;
  if (t.accountId) process.env.CLOUDFLARE_ACCOUNT_ID = t.accountId;
} catch { /* dùng phiên wrangler login */ }

function wrangler(args, { input, capture = true } = {}) {
  const r = spawnSync('npx', ['--yes', '--package=wrangler@4', 'wrangler', ...args], {
    cwd: ROOT, shell: isWin, encoding: 'utf8', input,
    stdio: [input === undefined ? 'inherit' : 'pipe', capture ? 'pipe' : 'inherit', capture ? 'pipe' : 'inherit'],
  });
  return { code: r.status, out: `${r.stdout || ''}${r.stderr || ''}` };
}

async function askHidden(q) {
  if (!process.stdin.isTTY) return question(q);
  process.stdout.write(q);
  return new Promise(resolve => {
    let s = '';
    process.stdin.setRawMode(true);
    process.stdin.resume();
    const onData = buf => {
      for (const ch of buf.toString('utf8')) {
        if (ch === '\r' || ch === '\n') { process.stdin.setRawMode(false); process.stdin.off('data', onData); process.stdout.write('\n'); return resolve(s); }
        if (ch === '\u0003') process.exit(1);
        if (ch === '\u007f' || ch === '\b') s = s.slice(0, -1); else s += ch;
      }
    };
    process.stdin.on('data', onData);
  });
}

function findKvId() {
  const r = wrangler(['kv', 'namespace', 'list']);
  try {
    const list = JSON.parse(r.out.slice(r.out.indexOf('['), r.out.lastIndexOf(']') + 1));
    return list.find(n => n.title === 'ADMIN_KV' || /-ADMIN_KV$/.test(n.title))?.id || null;
  } catch { return null; }
}

async function main() {
  step('Kiểm tra đăng nhập Cloudflare');
  const who = wrangler(['whoami']);
  if (!/You are logged in|associated with the email|Account ID/i.test(who.out) || /not authenticated|You are not logged in/i.test(who.out))
    throw new Error('Chưa đăng nhập Cloudflare. Bấm 4-DAY-LEN-CLOUDFLARE.bat một lần (nó sẽ hướng dẫn đăng nhập), rồi chạy lại file này.');
  ok('Đã đăng nhập');

  let toml = fs.readFileSync(TOML, 'utf8');
  const hasKv = /binding\s*=\s*"ADMIN_KV"/.test(toml);
  if (!hasKv) {
    step('Tạo kho lưu nội dung admin (Cloudflare KV, miễn phí)');
    const r = wrangler(['kv', 'namespace', 'create', 'ADMIN_KV']);
    let id = (r.out.match(/"?id"?\s*[=:]\s*"([0-9a-f]{32})"/) || [])[1];
    if (!id) id = findKvId(); // đã tạo từ lần chạy trước
    if (!id) { console.log(r.out); throw new Error('Không tạo được kho KV — xem lỗi ở trên'); }
    toml = `${toml.trimEnd()}\n\n[[kv_namespaces]]\nbinding = "ADMIN_KV"\nid = "${id}"\n`;
    fs.writeFileSync(TOML, toml);
    ok(`Đã tạo kho KV và ghi vào wrangler.toml (id ${id.slice(0, 6)}…)`);

    step('Đẩy web lên để Worker nhận kho lưu');
    const d = spawnSync(process.execPath, [path.join(ROOT, 'scripts', 'cloudflare.mjs'), 'deploy'], { cwd: ROOT, stdio: 'inherit' });
    if (d.status !== 0) throw new Error('Đẩy web lên chưa xong — chạy lại file này sau khi sửa lỗi ở trên');
  } else ok('Kho lưu admin đã có — chuyển sang đặt mật khẩu mới');

  // Đã cài rồi thì cho chọn việc cần làm
  let mode = '1';
  if (hasKv) {
    console.log(`\nChọn việc cần làm:
  1. Đặt / đổi tên đăng nhập và mật khẩu CHỦ WEB
  2. Tắt mã xác thực 2 lớp của chủ web (khi mất điện thoại)`);
    mode = ((await question('Nhập 1 hoặc 2 [1]: ')).trim() || '1');
  }
  if (mode === '2') {
    step('Tắt mã 2 lớp của chủ web');
    const r = wrangler(['kv', 'key', 'put', 'owner', JSON.stringify({ v: Date.now() }), '--binding', 'ADMIN_KV', '--remote']);
    if (r.code !== 0) { console.log(r.out); throw new Error('Không tắt được mã 2 lớp'); }
    ok('Đã tắt mã 2 lớp của chủ web và đăng xuất mọi phiên của chủ web. Đăng nhập lại rồi bật lại trong mục "Tài khoản của tôi".');
    return;
  }

  step('Tài khoản CHỦ WEB (toàn quyền: tạo tài khoản biên tập viên, xem nhật ký)');
  console.log('  Tên đăng nhập: 3–32 ký tự gồm chữ thường không dấu, số, dấu . _ -');
  let user;
  for (;;) {
    user = ((await question('  Tên đăng nhập [admin]: ')).trim() || 'admin').toLowerCase();
    if (/^[a-z0-9][a-z0-9._-]{2,31}$/.test(user)) break;
    warn('Tên đăng nhập không hợp lệ.');
  }
  console.log('  Mật khẩu: ít nhất 12 ký tự, có cả chữ và số, không chứa tên đăng nhập. Chỉ lưu trên Cloudflare (secret), không lưu trong máy.');
  let pw;
  for (;;) {
    pw = (await askHidden('  Mật khẩu (chữ không hiện khi gõ): ')).trim();
    if (pw.length < 12) { warn('Quá ngắn, cần ít nhất 12 ký tự.'); continue; }
    if (!/[a-zA-Z]/.test(pw) || !/\d/.test(pw)) { warn('Cần có cả chữ và số.'); continue; }
    if (pw.toLowerCase().includes(user)) { warn('Không được chứa tên đăng nhập.'); continue; }
    if ((await askHidden('  Nhập lại mật khẩu: ')).trim() !== pw) { warn('Hai lần nhập không khớp.'); continue; }
    break;
  }
  const s0 = wrangler(['secret', 'put', 'ADMIN_USERNAME'], { input: user });
  if (s0.code !== 0) { console.log(s0.out); throw new Error('Không đặt được tên đăng nhập'); }
  const s1 = wrangler(['secret', 'put', 'ADMIN_PASSWORD'], { input: pw });
  if (s1.code !== 0) { console.log(s1.out); throw new Error('Không đặt được mật khẩu'); }
  const s2 = wrangler(['secret', 'put', 'ADMIN_SESSION_KEY'], { input: crypto.randomBytes(32).toString('hex') });
  if (s2.code !== 0) { console.log(s2.out); throw new Error('Không đặt được khoá phiên'); }
  ok(`Đã đặt tài khoản chủ web "${user}" và khoá phiên mới (mọi phiên đăng nhập cũ, kể cả của biên tập viên, đã bị đăng xuất)`);

  const site = (fs.existsSync(path.join(ROOT, '.env')) ? fs.readFileSync(path.join(ROOT, '.env'), 'utf8') : '').match(/^\s*SITE_URL\s*=\s*"?([^"\r\n]+)/m)?.[1]?.replace(/\/+$/, '');
  console.log(`\nXong! Mở ${site ? `${site}/admin/` : '<địa chỉ web của bạn>/admin/'} và đăng nhập bằng tên + mật khẩu vừa đặt.`);
  console.log('Nên bật ngay mã xác thực 2 lớp trong mục "Tài khoản của tôi".');
  console.log('Quên mật khẩu hoặc mất điện thoại: chạy lại 7-CAI-DAT-TRANG-ADMIN.bat.');
}

try { await main(); } catch (e) { console.error(`\x1b[31m✖ ${e.message}\x1b[0m`); process.exitCode = 1; } finally { rl?.close(); }
