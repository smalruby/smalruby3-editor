'use strict';
/**
 * monitor-desk.js — モニターの「作業机」を「次の 1 件」と「そのあと」の 1 列にする判断の純粋関数（#6028・EPIC #5985）。
 *
 * 欄（質問・学び・確かめる …）ごとに並べると、どれから手を付けるかを人間が毎回比べることになり、
 * まだ動けないもの（日が来ていない作業・設計の順番を待つ EPIC）まで数に入っていた。ここでは行を 1 列にまとめ、
 * 優先度 → 後ろで待っている件数（その先まで）→ 番号 の順に並べて、いちばん上の 1 件だけを大きく見せる。
 * 何を人間がするか（ボタン・押すと起きること）は human-action.js の `humanAction` が決めたものをそのまま使い、
 * ここでは「いま出すか・どの順か・どの言葉か」だけを決める。
 *
 * monitor.js がブラウザへ `fn.toString()` で埋め込むので、どの関数も**モジュールの外を参照しない**
 * （一緒に埋め込む関数は呼んでよい）。I/O・`Date.now()` は持ち込まない（今日の日付は引数で受ける）。
 */

// ブラウザでは、同じ名前の関数が並べて埋め込まれている
const { matchesQuery, recommendedSummary } = require('./monitor-inbox');
const { assistSummary } = require('./monitor-assist');
const { hostRowOf, hostNow } = require('./monitor-host');
const { epicHalted, latestPr, prFate } = require('./human-action');
const { talkDeskRow } = require('./monitor-talk');
const { taskLastView, taskLastNow } = require('./monitor-task-last');
const { humanPlanView } = require('./human-plan');

/**
 * 「YYYY-MM-DD」を画面の日付にする。今年なら「1/4」、ほかの年は「2028/3/31」。
 * @param {string} date
 * @param {string} today 今日（YYYY-MM-DD）
 * @returns {string}
 */
function deskDateLabel(date, today) {
    const p = String(date).split('-').map(Number);
    return (String(date).slice(0, 4) === String(today).slice(0, 4) ? '' : p[0] + '/') + p[1] + '/' + p[2];
}

/**
 * 並べるときの優先度。自分 → 親から継いだ値 → 親の値 → P2（D7）。理由の文にもこの値を出す。
 * @param {object} it board item
 * @param {Object<number, object>} byIssue
 * @returns {string} P0〜P3
 */
function deskPriority(it, byIssue) {
    const ok = (p) => /^P[0-3]$/.test(p || '');
    let x = it;
    for (let i = 0; x && i < 10; i++) {
        if (ok(x.priority)) return x.priority;
        const e = x.effectivePriority;
        if (e && e.source !== 'default' && ok(e.priority)) return e.priority;
        x = x.parent && x.parent.number != null ? byIssue[x.parent.number] : null;
    }
    return 'P2';
}

/**
 * 「だれを待っているか」を逆にたどる表（番号 → それを待っている Issue の番号）。おたがいを待つ輪の中の待ち
 * （waitingLoop）も件数には数える（D46）ので入れる。
 * @param {object[]} items board の items
 * @param {object|null} tasks GET /tasks の応答
 * @returns {Object<number, number[]>}
 */
function deskWaiters(items, tasks) {
    const out = {};
    const add = (issue, on) => {
        for (const n of on || []) {
            const list = out[n] = out[n] || [];
            if (list.indexOf(issue) < 0) list.push(issue);
        }
    };
    for (const it of items || []) { add(it.issue, it.waitingOn); add(it.issue, it.waitingLoop); }
    for (const t of (tasks && tasks.issues) || []) if (t) add(t.issue, t.waitingOn);
    return out;
}

/**
 * 済むと動き出すものの件数（D8）。直接待つものと、その先で待つもの全部。自分と、閉じた・板に無いものは数えない。
 * @param {number} issue
 * @param {Object<number, number[]>} waiters deskWaiters の結果
 * @param {Object<number, object>} byIssue
 * @returns {{count:number, epics:number, issues:number}}
 */
