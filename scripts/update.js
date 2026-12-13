// Chạy toàn bộ: crawl → dữ liệu tĩnh → thống kê → nội dung
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, paths } from '../lib/env.js';

// bỏ trận giả lập (nếu trước đó chạy demo) để không lẫn vào số liệu thật
if (fs.existsSync(path.join(paths.data, '.demo'))) {
  fs.rmSync(paths.matches, { force: true });
  fs.rmSync(path.join(paths.data, '.demo'), { force: true });
}
for (const s of ['crawl', 'static', 'aggregate', 'content']) {
  console.log(`\n=== ${s} ===`);
  const r = spawnSync(process.execPath, [path.join(ROOT, 'scripts', `${s}.js`)], { stdio: 'inherit' });
  if (r.status !== 0) process.exit(r.status);
}

// Sao lưu lên Backblaze B2 (lỗi mạng cũng không làm hỏng lần cập nhật)
console.log('\n=== backup ===');
spawnSync(process.execPath, [path.join(ROOT, 'scripts', 'backup.js')], { stdio: 'inherit' });

// Báo Cloudflare build lại web (nếu đã cài CF_DEPLOY_HOOK trong .env)
console.log('\n=== cloudflare ===');
spawnSync(process.execPath, [path.join(ROOT, 'scripts', 'trigger-deploy.js')], { stdio: 'inherit' });

