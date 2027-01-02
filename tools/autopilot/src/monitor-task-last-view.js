'use strict';
// SPDX-License-Identifier: MIT
/**
 * monitor-task-last-view.js — 定期タスクの用意ができたあと、最後に人間かホストがすることを見る窓の見た目（#6138・D46）。
 *
 * monitor.js の HTML に差しこむ CSS・窓の枠・ページのスクリプトの断片（文字列）。中身は monitor-task-last.js の `taskLastView` が決める。
 * AI の書いた文は `esc` か `lr` を通してから HTML に入れる。済ませたことは Issue のコメントに残るが、ゴーサインではない（🙋 は変えない）。
 */

const TASK_LAST_CSS = `
  /* ---- 定期タスクの、最後に人間かホストがすること（#6138） ---- */
  #tasklastmodal { position: fixed; inset: 0; background: var(--ap-overlay); display: none; align-items: center; justify-content: center; z-index: 55; }
  #tasklastmodal.open { display: flex; }
  #tasklastmodal .mbox { width: min(94vw, 720px); max-height: 96vh; }
  #tasklastbody { padding: 12px 18px 16px; overflow: auto; font-size: var(--ap-font-md); line-height: 1.6; }
  #tasklastbody h3 { margin: 4px 0 2px; font-size: var(--ap-font-lg); line-height: 1.4; }
  #tasklastbody h4 { margin: 14px 0 2px; font-size: var(--ap-font-md); }
  #tasklastbody p { margin: 0; overflow-wrap: anywhere; }
  #tasklastbody .tl-w { white-space: pre-wrap; }
  #tasklastbody .tl-old { margin-top: 8px; padding-top: 8px; border-top: 1px solid var(--ap-line-soft); color: var(--ap-ink-2); }
  #tasklastbody .tl-acts { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 14px; }
  #tasklastbody .tl-acts button { min-height: 40px; padding: 6px 16px; font-size: var(--ap-font-md); }
  #tasklastbody .small { color: var(--ap-muted); font-size: var(--ap-font-sm); }
  #tasklastbody a { color: var(--ap-link); }
`;

const TASK_LAST_MODAL_HTML = `<div id="tasklastmodal" data-testid="task-last"><div class="mbox" role="dialog" aria-modal="true" aria-labelledby="tasklasttitle">
  <div id="tasklastbody"></div>
</div></div>`;

