'use strict';
/**
 * monitor-design-queue-view.js — 作業机の「次に設計する EPIC」の見た目と［同期］（#6124・EPIC #6012）。
 *
 * monitor.js の HTML に差しこむ CSS と、ページのスクリプトの断片（文字列）。並びと言葉は monitor-design-queue.js の
 * 純粋関数が決め、ここでは HTML にするだけ。題名は `tipTitle`、ほかは `esc` を通してから HTML に入れる（#2903）。
 */

const DESIGN_QUEUE_CSS = `
  /* ---- 作業机: 次に設計する EPIC（#6124・docs/autopilot/design-system.md） ---- */
  .dq { border-bottom: 1px solid var(--ap-line-soft); }
  .dq-head { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; padding: 12px 16px 10px; border-bottom: 1px solid var(--ap-line-soft); font-size: var(--ap-font-sm); color: var(--ap-ink-2); }
  .dq-head h3 { flex: 1 0 100%; margin: 0; font-size: var(--ap-font-md); font-weight: 700; color: var(--ap-ink); }
  .dq-head .ibtn { min-height: 34px; text-decoration: none; }
  .dq-empty { padding: 10px 16px; font-size: var(--ap-font-sm); color: var(--ap-muted); border-bottom: 1px solid var(--ap-line-soft); }
  /* 札の中で、ここだけは長い文が入る（いつ始まるかまで読めるように折り返す・#6229）。角の 9px は 1 行の高さの半分で、1 行なら .kind の丸い形と同じ */
  .dk-meta > .kind.dq-ahead { flex: 0 1 auto; min-width: 0; white-space: normal; overflow-wrap: anywhere; border-radius: 9px; }
  @media (max-width: 899px) { .dq-head .ibtn { min-height: 36px; } }
`;

const DESIGN_QUEUE_SCRIPT = String.raw`
const DESIGN_QUEUE_TOP = 3; // はじめから見せる数。残りは「このあと」にたたむ
function designQueueRow(r, top) {
  const ask = r.ahead ? r.ahead.ask : r.ask; // 相談中の［ストーリーの案まで頼む］（#6141）
  return '<div class="dk-row" data-testid="design-queue-row" data-issue="' + r.issue + '"><div class="dk-title">'
    + tipTitle('span', 'q:' + r.issue, { issue: r.issue, title: r.title, status: r.status, note: '' }, shortTitle(r.title)) + '</div>'
    + '<div class="dk-meta">' + ilink(r.issue, r.url) + (r.place ? '<span class="dk-now">' + esc(r.place) + '</span>' : '')
    // やめた・閉じられた設計の作りかけ（#6137）
    + (r.kept ? '<span class="kind c-idle" data-testid="design-kept">作りかけあり（' + esc(r.kept.label) + '）</span>' + (r.kept.hostBack ? '<span class="kind c-human">ホストの結果が届いています</span>' : '') : '')
    + (r.ahead ? '<span class="kind dq-ahead ' + (r.ahead.state === 'ready' ? 'c-done' : 'c-ai') + '" data-testid="design-ahead" data-state="' + r.ahead.state + '">' + esc(r.ahead.note) + '</span>' : '')
    // 押せないわけ。全部の行に同じもの（slot）は、並びの上に 1 回だけ出す
    + (ask && ask.why && ask.code !== 'slot' ? '<span class="small" data-testid="design-ask-why">' + esc(ask.why) + '</span>' : '')
    + '<span class="acts-r">' + (r.ahead && !ask ? '' : designAskBtn(r.issue, top && !ask, ask ? ask.label : r.kept ? '続きから頼む' : '', ask && ask.why))
    + (r.ahead ? designStopBtns(r.issue) : asideBtn(r, 'queue')) + '</span></div>' + designAskConfirm(r.issue) + '</div>';
}
// 並びは右の「EPIC の流れ」と同じ flowModel から取る。板をまだ読めていないあいだは出さない（「ありません」と言わない）
function designQueueHtml(d) {
  const read = deskReadNote(d, deskOffline);
  if (read && read.blind) return '';
  const all = flowModel({ board: d, desk: lastDeskAll, blocked: deskBlocked, today: deskToday() }).design;
  const finding = Boolean(String(findQuery() || '').trim());
  const rows = finding ? all.filter((r) => matchesQuery(r, findQuery())) : all;
  if (finding && !rows.length) return '';
  const o = d.designOrder;
  const note = designOrderNotes(o, { rows: all, now: Date.now() });
  const top = finding ? rows : rows.slice(0, DESIGN_QUEUE_TOP);
  const rest = rows.slice(top.length);
  const slot = rows.find((r) => !r.ahead && r.ask && r.ask.code === 'slot');
  return '<section class="dq" data-testid="design-queue" aria-label="次に設計する EPIC"><div class="dq-head"><h3>次に設計する EPIC</h3>'
    + (o ? '<button type="button" class="ibtn" data-act="design-sync" data-op-key="design-order/sync" data-testid="design-queue-sync" title="GitHub のビューの順番を、いま読み直す">同期</button>'
      + '<a class="ibtn" href="' + esc(o.url) + '" target="_blank" rel="noopener" data-testid="design-queue-link" title="GitHub のビューを開く。並べかえたら、［同期］を押す">GitHub で並べかえる</a>' : '')
    + (note.read ? '<span data-testid="design-queue-read">' + esc(note.read) + '</span>' : '') + '</div>'
    + (note.problem ? '<div class="dk-note" role="status" data-testid="design-queue-problem">' + esc(note.problem) + '</div>' : '')
    + (note.empty ? '<div class="dq-empty" data-testid="design-queue-empty">' + esc(note.empty) + '</div>' : '')
    + (slot ? '<div class="dk-note" role="status" data-testid="design-queue-slot">' + esc(slot.ask.why) + '</div>' : '')
    + top.map((r) => designQueueRow(r, r === all[0])).join('') // いちばん上だけ目立つ形（D27）
    + (rest.length ? '<details class="fy-fold" data-fold="designRest" data-testid="design-queue-rest"' + (deskFolds.designRest ? ' open' : '') + '><summary>このあと · ' + rest.length + '</summary>'
      + rest.map((r) => designQueueRow(r, false)).join('') + '</details>' : '') + '</section>';
}
async function syncDesignQueue(btn) {
  await runOp({ op: 'design-order/sync', btn, body: {}, ok: (j) => (j.recent ? 'いま読んだばかりの順番です。並べかえたあとなら、少し待ってからもう一度押してください' : 'GitHub のビューの順番を読み直しました'),
    err: (m) => 'GitHub のビューの順番を読み直せませんでした: ' + m });
  await refresh();
}
`;

module.exports = { DESIGN_QUEUE_CSS, DESIGN_QUEUE_SCRIPT };