function deskBehind(issue, waiters, byIssue) {
    const seen = [issue];
    const r = { count: 0, epics: 0, issues: 0 };
    for (let i = 0; i < seen.length; i++) {
        for (const n of waiters[seen[i]] || []) {
            const it = byIssue[n];
            if (seen.indexOf(n) >= 0 || !it || it.status === 'Close' || it.status === 'Done') continue;
            seen.push(n);
            r.count++;
            if (it.kind === 'EPIC' || it.tracker) r.epics++; else r.issues++;
        }
    }
    return r;
}

/**
 * 行の大きさの印（D37・D51）。EPIC / EPIC の子 / 小さなタスク（EPIC を作らない Issue）。
 * 親が EPIC でない Issue の子は小さなタスク。板に無い親は、daemon が調べた種類（parent.epic・#6149）を見る。閉じた EPIC の子は EPIC の子のまま、
 * 分からなければ EPIC とみなす（言い切れないものを小さなタスクにしない）。親の親は見ない（D37）。
 * @param {object} it board item
 * @param {Object<number, object>} byIssue
 * @returns {{key:('epic'|'kid'|'small'), label:string, parent:(number|null)}}
 */
function deskSize(it, byIssue) {
    const x = it || {};
    if (x.kind === 'EPIC' || x.tracker) return { key: 'epic', label: 'EPIC', parent: null };
    const n = x.parent && x.parent.number != null ? x.parent.number : null;
    const p = n == null ? null : byIssue[n];
    if (n != null && (p ? p.kind === 'EPIC' || p.tracker : x.parent.epic !== false)) return { key: 'kid', label: 'EPIC #' + n + ' の子', parent: n };
    return { key: 'small', label: '小さなタスク', parent: null };
}

/**
 * 「先にする理由」の文。
 * @param {string} priority
 * @param {{count:number, epics:number, issues:number}} behind
 * @returns {string}
 */
function deskReason(priority, behind) {
    const what = [behind.epics ? 'EPIC ' + behind.epics + ' つ' : '', behind.issues ? 'Issue ' + behind.issues + ' 件' : ''].filter(Boolean).join('と ');
    return priority + '。' + (what ? '済むと、後ろの ' + what + 'が動き出します' : '後ろで待っているものはありません');
}

/**
 * 人間がすることの行（forYouModel の行）の札・いまの一文・ボタンの言葉（D20）。
 * @param {object} w forYouModel の行
 * @param {object} it board item
 * @returns {{tag:{key:string,label:string}, now:string, button:(string|null)}}
 */
function deskWords(w, it) {
    const LABEL = { check: '確かめる', answer: '答える', go: '返事', hand: '人間の作業' };
    const r = { tag: { key: w.kind, label: w.act === 'merge-epic' || (w.planBack && w.act === 'review') ? '認める' : LABEL[w.kind] || '' }, now: w.state || '', button: w.button || null };
    if (w.approved) return r; // Approve ずみの文は human-action.js が決める（#6166）
    const pr = latestPr(w.prs, 'OPEN');
    if (it.status === 'Review' && w.act === 'open' && w.kind === 'check' && !w.reminder && !w.epicPhase && !w.beforeLook && pr) r.now = 'PR #' + pr.number + ' の Approve 待ち';
    if (w.kind === 'go' && it.status === 'Sprint Backlog' && !w.epicPhase && !w.reminder) {
        r.now = '始めてよいかの返事待ち';
        if (it.kind !== 'EPIC') r.button = '始めてもらう'; // EPIC は「分解を始めてもらう」のまま（#6067）
    }
    if (w.epicPhase === 'final-check' && w.act === 'review' && !w.planBack) {
        const sub = it.subIssues || {};
        const note = /^子 .*?。/.exec(w.state || '');   // 子に答え待ちの質問があるという注記は残す
        // 残りがあるのに「全部」と言わない（#6060）
        const kids = !sub.total ? '' : sub.completed >= sub.total ? '子は全部済み（' + sub.completed + '/' + sub.total + '）。' : '子は ' + (sub.completed || 0) + '/' + sub.total + ' 済み。';
        r.now = (note ? note[0] : '') + kids + '画面を見て答える';
    }
    return r;
}

