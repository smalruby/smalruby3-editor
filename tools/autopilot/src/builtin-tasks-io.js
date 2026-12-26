'use strict';
/**
 * builtin-tasks-io.js — 古い定義のタスクを Issue（Kind=Task）へ移す道具の I/O（#4646）。計画は builtin-tasks.js。
 *
 * 既定は dry-run（作る題と本文を出すだけ）。`--apply` で作る。何度流しても増えない:
 *  - もうある Issue は、開いた `🤖 autopilot` の一覧（作った直後も出る）と題の search（閉じたものも出る）の両方で探す
 *  - 途中で止まって Project に入っていない・Kind が違う Issue は、次に流したときに直す
 *  - 止めてある組みこみは手元の定義に残す。外すと、次に流したとき止めたことが分からず作ってしまう（#4831）
 *  - もうある Issue は閉じない・書きかえない。止めた・変えた予定が Issue に入っていなければ、手元の定義に残して文で出す（#4844）
 * 🙋 は付けない。ゴーサインを聞くのは daemon（task-issues-io.js）だけ。
 */

const fs = require('fs');
const path = require('path');

const project = require('./project');
const { AUTOPILOT_LABEL, TASK_KIND, sanitizeForSurface } = require('./phases');
const B = require('./builtin-tasks');

const LOCAL_FILE = 'tmp/autopilot-tasks.local.json';
const STATE_FILE = 'tmp/autopilot-tasks-state.json';

/** 無ければ fallback。壊れているときは投げる（読めないまま消さない） */
function readJson(file, fallback) {
    if (!fs.existsSync(file)) return fallback;
    return JSON.parse(fs.readFileSync(file, 'utf8'));
}

/** 動いている daemon の `GET /tasks`。つながらなければ null */
async function fetchTasks(port) {
    try {
        const r = await fetch(`http://127.0.0.1:${port}/tasks`, { signal: AbortSignal.timeout(5000) });
        return r.ok ? await r.json() : null;
    } catch { return null; }
}

/** 手元の定義から 1 つ外す。空になったらファイルを消す */
function dropLocal(root, id) {
    const file = path.join(root, LOCAL_FILE);
    const cur = readJson(file, null);
    if (!cur) return;
    const tasks = (cur.tasks || []).filter((t) => t.id !== id);
    if (tasks.length) {
        fs.writeFileSync(`${file}.tmp`, JSON.stringify({ ...cur, tasks }, null, 2));
        fs.renameSync(`${file}.tmp`, file);
    } else fs.rmSync(file);
}

const LABELS = { create: '作る', exists: 'もうある', closed: '閉じてある', skip: '移さない', manual: '人間が決める' };

/**
 * @param {{root: string, owner: string, project: number, repo: string, assignee: string|null, port: number, nowMs: number,
 *   apply?: boolean, local?: boolean}} o local は、手元の自作のタスクも移すか（題とさせることが公開の Issue になる）
 * @param {{io?: object, out: function, fetchTasks?: function}} deps
 * @returns {Promise<{ok: boolean, steps?: object[]}>}
 */
