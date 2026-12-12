// Nhập Riot API key và lưu vào file .env (không hiện key trên màn hình)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ENV = path.join(ROOT, '.env');
if (!fs.existsSync(ENV)) fs.copyFileSync(path.join(ROOT, '.env.example'), ENV);

console.log(`Lấy key:
  1. Mở https://developer.riotgames.com và đăng nhập tài khoản Riot
  2. Ở trang chủ (Dashboard) bấm "REGENERATE API KEY" rồi copy (dạng RGAPI-xxxx)
  Key dev hết hạn sau 24 giờ — hết hạn thì chạy lại file này.\n`);

process.stdout.write('Dán Riot API key (chữ không hiện khi dán) rồi Enter: ');
let key = '';
const done = () => {
  key = key.trim();
  if (!/^RGAPI-[0-9a-f-]{20,}$/i.test(key)) { console.log('\nKey không đúng dạng RGAPI-...'); process.exit(1); }
  let env = fs.readFileSync(ENV, 'utf8');
  env = /^RIOT_API_KEY=.*$/m.test(env) ? env.replace(/^RIOT_API_KEY=.*$/m, `RIOT_API_KEY=${key}`) : `RIOT_API_KEY=${key}\n${env}`;
  fs.writeFileSync(ENV, env);
  console.log('\n✔ Đã lưu key vào .env');
  process.exit(0);
};
if (process.stdin.isTTY) {
  process.stdin.setRawMode(true);
  process.stdin.on('data', buf => {
    for (const ch of buf.toString('utf8')) {
      if (ch === '\r' || ch === '\n') return done();
      if (ch === '\u0003') process.exit(1);
      if (ch === '\u007f' || ch === '\b') key = key.slice(0, -1); else key += ch;
    }
  });
} else {
  process.stdin.on('data', d => { key += d; }).on('end', done);
}

