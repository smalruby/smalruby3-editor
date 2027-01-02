'use strict';
/**
 * monitor-task-issues.js — モニターの「🗓 タスク」に出す、タスクの Issue（Kind=Task）の一覧の判断と HTML の
 * 純粋関数（#4647・EPIC #4430・`docs/autopilot/design-system.md` の「🗓 タスク」）。
 *
 * 材料は `GET /tasks` の `issues`（`task-issues.js` の `taskIssueRow`）。daemon の控えを読むだけで GitHub に触らない。
 * `TASK_ISSUE_CLIENT_FNS` はモニターへ `fn.toString()` で埋め込むので、**モジュールの外を参照しない**
 * （埋め込む関数どうしの呼び出しはよい）。I/O・`Date.now()` は持ち込まない（`now` を引数で受ける）。
 */

/** HTML の文字と属性の値に入れる文字を無害にする */
function taskEsc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

/**
 * 予定・結果の時刻。本文の予定が日本時間なので、ブラウザの時間帯によらず日本時間で出す。
 * @param {number|null} ms
 * @param {number} now 今年でなければ年も出す
 * @returns {string} 例 `12/28（月）9:05`
 */
function taskTime(ms, now) {
    if (ms == null) return '—';
    const d = new Date(ms + 9 * 3600000);
    const y = new Date(now + 9 * 3600000).getUTCFullYear();
    return (d.getUTCFullYear() === y ? '' : d.getUTCFullYear() + '/') + (d.getUTCMonth() + 1) + '/' + d.getUTCDate()
        + '（' + '日月火水木金土'[d.getUTCDay()] + '）' + d.getUTCHours() + ':' + String(d.getUTCMinutes()).padStart(2, '0');
}

/**
 * cron の予定の読みやすい名前。よく使う形だけを日本語にし、ほかは取り違えないよう cron のまま出す。
 * @param {string} cron
 * @returns {string}
 */
function taskCronLabel(cron) {
    const f = String(cron || '').trim().split(/\s+/);
    const num = (s) => /^\d{1,2}$/.test(s || '');
    const [m, h, dom, mon, dow] = f;
    if (f.length === 5 && num(m) && mon === '*') {
        if (h === '*' && dom === '*' && dow === '*') return '毎時 ' + Number(m) + ' 分';
        if (num(h)) {
            const at = ' ' + Number(h) + ':' + m.padStart(2, '0');
            if (dom === '*' && dow === '*') return '毎日' + at;
            if (dom === '*' && dow === '1-5') return '平日' + at;
            if (dom === '*' && /^[0-7]$/.test(dow)) return '毎週' + '日月火水木金土日'[Number(dow)] + '曜' + at;
            if (num(dom) && dow === '*') return '毎月 ' + Number(dom) + ' 日' + at;
        }
    }
    return 'cron ' + f.join(' ');
}

/**
 * 予定を過ぎたタスクの、🙋 を外したあとの案内。逃した回は 1 回だけ、次の tick で行う（task-issues.js の `isTaskDue`）。
 * @param {object} r `GET /tasks` の `issues` の 1 行
 * @param {number} [now]
 * @returns {string} 過ぎていなければ空
 */
function taskOverdueNote(r, now) {
    return r.nextRunAt == null || !(r.nextRunAt <= now) ? ''
        : taskTime(r.nextRunAt, now) + ' の予定を過ぎているので、🙋 を外すと、まもなく 1 回行います';
}

/**
 * 1 件の札・並べる順・人間に伝えること。`rank` は 人間の番 → 直すもの → 実行中 → 予定を待つ → ほかを待つ → 予定なし。
 * @param {object} r `GET /tasks` の `issues` の 1 行
 * @param {number} [now] 予定を過ぎたかを見る時刻。無ければ、過ぎていないものとして案内する
 * @returns {{rank: number, cls: string, chip: string, note: string}}
 */
