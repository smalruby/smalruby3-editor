'use strict';
/**
 * monitor-learn-tasks.js — モニターの「学び」と「タスク」の欄（EPIC #2384 の M6 / R1 / E1）。
 *
 * monitor.js の HTML に埋め込む部品だけを持つ（自己完結・外部リソースなし）。
 * `/learnings` と `/tasks` は daemon の手元のファイルとメモリの控えを読むだけで GitHub に触らないので、
 * ボードと同じ 5 秒の poll で読んでよい。GitHub に触るのはボタンを押したときだけ
 * （PR を作る worker の起動・CI を確かめてマージ）。
 */

const LEARN_TASKS_CSS = `
  #learntasks { margin: 1rem 0; display: grid; gap: .6rem; grid-template-columns: repeat(auto-fit, minmax(22rem, 1fr)); }
  #learntasks details { border: 1px solid var(--ap-line); border-radius: .4rem; padding: .4rem .6rem; background: var(--ap-surface); }
  #learntasks summary { cursor: pointer; font-weight: 600; }
  #learntasks table { width: 100%; border-collapse: collapse; font-size: .8rem; margin-top: .3rem; }
  #learntasks td, #learntasks th { border-bottom: 1px solid var(--ap-line-soft); padding: .2rem .3rem; text-align: left; vertical-align: top; }
  #learntasks .lt-err { color: var(--ap-stop); font-size: .8rem; }
`;

const LEARN_TASKS_HTML = `<div id="learntasks" data-testid="learn-tasks">
  <details id="lt-learn" data-testid="learnings-panel" open><summary>📚 学び <span id="lt-learn-count"></span></summary>
    <div id="lt-learn-reason" class="muted"></div>
    <button id="lt-learn-btn" data-testid="learnings-action" disabled></button>
    <span id="lt-learn-review" data-testid="learnings-review"></span>
    <div id="lt-learn-msg" class="lt-err"></div>
    <table><tbody id="lt-learn-rows"></tbody></table>
  </details>
  <details id="lt-tasks" data-testid="tasks-panel" open><summary>🗓 タスク <span id="lt-task-count"></span></summary>
    <table><thead><tr><th>タスク</th><th>予定</th><th>次</th><th>前回</th></tr></thead>
      <tbody id="lt-task-rows"></tbody></table>
    <details id="lt-rechecks" data-testid="rechecks-panel"><summary>🔁 確かめ直しを待つ Issue <span id="lt-recheck-count"></span></summary>
      <div class="muted">タスク recheck の前の回の結果。次の日（JST）が来たら AI が確かめ、進められれば Sprint Backlog に戻す</div>
      <table><thead><tr><th>Issue</th><th>Status</th><th>次</th><th>回数</th></tr></thead>
        <tbody id="lt-recheck-rows"></tbody></table>
    </details>
  </details>
</div>`;

