// Đọc file .env (không cần thư viện ngoài)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function loadEnv() {
  const file = path.join(ROOT, '.env');
  if (!fs.existsSync(file)) return;
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (!m) continue;
    let v = m[2];
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
    if (process.env[m[1]] === undefined) process.env[m[1]] = v;
  }
}
loadEnv();

const e = process.env;
export const config = {
  apiKey: e.RIOT_API_KEY || '',
  platform: (e.PLATFORM || 'vn2').toLowerCase(),
  region: (e.REGION || 'sea').toLowerCase(),
  tiers: (e.TIERS || 'CHALLENGER,GRANDMASTER,MASTER').split(',').map(s => s.trim().toUpperCase()).filter(Boolean),
  maxPlayers: +(e.MAX_PLAYERS || 300),
  matchesPerPlayer: +(e.MATCHES_PER_PLAYER || 20),
  days: +(e.DAYS || 7),
  ratePerSec: +(e.RATE_PER_SEC || 20),
  ratePer2Min: +(e.RATE_PER_2MIN || 100),
  // Chạy trên Cloudflare Builds (giới hạn 20 phút/lần): CRAWL_MINUTES = thời gian tối đa cho bước lấy trận,
  // CRAWL_SLICE = số người chơi quét mỗi lần (lần sau quét tiếp từ chỗ dừng). Để 0 = quét hết như trên máy.
  crawlMinutes: +(e.CRAWL_MINUTES || 0),
  crawlSlice: +(e.CRAWL_SLICE || 0),
  deployHook: (e.CF_DEPLOY_HOOK || '').trim(),
  // Data Dragon (dịch vụ chính thức của Riot) là nguồn chính cho tên và ảnh tướng, tộc hệ, trang bị.
  // DDRAGON=all (mặc định) | items-traits (ảnh tướng vẫn lấy CommunityDragon) | off (chỉ dùng CommunityDragon)
  ddragon: (e.DDRAGON || 'all').trim().toLowerCase(),
  // Để trống = tự lấy bản Data Dragon mới nhất. Chỉ đặt khi muốn ép, vd DDRAGON_VERSION=15.24.1
  ddragonVersion: (e.DDRAGON_VERSION || '').trim(),
  ddragonFixture: e.DDRAGON_FIXTURE || '',
  cdragonChannel: e.CDRAGON_CHANNEL || 'latest',
  locale: e.LOCALE || 'vi_vn',
  setNumber: e.SET_NUMBER ? +e.SET_NUMBER : null,
  // Tên bản cập nhật hiển thị (vd 19.2). Để trống = tự đánh số theo mùa
  patchLabel: (e.PATCH_LABEL || '').trim(),
  // Máy chủ so sánh (mục "VN vs Hàn"). Để trống COMPARE_PLATFORM để tắt
  comparePlatform: (e.COMPARE_PLATFORM ?? 'kr').trim().toLowerCase(),
  compareRegion: (e.COMPARE_REGION || 'asia').trim().toLowerCase(),
  compareMaxPlayers: +(e.COMPARE_MAX_PLAYERS || 100),
  compareMatchesPerPlayer: +(e.COMPARE_MATCHES_PER_PLAYER || 10),
  // Mật khẩu trang admin khi chạy thử trên máy (trên Cloudflare dùng "wrangler secret", không đọc file này)
  adminPassword: e.ADMIN_PASSWORD || '',
  latestPatchOnly: (e.LATEST_PATCH_ONLY || 'true') !== 'false',
  // "DTCL Stats" là tên cũ; file .env cũ còn ghi tên đó thì tự đổi sang tên mới
  siteName: (!e.SITE_NAME || e.SITE_NAME.trim() === 'DTCL Stats') ? 'MetaCoVN' : e.SITE_NAME,
  siteTagline: e.SITE_TAGLINE || 'Meta TFT & Đội Hình DTCL',
  announcement: e.ANNOUNCEMENT || '',
  // Tên mùa hiển thị ở banner đầu trang (để trống = dùng tên có sẵn theo số mùa; đổi trong admin › Chân trang & mùa)
  seasonName: (e.SEASON_NAME || '').trim(),
  // Bảng xếp hạng người chơi: tắt cho tới khi Riot duyệt ứng dụng (đặt LEADERBOARD=1 trong .env để bật)
  leaderboard: /^(1|true|on|yes)$/i.test(e.LEADERBOARD || ''),
  // Địa chỉ web công khai (để tạo sitemap, thẻ canonical, Open Graph). Ví dụ: https://metacovn.com
  siteUrl: (e.SITE_URL || '').replace(/\/+$/, ''),
  // Tên tác giả mặc định của bài viết (bài nào ghi "author:" riêng thì dùng tên đó)
  authorName: (e.AUTHOR_NAME || '').trim() || 'Phạm Thành Long',
  contactEmail: (e.CONTACT_EMAIL || '').trim() || 'phamthanhlong.contact@gmail.com', // email liên hệ hiện ở chân trang, trang Liên hệ, Quyền riêng tư, Điều khoản
  // Chuỗi xác minh Riot đưa khi đăng ký Production key → ghi ra public/riot.txt
  riotVerification: (e.RIOT_VERIFICATION || '').trim(),
  staticFixture: e.STATIC_FIXTURE || '',
};

export const paths = {
  data: path.join(ROOT, 'data'),
  matches: path.join(ROOT, 'data', 'matches.ndjson'),
  players: path.join(ROOT, 'data', 'players.json'),
  riotIds: path.join(ROOT, 'data', 'riot-ids.json'),
  crawlCursor: path.join(ROOT, 'data', 'crawl-cursor.json'),
  staticRaw: path.join(ROOT, 'data', 'static.json'),
  public: path.join(ROOT, 'public'),
  out: path.join(ROOT, 'public', 'data'),
  content: path.join(ROOT, 'content'),
};
fs.mkdirSync(paths.data, { recursive: true });
fs.mkdirSync(paths.out, { recursive: true });

