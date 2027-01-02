'use strict';
/**
 * monitor-flow-view.js — 右の「EPIC の流れ」の見た目と、Issues の表との切りかえ（#6029・EPIC #5985）。
 *
 * monitor.js の HTML に差しこむ CSS と、ページのスクリプトの断片（文字列）。段・番・言葉・順番は monitor-flow.js の
 * 純粋関数（`flowModel`）が決め、ここでは HTML にするだけ。カードにはボタンを置かない（人間がすることは作業机で押す）。
 * 題名・本文は `esc` / `linkIssueRefs` / `tipTitle` を通してから HTML に入れる（#2903）。
 */

const FLOW_CSS = `
  /* ---- EPIC の流れ: 4 つの段の列（#6029・docs/autopilot/design-system.md） ---- */
  #flow[hidden], #boardview[hidden] { display: none; }
  .rv { display: inline-flex; gap: 4px; }
  .rv .chip { padding: 2px 12px; min-height: 26px; }
  .fl { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); min-height: 100%; }
  .fl-st { min-width: 0; padding: 10px; border-left: 1px solid var(--ap-line); }
  .fl-st:first-child { border-left: 0; }
  .fl-st h3 { display: flex; justify-content: space-between; margin: 0 0 8px; font-size: var(--ap-font-md); font-weight: 700; }
  .fl-st h3 span { color: var(--ap-muted); font-weight: 400; }
  .fl-st .fy-fold > summary { padding: 6px 2px; font-weight: 600; }
  .fl-cd { margin: 0 0 8px; padding: 8px 10px; border: 1px solid var(--ap-line); border-radius: var(--ap-radius-md); background: var(--ap-surface); min-width: 0; }
  .fl-cd.hum { padding: 7px 9px; border: 2px solid var(--ap-human); }
  .fl-hd { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 8px; font-size: var(--ap-font-sm); }
  .fl-cd .tt { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow: hidden; margin: 4px 0;
               font-size: var(--ap-font-md); font-weight: 600; line-height: 1.5; overflow-wrap: anywhere; }
  .fl-now { font-size: var(--ap-font-sm); color: var(--ap-ink-2); overflow-wrap: anywhere; }
  .fl .ilink { color: inherit; text-decoration: underline; text-underline-offset: 2px; }
  .fl-note { margin: 0 0 8px; padding: 6px 8px; font-size: var(--ap-font-sm); color: var(--ap-notice); background: var(--ap-notice-wash); border-radius: var(--ap-radius-sm); }
  .fl-note a { color: inherit; }
  .fl-gone { margin: 0 0 8px; font-size: var(--ap-font-xs); color: var(--ap-muted); }
  .fl-st summary .fl-gone { margin: 0; font-weight: 400; }
  .fl-at { display: inline-block; margin-right: 8px; }
  @media (max-width: 899px) {
    .fl { grid-template-columns: minmax(0, 1fr); }
    .fl-st { border-left: 0; border-top: 1px solid var(--ap-line); }
    .fl-st:first-child { border-top: 0; }
    .rv .chip { min-height: 32px; }
  }
`;