function taskIssueView(r, now) {
    const v = (rank, cls, chip, note) => ({ rank, cls, chip, note: note || '' });
    const on = (r.waitingOn || []).map((n) => '#' + Number(n)).join('・');
    if (r.state === 'waiting') return v(0, 'c-human', 'ゴーサイン待ち', taskOverdueNote(r, now));
    if (r.state === 'asked') return v(0, 'c-human', '答え待ち', 'AI の質問か頼みがあります。Issue にコメントで答えてから 🙋 を外すと、同じ回の続きを行います');
    if (r.state === 'invalid') return v(1, 'c-stop', '予定を読めない', (r.errors || []).join(' ') + ' 本文を直してから 🙋 を外してください');
    if (r.state === 'running') return v(2, 'c-ai', '実行中');
    if (r.state === 'queued') return v(2, 'c-ai', 'まもなく実行', 'ゴーサインが出ています。枠が空いたら始めます');
    if (r.state === 'scheduled') return v(3, 'c-idle', '予定を待つ');
    if (r.state === 'finished') return v(5, 'c-idle', '予定なし', 'もう予定がありません。もう一度行うなら本文の日時を先に書きかえ、要らなければ Issue を閉じてください');
    if (r.heldBy === 'untrusted') return v(1, 'c-stop', '止めている', r.why || '書きこみの権限がある人間が作り、人間が本文を書いたものだけを動かします。Issue を確かめてください');
    if (r.heldBy === 'blocked') return v(1, 'c-stop', '止めている', 'Blocked です。Issue を確かめて、続けてよければ 🙋 を外してください');
    if (r.heldBy === 'hitl') return v(4, 'c-idle', '止めてある', '🙋 が付いているので止めています。' + (taskOverdueNote(r, now) || 'Issue の 🙋 を外すと、次の予定から動きます'));
    if (r.heldBy === 'after') return v(4, 'c-idle', '先の Issue を待つ', (on || '先の Issue') + ' が済むのを待っています');
    if (r.heldBy === 'after-release') return v(4, 'c-idle', 'リリースを待つ', '🚀 after-release が外れるのを待っています');
    return v(4, 'c-idle', '確かめ直す', '書いた人を確かめられませんでした。次の tick で確かめ直します');
}

/**
 * タスクの Issue の一覧の HTML。
 * @param {object[]} rows `GET /tasks` の `issues`
 * @param {{now: number, repoUrl: string, ready?: boolean, open?: number[]}} o ready は daemon が一度でも読んだか、
 *   open は「前回の結果」を開いている Issue（描き直しで閉じないため）
 * @returns {string}
 */
