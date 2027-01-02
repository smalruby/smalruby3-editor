'use strict';
// SPDX-License-Identifier: MIT
/**
 * design-verify-io.js — 設計の検証（design-verify.js）のファイルの置き場・worker への渡し方・流し方（#6131・EPIC #6012）。
 *
 * 置き場は `<状態の置き場>/design/<EPIC>-verify/`（git の外）。正はここだけで、worker には要るものだけを worktree の `tmp/design-verify/` に写し、
 * 終わったら取りこんで worktree から消す。設計の記録を消すときに、置き場ごと消す。
 * 場面を書く worker（e4）には、仕様書と、自分が前に書いた場面だけを写す。別の worktree を使い、EPIC の番号も教えない。
 */
const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');
const { stateDir } = require('./current-status-job');
const { verifyBody, agreedOf } = require('./design-verify');
const { renderTesterSpec } = require('./epic-verify');

const FILES = ['story.md', 'ops.md', 'proto.mjs', 'scenes.mjs'];
/** 区切りごとに、worker に見せるもの（spec.md は作って渡す）と、受け取るもの。試作を書くあいだ、場面は見せない（verify.md の 3） */
const SHOWN = { spec: ['story.md', 'ops.md', 'proto.mjs'], scenes: ['scenes.mjs'], proto: ['story.md', 'ops.md', 'proto.mjs'], fix: FILES };
const TAKEN = { spec: ['story.md', 'ops.md'], scenes: ['scenes.mjs'], proto: ['proto.mjs'], fix: ['story.md', 'ops.md', 'proto.mjs'] };
/** worker が書いた 1 つのファイルの上限 */
const MAX_FILE = 400_000;
const RUN_TIMEOUT_MS = 10 * 60_000;
/** 流しているあいだ、止めるかを見る間隔 */
const STOP_POLL_MS = 500;
const WORK_DIR = path.join('tmp', 'design-verify');
const TOOL_ROOT = path.join(__dirname, '..');

const verifyDir = (env, epic) => path.join(stateDir(env), 'design', `${epic}-verify`);
const ranDir = (env, epic) => path.join(verifyDir(env, epic), 'ran');
const removeVerifyFiles = (env, epic) => fs.rmSync(verifyDir(env, epic), { recursive: true, force: true });

/** 答えたときのファイルの写し（#6137）。戻したときに、あとから書いたものを混ぜない（D41） */
const KEPT_RE = /^at-\d+$/;
function copyFiles(from, to, skip = () => false) {
    fs.mkdirSync(to, { recursive: true, mode: 0o700 });
    for (const n of fs.readdirSync(from).filter((x) => !skip(x))) fs.cpSync(path.join(from, n), path.join(to, n), { recursive: true });
}
/** 答えを受ける前に、いまのファイルを写しておく。検証のファイルがまだ無ければ何もしない */
function keepVerifyFiles(env, epic, run) {
    const dir = verifyDir(env, epic);
    if (!fs.existsSync(dir)) return;
    fs.rmSync(path.join(dir, `at-${run}`), { recursive: true, force: true });
    copyFiles(dir, path.join(dir, `at-${run}`), (n) => KEPT_RE.test(n));
}
/** その答えを送ったときのファイルに戻す。写しが無いのは、まだ検証のファイルが無かったとき */
function restoreVerifyFiles(env, epic, run) {
    const dir = verifyDir(env, epic);
    if (!fs.existsSync(dir)) return;
    for (const n of fs.readdirSync(dir).filter((x) => !KEPT_RE.test(x))) fs.rmSync(path.join(dir, n), { recursive: true, force: true });
    if (fs.existsSync(path.join(dir, `at-${run}`))) copyFiles(path.join(dir, `at-${run}`), dir);
}

/** 読めなければ null */
function read(dir, name) { try { return fs.readFileSync(path.join(dir, name), 'utf8'); } catch { return null; } }
function write(dir, name, text) {
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    fs.writeFileSync(path.join(dir, name), text, { mode: 0o600 });
}

/** 検証で使った「## ストーリー」の節。EPIC の本文にも、同じものを書く */
const readStory = (env, epic) => read(verifyDir(env, epic), 'story.md') || '';

const bodyOf = (rec, dir) => verifyBody(agreedOf(rec.answers), rec.verify.decided, read(dir, 'story.md') || '');

/** worktree に、その区切りで見せるものだけを置く */
function giveFiles(env, rec, cwd) {
    const from = verifyDir(env, rec.epic);
    const to = path.join(cwd, WORK_DIR);
    fs.rmSync(to, { recursive: true, force: true });
    fs.mkdirSync(to, { recursive: true, mode: 0o700 });
    for (const n of SHOWN[rec.verify.step]) { const text = read(from, n); if (text !== null) write(to, n, text); }
    if (rec.verify.step !== 'spec') write(to, 'spec.md', renderTesterSpec(bodyOf(rec, from), read(from, 'ops.md') || ''));
}

/**
 * worker が書いたものを置き場に取りこみ、worktree から消す。途中で止まった worker の分も、続きから始められるように取りこむ。
 * @returns {{files:Object<string,string>, problems:string[]}} files は、直す区切りでは、前に流したときから変わったものだけ
 */
