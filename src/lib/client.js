import { cleanUrl } from './clean-url.js';

const $ = (id) => document.getElementById(id);
const source = $('source');
const result = $('result');
const submitLabel = $('clean').textContent;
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
  $('clean').textContent = busy ? '転送先を確認しています…' : submitLabel;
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
  $('result-status').hidden = true;
  $('copy').textContent = 'コピー';
  $('open-clean').removeAttribute('href');
  $('open-short').removeAttribute('href');
  announce('');
}
function render(value) {
  current = value;
  $('service').textContent = current.service;
  $('result-title').textContent = current.unresolved ? '転送先の確認が必要です' : '整えたURL';
  $('ready').hidden = current.unresolved;
  $('resolve').hidden = !current.unresolved;
  if (current.unresolved) $('open-short').href = current.url;
  else { $('output').value = current.url; $('open-clean').href = current.url; }
  $('warning').hidden = !current.warning;
  $('warning').textContent = current.warning;
  result.hidden = false;
  source.blur();
  $('result-title').focus({ preventScroll: true });
  announce(current.unresolved ? current.warning : 'リンクを整えました。コピーできます。');
}
function updateOptions() {
  try { $('time-option').hidden = cleanUrl(source.value).service !== 'YouTube'; }
  catch { $('time-option').hidden = true; }
}
async function convert() {
  updateOptions();
  invalidateResult(); clearError();
  const requestRevision = revision;
  let initial;
  try { initial = cleanUrl(source.value, { keepTime: $('keep-time').checked }); }
  catch (error) {
    $('error').textContent = error.message; $('error').hidden = false;
    source.setAttribute('aria-invalid', 'true'); source.setAttribute('aria-describedby', 'source-hint error');
    source.focus(); announce(error.message); return;
  }
  if (!initial.unresolved || !['TikTok', 'Instagram', 'Amazon'].includes(initial.service)) { render(initial); return; }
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
    if (verified.service !== initial.service || verified.unresolved || verified.warning) throw new Error('転送先の投稿・商品URLを確認できませんでした。');
    if (revision !== requestRevision) return;
    render({ ...verified, expanded: true, changed: true });
  } catch (error) {
    if (revision !== requestRevision) return;
    const message = ['TimeoutError', 'AbortError'].includes(error.name)
      ? '転送先の確認がタイムアウトしました。もう一度試すか、リンク先のURLを直接貼り付けてください。'
      : error.message === 'Failed to fetch' ? '展開サーバーに接続できませんでした。接続を確認して再試行してください。' : error.message;
    render({ ...initial, warning: message });
  } finally {
    clearTimeout(timer);
    if (revision === requestRevision) { pending = undefined; setBusy(false); }
  }
}
$('clean-form').addEventListener('submit', (event) => { event.preventDefault(); if (!pending) void convert(); });
source.addEventListener('input', () => { invalidateResult(); clearError(); updateOptions(); });
$('keep-time').addEventListener('change', () => { if (pending) invalidateResult(); else if (current) void convert(); });
$('clear').addEventListener('click', () => { source.value = ''; invalidateResult(); clearError(); updateOptions(); source.focus(); });
$('copy').addEventListener('click', async () => {
  if (!current || current.unresolved) return;
  const value = current.url;
  const copyRevision = revision;
  try {
    await navigator.clipboard.writeText(value);
    if (copyRevision !== revision) return;
    $('copy').textContent = 'コピー済み'; announce('リンクをコピーしました。');
  } catch {
    if (copyRevision !== revision) return;
    $('output').focus(); $('output').select();
    announce('自動コピーができませんでした。選択したURLを長押し、またはコピー操作でコピーしてください。');
    $('result-status').textContent = 'URLを選択してコピーしてください。';
    $('result-status').hidden = false;
  }
});