function renderTaskIssuesHtml(rows, o) {
    if (!(rows || []).length) {
        return '<div class="muted tk">' + (o.ready === false ? '次の tick で GitHub から読みます' : 'タスクはありません。下の「＋ タスクの下書きを作る」から作れます') + '</div>';
    }
    const outcomes = { done: '済んだ', asked: '人間の判断が要った', failed: '失敗' };
    const far = (r) => (r.nextRunAt == null ? Infinity : r.nextRunAt);
    const list = rows.map((r) => ({ r, v: taskIssueView(r, o.now) }));
    list.sort((a, b) => a.v.rank - b.v.rank || (far(a.r) === far(b.r) ? a.r.issue - b.r.issue : far(a.r) - far(b.r)));
    // 定期タスクの所に「聞く・頼む」は無い（#6273・D14）
    return '<div class="muted tk" data-testid="task-edit-note">中身や予定を直したいときは、GitHub で Issue の本文を直してください</div>' + list.map(({ r, v }) => {
        const n = Number(r.issue);
        const meta = [r.cron ? taskEsc(taskCronLabel(r.cron)) : r.type === 'once' ? '一度だけ' : '',
            // 過ぎた予定は「次」ではない（実行中・答え待ちの行では、いまの回の予定）
            r.nextRunAt == null || r.nextRunAt <= o.now ? '' : '次 ' + taskTime(r.nextRunAt, o.now),
            r.where === 'host' ? 'ホストで行う' : '',
            r.last ? '前回 ' + (outcomes[r.last.outcome] || taskEsc(r.last.outcome)) + ' ' + taskTime(r.last.at, o.now) : ''].filter(Boolean).join(' · ');
        const last = r.last && r.last.summary
            ? '<details data-task-last="' + n + '"' + ((o.open || []).indexOf(n) >= 0 ? ' open' : '') + '><summary>前回の結果</summary><div class="tk-w">' + taskEsc(r.last.summary) + '</div></details>' : '';
        // ゴーサインは人間が GitHub で 🙋 を外す。ここで押せるようにすると Bot の名義になり、動かない（#5042）
        const ask = r.state === 'waiting' && r.ask
            ? '<div class="tk-n">これから行うこと（' + Number(r.ask.run) + ' 回目）</div><div class="tk-w" tabindex="0" data-testid="task-what">' + taskEsc(r.ask.text) + '</div>'
                + (r.ask.cut ? '<div class="tk-n">長いので途中までです。続きは Issue の本文を読んでから決めてください</div>' : '')
                + '<div class="tk-n">動かしてよければ、GitHub で 🙋 を外してください。以後は、本文を変えないかぎり、聞かずに予定どおり行います</div>'
                + '<div class="tk-a"><a class="vbtn a-go" data-testid="task-go" target="_blank" rel="noopener" href="' + taskEsc(o.repoUrl) + '/issues/' + n + '">GitHub で 🙋 を外す</a>'
                + '<span class="tk-n">やめるときは、Issue を閉じるか Icebox に置く</span></div>' : '';
        // 最後に人間かホストがすること（#6138）。用意ができていれば、作業机と同じ窓を開ける
        const turn = r.lasts ? '<div class="tk-n">用意ができています。</div><div class="tk-a"><button type="button" class="vbtn a-hand" data-act="tl-open" data-issue="' + n + '" data-testid="task-last-open">用意できたものを見る</button></div>'
            : r.lastTurn ? '<div class="tk-n">最後は' + (r.lastTurn.who === 'host' ? 'ホストの Claude' : '人間') + ': ' + taskEsc(r.lastTurn.what) + '</div>' : '';
        return '<div class="tk" data-testid="task-issue-row" data-issue="' + n + '" data-state="' + taskEsc(r.state) + '"><div class="tk-h"><span class="kind ' + v.cls + '">' + v.chip + '</span>'
            + '<span class="tk-t">' + taskEsc(r.title) + ' <a class="ilink" target="_blank" rel="noopener" href="' + taskEsc(o.repoUrl) + '/issues/' + n + '">#' + n + '</a></span>'
            + (r.state === 'running' ? '<button type="button" class="ibtn" data-task-log="issue:' + n + '">ログ</button>' : '') + '</div>'
            + (meta ? '<div class="tk-m">' + meta + '</div>' : '') + (v.note ? '<div class="tk-n">' + taskEsc(v.note) + '</div>' : '') + turn + ask + last + '</div>';
    }).join('');
}

/**
 * 「＋ タスクの下書きを作る」の入力を `POST /tasks/draft` の形にする。足りない・読めないものは daemon が断る。
 * @param {object} f { title, prompt, kind, at, time, dow, dom, cron, host }
 * @returns {{title: string, prompt: string, at?: string, cron?: string, where?: string}}
 */
function taskInputFrom(f) {
    const out = { title: f.title, prompt: f.prompt };
    const t = /^(\d{1,2}):(\d{2})/.exec(f.time || '');
    const days = { daily: '* * *', weekday: '* * 1-5', weekly: '* * ' + f.dow, monthly: f.dom + ' * *' };
    if (f.kind === 'once') out.at = f.at;
    else if (f.kind === 'cron') out.cron = f.cron;
    else out.cron = t ? Number(t[2]) + ' ' + Number(t[1]) + ' ' + days[f.kind] : '';
    if (f.host) out.where = 'host';
    return out;
}

/**
 * 上の帯の小さなボタンの数。attention は人間の番のもの・直すもの。
 * @param {object|null} t `GET /tasks` の応答
 * @returns {{count: number, attention: number}}
 */
function taskBadge(t) {
    const rows = (t && t.issues) || [];
    return { count: rows.length, attention: rows.filter((r) => taskIssueView(r).rank < 2).length };
}

const TASK_ISSUE_CLIENT_FNS = [taskEsc, taskTime, taskCronLabel, taskOverdueNote, taskIssueView, renderTaskIssuesHtml, taskInputFrom, taskBadge];

module.exports = {
    taskTime, taskCronLabel, taskIssueView, renderTaskIssuesHtml, taskInputFrom, taskBadge, TASK_ISSUE_CLIENT_FNS,
};