/**
 * 「PR を見る」の行に足す、画面の確認の分け（#6117）。言葉は daemon が載せる（screen-sort.js の sortView）。
 * EPIC の子と、始める前からある PR（分けが無い）は null。親が板に無いものは、閉じた小さなタスクの後続かもしれないので、
 * 分けがあれば出す（EPIC の子なら、daemon が分けを書かない）。
 * @param {object} w forYouModel の行
 * @param {object} it board item
 * @param {Object<number, object>} byIssue
 * @returns {{pr:number, kind:string, label:string, reason:string, when:string, shown:boolean, swap:(string|null)}|null} shown は前と後の画面を見られるか、swap は画面の確認に替えられるか（#6121）
 */
function deskSort(w, it, byIssue) {
    const s = it.screenSort;
    const size = deskSize(it, byIssue);
    const pr = latestPr(w.prs, 'OPEN');
    return s && pr && pr.number === s.pr && w.kind === 'check' && (size.key === 'small' || (size.key === 'kid' && !byIssue[size.parent])) ? s : null;
}

/**
 * 作業机の中身。次の 1 件・そのあと・たたんで出すものに分ける。
 * @param {object} o { board: GET /board, inbox: inboxModel の結果, forYou: forYouModel の結果（絞る前）,
 *   blocked: [{key, issue}]（止まっている worker）, tasks: GET /tasks, today: 'YYYY-MM-DD', query: 探す欄の文字,
 *   aside: 「いまはやらない」に外した鍵（Issue の番号・'learn'・話の id）, talks: GET /talks の talks（話したこと） }
 * @returns {object} { next, after, hosting（ホストで進めているもの。数に入れない）, handed, answered, aside（「いまはやらない」。数に入れない）, notYet, undated, design, idle, start, blocked, count, total, filtered }
 *   行は { type: 'host'|'question'|'assist'|'learn'|'talk'|'last'|'wait', issue, title, url, prs, priority, size, tag, now, button, reason, behind, w, entry, learn, when }。
 *   task は定期のタスクの状態（GET /tasks の state）。付いている行は、表と EPIC の流れも now の言葉を写す（#6073）。
 *   kept は設計の順番を待つ EPIC の、いままでのボタン（番号 → 行）。count は見出しの「いま動けるもの」、total は探す欄で絞る前の数（帯とタブに出す）
 */
