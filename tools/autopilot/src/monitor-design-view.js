'use strict';
/**
 * monitor-design-view.js — 作業机の「設計中」の枠と［設計を頼む］の見た目（#6126・EPIC #6012）。
 *
 * monitor.js の HTML に差しこむ CSS と、ページのスクリプトの断片（文字列）。だれの番か・段・いまの様子の文は design.js の
 * `designView` が決め、板の item の `design` に載って届く。ここでは HTML にするだけ（番を決め直さない）。
 * 案の文は AI が書いたものなので、どれも `esc` を通してから HTML に入れる（#2903）。
 */

const DESIGN_CSS = `
  /* ---- 作業机: 設計中の EPIC（#6126・docs/autopilot/design-system.md） ---- */
  .dsg { display: flex; flex-direction: column; gap: 10px; padding: 14px 16px; border-bottom: 1px solid var(--ap-line); min-width: 0; }
  .dsg-head { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 8px; min-width: 0; font-size: var(--ap-font-md); }
  .dsg-head .dk-title { min-width: 0; font-weight: 700; overflow-wrap: anywhere; }
  .dsg-stages { display: flex; flex-wrap: wrap; gap: 6px; margin: 0; padding: 0; list-style: none; }
  .dsg-stages li { padding: 5px 12px; border: 1px solid var(--ap-line); border-radius: 6px; font-size: var(--ap-font-sm); color: var(--ap-ink-2); background: var(--ap-surface); }
  .dsg-stages li[data-state="now"] { border-color: var(--ap-human); background: var(--ap-human-wash); color: var(--ap-human); font-weight: 700; }
  .dsg-stages li[data-state="done"] { color: var(--ap-done); }
  .dsg-note { padding: 8px 12px; border-radius: 6px; font-size: var(--ap-font-sm); background: var(--ap-ai-wash); color: var(--ap-ai); overflow-wrap: anywhere; }
  .dsg-note.human { background: var(--ap-human-wash); color: var(--ap-human); }
  .dsg-page { display: flex; flex-direction: column; padding: 12px 16px; border: 1px solid var(--ap-line); border-radius: 8px; background: var(--ap-surface-2); min-width: 0; }
  .dsg-page h4 { margin: 0 0 4px; font-size: var(--ap-font-md); }
  .dsg-page p { margin: 0; font-size: var(--ap-font-md); overflow-wrap: anywhere; }
  .dsg-page .small { font-size: var(--ap-font-sm); }
  .dsg-page p + .dsg-item { margin-top: 8px; }
  .dsg-head > .ilink { color: inherit; text-decoration: underline; text-underline-offset: 2px; }
  .dsg-item { display: flex; flex-direction: column; gap: 4px; padding: 10px 0; border-top: 1px solid var(--ap-line-soft); font-size: var(--ap-font-sm); overflow-wrap: anywhere; }
  .dsg-item b { font-size: var(--ap-font-md); font-weight: 600; }
  .dsg-item ul { margin: 0; padding-left: 20px; }
  .dsg-item .small, .dsg-page > .small { color: var(--ap-ink-2); }
  .dq .dk-meta .vbtn.a-check { font-size: var(--ap-font-md); min-height: 36px; padding: 6px 16px; }
`;

