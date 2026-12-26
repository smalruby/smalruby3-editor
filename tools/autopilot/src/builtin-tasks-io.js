'use strict';
/**
 * builtin-tasks-io.js — タスクの Issue（Kind=Task）の下書きを出す道具の I/O（#4646・#5042）。計画は builtin-tasks.js。
 *
 * 題と本文を出すだけで、何も書かない。タスクは人間の名義の Issue しか動かないので、作るのは人間か、人間に下書きを
 * 認めてもらったホストの AI が人間の名義で行う。もうある Issue は、開いた `🤖 autopilot` の一覧（作った直後も出る）と
 * 題の search（閉じたものも出る）の両方で探し、書きこみの権限がある人間が作ったものだけを「もうある」とみなす。
 */

const fs = require('fs');
const path = require('path');

const project = require('./project');
const { AUTOPILOT_LABEL, sanitizeForSurface, isTrustedHuman } = require('./phases');
const B = require('./builtin-tasks');

const LOCAL_FILE = 'tmp/autopilot-tasks.local.json';
const STATE_FILE = 'tmp/autopilot-tasks-state.json';

/** 無ければ fallback。壊れているときは投げる（読めないまま消さない） */
function readJson(file, fallback) {
    if (!fs.existsSync(file)) return fallback;
    return JSON.parse(fs.readFileSync(file, 'utf8'));
}

const LABELS = { create: '下書き', exists: 'もうある', closed: '閉じてある', skip: '移さない', manual: '人間が決める' };

/**
 * @param {{root: string, repo: string, assignee: string|null, nowMs: number}} o
 * @param {{io?: object, out: function}} deps
 * @returns {Promise<{ok: boolean, steps?: object[]}>}
 */
async function draftTasks(o, deps) {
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
        const permissions = await io.resolvePermissions(o.repo, issues.map((i) => i.user), token);
        issues = issues.map((i) => ({ ...i, byHuman: isTrustedHuman(i.user, permissions) }));
        for (const n of B.issuesToCompare({ assignee: o.assignee, issues, local: localDefs })) {
            const body = await io.getIssueBody(o.repo, n, token);
            issues = issues.map((i) => (i.number === n ? { ...i, body } : i));
        }
    } catch (e) {
        // 片方でも探せないまま下書きを出すと、二重に作らせてしまう
        return stop(`もうある Issue を探す・読むことができませんでした（${sanitizeForSurface(e.message, 200)}）`);
    }
    const steps = B.taskMigrationPlan({ assignee: o.assignee, issues, local: localDefs, taskState, nowMs: o.nowMs });
    for (const s of steps) {
        out(`- ${s.id}: ${LABELS[s.action]}${s.issue ? ` #${s.issue}` : ''}${s.reason ? `（${s.reason}）` : ''}`
            + `${s.action === 'closed' ? '（動かすなら、その Issue を開きなおす）' : ''}${s.local && s.action === 'create' ? '（手元の定義。公開の Issue になる）' : ''}`);
        if (s.action === 'create') out(`\n${`題: ${s.title}\n\n${s.body}`.replace(/^/gm, '    ')}\n`);
    }
    out(`下書きです。何も書いていません。人間の名義で Issue を作り（🙋 HITL と担当 ${o.assignee} を付ける）、Project に入れて Kind=Task、Status=Backlog の順に書いてください。Bot の名義で作ったものは動きません。`);
    return { ok: true, steps };
}

module.exports = { draftTasks };
