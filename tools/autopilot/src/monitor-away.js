'use strict';
/**
 * monitor-away.js — タブの題の件数・Mac の通知・知らせの入切（#6122・EPIC #6007 の J3）。
 *
 * 件数は作業机の「いま動けるもの」（`deskModel` の total）をそのまま使う。新しい番かは、daemon が `GET /board` の `away.turns` に
 * 載せる「番が来た時刻」で見分ける（ブラウザで決め直さない）。判断の関数はモニターへ `fn.toString()` で埋め込むので、
 * モジュールの外を参照しない。
 */
const { PHONE_HELP_HTML } = require('./monitor-phone');

/**
 * タブの題。
 * @param {number} total いま動けるものの数（探す欄で絞る前）
 * @param {boolean} blind まだ一度も読めていない
 * @returns {string}
 */
function tabTitle(total, blind) {
    return total > 0 && !blind ? '(' + total + ') 人間の番 — autopilot' : 'autopilot monitor';
}

/**
 * Mac の通知を出す番（D14: 番ごとに出す・まとめない）。
 * @param {object|null} known 前に見た番（key → 来た時刻）。null は、ページを開いて最初の回（もう来ていた番は出さない）
 * @param {Array<{key:string, issue:(number|null), at:number}>} turns
 * @param {boolean} away タブが前に出ていない
 * @returns {{known:object, show:object[]}}
 */
function macNews(known, turns, away) {
    const next = {};
    for (const t of turns) next[t.key] = t.at;
    return { known: next, show: known && away ? turns.filter((t) => known[t.key] !== t.at) : [] };
}

const AWAY_CLIENT_FNS = [tabTitle, macNews];

const AWAY_CSS = `
  /* 窓は見出しの帯の右端にそろえる（札にそろえると、スマホの幅で画面の外に出る） */
  #inbox-body > .panel-h { position: relative; }
  /* 縦に並ぶ幅では、下の欄の見出し（同じ高さに重なる帯）が窓の上に出るので、開いているあいだだけ上げる */
  #inbox-body > .panel-h:has(.aw[open]) { z-index: 3; }
  .aw > summary { list-style: none; cursor: pointer; }
  .aw > summary::-webkit-details-marker { display: none; }
  .aw[open] > summary { border-color: var(--ap-ink); }
  .aw-pop { position: absolute; z-index: 30; right: 8px; top: calc(100% + 4px); width: min(360px, calc(100vw - 48px)); background: var(--ap-surface); color: var(--ap-ink);
            border: 1px solid var(--ap-line); border-radius: var(--ap-radius-md); box-shadow: 0 6px 24px var(--ap-shadow-menu); padding: 12px;
            font-size: var(--ap-font-sm); font-weight: 400; line-height: 1.6; white-space: normal; }
  .aw-pop p { margin: 0; }
  .aw-pop .aw-sw { display: flex; flex-wrap: wrap; gap: 8px; margin: 10px 0; }
  .aw-pop .aw-sw button[aria-pressed="true"] { background: var(--ap-primary); color: var(--ap-on-solid); border-color: var(--ap-primary-line); }
  .aw-pop .aw-note { color: var(--ap-muted); font-size: var(--ap-font-xs); }
`;

/** 作業机の見出しに置く（合意した絵 tab.png の文と 2 つのボタン） */
const AWAY_HTML = `<details class="aw" id="away" data-testid="away"><summary class="chip" title="番が来たときの知らせを、入・切する">お知らせ</summary>
      <div class="aw-pop"><p>ほかの仕事をしていても、タブの数字で気づけます。</p>
      <div class="aw-sw"><button type="button" class="ibtn" data-away="mac" aria-pressed="false" data-testid="away-mac">Mac の通知を出す</button>
      <button type="button" class="ibtn" data-away="phone" aria-pressed="false" data-testid="away-phone">席を離れたら、スマホに知らせる</button></div>
      <p class="aw-note" id="awaynote" data-testid="away-note"></p>${PHONE_HELP_HTML}</div></details>`;

