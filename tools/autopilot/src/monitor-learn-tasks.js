'use strict';
/**
 * monitor-learn-tasks.js — モニターの「学び」と「タスク」の欄（EPIC #2384 の M6 / R1 / E1）。
 *
 * monitor.js の HTML に埋め込む部品だけを持つ（自己完結・外部リソースなし）。
 * `/learnings` と `/tasks` は daemon の手元のファイルを読むだけで GitHub に触らないので、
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
  #learntasks form { display: grid; gap: .3rem; margin-top: .4rem; font-size: .8rem; }
  #learntasks textarea { min-height: 4rem; }
`;

const LEARN_TASKS_HTML = `<div id="learntasks" data-testid="learn-tasks">
  <details id="lt-learn" data-testid="learnings-panel" open><summary>📚 学び <span id="lt-learn-count"></span></summary>
    <div id="lt-learn-reason" class="muted"></div>
    <div id="lt-learn-origins" class="muted" data-testid="learnings-origins"></div>
    <button id="lt-learn-btn" data-testid="learnings-action" disabled></button>
    <span id="lt-learn-review" data-testid="learnings-review"></span>
    <div id="lt-learn-msg" class="lt-err"></div>
    <table><tbody id="lt-learn-rows"></tbody></table>
  </details>
  <details id="lt-tasks" data-testid="tasks-panel" open><summary>🗓 タスク <span id="lt-task-count"></span></summary>
    <table><thead><tr><th>タスク</th><th>予定</th><th>次</th><th>前回</th><th></th></tr></thead>
      <tbody id="lt-task-rows"></tbody></table>
    <div id="lt-task-msg" class="lt-err"></div>
    <details id="lt-rechecks" data-testid="rechecks-panel"><summary>🔁 確かめ直しを待つ Issue <span id="lt-recheck-count"></span></summary>
      <div class="muted">タスク recheck の前の回の結果。次の日（JST）が来たら AI が確かめ、進められれば Sprint Backlog に戻す</div>
      <table><thead><tr><th>Issue</th><th>Status</th><th>次</th><th>回数</th></tr></thead>
        <tbody id="lt-recheck-rows"></tbody></table>
    </details>
    <details><summary>＋ タスクを作る</summary>
      <form id="lt-task-form" data-testid="tasks-create-form">
        <input name="title" placeholder="タイトル（例: 不具合報告の確認）" required>
        <textarea name="prompt" placeholder="worker にさせること" required></textarea>
        <input name="at" placeholder="時刻（空ならいま。例 2026-11-25T09:00:00+09:00）">
        <input name="cron" placeholder="定期なら cron（例 0 9 * * 1-5 = 平日 9 時）">
        <button type="submit" data-testid="tasks-create">作る</button>
      </form>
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
    // 出どころごとの件数（#4512）。ためる数を人間と決める材料にする
    document.getElementById('lt-learn-origins').textContent = (l.byOrigin || []).length
      ? '出どころ: ' + l.byOrigin.map((o) => o.label + ' ' + Number(o.count) + ' 件').join('・')
      : '';
    // 学びの見直し（#4488）: Issue と、答えるページへのリンク
    const rv = l.review;
    document.getElementById('lt-learn-review').innerHTML = rv && rv.issue
      ? '学びの見直し: <a target="_blank" rel="noopener" href="' + repoUrl + '/issues/' + Number(rv.issue) + '">#' + Number(rv.issue) + '</a>'
        + (rv.url && String(rv.url).startsWith('https://claude.ai/') ? ' ・ <a target="_blank" rel="noopener" href="' + ltEsc(rv.url) + '">ページで答える</a>' : '')
        + ' <span class="muted">(' + ltEsc(rv.stage) + '・' + Number(rv.round || 1) + ' 回目)</span>'
      : '';
    document.getElementById('lt-learn-rows').innerHTML = (l.entries || []).map((e) =>
      '<tr><td>' + (e.kind === 'review' ? '👀' : '🧭') + (e.draft ? '📝' : '') + '</td><td>' + ltEsc(e.areas.join(', ')) + '</td><td>' + ltEsc(e.text) + '</td></tr>').join('')
      || '<tr><td class="muted">（ためた学びはありません）</td></tr>';
    const t = await fetch('/tasks').then((r) => r.json());
    document.getElementById('lt-task-count').textContent = '(' + (t.tasks || []).length + ')';
    document.getElementById('lt-task-rows').innerHTML = (t.tasks || []).map((r) =>
      '<tr data-testid="task-row" data-task="' + ltEsc(r.id) + '"><td title="' + ltEsc(r.id) + '">' + ltEsc(r.title) + (r.source === 'local' ? ' <span class="muted">(手元)</span>' : '') + '</td>'
      + '<td>' + ltEsc(r.schedule) + (r.enabled ? '' : ' ⏸') + '</td>'
      + '<td>' + (r.running ? '▶ 実行中 <a href="#" onclick="ltOpenLog(\\'' + ltEsc(r.id) + '\\');return false">log</a>' : r.queued ? '⏳ 待ち' : ltTime(r.nextRunAt)) + '</td>'
      + '<td title="' + ltEsc(r.lastSummary || '') + '">' + (r.lastOutcome ? ltEsc(r.lastOutcome) + ' ' + ltTime(r.lastRunAt) : '—') + '</td>'
      + '<td><button data-testid="task-run-now" onclick="ltRunNow(\\'' + ltEsc(r.id) + '\\', this)"' + (r.running || r.queued ? ' disabled' : '') + '>▶ いま実行</button></td></tr>').join('')
      || '<tr><td colspan="5" class="muted">（タスクはありません）</td></tr>';
    const rc = t.rechecks || [];
    document.getElementById('lt-recheck-count').textContent = '(' + rc.length + ')';
    document.getElementById('lt-recheck-rows').innerHTML = rc.map((r) =>
      '<tr data-testid="recheck-row" data-issue="' + Number(r.issue) + '"><td title="' + ltEsc(r.what || '') + '"><a href="' + repoUrl + '/issues/' + Number(r.issue) + '" target="_blank" rel="noopener">#'
      + Number(r.issue) + '</a> ' + ltEsc(r.title) + '</td><td>' + ltEsc(r.status) + '</td><td>' + ltEsc(r.at) + '</td><td>' + Number(r.attempt || 0) + '</td></tr>').join('')
      || '<tr><td colspan="4" class="muted">（確かめ直しを待つ Issue はありません）</td></tr>';
    document.getElementById('lt-task-msg').textContent = (t.invalid || []).length
      ? '正しくない定義: ' + t.invalid.map((x) => x.id + '（' + x.errors.join('; ') + '）').join(' / ') : '';
  } catch (e) { /* daemon が落ちているときはボードの側で表示する */ }
}
// 操作はモニターの部品（runOp・monitor.js）を通す: 押した直後に回る印、済んだらトースト（#2874）
async function ltRunNow(id, btn) {
  await runOp({ op: 'tasks/run', key: 'tasks/run:' + id, btn, query: { id },
    ok: () => 'タスク ' + id + ' を始めました', err: (m) => 'タスク ' + id + ' を始められませんでした: ' + m });
  ltRefresh();
}
async function ltOpenLog(id) {
  const t = await fetch('/tasks/log?id=' + encodeURIComponent(id)).then((r) => r.text()).catch(() => '');
  document.getElementById('mtitle').textContent = 'task ' + id;
  document.getElementById('mlog').textContent = t;
  document.getElementById('modal').classList.add('open');
}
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
document.getElementById('lt-task-form').onsubmit = async (ev) => {
  ev.preventDefault();
  const f = ev.target.elements;
  const body = { title: f.title.value, prompt: f.prompt.value, at: f.at.value || undefined, cron: f.cron.value || undefined };
  const form = ev.target;
  document.getElementById('lt-task-msg').textContent = '';
  await runOp({ op: 'tasks', btn: form.querySelector('button[type=submit]'), body,
    ok: () => 'タスク「' + body.title + '」を作りました',
    err: (m) => { document.getElementById('lt-task-msg').textContent = m; return 'タスクを作れませんでした: ' + m; },
    onOk: () => form.reset() });
  ltRefresh();
};
ltRefresh(); setInterval(ltRefresh, 5000);
`;

module.exports = { LEARN_TASKS_CSS, LEARN_TASKS_HTML, LEARN_TASKS_SCRIPT };
