'use strict';
// SPDX-License-Identifier: MIT
/**
 * talk-make.js — 話したことを、人間が押したときだけ、GitHub の EPIC か小さなタスクにする I/O（#6134・EPIC #6013）。
 *
 * 出す文は talk-public.js が決める。ここは順番だけを持つ: 見えていた文と同じか → 言葉の見直し → 画像 → Issue → Project。
 * 1 歩ごとに置き場へ書くので、どこで止まっても、押し直すと続きから進み、Issue は 1 つしかできない。
 * 始めてよい形（担当つきの Sprint Backlog・🙋 なし）になるのは最後の 1 歩だけにし、triage や分解が途中の形を拾わないようにする。
 * 話した言葉を、ログ・失敗の文に出さない。
 */
const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { phaseSettings } = require('./settings');
const { AUTOPILOT_LABEL, HITL_LABEL, EPIC_STAGE_FIELD, EPIC_STAGE_DESIGN, workerLaunchEnv, sanitizeForSurface, isAutopilotMarkerComment } = require('./phases');
const { cleanImage } = require('./image-clean');
const { talkPlace, talkReady } = require('./monitor-talk');
const P = require('./talk-public');
const T = require('./talk');
const { talkView, publicOf } = require('./talk-io');

const CHECK_TIMEOUT_MS = 90_000;
/** GitHub の本文は 65,536 字まで */
const BODY_MAX = 65_000;

/** ログに書く失敗のわけ。gh の失敗の文には、引数の全部（題と本文）が入るので、gh が返した文だけにする */
const reasonOf = (e) => sanitizeForSurface(/^Command failed/.test(e.message) ? String(e.stderr || '').trim() || `exit ${e.code}` : e.message);

/** 道具を 1 つも持たない `claude -p` に 1 回だけ聞く。文は引数でなく標準入力で渡す（プロセスの一覧に出さない） */
function askClaude(args, input, command) {
    return new Promise((resolve, reject) => {
        const child = spawn(command, args, { cwd: os.tmpdir(), stdio: ['pipe', 'pipe', 'ignore'], env: workerLaunchEnv(process.env) });
        let out = '';
        const timer = setTimeout(() => { child.kill('SIGKILL'); reject(new Error('check timeout')); }, CHECK_TIMEOUT_MS);
        child.stdout.on('data', (d) => { out += d; });
        child.stdin.on('error', () => { /* 起動できなければ、下の error か close で分かる */ });
        child.on('error', (e) => { clearTimeout(timer); reject(e); });
        child.on('close', (code) => { clearTimeout(timer); if (code === 0) resolve(out); else reject(new Error(`check exited ${code}`)); });
        child.stdin.end(input);
    });
}

/**
 * 公開の GitHub に出す文に、出さないほうがよい言葉が無いかを AI が見る。アイデアのほか、作業の所で話したこと（#6098・#6099）にも使える。
 * 読めなければ投げる（「無かった」と取りちがえて公開しない）。
 * @param {object} cfg { settings, promptDir }
 * @param {string} text 出す文
 * @param {string[]} okWords 人間が「出してよい」と答えた言葉
 * @param {{ask?:Function}} [deps]
 * @returns {Promise<{words:string, why:string, instead?:string}[]>}
 */
async function checkPublicText(cfg, text, okWords, deps = {}) {
    const rules = fs.readFileSync(path.join(cfg.promptDir || path.join(__dirname, '..', 'prompts'), 'parts', 'talk-public.md'), 'utf8').split('\n## License')[0];
    const { model } = phaseSettings(cfg.settings, 'talk-sort');
    const args = ['-p', ...(model ? ['--model', model] : []), '--restricted', '--tools', '', '--strict-mcp-config', '--disable-slash-commands', '--no-session-persistence'];
    const input = `${rules}\n\n${JSON.stringify({ ok: okWords, text }, null, 1)}\n`;
    for (let i = 0; i < 2; i++) {
        const found = P.readPublicCheck(await (deps.ask || askClaude)(args, input, (cfg.settings && cfg.settings.claudeCommand) || 'claude'), text);
        if (found) return found;
    }
    throw new Error('check reply not readable');
}

/** 前に作ったのに、番号を覚えられなかった Issue。目印は autopilot の Bot のものだけを信じる */
async function findMade(t, cfg, io, token) {
    const marker = `${P.TALK_MARKER_PREFIX}${t.id} -->`;
    const hit = (await io.listOpenIssuesByLabel(cfg.repo, { label: AUTOPILOT_LABEL }, token)).find((x) => x.firstLine.trim() === marker && isAutopilotMarkerComment(x));
    return hit ? hit.number : null;
}