const TASK_LAST_SCRIPT = String.raw`
let tlOpen = null;         // 窓を開いている Issue
let tlCopied = {};         // コピーした「Issue:回」
let tlHtml = '';
let tlShown = null;        // 描いた中身。押したときは、届いていてもまだ描いていない用意ではなく、これを使う
let tlBack = null;
const taskLastRow = (issue) => ((lastTasks && lastTasks.issues) || []).find((r) => r.issue === issue);
const taskLastOf = (issue) => taskLastView(taskLastRow(issue));
function taskLastHtml(issue, v) {
  const close = '<button type="button" class="ibtn" data-act="tl-close" data-testid="task-last-close">' + (v ? 'あとで' : '閉じる') + '</button>';
  if (!v) return '<h3 id="tasklasttitle" tabindex="-1">もう、することはありません</h3><p>済ませたか、タスクが終わっています。</p><div class="tl-acts">' + close + '</div>';
  const host = v.who === 'host';
  const row = taskLastRow(issue);
  const link = (x) => (safeHref(x) === '#' ? lr(x) : '<a href="' + esc(safeHref(x)) + '" target="_blank" rel="noopener">' + esc(x) + '</a>');
  const made = (r) => '<p class="small">' + Number(r.run) + ' 回目 · ' + taskTime(r.at, Date.now()) + '</p><p class="tl-w">' + lr(r.summary) + '</p>' + (r.made.length ? '<p>作ったもの: ' + r.made.map(link).join('・') + '</p>' : '');
  const copied = tlCopied[issue + ':' + v.run];
  const main = 'vbtn a-check';
  return '<span class="kind a-hand">' + (host ? 'ホストの Claude がすること' : '人間がすること') + '</span><h3 id="tasklasttitle" tabindex="-1" data-testid="task-last-what">' + lr(v.what) + '</h3>'
    + '<p>定期タスク ' + ilink(issue, repoUrl + '/issues/' + issue) + '　' + esc(v.title) + '</p>'
    + '<h4>用意できたもの</h4><div data-testid="task-last-made">' + made(v.rows[0]) + '</div>'
    + (v.rows.length > 1 ? '<h4>前の用意（まだ済ませていないもの）</h4>' + v.rows.slice(1).map((r) => '<div class="tl-old" data-testid="task-last-old">' + made(r) + '</div>').join('') : '')
    + (v.more ? '<p class="small">ほかに ' + v.more + ' 回分が、Issue のコメントにあります。</p>' : '')
    + (host ? '<h4>ホストの Claude に貼る文</h4><pre class="tk-paste" tabindex="0" data-testid="task-last-paste">' + esc(v.paste) + '</pre>' : '')
    + '<div class="tl-acts">' + (host ? '<button type="button" class="' + main + '" data-act="tl-copy" data-issue="' + issue + '">' + (copied ? 'もう一度コピーする' : '文をコピーする') + '</button>' : '')
    + '<button type="button" class="' + (host ? 'ibtn' : main) + '" data-act="tl-done" data-issue="' + issue + '" data-op-key="' + opKey('tasks/last-done', issue) + '" data-testid="task-last-done">' + (host ? '渡した' : '済ませた') + '</button>' + close + '</div>'
    + '<p class="small">「' + (host ? '渡した' : '済ませた') + '」を押すと、ここに出ている用意が全部済みになり、Issue に記録が残ります。' + (row.type === 'at' ? '1 回だけのタスクなので、Issue も閉じます。' : '次の予定は変わりません。') + '</p>';
}
function renderTaskLast() {
  if (tlOpen == null) return;
  tlShown = taskLastOf(tlOpen);
  const html = taskLastHtml(tlOpen, tlShown);
  if (html === tlHtml) return;
  const el = document.getElementById('tasklastbody');
  const a = document.activeElement;
  const act = a && el.contains(a) && a.dataset ? a.dataset.act || 'title' : null;
  const top = el.scrollTop;
  el.innerHTML = html;
  tlHtml = html;
  el.scrollTop = top;
  if (act) (el.querySelector('[data-act="' + act + '"]') || document.getElementById('tasklasttitle')).focus();
}
function closeTaskLast() {
  if (tlOpen == null) return;
  const back = document.querySelector('#inbox-wait [data-act="tl-open"][data-issue="' + tlOpen + '"]') || tlBack;
  tlOpen = null; tlHtml = ''; tlShown = null;
  document.getElementById('tasklastmodal').classList.remove('open');
  if (back && back.focus) back.focus();
}
async function taskLastAction(act, issue, t) {
  if (act === 'tl-close') { closeTaskLast(); return; }
  if (act === 'tl-open') {
    tlOpen = issue; tlHtml = ''; tlBack = t;
    renderTaskLast();
    document.getElementById('tasklastmodal').classList.add('open');
    document.getElementById('tasklasttitle').focus();
    return;
  }
  const v = issue === tlOpen ? tlShown : null;
  if (!v) { renderTaskLast(); return; }
  if (act === 'tl-copy') {
    if (!await copyText(v.paste)) return;
    toast('コピーしました。ホストの Claude に貼ってください');
    tlCopied[issue + ':' + v.run] = true;
    renderTaskLast();
    return;
  }
  // 描いたあとに次の用意が届いていることがある。見えていた回までを送る
  const r = await runOp({ op: 'tasks/last-done', issue, btn: t, key: opKey('tasks/last-done', issue), body: { issue, run: v.run },
    ok: (j) => '#' + issue + ' の番を済みにしました' + (j.closed ? '。Issue も閉じました' : ''), err: (m) => m });
  if (r) closeTaskLast();
  refresh();
}
`;

const TASK_LAST_EVENTS = String.raw`
document.getElementById('tasklastmodal').addEventListener('click', (ev) => { if (ev.target.id === 'tasklastmodal') closeTaskLast(); });
`;

module.exports = { TASK_LAST_CSS, TASK_LAST_MODAL_HTML, TASK_LAST_SCRIPT, TASK_LAST_EVENTS };
