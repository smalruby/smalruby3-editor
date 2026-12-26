'use strict';
/**
 * monitor-learn-tasks.js — モニターの「学び」と「タスク」の欄（EPIC #2384 の M6 / R1 / E1）。
 *
 * monitor.js の HTML に埋め込む部品だけを持つ（自己完結・外部リソースなし）。
 * `/learnings` と `/tasks` は daemon の手元のファイルとメモリの控えを読むだけで GitHub に触らないので、
 * ボードと同じ 5 秒の poll で読んでよい。GitHub に触るのはボタンを押したときだけ
 * （PR を作る worker の起動・CI を確かめてマージ・タスクの Issue を作る・ゴーサインを出す）。
 * タスクの Issue の一覧の判断と HTML は `monitor-task-issues.js`（#4647）。
 */

const LEARN_TASKS_CSS = `
  #learntasks { margin: 1rem 0; display: grid; gap: .6rem; grid-template-columns: repeat(auto-fit, minmax(22rem, 1fr)); }
  #learntasks details { border: 1px solid var(--ap-line); border-radius: .4rem; padding: .4rem .6rem; background: var(--ap-surface); }
  #learntasks summary { cursor: pointer; font-weight: 600; }
  #learntasks table { width: 100%; border-collapse: collapse; font-size: .8rem; margin-top: .3rem; }
  #learntasks td, #learntasks th { border-bottom: 1px solid var(--ap-line-soft); padding: .2rem .3rem; text-align: left; vertical-align: top; }
  #learntasks .lt-err { color: var(--ap-stop); font-size: .8rem; }
  /* タスクの Issue（#4647・design-system.md の「🗓 タスク」）: 1 件 2 行。人間の番だけ中身とボタンが付く */
  #learntasks .tk { border-top: 1px solid var(--ap-line-soft); padding: 8px 0; display: grid; gap: 4px; min-width: 0; font-size: var(--ap-font-sm); }
  #learntasks .tk-h, #learntasks .tk-a { display: flex; flex-wrap: wrap; gap: 4px 8px; align-items: center; }
  #learntasks .tk-t { flex: 1 1 12rem; min-width: 0; overflow-wrap: anywhere; font-weight: 600; }
  #learntasks .tk-m, #learntasks .tk-n { font-size: var(--ap-font-xs); color: var(--ap-muted); overflow-wrap: anywhere; }
  #learntasks .tk-w { white-space: pre-wrap; overflow-wrap: anywhere; max-height: 11rem; overflow: auto; background: var(--ap-surface-2);
                      border: 1px solid var(--ap-line-soft); border-radius: var(--ap-radius-sm); padding: 6px 8px; }
  #learntasks .tk details { border: 0; padding: 0; background: none; }
  #learntasks .tk summary { font-size: var(--ap-font-xs); font-weight: 400; color: var(--ap-muted); }
  #learntasks .tk-sub { margin-top: 8px; }
  #learntasks form { display: grid; gap: 8px; margin-top: 8px; font-size: var(--ap-font-sm); }
  #learntasks form label { display: grid; gap: 2px; min-width: 0; }
  #learntasks form label.tk-check { display: flex; align-items: center; gap: 6px; }
  #learntasks form .tk-when { display: grid; gap: 8px; grid-template-columns: repeat(auto-fit, minmax(9rem, 1fr)); }
  #learntasks form input:not([type=checkbox]), #learntasks form select, #learntasks form textarea { width: 100%; min-width: 0; font: inherit; color: inherit;
    background: var(--ap-surface); border: 1px solid var(--ap-line-strong); border-radius: var(--ap-radius-sm); padding: 5px 8px; }
  #learntasks textarea { min-height: 5rem; }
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
    <div id="lt-issue-rows" data-testid="task-issues"></div>
    <details id="lt-rechecks" class="tk-sub" data-testid="rechecks-panel"><summary>🔁 確かめ直しを待つ Issue <span id="lt-recheck-count"></span></summary>
      <div class="muted">タスク recheck の前の回の結果。次の日（JST）が来たら AI が確かめ、進められれば Sprint Backlog に戻す</div>
      <table><thead><tr><th>Issue</th><th>Status</th><th>次</th><th>回数</th></tr></thead>
        <tbody id="lt-recheck-rows"></tbody></table>
    </details>
    <details class="tk-sub" data-testid="tasks-create-panel"><summary>＋ タスクの下書きを作る</summary>
      <form id="lt-task-form" data-testid="tasks-create-form">
        <div class="tk-n">題と本文の下書きを作ります。Issue は、人間が GitHub で作ります（autopilot が作ったタスクは動きません）。だれでも読めるので、パスワードや個人情報は書かないでください。</div>
        <label>題<input name="title" maxlength="200" placeholder="例: 今週の不具合報告を数える" required></label>
        <label>AI にさせること<textarea name="prompt" maxlength="20000" placeholder="何を・どこまで・どう確かめるか。この文だけで人間も行えるように書く" required></textarea></label>
        <div class="tk-when">
          <label>いつ<select name="kind"><option value="once">一度だけ</option><option value="daily">毎日</option><option value="weekday">平日</option><option value="weekly">毎週</option><option value="monthly">毎月</option><option value="cron">cron で書く</option></select></label>
          <label data-when="once">日時（日本時間）<input name="at" type="datetime-local"></label>
          <label data-when="weekly" hidden>曜日<select name="dow"><option value="1">月曜</option><option value="2">火曜</option><option value="3">水曜</option><option value="4">木曜</option><option value="5">金曜</option><option value="6">土曜</option><option value="0">日曜</option></select></label>
          <label data-when="monthly" hidden>日<select name="dom">${Array.from({ length: 28 }, (_, i) => `<option value="${i + 1}">${i + 1} 日</option>`).join('')}</select></label>
          <label data-when="daily weekday weekly monthly" hidden>時刻（日本時間）<input name="time" type="time" value="09:00"></label>
          <label data-when="cron" hidden>cron（分 時 日 月 曜日・日本時間）<input name="cron" placeholder="例: 0 9 * * 1,4"></label>
        </div>
        <label class="tk-check"><input name="host" type="checkbox">ホストでしかできない作業</label>
        <div class="tk-a"><button type="submit" class="vbtn a-go" data-testid="tasks-create" data-op-key="tasks/draft">下書きを作る</button></div>
        <div id="lt-task-msg" class="lt-err" role="alert"></div>
        <div id="lt-task-draft" data-testid="tasks-draft" hidden>
          <div class="tk-n">1. <a id="lt-draft-link" class="ilink" target="_blank" rel="noopener">GitHub で新しい Issue を開き</a>、中身を確かめて作る<span id="lt-draft-paste">（長いので、本文は下の文を貼る）</span></div>
          <div class="tk-n">2. Issue の右の Projects で Project に入れ、Kind を Task、そのあと Status を Backlog にする</div>
          <div class="tk-n">3. AI が「これから行うこと」をコメントしたら、読んで 🙋 を外す</div>
          <label>本文<textarea id="lt-draft-body" readonly></textarea></label>
        </div>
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
    ltRenderIssues(t);
    const rc = t.rechecks || [];
    document.getElementById('lt-recheck-count').textContent = '(' + rc.length + ')';
    document.getElementById('lt-recheck-rows').innerHTML = rc.map((r) =>
      '<tr data-testid="recheck-row" data-issue="' + Number(r.issue) + '"><td title="' + ltEsc(r.what || '') + '"><a href="' + repoUrl + '/issues/' + Number(r.issue) + '" target="_blank" rel="noopener">#'
      + Number(r.issue) + '</a> ' + ltEsc(r.title) + '</td><td>' + ltEsc(r.status) + '</td><td>' + ltEsc(r.at) + '</td><td>' + Number(r.attempt || 0) + '</td></tr>').join('')
      || '<tr><td colspan="4" class="muted">（確かめ直しを待つ Issue はありません）</td></tr>';
  } catch (e) { /* daemon が落ちているときはボードの側で表示する */ }
}
// タスクの Issue の一覧（#4647）。中身が変わったときだけ描き直す（行うことを読んでいる途中のスクロールと、開いた結果を保つ）
let ltIssuesHtml = '';
function ltRenderIssues(t) {
  const box = document.getElementById('lt-issue-rows');
  document.getElementById('lt-task-count').textContent = '(' + (t.issues || []).length + ')';
  const o = { now: Date.now(), repoUrl, ready: t.issuesReady };
  const html = renderTaskIssuesHtml(t.issues, o);
  if (html === ltIssuesHtml) return;
  ltIssuesHtml = html;
  const open = Array.from(box.querySelectorAll('details[data-task-last][open]')).map((d) => Number(d.dataset.taskLast));
  box.innerHTML = renderTaskIssuesHtml(t.issues, Object.assign(o, { open }));
  applyBusy();
}
document.getElementById('lt-issue-rows').onclick = (ev) => {
  const log = ev.target.closest('[data-task-log]');
  if (log) ltOpenLog(log.dataset.taskLog);
};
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
document.getElementById('lt-task-form').onsubmit = async (ev) => {
  ev.preventDefault();
  const form = ev.target;
  const f = form.elements;
  const msg = document.getElementById('lt-task-msg');
  const draft = document.getElementById('lt-task-draft');
  msg.textContent = '';
  draft.hidden = true;
  await runOp({ op: 'tasks/draft', btn: form.querySelector('button[type=submit]'), body: taskInputFrom({ title: f.title.value, prompt: f.prompt.value,
    kind: f.kind.value, at: f.at.value, time: f.time.value, dow: f.dow.value, dom: f.dom.value, cron: f.cron.value, host: f.host.checked }),
    ok: (r) => {
      document.getElementById('lt-draft-link').href = r.url;
      document.getElementById('lt-draft-paste').hidden = r.hasBody;
      document.getElementById('lt-draft-body').value = r.body;
      draft.hidden = false;
      return '下書きを作りました。GitHub で Issue を作ってください';
    },
    err: (m) => { msg.textContent = m; return '下書きを作れませんでした: ' + m; } });
};
// 「いつ」の選び方に合う欄だけを出す
function ltShowWhen() {
  const form = document.getElementById('lt-task-form');
  const kind = form.elements.kind.value;
  form.querySelectorAll('[data-when]').forEach((x) => { x.hidden = x.dataset.when.split(' ').indexOf(kind) < 0; });
}
document.getElementById('lt-task-form').elements.kind.onchange = ltShowWhen;
ltRefresh(); setInterval(ltRefresh, 5000);
`;

module.exports = { LEARN_TASKS_CSS, LEARN_TASKS_HTML, LEARN_TASKS_SCRIPT };