async function migrateTasks(o, deps) {
    const io = { ...project, ...(deps.io || {}) };
    const out = deps.out;
    const stop = (why) => { out(`止まりました: ${why}`); return { ok: false }; };
    if (!o.assignee) return stop('担当が分かりません。`--assignee <login>` か環境変数 AUTOPILOT_ASSIGNEE で渡してください。');

    const localDefs = (readJson(path.join(o.root, LOCAL_FILE), {}) || {}).tasks || [];
    const taskState = readJson(path.join(o.root, STATE_FILE), {}) || {};
    let issues;
    try {
        const token = await io.readToken();
        issues = [...await io.listOpenIssuesByLabel(o.repo, { label: AUTOPILOT_LABEL, assignee: o.assignee }, token),
            ...await io.searchIssuesByTitle(o.repo, B.BUILTIN_TASK_SEARCH_PHRASE, token)];
        for (const n of B.issuesToCompare({ assignee: o.assignee, issues, local: localDefs })) {
            const body = await io.getIssueBody(o.repo, n, token);
            issues = issues.map((i) => (i.number === n ? { ...i, body } : i));
        }
    } catch (e) {
        // 片方でも探せないまま作ると、二重になる
        return stop(`もうある Issue を探す・読むことができませんでした（${sanitizeForSurface(e.message, 200)}）`);
    }
    const steps = B.taskMigrationPlan({ assignee: o.assignee, issues, local: localDefs, taskState, nowMs: o.nowMs });
    for (const s of steps) {
        out(`- ${s.id}: ${LABELS[s.action]}${s.issue ? ` #${s.issue}` : ''}${s.reason ? `（${s.reason}）` : ''}`
            + `${s.action === 'closed' ? '（動かすなら、その Issue を開きなおす）' : ''}${s.local && !o.local && s.action === 'create' ? '（手元の定義。--local を付けると移す）' : ''}`);
        if (s.action === 'create' && !o.apply) out(`\n${`題: ${s.title}\n\n${s.body}`.replace(/^/gm, '    ')}\n`);
    }
    if (!o.apply) { out('dry-run です。何も書いていません。作るときは --apply を付けます。'); return { ok: true, steps }; }

    const live = await (deps.fetchTasks || fetchTasks)(o.port);
    if (live && Array.isArray(live.tasks)) return stop('古い版の daemon が動いています。二重に動くので、再起動してから流してください。');
    const token = await io.botToken();
    const fields = await io.getFields(o.owner, o.project, token);
    if (!fields.Kind || !fields.Kind.options || !fields.Kind.options[TASK_KIND]) {
        return stop(`Project の Kind に ${TASK_KIND} がありません。人間が選択肢を足してから流してください。`);
    }
    const ctx = { projectId: (await io.getProject(o.owner, o.project, token)).id, fields };
    const items = new Map((await io.listItems(o.owner, o.project, token)).map((it) => [it.issue, it]));

    let ok = true;
    for (const s of steps) {
        if (s.local && !o.local) continue;
        try {
            let { issue } = s;
            if (s.action === 'create') {
                issue = await io.createIssue(o.repo, { title: s.title, body: s.body, labels: [AUTOPILOT_LABEL], assignees: [o.assignee] }, token);
                out(`${s.id}: #${issue} を作りました`);
            }
            if (s.action === 'create' || s.action === 'exists') {
                const item = items.get(issue);
                // Kind を先に書く（Status だけが入った隙に、daemon がふつうの Issue として動かさないように）
                const intents = [
                    ...(item && item.kind === TASK_KIND ? [] : [{ field: 'Kind', value: TASK_KIND }]),
                    ...(item && item.status ? [] : [{ field: 'Status', value: 'Backlog' }]),
                ];
                if (intents.length) {
                    const itemId = await io.addIssue(o.owner, o.project, o.repo, issue, token);
                    await io.applyIntents(ctx, itemId, intents, token);
                }
            }
            if ((s.local || s.overridden) && s.action !== 'manual' && !s.keep) dropLocal(o.root, s.id);
        } catch (e) {
            ok = false;
            out(`${s.id}: 途中で失敗しました。もう一度流すと続きから直します: ${sanitizeForSurface(e.message, 300)}`);
        }
    }
    const left = (readJson(path.join(o.root, LOCAL_FILE), {}) || {}).tasks || [];
    if (ok && !left.length) fs.rmSync(path.join(o.root, STATE_FILE), { force: true });
    if (left.length) out(`手元の定義が残っています: ${left.map((t) => `${t.id}${t.enabled === false ? '（止めてあります）' : ''}`).join(', ')}（${LOCAL_FILE}。daemon はもう読みません）`);
    return { ok, steps };
}

module.exports = { migrateTasks };