const LEARN_TASKS_SCRIPT = `
function ltEsc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]); }
function ltTime(ms) { if (ms == null) return '—'; const d = new Date(ms); return (d.getMonth() + 1) + '/' + d.getDate() + ' ' + String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); }
let ltLearnAction = null;
let ltLearnPr = null;
async function ltRefresh() {
  try {
    const l = await fetch('/learnings').then((r) => r.json());
    ltLearnAction = l.action && l.action.action;
    ltLearnPr = l.pr && l.pr.number ? Number(l.pr.number) : null;
    document.getElementById('lt-learn-count').textContent = '(' + l.count + ')';
    document.getElementById('lt-learn-reason').textContent = (l.plan && l.plan.reason) || '';
    const btn = document.getElementById('lt-learn-btn');
    btn.textContent = (l.action && l.action.label) || '';
    btn.disabled = !l.action || l.action.disabled;
    btn.style.display = l.action && l.action.action !== 'none' ? '' : 'none';
    if (l.error) document.getElementById('lt-learn-msg').textContent = '前回の失敗: ' + l.error;
    // 学びの見直し（#4488）: Issue と、答えるページへのリンク
    const rv = l.review;
    document.getElementById('lt-learn-review').innerHTML = rv && rv.issue
      ? '学びの見直し: <a target="_blank" rel="noopener" href="' + repoUrl + '/issues/' + Number(rv.issue) + '">#' + Number(rv.issue) + '</a>'
        + (rv.url && String(rv.url).startsWith('https://claude.ai/') ? ' ・ <a target="_blank" rel="noopener" href="' + ltEsc(rv.url) + '">ページで答える</a>' : '')
        + ' <span class="muted">(' + ltEsc(rv.stage) + '・' + Number(rv.round || 1) + ' 回目)</span>'
      : '';
    document.getElementById('lt-learn-rows').innerHTML = (l.entries || []).map((e) =>
      '<tr><td>' + (e.kind === 'review' ? '👀' : '🧭') + '</td><td>' + ltEsc(e.areas.join(', ')) + '</td><td>' + ltEsc(e.text) + '</td></tr>').join('')
      || '<tr><td class="muted">（ためた学びはありません）</td></tr>';
    const t = await fetch('/tasks').then((r) => r.json());
    // タスクの正は Issue（Kind=Task・#4646）。足す・直す・止めるのも Issue で行う
    const TASK_STATES = { waiting: '🙋 ゴーサイン待ち', asked: '🙋 答え待ち', queued: '⏳ 空き待ち', held: '⏸ 止めてある', invalid: '⚠️ 予定を読めない', finished: '—' };
    document.getElementById('lt-task-count').textContent = '(' + (t.issues || []).length + ')';
    document.getElementById('lt-task-rows').innerHTML = (t.issues || []).map((r) =>
      '<tr data-testid="task-row" data-issue="' + Number(r.issue) + '"><td><a href="' + repoUrl + '/issues/' + Number(r.issue) + '" target="_blank" rel="noopener">#' + Number(r.issue) + '</a> ' + ltEsc(r.title) + '</td>'
      + '<td>' + (r.type === 'once' ? ltTime(r.at) : ltEsc(r.cron || '—')) + '</td>'
      + '<td title="' + ltEsc((r.errors || []).join(' ')) + '">' + (r.state === 'running' ? '▶ 実行中 <a href="#" onclick="ltOpenLog(\\'issue:' + Number(r.issue) + '\\');return false">log</a>' : TASK_STATES[r.state] || ltTime(r.nextRunAt)) + '</td>'
      + '<td title="' + ltEsc(r.last ? r.last.summary : '') + '">' + (r.last ? ltEsc(r.last.outcome) + ' ' + ltTime(r.last.at) : '—') + '</td></tr>').join('')
      || '<tr><td colspan="4" class="muted">（タスクの Issue はありません）</td></tr>';
    const rc = t.rechecks || [];
    document.getElementById('lt-recheck-count').textContent = '(' + rc.length + ')';
    document.getElementById('lt-recheck-rows').innerHTML = rc.map((r) =>
      '<tr data-testid="recheck-row" data-issue="' + Number(r.issue) + '"><td title="' + ltEsc(r.what || '') + '"><a href="' + repoUrl + '/issues/' + Number(r.issue) + '" target="_blank" rel="noopener">#'
      + Number(r.issue) + '</a> ' + ltEsc(r.title) + '</td><td>' + ltEsc(r.status) + '</td><td>' + ltEsc(r.at) + '</td><td>' + Number(r.attempt || 0) + '</td></tr>').join('')
      || '<tr><td colspan="4" class="muted">（確かめ直しを待つ Issue はありません）</td></tr>';
  } catch (e) { /* daemon が落ちているときはボードの側で表示する */ }
}
async function ltOpenLog(id) {
  const t = await fetch('/tasks/log?id=' + encodeURIComponent(id)).then((r) => r.text()).catch(() => '');
  document.getElementById('mtitle').textContent = 'task ' + id;
  document.getElementById('mlog').textContent = t;
  document.getElementById('modal').classList.add('open');
}
// 操作はモニターの部品（runOp・monitor.js）を通す: 押した直後に回る印、済んだらトースト（#2874）
document.getElementById('lt-learn-btn').onclick = async (ev) => {
  const msg = document.getElementById('lt-learn-msg');
  msg.textContent = '';
  // 学びの PR は develop 宛て。develop は人間の Approve が必須なので、Bot はマージしない（#3259）。
  // 押したその場で PR を開き（ポップアップの止めに当たらないよう、待つ前に開く）、daemon に CI と、マージされたかを確かめてもらう
  // 断り（{error}）は 200 で返り、daemon は失敗に数えず一覧に載らないので、「一覧で見る」を付けない（design-system.md 11 節・#3202）
  if (ltLearnAction === 'merge') {
    if (ltLearnPr) window.open(repoUrl + '/pull/' + ltLearnPr, '_blank', 'noopener');
    await runOp({ op: 'learnings/check', key: 'learnings', btn: ev.currentTarget,
      ok: (r) => {
        if (r.error) { msg.textContent = r.error; toast('学びの PR を確かめられませんでした: ' + r.error, true, { list: false }); return null; }
        msg.textContent = r.reason || '';
        return r.merged ? (r.reason || '学びの PR はマージされました') : null;
      },
      err: (m) => { msg.textContent = m; return '学びの PR を確かめられませんでした: ' + m; } });
    ltRefresh();
    return;
  }
  // 押すと、学びの見直しの Issue を作る（#4488）。見直しの途中なら、送られた答えを読んで続ける
  const started = { create: '学びの見直しを始めました（Issue とページを作ります）', 'review-continue': '送られた答えを読み始めました',
    'review-redo': '学びの見直しをやり直します', 'review-pr': '合意した学びの PR を作り始めました' }[ltLearnAction] || '学びの見直しを進めました';
  await runOp({ op: 'learnings/pr', key: 'learnings', btn: ev.currentTarget,
    ok: (r) => { if (r.error) { msg.textContent = r.error; toast('学びの見直しを進められませんでした: ' + r.error, true, { list: false }); return null; } return started; },
    err: (m) => { msg.textContent = m; return '学びの PR を作れませんでした: ' + m; } });
  ltRefresh();
};
ltRefresh(); setInterval(ltRefresh, 5000);
`;

module.exports = { LEARN_TASKS_CSS, LEARN_TASKS_HTML, LEARN_TASKS_SCRIPT };
