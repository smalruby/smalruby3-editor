'use strict';
// SPDX-License-Identifier: MIT
/**
 * talk-task-io.js — 話したことを定期タスクにする I/O（#6138・EPIC #6013）。
 *
 * Bot の名前で作ったタスクは動かない（書きこみの権限がある人間だけ・task-issues-io.js）ので、ここでも作らず、題と予定の入った
 * GitHub の作成の画面の URL を返すだけにする。できるまで話は人間の番に残り、daemon がそのタスクの本文をふだんどおり読んだときに、
 * 本文の見えない印で結ぶ（{@link linkTaskTalk}。題が変わっても分かり、GitHub を読む回数は増えない）。話した言葉を、ログ・失敗の文に出さない。
 */
const T = require('./talk');
const TI = require('./task-issues');
const { talkPlace } = require('./monitor-talk');
const { talkTaskInput, talkTaskPublic, talkTaskMake } = require('./talk-task');
const { talkView } = require('./talk-io');
const { makeIo, settleBefore, reasonOf } = require('./talk-make');

/**
 * `POST /talks/task` の 1 回分。`title`・`text` は、押した画面で見えていた文。
 * @param {object} ctx { cfg, state, log }
 * @param {{id:string, rev:number, title:string, text:string}} body
 * @param {object} [deps] I/O の差し替え（テスト用）
 * @returns {Promise<{status:number, body:object}>}
 */
async function openTaskPage({ cfg, state, log }, body, deps = {}) {
    const io = { ...makeIo(), ...deps };
    const store = state.talkStore;
    const making = state.talkMaking || (state.talkMaking = new Set());
    const id = body && typeof body.id === 'string' ? body.id : '';
    let t = store.get(id);
    const no = (status, error, message, notNow) => ({ status, body: { error, message, ...(notNow ? { notNow: true } : {}), ...(t ? { talk: talkView(t, cfg, false, state) } : {}) } });
    if (!t) return no(404, 'no such talk', 'もうありません。');
    if (making.has(id)) return no(409, 'already making', 'いま確かめているところです。少し待ってください。', true);
    if (T.ENDS.includes(t.state) || body.rev !== T.revOf(t)) return no(409, 'the talk has changed', '様子が変わりました。いまの様子を見てください。', true);
    const mk = talkTaskMake(t, cfg.now());
    if (!mk) return no(400, 'not a task', 'この種類では、定期タスクを作れません。');
    if (!mk.ok) return no(400, 'not ready', `まだ開けません。${mk.why}`);
    // task-issues-io.js からもここを呼ぶので、使うときに読む
    const made = require('./task-issues-io').draftTaskIssue(talkTaskInput(t), cfg);
    if (made.status !== 200) return no(400, 'bad task', made.body.error);
    const { title, body: text, url, hasBody } = made.body;
    if (body.title !== title || body.text !== text) return no(409, 'the text has changed', 'GitHub に出る文が変わりました。いまの文を見て、もう一度押してください。', true);
    making.add(id);
    try {
        const ready = await settleBefore(t, talkTaskPublic(t).plain, { cfg, state, io, log });
        t = ready.t;
        if (ready.refuse) return no(...ready.refuse);
        t = store.put({ ...t, rev: T.revOf(t) + 1, opening: { at: cfg.now(), url, hasBody, title, body: text } });
        return { status: 200, body: { ok: true, ...(ready.warn ? { warn: '似たものは、探せませんでした。' } : {}), talk: talkView(t, cfg, false, state) } };
    } catch (e) {
        log(`talk ${id}: task page not ready: ${reasonOf(e)}`);
        return no(502, 'task page not ready', '作る画面を用意できませんでした。もう一度押してください。');
    } finally {
        making.delete(id);
    }
}

/**
 * タスクの Issue の本文に印があれば、その話を済みにする。**書いた人が人間だと確かめたあとに**呼ぶ（Bot が作ったものでは済みにしない）。
 * 何度呼んでもよい。種類を替えたもの・作る画面を開いていないもの・終えたものには当てない。
 */
function linkTaskTalk(state, issue, body, cfg, log) {
    const id = state.talkStore && TI.talkIdOfTask(body);
    const t = id && state.talkStore.get(id);
    if (!t || T.ENDS.includes(t.state) || !t.opening || (talkPlace(t) || {}).kind !== 'task' || (state.talkMaking && state.talkMaking.has(id))) return;
    try {
        state.talkStore.put({ ...T.endTalk(t, 'done', cfg.now()), result: { issue, kind: 'task' } });
        log(`talk ${id}: task #${issue} was made`);
    } catch (e) { log(`talk ${id}: not saved: ${e.code || e.name}`); }
}

module.exports = { openTaskPage, linkTaskTalk };
