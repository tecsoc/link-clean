import { cleanUrl } from './clean-url.js';

const $ = (id) => document.getElementById(id);
const source = $('source');
const result = $('result');
const submitLabel = $('clean').innerHTML;
let current;
let pending;
let revision = 0;
const announce = (message) => { $('announcement').textContent = message; };
function clearError() {
  $('error').hidden = true;
  source.setAttribute('aria-invalid', 'false');
  source.setAttribute('aria-describedby', 'source-hint');
}
function setBusy(busy) {
  $('clean').disabled = busy;
  $('clean').innerHTML = busy ? '転送先を確認しています…' : submitLabel;
  $('clean-form').setAttribute('aria-busy', String(busy));
  $('progress').hidden = !busy;
}
function invalidateResult() {
  revision++;
  pending?.abort(); pending = undefined;
  setBusy(false);
  current = undefined;
  result.hidden = true;
  $('output').value = '';
  $('copy').textContent = 'リンクをコピー';
  $('open-clean').removeAttribute('href');
  $('open-short').removeAttribute('href');
  announce('');
}
function render(value) {
  current = value;
  $('service').textContent = current.service;
  $('result-title').textContent = current.unresolved ? '転送先の確認が必要です' : '整えたリンク';
  $('result-status').textContent = current.unresolved ? '短縮URLの整形が完了していません。動画・投稿URLを直接貼り付けることもできます。'
    : current.expanded ? '短縮URLを展開し、余分な情報を除去しました。'
    : current.changed ? '共有前に、リンク先を確認してください。' : '除去する情報は見つかりませんでした。';
  $('ready').hidden = current.unresolved;
  $('resolve').hidden = !current.unresolved;
  if (current.unresolved) $('open-short').href = current.url;
  else { $('output').value = current.url; $('open-clean').href = current.url; }
  $('warning').hidden = !current.warning;
  $('warning').textContent = current.warning;
  $('removed-summary').textContent = `除去した情報（${current.removed.length}件）`;
  $('removed-list').replaceChildren(...current.removed.map((key) => { const li = document.createElement('li'); li.textContent = key; return li; }));
  $('removed-details').hidden = current.removed.length === 0;
  result.hidden = false;
  $('result-title').focus();
  announce(current.unresolved ? current.warning : 'リンクを整えました。コピーできます。');
}
async function convert() {
  invalidateResult(); clearError();
  const requestRevision = revision;
  let initial;
  try { initial = cleanUrl(source.value, { keepTime: $('keep-time').checked }); }
  catch (error) {
    $('error').textContent = error.message; $('error').hidden = false;
    source.setAttribute('aria-invalid', 'true'); source.setAttribute('aria-describedby', 'source-hint error');
    source.focus(); announce(error.message); return;
  }
  if (!initial.unresolved || !['TikTok', 'Amazon'].includes(initial.service)) { render(initial); return; }
  const controller = new AbortController(); pending = controller;
  let timer;
  const signal = typeof AbortSignal.any === 'function' && typeof AbortSignal.timeout === 'function'
    ? AbortSignal.any([controller.signal, AbortSignal.timeout(15000)])
    : (timer = setTimeout(() => controller.abort(), 15000), controller.signal);
  setBusy(true); announce('短縮URLの転送先を確認しています。');
  try {
    const response = await fetch('/api/resolve', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store', signal,
      body: JSON.stringify({ url: initial.url }),
    });
    let data;
    try { data = await response.json(); }
    catch { throw new Error('展開サーバーに接続できませんでした。時間をおいて再試行してください。'); }
    if (!response.ok) throw new Error(data.error || '転送先を取得できませんでした。');
    // Validate the API result again before exposing a clickable or copyable URL.
    const verified = cleanUrl(data.url);
    if (verified.service !== initial.service || verified.unresolved || verified.warning) throw new Error('転送先の動画URLを確認できませんでした。');
    if (revision !== requestRevision) return;
    render({ ...verified, expanded: true, changed: true, removed: [...new Set([...initial.removed, ...(data.removed || [])])] });
  } catch (error) {
    if (revision !== requestRevision) return;
    const message = ['TimeoutError', 'AbortError'].includes(error.name)
      ? '転送先の確認がタイムアウトしました。もう一度試すか、動画URLを直接貼り付けてください。'
      : error.message === 'Failed to fetch' ? '展開サーバーに接続できませんでした。接続を確認して再試行してください。' : error.message;
    render({ ...initial, warning: message });
  } finally {
    clearTimeout(timer);
    if (revision === requestRevision) { pending = undefined; setBusy(false); }
  }
}
$('clean-form').addEventListener('submit', (event) => { event.preventDefault(); if (!pending) void convert(); });
source.addEventListener('input', () => { invalidateResult(); clearError(); });
$('keep-time').addEventListener('change', () => { if (pending) invalidateResult(); else if (current) void convert(); });
$('clear').addEventListener('click', () => { source.value = ''; invalidateResult(); clearError(); source.focus(); });
const examples = {
  youtube: 'https://youtu.be/dQw4w9WgXcQ?si=example-share-id&t=43',
  tiktok: 'https://www.tiktok.com/@example/video/7123456789012345678?_t=example&_r=1&share_app_id=1233',
  x: 'https://x.com/example/status/1234567890123456789?s=46&t=example-share-id',
  amazon: 'https://www.amazon.co.jp/title/dp/B09TL64XFB/ref=share?tag=example-22&linkCode=abc',
};
document.querySelectorAll('[data-example]').forEach((button) => button.addEventListener('click', () => { source.value = examples[button.dataset.example]; void convert(); }));
$('copy').addEventListener('click', async () => {
  if (!current || current.unresolved) return;
  const value = current.url;
  const copyRevision = revision;
  try {
    await navigator.clipboard.writeText(value);
    if (copyRevision !== revision) return;
    $('copy').textContent = 'コピーしました'; announce('リンクをコピーしました。');
  } catch {
    if (copyRevision !== revision) return;
    $('output').focus(); $('output').select();
    announce('自動コピーができませんでした。選択したURLを長押し、またはコピー操作でコピーしてください。');
    $('result-status').textContent = '自動コピーができませんでした。下のURLを選択してコピーしてください。';
  }
});