function deskModel(o) {
    const board = o.board || {};
    const items = (board.items || []).filter(Boolean);
    const byIssue = {};
    for (const it of items) byIssue[it.issue] = it;
    const taskOf = {};
    for (const t of (o.tasks && o.tasks.issues) || []) if (t) taskOf[t.issue] = t;
    const waiters = deskWaiters(items, o.tasks);
    const today = o.today;
    const fy = o.forYou;
    const make = (type, issue, extra) => {
        const it = byIssue[issue] || {};
        const known = issue != null && Boolean(byIssue[issue]);
        const priority = known ? deskPriority(it, byIssue) : 'P2';
        const behind = issue == null ? { count: 0, epics: 0, issues: 0 } : deskBehind(issue, waiters, byIssue);
        return Object.assign({
            type, issue, title: it.title || (issue == null ? '' : '#' + issue), url: it.url || null, prs: it.prs || [], status: it.status || null,
            later: Boolean(it.later), priority, behind, size: known ? deskSize(it, byIssue) : null, reason: deskReason(priority, behind),
            tag: null, now: '', button: null, w: null,
        }, extra);
    };
    const wait = (w, extra) => {
        const it = byIssue[w.issue] || {};
        const words = deskWords(w, it);
        return make('wait', w.issue, Object.assign({ w, sort: deskSort(w, it, byIssue), title: w.title, url: w.url && (w.act === 'open' || w.act === 'screen-pr') ? it.url : w.url, prs: w.prs || [], later: w.later }, words, extra));
    };
    const rows = [];
    const out = { handed: [], notYet: [], design: [], idle: [], start: [] };
    const kept = {};
    // ホストの手が要るもの（#6032）。理由が重なったら、質問などの行は出さない（D5）
    const hosted = [];
    const hosting = [];
    // マージしたものは、質問・頼み・ホストの行も出さない（M1・#6166）。することが無い
    const merged = items.filter((it) => prFate(it).state === 'merged').map((it) => it.issue);
    for (const it of items) {
        if (merged.indexOf(it.issue) >= 0) continue;
        const entry = o.inbox.assists.find((q) => q.issue === it.issue && q.assist && q.assist.kind === 'host') || null;
        const h = hostRowOf(it, entry);
        if (!h) continue;
        hosted.push(it.issue);
        if (h.state === 'working') hosting.push(make('host', it.issue, { host: h, entry }));
        else if (h.state === 'review') {
            // ホストの AI の PR が Approve 待ち（D33）
            const url = h.pr ? String(it.url || '').replace(/\/issues\/\d+$/, '/pull/' + h.pr) : it.url;
            rows.push(make('wait', it.issue, { host: h, tag: { key: 'check', label: '確かめる' }, button: h.pr ? 'PR を見る' : 'Issue を開く',
                now: h.pr ? 'PR #' + h.pr + ' の Approve 待ち' : 'ホストの AI の確かめ待ち',
                w: { issue: it.issue, title: it.title, kind: 'check', act: 'open', url, prs: it.prs || [], targets: [it.issue],
                    happens: 'GitHub の' + (h.pr ? ' PR #' + h.pr : ' Issue') + ' を開く' } }));
        } else rows.push(make('host', it.issue, { host: h, entry, tag: { key: 'hand', label: '🖥 ホストですること' }, now: hostNow(h, entry), button: '手順を見て進める' }));
    }
    const free = (issue) => hosted.indexOf(issue) < 0 && merged.indexOf(issue) < 0;
    for (const q of o.inbox.questions.filter((x) => free(x.issue))) {
        const rec = recommendedSummary(q);
        rows.push(make('question', q.issue, { entry: q, tag: { key: 'answer', label: '答える' }, button: '答える',
            now: '質問 ' + q.questions.length + ' つ' + (rec ? ' · AI の推奨 ' + rec : '') }));
    }
    for (const q of o.inbox.assists.filter((x) => free(x.issue))) {
        const s = assistSummary(q.assist);
        rows.push(make('assist', q.issue, { entry: q, tag: { key: s.tone, label: s.chip }, now: (q.assist && q.assist.what) || '' }));
    }
    for (const l of o.inbox.learn) {
        rows.push(make('learn', null, { learn: l, title: 'ためた学び ' + l.count + ' 件を規則に足しますか', tag: { key: 'check', label: '確かめる' }, button: l.label, now: l.reason || '' }));
    }
    // 話したこと（#6133）。Issue がまだ無いので、番号の代わりに話の id で見分ける
    for (const t of o.talks || []) {
        const x = talkDeskRow(t);
        if (x) rows.push(make('talk', null, { talk: t, title: x.title, now: x.now, at: t.at, tag: x.host ? { key: 'hand', label: '🖥 ホストに渡す' } : x.late || x.ready ? { key: 'check', label: '確かめる' } : { key: 'answer', label: '答える' }, button: x.late ? 'もう一度頼む' : x.host ? '貼る文を見る' : '中を見て答える' }));
    }
    // 定期タスクの用意ができて、最後に人間かホストがすること（#6138）。1 つの Issue に 1 行（D46）
    const lasting = Object.values(taskOf).map(taskLastView).filter(Boolean);
    for (const v of lasting) {
        rows.push(make('last', v.issue, { title: (byIssue[v.issue] || {}).title || v.title, task: 'last', size: { key: 'small', label: 'タスク', parent: null }, tag: { key: 'hand', label: v.who === 'host' ? '🖥 ホストに渡す' : '人間の作業' }, now: taskLastNow(v), button: '用意できたものを見る' }));
    }
    const after = (on) => ((on || []).length ? on.map((n) => '#' + n).join('・') : 'ほかの Issue') + ' のあと';
    // 定期のタスクなど（Kind=Task）。案・質問ができていれば、ほかを待っていても出す（D45）。始めてよいかの返事は、待つあいだ出さない（D14）
    const task = (w) => {
        const t = taskOf[w.issue];
        const held = w.kind === 'idle';
        if (t && t.state === 'asked') return rows.push(wait(w, { task: t.state, tag: { key: 'answer', label: '答える' }, now: 'AI の案・質問への答え待ち', button: 'Issue を開く' }));
        if (held) return out.idle.push(wait(w));
        if (t && t.state === 'waiting') return rows.push(wait(w, { task: t.state, tag: { key: 'go', label: '返事' }, now: '始めてよいかの返事待ち' }));
        if (t && (t.state === 'held' || t.state === 'invalid')) return rows.push(wait(w, { task: t.state, tag: { key: 'check', label: '確かめる' }, now: 'タスクを始められない。理由はコメントにある' }));
        return rows.push(wait(w, { tag: { key: 'answer', label: '答える' } }));
    };
    // EPIC の行にまとめた途中の相談は、子の行で出す（人間が開くのは子。同じ用を 2 回出さない）
    const folded = fy.folded || [];
    const asked = o.inbox.questions.concat(o.inbox.assists).map((q) => q.issue).concat(hosted);
    const shown = fy.sections.reduce((a, s) => a.concat(s.rows), []).concat(folded);
    for (const w of shown) {
        if (!free(w.issue)) continue;
        const it = byIssue[w.issue] || {};
        if (w.epicPhase === 'consult' && w.targets.some((n) => asked.indexOf(n) >= 0 || folded.some((f) => f.issue === n))) continue;
        if (it.kind === 'Task') task(w);
        else if (w.kind === 'handed') out.handed.push(wait(w));
        // 設計がまだの EPIC（#6029）は、右の「EPIC の流れ」の設計の列に、ビューの順で出す。ここに重ねない
        else if (w.kind === 'decompose') {
            if (!it.designBlock) out.design.push(wait(w));
            else if (w.kept) kept[w.issue] = Object.assign({}, w, w.kept); // 前のボタンは ⋯ から使う（#6030・M11）
        }
        else if (w.kind === 'hand') {
            const d = it.lookDate || null;
            // 本文の予定（#6182）。読めていないあいだは、「次に見る日」だけで決める
            const p = humanPlanView(it, today);
            if (p) {
                const row = { plan: p, now: p.now, button: p.button, w: Object.assign({}, w, { happens: p.happens }) };
                if (p.show) rows.push(wait(w, Object.assign(row, p.host ? { tag: { key: 'hand', label: '🖥 ホストですること' } } : {})));
                else out.notYet.push(wait(w, Object.assign(row, { when: p.date ? deskDateLabel(p.date, today) + ' になったら出る' : '日を決めていない', sort: p.date || 'z', undated: !p.date })));
            } else if (d && d <= today) rows.push(wait(w, { now: '人間が行う作業' }));
            else out.notYet.push(wait(w, { when: d ? deskDateLabel(d, today) + ' になったら出る' : '日を決めていない', sort: d || 'z', undated: !d }));
        } else rows.push(wait(w));
    }
    for (const w of fy.idle) {
        if (!free(w.issue)) continue;
        const it = byIssue[w.issue] || {};
        const labels = it.labels || [];
        // 待ちが解けたら人間の作業になるもの（D44）
        const hand = it.status === 'Backlog' && it.kind !== 'EPIC' && !it.tracker && it.kind !== 'Task' && it.aiStatus !== 'Discussing' && it.hitl;
        if (it.kind === 'Task') task(w);
        else if (hand && labels.indexOf('🚀 after-release') >= 0) out.notYet.push(wait(w, { when: 'リリースのあと', sort: 'y' }));
        else if (hand && (it.waitReason === 'waiting' || it.waiting)) out.notYet.push(wait(w, { when: after(it.waitingOn), sort: 'x' }));
        else out.idle.push(wait(w));
    }
    // 定期のタスクは、次の回に AI の用意ができたら出る（D36）。見張りのタスク（builtin）は人間の番にならないので出さない
    for (const n of Object.keys(taskOf)) {
        const t = taskOf[n];
        const it = byIssue[t.issue];
        if (t.type !== 'cron' || t.builtin || ['scheduled', 'queued', 'running'].indexOf(t.state) < 0 || (it && it.hitl) || !free(t.issue) || lasting.some((v) => v.issue === t.issue)) continue;
        const d = t.nextRunAt ? new Date(t.nextRunAt) : null;
        const iso = d ? d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0') : null;
        out.notYet.push(make('wait', t.issue, { title: t.title || (it && it.title) || '#' + t.issue, sort: iso || 'x',
            when: (iso && t.state === 'scheduled' ? deskDateLabel(iso, today) + ' に ' : '') + 'AI の用意ができたら出る' }));
    }
    out.start = (fy.start || []).filter((w) => free(w.issue)).map((w) => wait(w));
    const blocked = o.blocked || [];
    const stopped = blocked.map((b) => b.issue);
    const order = (a, b) => (a.priority < b.priority ? -1 : a.priority > b.priority ? 1 : 0)
        || b.behind.count - a.behind.count || (a.issue == null && b.issue == null ? (a.at || Infinity) - (b.at || Infinity) || 0 : a.issue == null ? 1 : b.issue == null ? -1 : a.issue - b.issue);
    // 止まっている worker の欄に出ている Issue は、行を重ねない（D5）
    const live = rows.filter((r) => r.issue == null || stopped.indexOf(r.issue) < 0);
    // 人間が「いまはやらない」に外したもの（#6033）。どの用を外したかは daemon（aside.js）が決める。日を先へ変えた人間の作業も、ここに置いたままにする
    const isAside = (r) => (o.aside || []).indexOf(r.type === 'learn' ? 'learn' : r.type === 'talk' ? r.talk.id : r.issue) >= 0;
    const aside = live.concat(out.notYet.filter((r) => stopped.indexOf(r.issue) < 0)).filter(isAside);
    // 設計を待つ並びから外した EPIC（#6137）。作業机の行が無いので、ここで足す。when があるので、人間の番には数えない
    for (const it of items) {
        if (!(it.kind === 'EPIC' || it.tracker) || it.designBlock !== it.issue || it.status === 'Close' || it.status === 'Done' || (it.design && it.design.turn !== 'done')
            || (o.aside || []).indexOf(it.issue) < 0 || aside.some((r) => r.issue === it.issue)) continue;
        aside.push(make('wait', it.issue, { shelved: true, when: '設計の順番から外してあります' + (it.designKept ? '。設計の作りかけ（' + it.designKept.label + '）が残っています' : '') }));
    }
    const all = live.filter((r) => !isAside(r)).sort(order);
    const q = String(o.query || '').trim();
    const hit = (list) => (q ? list.filter((r) => matchesQuery(r, q)) : list);
    const list = hit(all);
    const keep = (r) => !isAside(r);
    const undated = out.notYet.filter((r) => r.undated && keep(r)).length;
    const notYet = hit(out.notYet.filter(keep)).sort((a, b) => (a.sort < b.sort ? -1 : a.sort > b.sort ? 1 : order(a, b)));
    return {
        next: q ? null : list[0] || null, after: q ? list : list.slice(1),
        hosting: hit(hosting).sort(order), handed: hit(out.handed), answered: o.inbox.answered, aside: hit(aside).sort(order), notYet, undated,
        design: hit(out.design).sort(order), idle: hit(out.idle).sort(order), start: hit(out.start).sort(order),
        kept, blocked: blocked.length, count: q ? list.length : all.length + blocked.length, total: all.length + blocked.length, filtered: Boolean(q),
    };
}