const FLOW_SCRIPT = String.raw`
const RIGHT_KEY = 'autopilot:rightView';
let rightView = 'flow';    // 右に出すもの: 'flow'（EPIC の流れ）か 'table'（Issues の表）
try { if (localStorage.getItem(RIGHT_KEY) === 'table') rightView = 'table'; } catch (e) { /* storage 不可でも動く */ }
let lastFlowHtml = '';
// 探す文字があるあいだは表を出す。流れに載らない小さなタスクや子も探せるように
const shownRight = () => (String(findQuery() || '').trim() ? 'table' : rightView);
function setRightView(next) {
  rightView = next;
  try { localStorage.setItem(RIGHT_KEY, next); } catch (e) { /* storage 不可でも動く */ }
  if (next === 'flow') document.getElementById('q').value = ''; // 探したままでは流れに戻れない
  rerender();
}
const FLOW_STAGES = ['設計', '作る', '受け入れ確認', 'リリース'];
const FLOW_WHO = { human: ['人間の番', 'c-human'], ai: ['AI の番', 'c-ai'], wait: ['待ち', 'c-idle'], done: ['済み', 'c-done'] };
// 本番へのデプロイが失敗したときの、見に行く先（P1）。「小さなタスクのいま」でも使う
const deployLinks = (c) => (c.links || []).map((l) => ' <a class="ilink fl-at" data-testid="deploy-link" href="' + esc(l.url) + '" target="_blank" rel="noopener">' + esc(l.label) + '</a>').join('');
function flowCard(c) {
  const who = FLOW_WHO[c.who];
  return '<div class="fl-cd' + (c.who === 'human' ? ' hum' : '') + '" data-testid="flow-card" data-issue="' + c.issue + '" data-who="' + c.who + '">'
    + '<div class="fl-hd"><span class="kind ' + who[1] + '">' + who[0] + '</span>' + ilink(c.issue, c.url) + '</div>'
    + tipTitle('div', 'b:flow-' + c.issue, { issue: c.issue, title: c.title, status: c.status, note: '' }, shortTitle(c.title))
    + '<div class="fl-now">' + lr(c.now) + deployLinks(c) + '</div></div>';
}
function flowHtml(d) {
  const read = deskReadNote(d, deskOffline);
  const m = flowModel({ board: d, desk: lastDesk, blocked: deskBlocked, today: deskToday() });
  const blind = Boolean(read && read.blind);
  const unread = blind ? '<div class="empty">' + esc(read.text) + '</div>' : '';
  // 板をまだ読めていなくても、マージしたものは autopilot の控えにある（D76）。ほかの段は、空だと見えないように出さない
  if (blind && !m.stages[3].count && !m.past.length) return unread;
  const o = d.designOrder;
  const known = o && Array.isArray(o.numbers);
  const note = o && m.orderUnknown ? '<div class="fl-note" role="status" data-testid="flow-order-note">' + (known ? '設計の順番を読めていません。前に読めた順で出しています' : '設計の順番を読めていません')
    + '（<a href="' + esc(o.url) + '" target="_blank" rel="noopener">GitHub のビュー</a>）</div>' : '';
  return unread + '<div class="fl">' + m.stages.map((s, i) => {
    if (blind && i !== 3) return '';
    const key = 'flow' + i;
    // 設計の順番は、次に何を設計するかを決める所。リリースの待ちは、マージしたものが本番へ出るのを見る所。どちらも、はじめから開いておく
    const open = deskFolds[key] == null ? i === 0 || i === 3 : deskFolds[key];
    const label = i === 0 ? '設計を待っている（' + (known ? 'ビューの順' : '番号の順') + '）' : '待っている';
    return '<div class="fl-st" data-testid="flow-stage" data-stage="' + i + '"><h3>' + FLOW_STAGES[i] + '<span>' + (blind ? '—' : s.count) + '</span></h3>'
      + s.on.map(flowCard).join('') + (i === 0 ? note : '') + (i === 3 && m.doneNote ? '<div class="fl-gone" data-testid="flow-gone">' + esc(m.doneNote) + '</div>' : '')
      + (s.wait.length ? '<details class="fy-fold" data-fold="' + key + '" data-testid="flow-wait"' + (open ? ' open' : '') + '><summary>' + label + ' · ' + s.wait.length + '</summary>'
        + s.wait.map(flowCard).join('') + '</details>' : '')
      + (i === 3 && m.past.length ? '<details class="fy-fold" data-fold="past" data-testid="flow-past"' + (deskFolds.past ? ' open' : '') + '><summary>前に済んだもの · ' + m.past.length + ' <span class="fl-gone">済んでから ' + finishedDays() + ' 日で消えます</span></summary>'
        + m.past.map(flowCard).join('') + '</details>' : '') + '</div>';
  }).join('') + '</div>';
}
// 済みを、見えている画面で出したら、見た日を daemon に残す（D3・#6031）。たたんだ欄・閉じた作業机・表を出しているあいだは、見たことにしない
const seenSent = new Set(); // 開き直してもう一度済んだものは、別に送る
const seenKey = (f) => f.issue + ':' + f.doneAt;
function markFinishedSeen(d, shown) {
  if (document.visibilityState !== 'visible' || deskOffline || busyOps.has('finished/seen')) return;
  const today = deskToday();
  const flow = shown === 'flow';
  const small = deskFolds.small !== false && (inboxOpen || !wideLayout()) && !String(findQuery() || '').trim();
  const rows = finishedRows(d, today).filter((f) => f.view.state === 'done' && !f.seenOn && !seenSent.has(seenKey(f)) && (f.size === 'epic' ? flow : small));
  if (!rows.length) return;
  for (const f of rows) seenSent.add(seenKey(f)); // 送れなかったら、5 秒ごとではなく 5 分おいて送り直す
  runOp({ op: 'finished/seen', query: { issues: rows.map((f) => f.issue).join(','), date: today }, body: {}, ok: () => null, err: () => null,
    onErr: () => setTimeout(() => { for (const f of rows) seenSent.delete(seenKey(f)); }, 300000) });
}
function renderRight(d) {
  const shown = shownRight();
  markFinishedSeen(d, shown);
  const flow = document.getElementById('flow');
  flow.hidden = shown !== 'flow';
  document.getElementById('boardview').hidden = shown !== 'table';
  document.getElementById('righttitle').textContent = shown === 'flow' ? 'EPIC の流れ' : 'Issues';
  document.getElementById('flowhint').hidden = shown !== 'flow';
  document.getElementById('boardcount').hidden = shown !== 'table';
  for (const v of ['flow', 'table']) document.getElementById('right-' + v).setAttribute('aria-pressed', String(shown === v));
  if (shown !== 'flow') return;
  const html = flowHtml(d);
  if (html === lastFlowHtml) return;
  flow.innerHTML = html;
  lastFlowHtml = html;
}
`;

module.exports = { FLOW_CSS, FLOW_SCRIPT };