/** 選んだ画像を、情報を落として読む。1 枚でも直せなければ投げる（`human` は人間に見せる文） */
function publicImages(t, store) {
    return (t.publish || []).map((n) => {
        const im = t.images.find((x) => x.n === n);
        try { return { path: `${n}.${im.type}`, bytes: cleanImage(fs.readFileSync(store.imageFile(t.id, n).file), im.type) }; } catch {
            throw Object.assign(new Error(`image ${n} not readable`), { human: `画像 ${n} を、公開できる形に直せませんでした。「出す」を外すか、別の画像で言い直してください。` });
        }
    });
}

/**
 * Project に入れる。Kind・列を先に書き、Status、担当の順。担当を見ない daemon（--assignee なし）は 🙋 だけが止めるので、最後に外す。
 * @param {{issue:number, kind:string, fields?:boolean}} made
 * @param {Function} keep 進んだ所を置き場に書く
 */
async function enroll(made, cfg, io, token, keep) {
    const epic = made.kind === 'epic';
    const ctx = { projectId: cfg.projectId, fields: cfg.fields };
    if (!made.fields) {
        const itemId = await io.addIssue(cfg.owner, cfg.project, cfg.repo, made.issue, token);
        await io.applyIntents(ctx, itemId, epic
            ? [{ field: 'Kind', value: 'EPIC' }, { field: 'Status', value: 'Backlog' }, { field: EPIC_STAGE_FIELD, value: EPIC_STAGE_DESIGN }]
            : [{ field: 'Kind', value: 'Issue' }, { field: 'Size', value: 'small' }, { field: 'Status', value: 'Sprint Backlog' }], token);
        // ここから先で止まって押し直したとき、もう始まっているものの Status を戻さない
        keep({ ...made, fields: true });
    }
    if (cfg.assignee) await io.addAssignees(cfg.repo, made.issue, [cfg.assignee], token);
    else if (!epic) await io.editLabels(cfg.repo, made.issue, 'issue', { remove: [HITL_LABEL] }, token);
}

/**
 * `POST /talks/make` の 1 回分。`title`・`text` は、押した画面で見えていた文（いまの文と違えば書かない・D11）。
 * @param {object} ctx { cfg, state, log, onMade } onMade は、始めてよいものができたとき
 * @param {{id:string, rev:number, title:string, text:string}} body
 * @param {object} [deps] I/O の差し替え（テスト用）
 * @returns {Promise<{status:number, body:object}>}
 */