/**
 * AI がいま進めている数（D35）。EPIC と小さなタスクだけを数える。EPIC の子・タスク・人間の番・待ち・
 * 置いてあるもの（Backlog・Icebox）・ホストで進めているものは入れない。
 * @param {object[]} items board の items
 * @returns {{epics:number, small:number}}
 */
function deskAiCount(items) {
    const byIssue = {};
    for (const it of items || []) byIssue[it.issue] = it;
    const r = { epics: 0, small: 0 };
    for (const it of items || []) {
        const labels = it.labels || [];
        if (prFate(it).state === 'merged') continue; // 片づけを待つだけ（D78）
        // モニターから頼んだ設計（#6126）
        if (it.design && it.design.turn !== 'done' && it.status !== 'Close' && it.status !== 'Done') { if (it.design.turn === 'ai') r.epics++; continue; }
        if (it.designAhead && it.designAhead.state === 'making') { r.epics++; continue; }
        // 🙋 や Backlog のままでも、AI が確かめ中・直し中・設計中の EPIC は AI が進めている（#6030）
        if (it.turn && it.turn.state !== 'asking' && !it.turn.stale && it.status !== 'Close' && it.status !== 'Done') { r.epics++; continue; }
        if (['Close', 'Done', 'Backlog', 'Icebox'].indexOf(it.status) >= 0 || it.hitl || it.waiting || it.kind === 'Task' || epicHalted(it)) continue;
        if (labels.indexOf('🖥 ホストで続ける') >= 0 || labels.indexOf('🚀 after-release') >= 0) continue;
        const k = deskSize(it, byIssue).key;
        if (k === 'epic') r.epics++; else if (k === 'small') r.small++;
    }
    return r;
}

