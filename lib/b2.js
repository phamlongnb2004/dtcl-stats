// Backblaze B2 (gói miễn phí 10 GB) — gọi API gốc bằng fetch, không cần thư viện ngoài.
// Cấu hình trong .env: B2_KEY_ID, B2_APP_KEY, B2_BUCKET (8-CAI-DAT-SAO-LUU-B2.bat tự điền).
import crypto from 'node:crypto';

const API = 'https://api.backblazeb2.com/b2api/v3';

export function b2Config(env = process.env) {
  const keyId = (env.B2_KEY_ID || '').trim(), appKey = (env.B2_APP_KEY || '').trim(), bucket = (env.B2_BUCKET || '').trim();
  return keyId && appKey && bucket ? { keyId, appKey, bucket } : null;
}

// Mạng chập chờn (B2 đóng kết nối giữa chừng, lỗi 5xx/429) thì thử lại tối đa 5 lần, chờ lâu dần
async function rfetch(url, opts = {}, tries = 5) {
  for (let i = 1; ; i++) {
    try {
      const r = await fetch(url, opts);
      if ((r.status >= 500 || r.status === 429) && i < tries) { await r.arrayBuffer().catch(() => {}); throw new Error(`B2 ${r.status}`); }
      return r;
    } catch (e) {
      if (i >= tries) throw e;
      await new Promise(res => setTimeout(res, 1500 * i));
    }
  }
}
async function call(url, opts = {}) {
  const r = await rfetch(url, opts);
  const text = await r.text();
  let j; try { j = JSON.parse(text); } catch { j = { message: text.slice(0, 200) }; }
  if (!r.ok) { const e = new Error(`B2 ${r.status}: ${j.message || j.code || 'lỗi'}`); e.status = r.status; e.code = j.code; throw e; }
  return j;
}

export async function b2Login({ keyId, appKey, bucket }) {
  const auth = await call(`${API}/b2_authorize_account`, { headers: { Authorization: 'Basic ' + Buffer.from(`${keyId}:${appKey}`).toString('base64') } });
  const st = auth.apiInfo?.storageApi || {};
  // key giới hạn 1 bucket: B2 trả sẵn id bucket trong "allowed"
  let bucketId = (st.allowed?.buckets || []).find(b => b.name === bucket)?.id || null;
  const s = { apiUrl: st.apiUrl, downloadUrl: st.downloadUrl, token: auth.authorizationToken, accountId: auth.accountId, bucket, bucketId };
  if (!bucketId) {
    const j = await call(`${s.apiUrl}/b2api/v3/b2_list_buckets`, { method: 'POST', headers: { Authorization: s.token }, body: JSON.stringify({ accountId: s.accountId, bucketName: bucket }) });
    bucketId = j.buckets?.[0]?.bucketId;
    if (!bucketId) throw new Error(`Không thấy bucket "${bucket}" (hoặc key không có quyền với bucket này)`);
    s.bucketId = bucketId;
  }
  return s;
}

const encName = n => n.split('/').map(encodeURIComponent).join('/');

export async function b2Upload(s, name, buf, type = 'application/octet-stream') {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      if (!s._up) s._up = await call(`${s.apiUrl}/b2api/v3/b2_get_upload_url`, { method: 'POST', headers: { Authorization: s.token }, body: JSON.stringify({ bucketId: s.bucketId }) });
      return await call(s._up.uploadUrl, {
        method: 'POST',
        headers: {
          Authorization: s._up.authorizationToken, 'X-Bz-File-Name': encName(name), 'Content-Type': type,
          'Content-Length': String(buf.length), 'X-Bz-Content-Sha1': crypto.createHash('sha1').update(buf).digest('hex'),
        },
        body: buf,
      });
    } catch (e) {
      s._up = null; // lấy upload URL mới rồi thử lại
      if (attempt === 2 || (e.status && e.status < 500 && e.status !== 401 && e.status !== 408)) throw e;
    }
  }
}

export async function b2List(s, prefix = '') {
  const out = [];
  let start = null;
  do {
    const j = await call(`${s.apiUrl}/b2api/v3/b2_list_file_names`, { method: 'POST', headers: { Authorization: s.token }, body: JSON.stringify({ bucketId: s.bucketId, prefix, startFileName: start, maxFileCount: 1000 }) });
    out.push(...j.files.map(f => ({ name: f.fileName, size: f.contentLength, sha1: f.contentSha1, time: f.uploadTimestamp })));
    start = j.nextFileName;
  } while (start);
  return out;
}

export async function b2Download(s, name) {
  for (let i = 1; ; i++) {
    try {
      const r = await rfetch(`${s.downloadUrl}/file/${encodeURIComponent(s.bucket)}/${encName(name)}`, { headers: { Authorization: s.token } });
      if (!r.ok) throw new Error(`B2 tải ${name}: ${r.status}`);
      return Buffer.from(await r.arrayBuffer());
    } catch (e) {
      // đọc nội dung bị đứt giữa chừng cũng thử lại
      if (i >= 3 || /: 4\d\d$/.test(e.message)) throw e;
      await new Promise(res => setTimeout(res, 2000 * i));
    }
  }
}
