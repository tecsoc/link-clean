import { ResolveError, resolveShortUrl } from './resolve.js';

const MAX_BODY = 8192;
function json(value, status = 200, extra = {}) {
  return Response.json(value, { status, headers: {
    'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer', ...extra,
  } });
}
async function readBody(request) {
  if (Number(request.headers.get('content-length')) > MAX_BODY) throw new ResolveError('入力が長すぎます。', 413);
  const reader = request.body?.getReader();
  if (!reader) throw new ResolveError('URLを指定してください。', 400);
  const chunks = []; let size = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_BODY) { await reader.cancel(); throw new ResolveError('入力が長すぎます。', 413); }
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  const bytes = new Uint8Array(size); let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  try { return JSON.parse(new TextDecoder().decode(bytes)); }
  catch { throw new ResolveError('入力形式を確認してください。', 400); }
}

export async function handleRequest(request, env, fetcher = fetch) {
  const url = new URL(request.url);
  if (url.pathname === '/api/health' && request.method === 'GET') return json({ ok: true, version: env.DEPLOY_VERSION || 'local' });
  if (url.pathname !== '/api/resolve') return json({ error: 'ページが見つかりません。' }, 404);
  if (request.method !== 'POST') return json({ error: 'POSTを使用してください。' }, 405, { Allow: 'POST' });
  if (request.headers.get('origin') !== url.origin || ['cross-site', 'same-site'].includes(request.headers.get('sec-fetch-site'))) {
    return json({ error: 'このサイトの画面から操作してください。' }, 403);
  }
  if (request.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json') {
    return json({ error: 'JSON形式で指定してください。' }, 415);
  }
  try {
    if (!env.RESOLVE_LIMITER) return json({ error: 'ただいま展開機能を利用できません。' }, 503);
    const { success } = await env.RESOLVE_LIMITER.limit({ key: request.headers.get('cf-connecting-ip') || 'unknown' });
    if (!success) return json({ error: '短時間の利用回数が上限に達しました。1分ほど待って再試行してください。' }, 429, { 'Retry-After': '60' });
    const body = await readBody(request);
    return json(await resolveShortUrl(body?.url, fetcher));
  } catch (error) {
    if (error instanceof ResolveError) return json({ error: error.message }, error.status);
    if (['TimeoutError', 'AbortError'].includes(error?.name)) return json({ error: '転送先の確認に時間がかかっています。もう一度試すか、動画URLを直接貼り付けてください。' }, 504);
    return json({ error: '転送先を取得できませんでした。時間をおいてもう一度試してください。' }, 502);
  }
}
export default { fetch: (request, env) => handleRequest(request, env) };