const DESIGN_SCRIPT = String.raw`
let designAsking = null; // 「ほかで設計が進んでいます」と知らせている行 { issue, owner }
function designAskBtn(issue, strong, label) {
  const key = opKey('design/ask', issue);
  return '<button type="button" class="' + (strong ? 'vbtn a-check' : 'ibtn') + '" data-act="design-ask" data-issue="' + issue + '" data-op-key="' + key + '" data-testid="design-ask"'
    + (busyOps.has(key) ? ' disabled' : '') + ' title="コンテナの AI が、ストーリーの案を作り始める。GitHub の Issue は書きかえない">' + esc(label || '設計を頼む') + '</button>';
}
// 頼む前の知らせ（D29）。だれが進めているかを見てから、頼むかを選ぶ
function designAskConfirm(issue) {
  if (!designAsking || designAsking.issue !== issue) return '';
  return '<div class="fy-confirm" role="status" data-testid="design-ask-confirm"><span>' + lr(designAsking.owner) + '。ここで頼むと、別に設計を始めます。</span><span class="cbtns">'
    + '<button type="button" class="vbtn a-start" data-act="design-ask-seen" data-issue="' + issue + '" data-op-key="' + opKey('design/ask', issue) + '">それでも頼む</button>'
    + '<button type="button" class="ibtn" data-act="design-ask-cancel">やめる</button></span></div>';
}
function designDraftHtml(v) {
  const d = v.draft;
  const label = (v.stages.find((s) => s.key === v.stage) || {}).label || '';
  const row = (x, more) => '<div class="dsg-item" data-testid="design-item" data-id="' + esc(x.id) + '"><b>' + esc(x.id) + '　' + lr(x.text) + '</b>' + (more || '')
    + '<span class="small">前の決め: ' + lr(x.earlier) + '</span></div>';
  const options = (q) => '<ul>' + q.options.map((o, i) => '<li>' + lr(o) + (i === q.recommend ? '（おすすめ）' : '') + '</li>').join('') + '</ul>';
  return '<div class="dsg-page" data-testid="design-draft"><h4>' + esc(label) + 'の案</h4><p>' + lr(d.summary) + '</p>'
    + d.items.map((x) => row(x)).join('') + (d.questions || []).map((q) => row(q, options(q))).join('')
    + '<p class="small" data-testid="design-draft-note">いまは、案を読めるところまでです。ここから答えを送ることは、まだできません。続きは、セッションの /epic-design で進めてください。</p></div>';
}
// 設計中の EPIC を 1 つずつ。人間の番 → AI の番の順
function designCardsHtml(d) {
  const read = deskReadNote(d, deskOffline);
  if (read && read.blind) return '';
  const finding = String(findQuery() || '').trim();
  const list = (d.items || []).filter((it) => it.design && (!finding || matchesQuery(it, findQuery())));
  const rank = { human: 0, ai: 1, done: 2 };
  return list.sort((a, b) => rank[a.design.turn] - rank[b.design.turn] || a.issue - b.issue).map((it) => {
    const v = it.design;
    const tone = { human: 'c-human', ai: 'c-ai', done: 'c-done' }[v.turn];
    return '<section class="dsg" id="design-' + it.issue + '" tabindex="-1" data-testid="design-card" data-issue="' + it.issue + '" data-turn="' + v.turn + '" aria-label="設計中の EPIC #' + it.issue + '">'
      + '<div class="dsg-head"><span class="kind ' + tone + '" data-testid="design-who">' + esc(v.who) + '</span>' + ilink(it.issue, it.url)
      + '<span class="dk-title">' + tipTitle('span', 'd:' + it.issue, { issue: it.issue, title: it.title, status: it.status, note: '' }, shortTitle(it.title)) + '</span></div>'
      + '<ol class="dsg-stages" aria-label="設計の段">' + v.stages.map((s) => '<li data-stage="' + s.key + '" data-state="' + s.state + '"' + (s.state === 'now' ? ' aria-current="step"' : '') + '>'
        + (s.state === 'done' ? '✓ ' : '') + esc(s.label) + '</li>').join('') + '</ol>'
      + '<div class="dsg-note' + (v.turn === 'human' ? ' human' : '') + '" role="status" data-testid="design-note">' + lr(v.note) + '</div>'
      + (v.again ? '<div class="dk-acts">' + designAskBtn(it.issue, true, 'もう一度頼む') + '</div>' : '')
      + (v.draft ? designDraftHtml(v) : '') + '</section>';
  }).join('');
}
async function askDesign(issue, btn, seen) {
  const body = seen ? { issue, seen } : { issue };
  // ほかで設計が進んでいるときは失敗ではない。行の中の知らせだけを出す
  const run = () => opPost(opUrl('design/ask', { issue }), body).catch((e) => {
    if (e && e.body && e.body.code === 'owner') return { owner: e.body.owner };
    throw e;
  });
  await runOp({ op: 'design/ask', issue, btn, run,
    ok: (j) => j.owner ? '' : '#' + issue + ' の設計を頼みました。' + (j.waiting ? 'AI の手が空くと、自動で始まります' : 'AI がストーリーの案を作り始めます'),
    onOk: (j) => { designAsking = j.owner ? { issue, owner: j.owner } : null; },
    err: (m) => '#' + issue + ' の設計を頼めませんでした: ' + m });
  rerender();
  await refresh();
}
function askDesignSeen(issue, btn) { return askDesign(issue, btn, designAsking && designAsking.issue === issue ? designAsking.owner : null); }
function cancelDesignAsk() { designAsking = null; rerender(); }
function openDesign(issue) {
  const el = document.getElementById('design-' + issue);
  if (el) { el.scrollIntoView({ block: 'start' }); el.focus({ preventScroll: true }); }
}
`;

module.exports = { DESIGN_CSS, DESIGN_SCRIPT };