const AWAY_SCRIPT = `
// ---- お知らせ（monitor-away.js・#6122） ----
let macKnown = null;      // 前の回に見た番
let awayTouchAt = 0;      // さわったと最後に送った時刻
let awayTouchTimer = 0;
const macPermission = () => (window.Notification ? window.Notification.permission : 'denied');
function renderAway(d, total, blind) {
  document.title = tabTitle(total, blind);
  const a = d.away;
  document.getElementById('away').hidden = !a;
  if (!a) return;
  const press = { mac: a.mac && macPermission() === 'granted', phone: a.phone && a.canPhone };
  for (const k of ['mac', 'phone']) {
    const b = document.querySelector('[data-away="' + k + '"]');
    if (b) { b.setAttribute('aria-pressed', String(press[k])); if (k === 'phone') b.disabled = !a.canPhone; }
  }
  document.getElementById('awaynote').textContent = !a.canPhone ? 'スマホに知らせる相手が決まっていません。autopilot を担当（--assignee）を付けて起動してください。'
    : 'モニターを ' + a.idleMinutes + ' 分さわっていないときだけ、スマホに知らせます。';
  if (deskOffline || !d.updatedAt) return;
  const r = macNews(macKnown, a.turns, document.visibilityState !== 'visible');
  macKnown = r.known;
  if (press.mac) r.show.forEach((t) => showMac(t, d));
}
function showMac(t, d) {
  const it = (d.items || []).find((x) => x.issue === t.issue);
  // tag が同じものは、モニターを 2 つ開いていても 1 つになる
  const n = new window.Notification((t.issue == null ? '' : '#' + t.issue + ' ') + '番が来ました', { body: it ? it.title : '', tag: 'autopilot-' + t.key + '-' + t.at });
  n.onclick = () => { window.focus(); n.close(); };
}
async function switchAway(btn) {
  const k = btn.dataset.away;
  const on = btn.getAttribute('aria-pressed') !== 'true';
  if (k === 'mac' && on) {
    const p = macPermission() === 'default' ? await window.Notification.requestPermission() : macPermission();
    if (p !== 'granted') { toast('ブラウザの設定で、このページの通知が止められています', true, { list: false }); return; }
  }
  await runOp({ op: 'away', key: opKey('away', k), btn, body: k === 'mac' ? { mac: on } : { phone: on },
    ok: () => (k === 'mac' ? 'Mac の通知を' : 'スマホへの知らせを') + (on ? '入にしました' : '切りました'),
    onOk: (j) => { if (lastBoard && lastBoard.away) { lastBoard.away.mac = j.mac; lastBoard.away.phone = j.phone; rerender(); } } });
}
// さわったこと。押す・打つ・回すだけを数える。マウスの動きは、画面を描き直しただけでもブラウザが出すことがあるので数えない
function awayTouched(ev) {
  if (!ev.isTrusted || awayTouchTimer) return;
  awayTouchTimer = setTimeout(() => {
    awayTouchTimer = 0;
    awayTouchAt = Date.now();
    if (!deskOffline) runOp({ op: 'away', key: 'away:touch', body: { touch: true }, ok: () => null, err: () => null });
  }, Math.max(0, awayTouchAt + 20000 - Date.now()));
}
`;

const AWAY_EVENTS = `
for (const t of ['pointerdown', 'keydown', 'wheel', 'touchstart']) document.addEventListener(t, awayTouched, { passive: true, capture: true });
document.getElementById('away').addEventListener('click', (ev) => { const b = ev.target.closest('[data-away]'); if (b) switchAway(b); });
document.addEventListener('click', (ev) => { const a = document.getElementById('away'); if (a.open && !a.contains(ev.target)) a.open = false; });
// 押したボタンは送っているあいだ押せなくなり、フォーカスが外れるので、ページ全体で受ける
document.addEventListener('keydown', (ev) => { const a = document.getElementById('away'); if (ev.key === 'Escape' && a.open) { a.open = false; a.querySelector('summary').focus(); } });
`;

module.exports = { tabTitle, macNews, AWAY_CLIENT_FNS, AWAY_CSS, AWAY_HTML, AWAY_SCRIPT, AWAY_EVENTS };