/**
 * 板を読めていないときの文（D26）。前に読めた中身は、いつの時点かを付けて残す。blind は、まだ一度も読めていない
 * （「することはありません」と言わない）。入れ直したあと、読めないまま・認証で止まったままのときは、そう言う（D34・D75）。
 * @param {object} board { updatedAt, boardError, bootWait, authError, pausedBy }
 * @param {boolean} [offline] daemon につながらない
 * @returns {{text:string, blind:boolean}|null}
 */
function deskReadNote(board, offline) {
    const b = board || {};
    const bad = offline ? 'いま autopilot につながりません' : b.boardError ? 'いま GitHub を読めません' : '';
    const stuck = b.boardError || b.bootWait || b.authError || b.pausedBy === 'auth';
    if (!b.updatedAt) return { text: offline ? bad : stuck ? 'まだ GitHub を読めていません' : 'GitHub を読んでいます', blind: true };
    if (!bad) return null;
    const t = new Date(b.updatedAt);
    return { text: t.getHours() + ':' + String(t.getMinutes()).padStart(2, '0') + ' の時点（' + bad + '）', blind: false };
}

/**
 * 「日を決めてください」を出すか（D11）。その月に初めて画面を見た日のあいだだけ出す。
 * @param {string|null} prev 前に出した日（YYYY-MM-DD）
 * @param {string} today
 * @returns {{show:boolean, save:(string|null)}} save は覚え直す日（変わらなければ null）
 */
