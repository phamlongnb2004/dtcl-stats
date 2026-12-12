// Nhập key Backblaze B2 và lưu vào .env (key không hiện trên màn hình), rồi thử kết nối.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import readline from 'node:readline';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ENV = path.join(ROOT, '.env');
if (!fs.existsSync(ENV)) fs.copyFileSync(path.join(ROOT, '.env.example'), ENV);

console.log(`Cần 3 thứ lấy ở https://secure.backblaze.com (trang vừa mở):
  1. Buckets → Create a Bucket: tên ví dụ metacovn-saoluu, chọn Private → Create.
     Bấm "Lifecycle Settings" của bucket đó → "Keep only the last version of the file" → Update.
  2. Application Keys → Add a New Application Key:
       Name: metacovn ; Allow access to Bucket(s): chọn bucket vừa tạo ; Type of Access: Read and Write → Create.
  3. Trang hiện keyID và applicationKey (applicationKey CHỈ hiện 1 lần) — copy dán vào dưới đây.\n`);

const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
const ask = q => new Promise(r => rl.question(q, a => r(a.trim())));
function askHidden(q) {
  return new Promise(resolve => {
    process.stdout.write(q);
    if (!process.stdin.isTTY) return rl.once('line', l => resolve(l.trim()));
    rl.pause(); process.stdin.setRawMode(true); process.stdin.resume();
    let v = '';
    const on = buf => {
      for (const ch of buf.toString('utf8')) {
        if (ch === '\r' || ch === '\n') { process.stdin.setRawMode(false); process.stdin.off('data', on); process.stdout.write('\n'); rl.resume(); return resolve(v.trim()); }
        if (ch === '\u0003') process.exit(1);
        if (ch === '\u007f' || ch === '\b') v = v.slice(0, -1); else v += ch;
      }
    };
    process.stdin.on('data', on);
  });
}

const bucket = (await ask('Tên bucket: ')) ;
const keyId = await ask('keyID: ');
const appKey = await askHidden('applicationKey (chữ không hiện khi dán): ');
rl.close();
if (!bucket || !keyId || !appKey) { console.log('Thiếu thông tin, chưa lưu gì.'); process.exit(1); }

let env = fs.readFileSync(ENV, 'utf8');
const set = (k, v) => { env = new RegExp(`^${k}=.*$`, 'm').test(env) ? env.replace(new RegExp(`^${k}=.*$`, 'm'), `${k}=${v}`) : env.replace(/\s*$/, `\n${k}=${v}\n`); };
set('B2_BUCKET', bucket); set('B2_KEY_ID', keyId); set('B2_APP_KEY', appKey);
fs.writeFileSync(ENV, env);
console.log('✔ Đã lưu vào .env. Thử kết nối và sao lưu lần đầu...\n');

process.env.B2_BUCKET = bucket; process.env.B2_KEY_ID = keyId; process.env.B2_APP_KEY = appKey;
const { b2Login } = await import('../lib/b2.js');
try { await b2Login({ keyId, appKey, bucket }); console.log('✔ Kết nối B2 được.'); }
catch (e) { console.log('✖ Không kết nối được: ' + e.message + '\n  Kiểm tra lại tên bucket / keyID / applicationKey rồi chạy lại file này.'); process.exit(1); }
