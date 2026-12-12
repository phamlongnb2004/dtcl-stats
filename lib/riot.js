// Client Riot API có giới hạn tốc độ + tự thử lại khi gặp 429/5xx
import { config } from './env.js';

const sleep = ms => new Promise(r => setTimeout(r, ms));

class RateLimiter {
  constructor(limits, name = '') { this.limits = limits; this.name = name; this.stamps = []; this.chain = Promise.resolve(); }
  take() {
    const run = async () => {
      for (;;) {
        const now = Date.now();
        let wait = 0;
        for (const [count, windowMs] of this.limits) {
          const recent = this.stamps.filter(t => now - t < windowMs);
          if (recent.length >= count) wait = Math.max(wait, windowMs - (now - recent[0]) + 50);
        }
        if (!wait) break;
        // Báo cho người dùng biết là đang chờ giới hạn của Riot, không phải bị treo
        if (wait > 5000) console.log(`  … đang chờ giới hạn tốc độ của Riot (${this.name}) khoảng ${Math.ceil(wait / 1000)} giây`);
        await sleep(wait);
      }
      this.stamps.push(Date.now());
      const maxWin = Math.max(...this.limits.map(l => l[1]));
      const cut = Date.now() - maxWin;
      while (this.stamps.length && this.stamps[0] < cut) this.stamps.shift();
    };
    this.chain = this.chain.then(run);
    return this.chain;
  }
}

// Riot tính giới hạn riêng cho từng máy chủ (vn2, sea, kr, asia...) nên mỗi máy chủ một bộ đếm
const limiters = {};
const limiterFor = host => (limiters[host] ||= new RateLimiter([[config.ratePerSec, 1000], [config.ratePer2Min, 120000]], host));

export async function riot(host, pathAndQuery, { retries = 5 } = {}) {
  if (!config.apiKey) throw new Error('Thiếu RIOT_API_KEY trong file .env');
  const url = `https://${host}.api.riotgames.com${pathAndQuery}`;
  for (let attempt = 0; ; attempt++) {
    await limiterFor(host).take();
    let res;
    try {
      res = await fetch(url, { headers: { 'X-Riot-Token': config.apiKey } });
    } catch (err) {
      if (attempt >= retries) throw err;
      await sleep(1000 * (attempt + 1));
      continue;
    }
    if (res.ok) return res.json();
    if (res.status === 404) return null;
    if (res.status === 401 || res.status === 403) {
      throw new Error(`Riot API từ chối key (${res.status}). Key dev hết hạn sau 24h — tạo key mới và sửa .env`);
    }
    if ((res.status === 429 || res.status >= 500) && attempt < retries) {
      const ra = +(res.headers.get('retry-after') || 0);
      const wait = ra ? ra * 1000 : 2000 * (attempt + 1);
      console.warn(`  ${res.status} → đợi ${Math.round(wait / 1000)}s rồi thử lại`);
      await sleep(wait);
      continue;
    }
    throw new Error(`Riot API ${res.status} ${url}`);
  }
}

// pf = máy chủ (vn2, kr...), rg = khu vực (sea, asia...). Mặc định lấy theo .env
export const tft = {
  league: (tier, pf = config.platform) => {
    const t = tier.toLowerCase();
    if (['challenger', 'grandmaster', 'master'].includes(t)) return riot(pf, `/tft/league/v1/${t}?queue=RANKED_TFT`);
    return null;
  },
  entries: (tier, division, page = 1, pf = config.platform) => riot(pf, `/tft/league/v1/entries/${tier}/${division}?queue=RANKED_TFT&page=${page}`),
  summoner: (summonerId, pf = config.platform) => riot(pf, `/tft/summoner/v1/summoners/${summonerId}`),
  matchIds: (puuid, count, startTime, rg = config.region) => riot(rg, `/tft/match/v1/matches/by-puuid/${puuid}/ids?count=${count}${startTime ? `&startTime=${startTime}` : ''}`),
  match: (id, rg = config.region) => riot(rg, `/tft/match/v1/matches/${id}`),
  // Riot ID (tên#tag) từ PUUID — cụm asia phục vụ người chơi Việt Nam
  account: (puuid, rg = 'asia') => riot(rg, `/riot/account/v1/accounts/by-puuid/${puuid}`),
};
