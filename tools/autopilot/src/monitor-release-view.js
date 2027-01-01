'use strict';
// SPDX-License-Identifier: MIT
/**
 * monitor-release-view.js — 作業机の［確かめる］で開く、確認の画面の窓（#6075・EPIC #6006 の B1）。
 *
 * monitor.js の HTML に差しこむ CSS・窓の枠・ページのスクリプトの断片（文字列）。中身は `GET /release-check/page`
 * （確認ページのテンプレート）を iframe に出す。iframe は `allow-same-origin` を付けず、モニターの合言葉に届かないようにする。
 */

const RELEASE_VIEW_CSS = `
  /* ---- 確認の画面の窓（#6075・docs/autopilot/design-system.md） ---- */
  #relview { position: fixed; inset: 0; z-index: 55; display: none; flex-direction: column; background: var(--ap-bg); }
  #relview.open { display: flex; }
  #relview .rv-top { display: flex; flex-wrap: wrap; gap: 8px 12px; align-items: center; justify-content: space-between; padding: 8px 12px;
    background: var(--ap-surface); border-bottom: 1px solid var(--ap-line); }
  #relview .rv-top .ibtn { min-height: 32px; padding: 4px 12px; font-size: var(--ap-font-sm); }
  #relview .rv-top a { color: var(--ap-link); font-size: var(--ap-font-sm); }
  #relviewframe { flex: 1 1 auto; width: 100%; min-height: 0; border: 0; background: var(--ap-bg); }
`;

const RELEASE_VIEW_HTML = `<div id="relview" role="dialog" aria-modal="true" aria-label="確認の画面" data-testid="release-view">
  <div class="rv-top"><button type="button" class="ibtn" id="relviewback" data-testid="release-view-close">← 作業机に戻る</button>
    <a id="relviewpage" target="_blank" rel="noopener" data-testid="release-view-page" hidden>claude.ai の確認ページを開く ↗</a></div>
  <iframe id="relviewframe" title="確認の画面" sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox" referrerpolicy="no-referrer" src="about:blank"></iframe>
</div>`;

const RELEASE_VIEW_SCRIPT = String.raw`
let relViewIssue = null;
function openReleaseView(issue) {
  const it = findItem(issue) || {};
  const page = it.releasePageUrl ? safeHref(it.releasePageUrl) : '#';
  const link = document.getElementById('relviewpage');
  link.hidden = page === '#';
  link.href = page;
  relViewIssue = issue;
  // 手で固定した色だけを渡す。ふだんは、中の画面も OS の色に従う
  const theme = (document.documentElement.dataset || {}).theme;
  document.getElementById('relviewframe').src = '/release-check/page?issue=' + issue + (theme ? '&theme=' + encodeURIComponent(theme) : '');
  document.getElementById('relview').classList.add('open');
  document.getElementById('relviewback').focus();
}
function closeReleaseView() {
  if (relViewIssue == null) return;
  const issue = relViewIssue;
  relViewIssue = null;
  document.getElementById('relview').classList.remove('open');
  document.getElementById('relviewframe').src = 'about:blank';
  // 開いた行に戻る。行が描き直されていることがあるので、番号で探す
  const back = document.querySelector('#inbox-wait [data-testid="inbox-action"][data-issue="' + issue + '"]') || document.querySelector('#inbox-wait [data-act="rowmenu"][data-issue="' + issue + '"]');
  if (back) back.focus();
}
// 中の画面で Esc を押したとき。ほかの窓からのものは聞かない
function releaseViewMessage(ev) {
  if (relViewIssue == null || ev.source !== document.getElementById('relviewframe').contentWindow) return;
  if (ev.data && ev.data.type === 'autopilot:close') closeReleaseView();
}
`;

/** ページのイベントの断片（起動の所に差しこむ） */
const RELEASE_VIEW_EVENTS = String.raw`
document.getElementById('relviewback').onclick = closeReleaseView;
window.addEventListener('message', releaseViewMessage);
`;

module.exports = { RELEASE_VIEW_CSS, RELEASE_VIEW_HTML, RELEASE_VIEW_SCRIPT, RELEASE_VIEW_EVENTS };