async function makeTalk({ cfg, state, log, onMade }, body, deps = {}) {
    const project = require('./project');
    const io = { check: checkPublicText, botToken: project.botToken, createIssue: project.createIssue, listOpenIssuesByLabel: project.listOpenIssuesByLabel, putImagesOnBranch: project.putImagesOnBranch,
        addIssue: project.addIssue, applyIntents: project.applyIntents, addAssignees: project.addAssignees, editLabels: project.editLabels,
        deleteBranch: project.deleteBranch, updateIssueText: project.updateIssueText, ...deps };
    const store = state.talkStore;
    const making = state.talkMaking || (state.talkMaking = new Set());
    const id = body && typeof body.id === 'string' ? body.id : '';
    let t = store.get(id);
    const no = (status, error, message, notNow) => ({ status, body: { error, message, ...(notNow ? { notNow: true } : {}), ...(t ? { talk: talkView(t, cfg, making.has(id)) } : {}) } });
    if (!t) return no(404, 'no such talk', 'もうありません。');
    if (making.has(id)) return no(409, 'already making', 'いま作っているところです。少し待ってください。', true);
    if (T.ENDS.includes(t.state) || body.rev !== T.revOf(t)) return no(409, 'the talk has changed', '様子が変わりました。いまの様子を見てください。', true);
    // Project の列をまだ読めていないと、並びに入れられない
    if (state.booting) return no(409, 'booting', 'autopilot の起動の途中です。少し待ってから、もう一度押してください。', true);
    const keep = (made) => {
        const next = { ...t, made, creating: false };
        // Issue はもうできている。置き場に書けなくても、番号を忘れない
        try { t = store.put(next); } catch (e) { log(`talk ${id}: not saved: ${e.code || e.name}`); store.remember(next); t = next; }
    };
    making.add(id);
    let refused = null;
    try {
        if (!t.made) {
            const place = talkPlace(t);
            const doc = publicOf(t, cfg);
            if (!place || !['epic', 'small'].includes(place.kind)) refused = no(400, 'not makeable', 'この種類では作れません。');
            else if (!talkReady(t).ok) refused = no(400, 'not ready', '空いている欄か、どうするか選んでいない言葉があるので、まだ作れません。');
            else if (body.title !== doc.title || body.text !== doc.body) refused = no(409, 'the text has changed', 'GitHub に出る文が変わりました。いまの文を見て、もう一度押してください。', true);
            else if (doc.body.length > BODY_MAX) refused = no(400, 'too long', '文が長すぎて、GitHub に出せません。欄を短くするか、言い直して短くしてください。');
            if (refused) return refused;
            if (t.checked !== doc.plain) {
                let found;
                try { found = await io.check(cfg, doc.plain, (t.marks || []).filter((m) => m.state === 'ok').map((m) => m.words)); } catch (e) {
                    log(`talk ${id}: public check failed: ${reasonOf(e)}`);
                    return (refused = no(503, 'public check failed', '公開してよい文かを AI が確かめられなかったので、作っていません。もう一度押してください。'));
                }
                const marked = P.addMarks(t, found, doc.plain);
                if (marked !== t) {
                    t = store.put(marked);
                    return (refused = no(409, 'words to settle', `公開しないほうがよい言葉があるので、作っていません: 「${found.map((f) => f.words).join('」「')}」`, true));
                }
                t = store.put({ ...t, checked: doc.plain });
            }
            const images = publicImages(t, store);
            const token = await io.botToken();
            const before = t.creating ? await findMade(t, cfg, io, token) : null;
            const again = t.creating;
            t = store.put({ ...t, creating: true });
            // 本文の絵が切れて見える時間を作らないよう、画像を先に置く。前の回に置いて、そのあと選びを外したものは残さない
            if (images.length) await io.putImagesOnBranch(cfg.repo, P.talkImageBranch(id), images, token);
            else if (again) await io.deleteBranch(cfg.repo, P.talkImageBranch(id), token);
            const hold = place.kind === 'epic' || !cfg.assignee;
            if (before) {
                // 前の回のあとで、文や種類を替えているかもしれない
                await io.updateIssueText(cfg.repo, before, { title: doc.title, body: doc.body }, token);
                await io.editLabels(cfg.repo, before, 'issue', { [hold ? 'add' : 'remove']: [HITL_LABEL] }, token);
            }
            const issue = before || await io.createIssue(cfg.repo, { title: doc.title, body: doc.body, labels: [AUTOPILOT_LABEL, ...(hold ? [HITL_LABEL] : [])] }, token);
            keep({ issue, kind: place.kind });
            log(`talk ${id}: made #${issue} (${place.kind})`);
        }
        await enroll(t.made, cfg, io, await io.botToken(), keep);
        const done = { ...T.endTalk(t, 'done', cfg.now()), result: { issue: t.made.issue, kind: t.made.kind } };
        try { t = store.put(done); } catch (e) { log(`talk ${id}: not saved: ${e.code || e.name}`); store.remember(done); t = done; }
        if (t.made.kind === 'small' && onMade) onMade();
        making.delete(id);
        return { status: 200, body: { ok: true, talk: talkView(t, cfg, false) } };
    } catch (e) {
        log(`talk ${id}: not made: ${reasonOf(e)}`);
        // Issue の無いまま、選んだ画像だけが公開されて残らないようにする（押し直すと、また置く）
        let left = '';
        if (t.creating && !t.made && (t.publish || []).length) {
            try { await io.deleteBranch(cfg.repo, P.talkImageBranch(id), await io.botToken()); } catch (e2) {
                log(`talk ${id}: images not removed: ${reasonOf(e2)}`);
                left = `選んだ画像は、GitHub の枝 ${P.talkImageBranch(id)} に残っているかもしれません。`;
            }
        }
        refused = no(502, 'talk not made', left + (e.human || (t.made ? `#${t.made.issue} はできましたが、並びに入れる所で止まりました。もう一度押すと、続きから進みます。` : 'GitHub に作れませんでした。もう一度押してください（2 つできることはありません）。')));
        return refused;
    } finally {
        making.delete(id);
        if (refused && refused.body.talk) refused.body.talk.making = false;
    }
}

module.exports = { makeTalk, checkPublicText };