function takeFiles(env, rec, cwd) {
    const from = path.join(cwd, WORK_DIR);
    const files = {};
    const problems = [];
    for (const n of TAKEN[rec.verify.step]) {
        let st = null;
        try { st = fs.lstatSync(path.join(from, n)); } catch { continue; }
        if (!st.isFile() || st.size > MAX_FILE) { problems.push(`${n} がファイルでないか、大きすぎる（${MAX_FILE} バイトまで）`); continue; }
        const text = read(from, n);
        write(verifyDir(env, rec.epic), n, text);
        if (rec.verify.step !== 'fix' || text !== read(ranDir(env, rec.epic), n)) files[n] = text;
    }
    fs.rmSync(from, { recursive: true, force: true });
    return { files, problems };
}

/** 直した worker・場面を書く worker に渡す材料のうち、検証の分 */
function verifyMaterial(rec) {
    const { step, reply, fails, rounds, opens, decided, last, memo } = rec.verify;
    return { agreed: agreedOf(rec.answers), dir: WORK_DIR, verify: { step, reply, fails, rounds, opens, decided, last, memo } };
}
/** 場面を書く worker に渡すもの。仕様書のほかは、自分の前の回のことだけ（e4） */
function sceneMaterial(rec) {
    return { about: '仕様書は spec.md。problems は、前に書いた scenes.mjs を道具が読めなかった理由', run: rec.run, dir: WORK_DIR, again: rec.verify.again, problems: rec.problems, memo: rec.verify.memo };
}

/** 場面を書く worker に見せない所。足しの守り（道具を変えれば越えられる）なので、渡すものを絞ることと、手順書と合わせて守る */
function sceneDeny(env, repoRoot) {
    const root = repoRoot || path.resolve(TOOL_ROOT, '..', '..');
    const dirs = [stateDir(env), path.join(root, 'notes'), path.join(root, 'docs'), path.join(root, '.autopilot-worktrees', 'design-[0-9]*')];
    return [...dirs.map((d) => `Read(/${path.join(path.resolve(d), '**')})`),
        'WebFetch', 'WebSearch', 'Bash(gh:*)', 'Bash(bin/bot-gh:*)', 'Bash(curl:*)', 'Bash(git:*)', 'Bash(bin/bot-git:*)'];
}

/** 道具を走らせる。daemon の環境（トークン）を渡さず、読めるのは道具と置き場だけにする。AI が書いたコードを動かすため。
 * 設計が閉じた・頼み直した（shouldStop）ときと、daemon が止まるときは、すぐ止める（終わらない場面が残って動き続けるのを防ぐ）
 */
function execVerify(dir, shouldStop = () => false) {
    const tool = path.join(TOOL_ROOT, 'bin', 'epic-verify');
    const allow = [dir, TOOL_ROOT, path.resolve(TOOL_ROOT, '..', '..', 'package.json')].map((d) => `--allow-fs-read=${d}`);
    const args = ['--permission', ...allow, '--max-old-space-size=512', tool, 'run', dir, path.join(dir, 'body.md'), '--detail'];
    return new Promise((resolve, reject) => {
        const kill = () => child.kill('SIGKILL');
        const watch = setInterval(() => { if (shouldStop()) kill(); }, STOP_POLL_MS);
        process.once('exit', kill);
        const child = execFile(process.execPath, args, { cwd: dir, env: { PATH: process.env.PATH, LANG: 'C.UTF-8' }, timeout: RUN_TIMEOUT_MS, killSignal: 'SIGKILL', maxBuffer: 32 * 1024 * 1024, encoding: 'utf8' },
            // 0 = 合格・2 = 足りない。ほかは道具の失敗
            (e, stdout, stderr) => {
                clearInterval(watch);
                process.removeListener('exit', kill);
                if (e && e.code !== 2) reject(new Error(e.killed ? '時間切れか、出力が多すぎる（終わらない場面か試作がある）' : String(stderr || e.message).slice(-600)));
                else resolve(stdout);
            });
    });
}

/**
 * 試作に場面を流す。合格は、この結果だけで決める（G7）。道具が終わらなければ、合格しなかったことにして AI に直させる。
 * @param {function():boolean} [shouldStop] もう使わない回になったら true
 * @returns {Promise<object>} `epic-verify run --detail` の最後の行
 */
async function runVerify(env, rec, deps = {}, shouldStop = undefined) {
    const dir = verifyDir(env, rec.epic);
    write(dir, 'body.md', bodyOf(rec, dir));
    fs.rmSync(ranDir(env, rec.epic), { recursive: true, force: true });
    for (const n of FILES) { const text = read(dir, n); if (text !== null) write(ranDir(env, rec.epic), n, text); }
    try {
        // 置き場の場所には EPIC の番号が入っている。道具の失敗の文は場面を書く AI にも渡るので、消す（e4）
        const out = String(await (deps.execVerify || execVerify)(dir, shouldStop)).replaceAll(dir, '.').trim().split('\n').pop();
        const r = JSON.parse(out);
        return r && typeof r === 'object' ? r : { ok: false, problems: ['検証の道具の結果が読めない'] };
    } catch (e) { return { ok: false, problems: [`検証の道具が最後まで動かなかった: ${e.message}`] }; }
}

module.exports = { WORK_DIR, giveFiles, takeFiles, verifyMaterial, sceneMaterial, sceneDeny, runVerify, removeVerifyFiles, keepVerifyFiles, restoreVerifyFiles, readStory };