function undatedNoticePlan(prev, today) {
    if (prev === today) return { show: true, save: null };
    if (prev && String(prev).slice(0, 7) === today.slice(0, 7)) return { show: false, save: null };
    return { show: true, save: today };
}

/**
 * GitHub の画面から戻ったときに、daemon に 1 件だけ読み直してもらう Issue（M5・#6166）。次の 1 件に PR があるときだけで、
 * PR が閉じていても読む（D21。新しい PR が開いているかもしれない）。
 * @param {object} desk deskModel の結果（探す欄で絞る前）
 * @param {object} board
 * @returns {number|null}
 */
function deskRereadTarget(desk, board) {
    const n = desk && desk.next ? desk.next.issue : null;
    const it = n == null ? null : ((board && board.items) || []).find((x) => x && x.issue === n);
    return it && it.kind !== 'Task' && ((it.prs || []).length || it.topicPr) ? n : null;
}

/** ブラウザへ埋め込む関数（monitor.js の SHARED_CLIENT_FNS） */
const DESK_CLIENT_FNS = [
    deskDateLabel, deskPriority, deskWaiters, deskBehind, deskSize, deskReason, deskWords, deskSort, deskModel, deskAiCount, deskReadNote, deskRereadTarget, undatedNoticePlan,
];

module.exports = {
    deskDateLabel, deskPriority, deskWaiters, deskBehind, deskSize, deskReason, deskWords, deskSort, deskModel, deskAiCount, deskReadNote, deskRereadTarget, undatedNoticePlan,
    DESK_CLIENT_FNS,
};
