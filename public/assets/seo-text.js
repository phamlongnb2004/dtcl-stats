// Tiêu đề và mô tả SEO cho từng trang — dùng chung cho trình duyệt (app.js) và lúc tạo trang tĩnh (scripts/seo.js).
// Từ khoá chính: "meta tft", "meta dtcl", "đội hình dtcl", "tier list tft". Tên web lấy từ SITE_NAME nên đổi tên không cần sửa file này.
const f2 = v => (v == null ? '–' : (+v).toFixed(2));
const pct = v => (v == null ? '–' : `${(+v).toFixed(1)}%`);
const st = o => (o.avg == null ? '' : `, vị trí TB ${f2(o.avg)}, top 4 ${pct(o.top4)}`);

export function seoText(meta = {}) {
  const name = meta.siteName || 'MetaCoVN';
  const set = meta.set ?? '';
  const patch = meta.patchLabel || meta.patch || '';
  const n = (meta.matches || 0).toLocaleString('vi-VN');
  const T = t => `${t} | ${name}`;
  return {
    home: () => ({
      // Ví dụ: "MetaCoVN: Meta TFT, đội hình mạnh nhất Mùa 19 (bản 19.2)". Số mùa, số bản lấy từ dữ liệu nên sang mùa mới tự đổi.
      title: `${name}: Meta TFT, đội hình mạnh nhất Mùa ${set}${patch ? ` (bản ${patch})` : ''}`,
      desc: `Meta TFT / DTCL mùa ${set} bản ${patch}: tier list đội hình, tướng, trang bị mạnh nhất tính từ ${n} trận xếp hạng Cao Thủ trở lên máy chủ Việt Nam.`,
      h1: `Meta TFT Mùa ${set} – Đội Hình DTCL Mạnh Nhất`,
    }),
    comps: () => ({
      title: T(`Đội Hình DTCL Mạnh Nhất Mùa ${set} – Meta TFT ${patch}`),
      desc: `Tier list đội hình DTCL (TFT) mùa ${set} bản ${patch}: vị trí trung bình, tỉ lệ top 4, cách lên đồ, tính từ ${n} trận rank cao.`,
      h1: `Đội Hình DTCL Mạnh Nhất Mùa ${set} [Bản ${patch}]`,
    }),
    comp: c => ({
      title: T(`${c.name} – Đội Hình DTCL Mùa ${set} (${patch})`),
      // Đội do ban biên tập soạn (không có số liệu trận): nêu tên tướng thay cho vị trí TB / top 4
      desc: c.editor
        ? `Đội hình ${c.name} DTCL mùa ${set} do ban biên tập soạn: ${(c.units || []).slice(0, 6).map(u => u.name).join(', ')}. Cách lên đồ, xếp tướng và lối chơi.`
        : `Đội hình ${c.name} DTCL mùa ${set}: hạng ${c.tier || '–'}${st(c)}, trang bị và cách xếp tướng.`,
      h1: c.name,
    }),
    units: () => ({
      title: T(`Tier List Tướng DTCL Mùa ${set} – Meta TFT ${patch}`),
      desc: `Bảng xếp hạng tướng DTCL (TFT) mùa ${set}: tier, vị trí TB, top 4 và trang bị chuẩn cho từng tướng, bản ${patch}.`,
      h1: `Tier List Tướng DTCL Mùa ${set}`,
    }),
    unit: u => ({
      title: T(`${u.name} DTCL Mùa ${set} – Lên Đồ, Đội Hình`),
      desc: `${u.name} DTCL mùa ${set} bản ${patch}: trang bị chuẩn, đội hình mạnh nhất${st(u)}.`,
      h1: `${u.name} DTCL Mùa ${set} – Lên Đồ / Đội Hình`,
    }),
    items: () => ({
      title: T(`Trang Bị DTCL Mùa ${set} – Công Thức & Tier List`),
      desc: `Danh sách trang bị DTCL (TFT) mùa ${set}: công thức ghép, tier, vị trí TB và tướng cầm tốt nhất, bản ${patch}.`,
      h1: `Trang Bị DTCL Mùa ${set}`,
    }),
    item: it => ({
      title: T(`${it.name} DTCL Mùa ${set} – Công Thức, Tướng Cầm`),
      desc: `${it.name}: công thức, hiệu ứng và tướng cầm tốt nhất trong DTCL mùa ${set}${st(it)}.`,
      h1: it.name,
    }),
    traits: () => ({
      title: T(`Tộc Hệ DTCL Mùa ${set} – Bảng Thống Kê`),
      desc: `Vị trí trung bình và tỉ lệ top 4 của từng tộc hệ DTCL mùa ${set} theo mốc kích hoạt, bản ${patch}.`,
      h1: `Bảng Tộc Hệ DTCL Mùa ${set}`,
    }),
    trait: t => ({
      title: T(`${t.name} DTCL Mùa ${set} – Tướng & Đội Hình`),
      desc: `Tộc hệ ${t.name} DTCL mùa ${set}: các mốc kích hoạt, tướng thuộc tộc hệ và đội hình ${t.name} mạnh nhất.`,
      h1: t.name,
    }),
    table: () => ({
      title: T(`Bảng Tỷ Lệ & Cơ Chế TFT Mùa ${set}`),
      desc: `Bảng tỷ lệ, lợi tức, thuật ngữ và cơ chế Đấu Trường Chân Lý (TFT) mùa ${set}.`,
      h1: `Bảng Tỷ Lệ & Cơ Chế TFT Mùa ${set}`,
    }),
    movers: () => ({
      title: T(`Ai Lên Ai Xuống Bản ${patch} – Meta TFT Mùa ${set}`),
      desc: `Đội hình, tướng, trang bị DTCL mùa ${set} mạnh lên và yếu đi ở bản ${patch} so với bản trước, tự tính từ trận xếp hạng cao thủ.`,
      h1: `Ai Lên, Ai Xuống Bản ${patch}`,
    }),
    regions: () => ({
      title: T(`Meta TFT Việt Nam vs Hàn Quốc – Đội Hình DTCL Mùa ${set}`),
      desc: `So sánh đội hình DTCL được chơi ở máy chủ Việt Nam và Hàn Quốc cùng hạng Cao Thủ trở lên, mùa ${set} bản ${patch}.`,
      h1: `Meta Việt Nam vs Hàn Quốc Bản ${patch}`,
    }),
    leaderboard: () => ({
      title: T(`Bảng Xếp Hạng DTCL Việt Nam – Top Thách Đấu TFT Mùa ${set}`),
      desc: `Bảng xếp hạng DTCL (TFT) máy chủ Việt Nam: top Thách Đấu, Đại Cao Thủ theo LP và đội hình các cao thủ hay chơi ở bản ${patch}.`,
      h1: `Bảng Xếp Hạng DTCL Việt Nam`,
    }),
    tierMaker: () => ({
      title: T(`Tạo Tier List DTCL Mùa ${set} – Tự Xếp Đội Hình, Tướng TFT`),
      desc: `Tự tạo tier list DTCL (TFT) mùa ${set} bản ${patch}: kéo thả đội hình hoặc tướng vào hạng S, A, B, C, D, tải ảnh chia sẻ Facebook, TikTok.`,
      h1: `Tự Tạo Tier List DTCL Mùa ${set}`,
    }),
    rollTools: () => ({
      title: T(`Máy Tính Roll DTCL Mùa ${set} – Tỉ Lệ Ra Tướng, Vàng Lên Cấp ${patch}`),
      desc: `Máy tính tỉ lệ roll DTCL (TFT) mùa ${set}: xác suất ra đủ bản lên 2 sao, 3 sao theo cấp và số vàng, vàng cần để lên cấp 8, 9, bảng tỉ lệ cửa hàng.`,
      h1: `Máy Tính Roll & Lên Cấp DTCL Mùa ${set}`,
    }),
    practice: () => ({
      title: T(`Luyện Tập DTCL – Ghép Đồ, Tộc Hệ, Tỉ Lệ Roll Mùa ${set}`),
      desc: `Đố vui ghép trang bị, đoán tộc hệ tướng DTCL mùa ${set} và máy tính tỉ lệ ra tướng khi roll.`,
      h1: `Góc Luyện Tập DTCL Mùa ${set}`,
    }),
    post: p => ({ title: T(p.title), desc: p.excerpt || '', h1: p.title }),
    category: c => ({ title: T(`${c} – Đấu Trường Chân Lý`), desc: `Bài viết ${c} về Đấu Trường Chân Lý (TFT) mùa ${set}.`, h1: c }),
    augments: (catalog = false) => (catalog ? {
      title: T(`Lõi Nâng Cấp DTCL Mùa ${set} – Danh Sách Lõi TFT ${patch}`),
      desc: `Tra cứu toàn bộ lõi nâng cấp (augment) DTCL mùa ${set} bản ${patch}: hiệu ứng từng lõi bằng tiếng Việt và lõi nên chọn cho từng đội hình.`,
      h1: `Lõi Nâng Cấp DTCL Mùa ${set} [Bản ${patch}]`,
    } : {
      title: T(`Lõi Nâng Cấp DTCL Mùa ${set} – Xếp Hạng Lõi TFT ${patch}`),
      desc: `Xếp hạng lõi nâng cấp (augment) DTCL mùa ${set} bản ${patch}: vị trí trung bình, top 4, lõi Bạc, Vàng, Kim Cương, chọn ở 2-1, 3-2, 4-2, tính từ ${n} trận rank cao.`,
      h1: `Lõi Nâng Cấp DTCL Mùa ${set} [Bản ${patch}]`,
    }),
    augment: a => ({
      title: T(`${a.name} – Lõi Nâng Cấp DTCL Mùa ${set}`),
      desc: a.catalog ? `Lõi ${a.name} DTCL mùa ${set}: ${String(a.desc || '').replace(/\s+/g, ' ').slice(0, 120)}` : `Lõi ${a.name} DTCL mùa ${set} bản ${patch}: hạng ${a.tier || '–'}${st(a)}, chọn ở lượt nào tốt nhất và đội hình hợp nhất.`,
      h1: a.name,
    }),
    teamBuilder: () => ({
      title: T(`Team Builder DTCL Mùa ${set} – Xếp Đội Hình TFT`),
      desc: `Công cụ xếp đội hình DTCL (TFT) mùa ${set}: kéo thả tướng lên bàn cờ, xem tộc hệ kích hoạt, copy mã đội hình dán vào game.`,
      h1: `Team Builder – Tự Xếp Đội Hình DTCL Mùa ${set}`,
    }),
    unlocks: U => {
      const us = U?.set ?? set;
      const k = U?.champions?.length || '';
      return {
        title: T(`Cách Mở Khoá Tướng DTCL Mùa ${us} – Điều Kiện ${k} Tướng`),
        desc: `Cách mở khoá ${k} tướng DTCL (TFT) mùa ${us}: điều kiện từng tướng, cấp cần đạt, luật mở khoá và tướng mở khoá được chơi nhiều nhất ở máy chủ Việt Nam.`,
        h1: `Cách Mở Khoá Tướng DTCL Mùa ${us}`,
      };
    },
    feedback: () => ({
      title: T('Góp Ý & Báo Lỗi'),
      desc: 'Gửi góp ý, báo lỗi số liệu hoặc lỗi trang cho đội ngũ web. Chúng tôi đọc từng thư và trả lời qua email của bạn.',
      h1: 'Góp Ý & Báo Lỗi',
    }),
    notFound: () => ({ title: T('Không tìm thấy'), desc: '', h1: '404' }),
  };
}
