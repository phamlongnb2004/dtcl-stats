// Đẩy web lên Cloudflare (Workers + Static Assets) — gọi từ các file .bat ở thư mục gốc.
//   node scripts/cloudflare.mjs deploy   – kiểm tra đăng nhập, biên dịch bài viết, đẩy thư mục public/ lên Cloudflare
//   node scripts/cloudflare.mjs whoami   – xem đang đăng nhập tài khoản Cloudflare nào
// Dùng chung phiên đăng nhập wrangler đã có trên máy (giống MedKioViet) nên không phải đăng nhập lại.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline/promises';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const isWin = process.platform === 'win32';
const TOKEN_FILE = path.join(ROOT, '.cloudflare-token.json'); // chỉ dùng khi đăng nhập trình duyệt lỗi (không đưa lên GitHub)
const LOG = path.join(ROOT, 'deploy-log.txt');
const rl = readline.createInterface({ input: process.stdin, output: process.stdout });

try {
  const t = JSON.parse(fs.readFileSync(TOKEN_FILE, 'utf8'));
  if (t.token) process.env.CLOUDFLARE_API_TOKEN = t.token;
  if (t.accountId) process.env.CLOUDFLARE_ACCOUNT_ID = t.accountId;
} catch { /* chưa có token riêng → dùng phiên wrangler login */ }

const step = t => console.log(`\n\x1b[36m▶ ${t}\x1b[0m`);
const ok = t => console.log(`\x1b[32m✔ ${t}\x1b[0m`);
const warn = t => console.log(`\x1b[33m! ${t}\x1b[0m`);
function run(cmd, args, { capture = false } = {}) {
  const r = spawnSync(cmd, args, { cwd: ROOT, shell: isWin && cmd !== process.execPath, encoding: 'utf8', stdio: capture ? ['inherit', 'pipe', 'pipe'] : 'inherit' });
  return { code: r.status, out: `${r.stdout || ''}${r.stderr || ''}` };
}
const wrangler = (args, opts) => run('npx', ['--yes', '--package=wrangler@4', 'wrangler', ...args], opts);

function loggedIn() {
  const out = wrangler(['whoami'], { capture: true }).out;
  return { yes: /You are logged in|associated with the email|Account ID/i.test(out) && !/not authenticated|You are not logged in/i.test(out), out };
}

async function askHidden(q) {
  if (!process.stdin.isTTY) return rl.question(q);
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

async function ensureLogin(auto = false) {
  step('Kiểm tra đăng nhập Cloudflare');
  let w = loggedIn();
  if (w.yes) return ok('Đã đăng nhập Cloudflare (dùng phiên đăng nhập sẵn có trên máy)');
  if (auto) throw new Error('Phiên đăng nhập Cloudflare đã hết — bấm 4-DAY-LEN-CLOUDFLARE.bat một lần để đăng nhập lại');
  // In vài dòng Cloudflare trả về để biết vì sao (hết hạn phiên, lỗi mạng, sai Node...)
  console.log(w.out.split(/\r?\n/).filter(l => l.trim()).slice(-6).join('\n'));
  fs.writeFileSync(LOG, `${new Date().toLocaleString('vi-VN')} | whoami | Node ${process.version}\n${w.out}`);
  warn('Chưa đăng nhập. Chọn cách:\n  1. Bằng trình duyệt (bấm "Allow" trên trang Cloudflare)\n  2. Bằng API Token');
  const pick = (await rl.question('Nhập 1 hoặc 2 [1]: ')).trim() || '1';
  if (pick === '1') {
    wrangler(['login']);
    if (loggedIn().yes) return ok('Đã đăng nhập Cloudflare');
    warn('Đăng nhập bằng trình duyệt không thành công → chuyển sang API Token.');
  }
  console.log(`
  1. Mở https://dash.cloudflare.com/profile/api-tokens → "Create Token"
  2. Chọn mẫu "Edit Cloudflare Workers" → "Use template" → chọn tài khoản → "Create Token"
  3. Copy token và dán vào đây.`);
  const token = (await askHidden('Dán API Token (chữ không hiện khi dán): ')).trim();
  const accountId = (await rl.question('Account ID (Enter để bỏ qua): ')).trim();
  process.env.CLOUDFLARE_API_TOKEN = token;
  if (accountId) process.env.CLOUDFLARE_ACCOUNT_ID = accountId;
  if (!loggedIn().yes) throw new Error('Token không hợp lệ hoặc thiếu quyền');
  fs.writeFileSync(TOKEN_FILE, JSON.stringify({ token, accountId: accountId || undefined }, null, 2));
  ok('Đã lưu token ở .cloudflare-token.json — lần sau không cần nhập lại');
}

async function deploy({ auto = false } = {}) {
  const meta = path.join(ROOT, 'public', 'data', 'meta.json');
  if (!fs.existsSync(meta)) throw new Error('Chưa có số liệu. Chạy 1-XEM-THU-DU-LIEU-MAU.bat hoặc 3-LAY-SO-LIEU-THAT.bat trước.');
  const m = JSON.parse(fs.readFileSync(meta, 'utf8'));
  if (m.demo) {
    warn('Số liệu hiện tại là DỮ LIỆU GIẢ LẬP (web sẽ hiện dải đỏ cảnh báo).');
    if (auto) throw new Error('Không tự đẩy dữ liệu giả lập lên mạng');
    const a = (await rl.question('Vẫn đẩy lên để xem thử? (c/K) ')).trim().toLowerCase();
    if (a !== 'c' && a !== 'y') return console.log('Đã huỷ.');
  }
  await ensureLogin(auto);
  step('Biên dịch bài viết');
  if (run(process.execPath, [path.join(ROOT, 'scripts', 'content.js')]).code !== 0) throw new Error('Biên dịch bài viết lỗi');
  step('Đẩy lên Cloudflare');
  const r = wrangler(['deploy'], { capture: true });
  process.stdout.write(r.out);
  fs.writeFileSync(LOG, `${new Date().toLocaleString('vi-VN')} | Node ${process.version}\n${r.out}`);
  if (r.code !== 0) throw new Error('Deploy thất bại — xem deploy-log.txt');
  const url = (r.out.match(/https:\/\/[^\s]+\.workers\.dev/) || [])[0];
  ok(`Xong! Web: ${url || '(xem dòng URL ở trên)'}`);
  console.log('Gắn tên miền riêng: Cloudflare Dashboard › Workers & Pages › metacovn › Settings › Domains & Routes › Add › Custom domain.');
}

const cmd = process.argv[2];
try {
  if (cmd === 'deploy') await deploy();
  else if (cmd === 'deploy-auto') await deploy({ auto: true });
  else if (cmd === 'whoami') wrangler(['whoami']);
  else console.log('Dùng: deploy | deploy-auto | whoami');
} catch (e) {
  console.error(`\x1b[31m✖ ${e.message}\x1b[0m`);
  process.exitCode = 1;
} finally {
  rl.close();
}

