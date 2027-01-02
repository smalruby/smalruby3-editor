'use strict';
/**
 * runner.js — 端末（herdr か tmux・terminal.js）の上で対話 Claude Code を起動し、send-keys でスキルを実行させ、
 * watchdog で監視する。docs/autopilot/autonomous-contract.md と Issue #760 の
 * 「Runner 堅牢性要件」に対応。
 *
 * 完了検出の権威 = 「結果ファイル（AUTOPILOT_RESULT_FILE）の出現」。
 * pane トークンは人間観測用の補助。起動・stall・暴走・死活は watchdog タイマーで処理。
 */

const { setTimeout: sleep } = require('timers/promises');
const fs = require('fs');
const path = require('path');
const {
    evaluate, planResend, acceptWindowFor, DEFAULT_WATCHDOG, DEFAULT_CLAUDE_COMMAND, phasePromptCommand,
    shouldSignalCheckpoint, checkpointSignalMessage, workerLaunchEnv, workerLaunchCommand,
    autopilotBotEnv,
} = require('./phases');
const { withSharedBrowserHook } = require('./shared-browser');
const { readOutsideFile } = require('./outside-text-io');

// claude TUI が「実行中」のときに pane に出る指標（spinner のトークンカウンタ "· ↓"、
// 中断ヒント "esc to interrupt"）。これらが見えていれば、テキストが変わらなくても
// 作業中とみなし idle 判定をリセットする。
const BUSY_RE = /esc to interrupt|·\s*↓/;
// 対話プロンプト（許可/確認/選択ダイアログ）が pane に出ているか。Claude Code の選択 UI は
// 「❯ 1. …」の選択肢と「Esc to cancel …」フッターを持つ。busy でなくこれが見えていれば
// 人間の入力待ち = worker は進めない → HITL に落とす（auto mode でも稀に出る soft_deny 等）。
const PROMPT_RE = /(^|\n)\s*❯\s*\d+\.\s|Esc to cancel|Do you want to (proceed|create|run|make)/;

const { createTmuxBackend, createTerminal } = require('./terminal');
const { createBlockedHandler } = require('./blocked-handler');
const { resolveTerminalSettings, activeElapsedMs } = require('./blocked');

// 端末（tmux | herdr・#2387）。daemon が起動時に configureRunner で決める。未設定なら従来の tmux。
let terminal = null;
let terminalSettings = resolveTerminalSettings({ terminal: { backend: 'tmux' } });

/**
 * runner が使う端末を設定から決める（daemon の起動時に 1 回）。
 * @param {object} settings マージ済み settings（`terminal` / `blocked`）
 * @param {function} [log]
 * @param {object} [deps] { env, createTerminal }（テスト用）
 * @returns {object} 使う backend
 */
function configureRunner(settings, log = () => {}, deps = {}) {
    terminalSettings = resolveTerminalSettings(settings, deps.env || process.env);
    terminal = (deps.createTerminal || createTerminal)(terminalSettings, log);
    log(`terminal: ${terminal.kind}${terminal.kind === 'herdr' ? ` (session ${terminal.session})` : ''}, blocked: ${terminalSettings.blockedMode}${terminalSettings.judge ? ` + judge(${terminalSettings.judgeModel})` : ''}`);
    return terminal;
}

function getTerminal() {
    if (!terminal) terminal = createTmuxBackend();
    return terminal;
}

function getTerminalSettings() { return terminalSettings; }

/** autopilot が止まるとき、worker を全部止める（herdr は session ごと・#2387） */
function shutdownTerminal() {
    if (terminal && terminal.shutdown) terminal.shutdown();
}

// 従来の関数名（daemon が使う）。中身は今の端末へ渡す。
const hasSession = (session) => getTerminal().hasSession(session);
const listSessions = () => getTerminal().listSessions();
const capture = (session) => getTerminal().capture(session);
const killSession = (session) => getTerminal().killSession(session);
// worker を起こす経路はどれも個人のトークンを外す（#2908）
/** worker の `gh` の代わりに動く関所の置き場（外の人の文を見せない・outside-text.js） */
const GATE_DIR = path.join(path.resolve(__dirname, '..'), 'bin', 'gate');
/** daemon が動いている checkout の tools/autopilot */
const TOOLS_DIR = path.resolve(__dirname, '..');
/**
 * worker の env に、目印を信じる Bot（daemon が Bot の設定から決めたもの）と、道具の場所を入れる（#2911）。
 * worker の `bin/author-permissions` とプロンプトの `node -e` が daemon と同じ Bot を信じるように。呼び出し側の値が勝つ。
 * 画面の確かめのブラウザを使い回す仕込み（NODE_OPTIONS・#5575）も足す。worker が自分で書いたスクリプトにも効かせるため。
 * `gh` は関所を通す（PATH の頭に置く。古いブランチの `bin/bot-gh` も、中で呼ぶ `gh` が関所になる）。
 * 道具の場所（`AUTOPILOT_TOOLS`）は、develop を取りこんでいない topic の worktree で、古い版の道具が動かないように渡す。
 * @param {object} [env]
 * @returns {object}
 */
const workerEnvWithBot = (env) => withSharedBrowserHook(
    {
        ...(process.env.NODE_OPTIONS ? { NODE_OPTIONS: process.env.NODE_OPTIONS } : {}),
        ...autopilotBotEnv(), AUTOPILOT_TOOLS: TOOLS_DIR, ...(env || {}),
        AUTOPILOT_GATE_REPO: (env && env.AUTOPILOT_REPO) || 'smalruby/smalruby3-editor',
        PATH: `${GATE_DIR}${path.delimiter}${(env && env.PATH) || process.env.PATH || ''}`,
    }, path.join(TOOLS_DIR, 'src', 'shared-browser-hook.js'),
);

const launch = (session, cwd, env, command) =>
    getTerminal().launch(session, cwd, workerLaunchEnv(workerEnvWithBot(env)), workerLaunchCommand(command));
const sendLine = (session, text) => getTerminal().sendLine(session, text);

/**
 * 1 フェーズを実行する。
 * @param {object} opts
 * @param {string} opts.session worker の名前（tmux の session 名 / herdr の workspace の label）
 * @param {string} opts.cwd worktree パス
 * @param {object} opts.env claude に渡す環境（AUTOPILOT_* 等）
 * @param {string} opts.command claude 起動コマンド（既定 'claude --permission-mode acceptEdits'）
 * @param {string} opts.skill フェーズプロンプト basename（例 'autopilot-triage'。`tools/autopilot/prompts/<skill>.md`）
 * @param {string} [opts.promptDir] プロンプト配置ディレクトリ（daemon の起動時スナップショットの
 *   絶対パス等。省略時は worktree 内 `tools/autopilot/prompts`）
 * @param {number} opts.issue 対象 Issue 番号
 * @param {string} opts.resultFile 結果ファイルの絶対パス
 * @param {object} [opts.watchdog] タイマー設定（既定 DEFAULT_WATCHDOG）
 * @param {(m:string)=>void} [opts.log] ログ出力
 * @param {object} [opts.blocked] blocked-hub の channel（人間がモニターから答える口・#2387）
 * @param {object} [opts.terminal] 端末の backend（既定 configureRunner で決めたもの）
 * @param {object} [opts.terminalSettings] resolveTerminalSettings の結果（既定 configureRunner の値）
 * @param {function} [opts.judge] blocked の AI 判定（テスト用。既定 `claude -p`）
 * @param {function} [opts.now] 時計（テスト用）
 * @param {string} [opts.talksFile] 人間がその作業の所で話したことのファイル（あれば起動の指示で読ませる・#6273）
 * @param {string} [opts.answersFile] モニターで人間が答えた答えのファイル（あれば起動の指示で先に読ませる）
 * @param {function} [opts.readLoad] マシンの負荷 `{load1, cpus}` を返す（daemon の readResources。
 *   受理を待つ時間を重さに合わせて延ばす・#2504）
 * @param {function} [opts.onAlive] worker が動いている（画面が変わった・作業中）のを見るたびに呼ぶ（#6131）
 * @param {function} [opts.shouldStop] 人間が止めたら true を返す（POST /stop・#3500）。true なら restart せずに
 *   `{ok:false, action:'stopped'}` で終える（止めた worker を attempt 2 で起動し直さない）
 * @returns {Promise<{ok:boolean, action:string, reason:string}>}
 */
async function runPhase(opts) {
    const cfg = { ...DEFAULT_WATCHDOG, ...(opts.watchdog || {}) };
    const log = opts.log || (() => {});
    const command = opts.command || DEFAULT_CLAUDE_COMMAND;
    const minBootMs = cfg.minBootMs || 4000;
    const term = opts.terminal || getTerminal();
    const tset = opts.terminalSettings || terminalSettings;
    // handle = blocked を読んで答える / 人間を待つ（#2387）。hitl = 従来どおり打ち切って HITL。
    const handleBlocked = tset.blockedMode === 'handle';
    const now = opts.now || (() => Date.now());
    const readLoad = () => {
        try { return opts.readLoad ? opts.readLoad() : {}; } catch { return {}; }
    };

    // 前回の結果ファイルが残っていると誤検出するので消す
    try { fs.rmSync(opts.resultFile, { force: true }); } catch { /* noop */ }

    // 関所が外の人の文を見つけたときの記録。見つけたら、結果があっても使わずに止める
    const outsideFile = path.join(opts.cwd, 'tmp', `autopilot-outside-${path.basename(opts.resultFile)}l`);
    try { fs.mkdirSync(path.dirname(outsideFile), { recursive: true }); fs.rmSync(outsideFile, { force: true }); } catch { /* noop */ }

    const stopRequested = () => {
        try { return Boolean(opts.shouldStop && opts.shouldStop()); } catch { return false; }
    };
    const STOPPED = { ok: false, action: 'stopped', reason: 'stopped by human (POST /stop)' };

    let restarts = 0;
    /* eslint-disable no-constant-condition */
    while (true) {
        // 起動の前（restart を含む）にも確かめる。止めたあとに起動し直さない（#3500）
        if (stopRequested()) {
            log(`watchdog: stopped (${STOPPED.reason})`);
            if (opts.blocked) opts.blocked.close('人間が止めた');
            term.killSession(opts.session);
            return STOPPED;
        }
        const reinforce = restarts > 0;
        log(`launch (attempt ${restarts + 1}, ${term.kind}): ${command}`);
        // 人間の個人のトークンは worker に渡さない（#2908）。端末の server が受け継いだ分も起動の行で外す。
        term.launch(opts.session, opts.cwd, workerLaunchEnv(workerEnvWithBot({ ...opts.env, AUTOPILOT_OUTSIDE_FILE: outsideFile })), workerLaunchCommand(command));

        const startedAt = now();
        let ready = false;
        let sent = false;
        let accepted = false;
        let sentAt = 0;
        let sendAttempts = 0;
        let prevPane = null;
        let lastChangeAt = now();
        let promptSince = 0; // 対話プロンプトを最初に検知した時刻（0 = 出ていない）
        let blockedPolls = 0; // 続けて blocked に見えた回数（描きかけの画面に答えないため 2 回で扱う）
        let softSignalSent = false; // checkpoint 信号を送信済みか（試行ごとにリセット・#911）
        const handler = handleBlocked
            ? createBlockedHandler({ term, session: opts.session, settings: tset, channel: opts.blocked, judge: opts.judge, log })
            : null;
        // Skill のスラッシュコマンドではなく、プロンプトファイルを読ませる指示を送る（#プロンプト移設）
        const slash = phasePromptCommand(opts.skill, opts.issue, opts.promptDir, { answersFile: opts.answersFile, talksFile: opts.talksFile });

        let outcome = null;
        while (!outcome) {
            await sleep(cfg.pollMs);
            const t = now();
            if (fs.existsSync(outsideFile)) { outcome = { action: 'outside', reason: '外の人の文に当たった' }; break; }
            const resultPresent = fs.existsSync(opts.resultFile);
            // 人間が止めた（POST /stop がセッションを消した）。プロセスが死んだと見て restart しない（#3500）
            if (!resultPresent && stopRequested()) { outcome = { action: 'stopped', reason: STOPPED.reason }; break; }
            const snap = term.snapshot(opts.session);
            const dead = !snap.alive;
            const pane = snap.screen || '';
            // claude が実行中（herdr の working / spinner / "esc to interrupt"）なら idle 扱いしない。
            const busy = snap.status === 'working' || BUSY_RE.test(pane);
            // herdr は判定（blocked）を持つのでそれを使う。tmux は画面の形で見る。
            const blockedNow = !dead && (snap.status ? snap.status === 'blocked' : (!busy && PROMPT_RE.test(pane)));
            blockedPolls = blockedNow ? blockedPolls + 1 : 0;
            if (pane !== prevPane || busy) {
                lastChangeAt = t;
                prevPane = pane;
                // 動いている印（人間を待っているあいだは付けない）。印の失敗で worker を止めない
                if (opts.onAlive && !blockedNow) { try { opts.onAlive(); } catch { /* noop */ } }
            }

            let paused = false;
            if (handler) {
                const r = await handler.step({ blocked: handler.isPaused() ? blockedNow : blockedPolls >= 2, screen: pane, now: t });
                paused = r.paused;
                if (r.answered || paused) lastChangeAt = t; // 答えた・待っているあいだは stall とみなさない
                if (paused && !opts.blocked) {
                    // 人間が答える口が無い（モニターに出せない）ときは待たずに HITL へ渡す
                    outcome = { action: 'hitl', reason: 'blocked prompt needs a human (no monitor channel)' };
                    break;
                }
            }
            const pausedMs = handler ? handler.pausedMs(t) : 0;
            const elapsedMs = activeElapsedMs(t - startedAt, pausedMs);
            const idleMs = t - lastChangeAt;
            // 従来（hitl モード）: プロンプトが一定時間出たら HITL に落とす
            const prompting = !handler && ready && !busy && PROMPT_RE.test(pane);
            if (prompting) { if (!promptSince) promptSince = t; } else { promptSince = 0; }
            const promptingMs = promptSince ? t - promptSince : 0;

            // 起動完了の汎用判定: 非空 & 直近で安定 & 最低ブート時間経過（課題1）。
            // プロンプト（フォルダの信頼など）が出ているあいだは送らない（選択肢に文字が入るため）。
            if (!ready && !blockedNow && !paused && pane.trim() && idleMs >= cfg.pollMs && elapsedMs >= minBootMs) {
                ready = true;
                if (reinforce) {
                    // 再起動時は no-interview を強める（課題2）
                    term.sendLine(opts.session,
                        '# 注意: 対話質問しないこと。判断が要れば AUTOPILOT_RESULT_FILE に signal=hitl を書きコメントして終了。');
                }
                log(`ready (${elapsedMs}ms) -> send: ${slash}`);
                term.sendLine(opts.session, slash);
                sent = true;
                sentAt = t;
                sendAttempts = 1;
                lastChangeAt = t;
            }

            // 送信の到達確認と再送（課題1: cold-start で最初の送信が捨てられる・herdr の Enter 抜け）
            if (sent && !accepted && !paused) {
                if (busy || resultPresent || blockedNow) {
                    accepted = true;
                    log(`command accepted (#${opts.issue}, attempt ${sendAttempts})`);
                } else {
                    // 入力欄に文が残っていれば Enter だけ、使い切ったら黙って待たずに再起動（#2504）
                    const plan = planResend({
                        sinceSendMs: t - sentAt, idleMs: t - lastChangeAt, attempts: sendAttempts,
                        maxAttempts: cfg.maxSendAttempts,
                        acceptWindowMs: acceptWindowFor(cfg.acceptWindowMs, readLoad()),
                        screen: pane, text: slash, restarts, maxRestarts: cfg.maxRestarts,
                    });
                    if (plan.action === 'enter' || plan.action === 'line') {
                        if (plan.action === 'enter') term.sendKeys(opts.session, ['enter']);
                        else term.sendLine(opts.session, slash);
                        sendAttempts += 1;
                        sentAt = t;
                        lastChangeAt = t;
                        log(`resend (${plan.action}: ${plan.reason}) ${slash} (#${opts.issue}, attempt ${sendAttempts})`);
                    } else if (plan.action !== 'wait') {
                        outcome = plan;
                        break;
                    }
                }
            }

            // 協調的チェックポイント（EPIC #906・#911）: soft-limit 超過で 1 回だけ worker に
            // 「まとめに入れ」信号を送る。人間を待っているあいだは送らない（画面に文字が入るため）。
            if (!paused && shouldSignalCheckpoint({ elapsedMs, ready, dead, resultPresent, softSignalSent }, cfg)) {
                log(`soft-limit exceeded (${elapsedMs}ms) -> send checkpoint signal (#${opts.issue})`);
                term.sendLine(opts.session, checkpointSignalMessage(cfg));
                softSignalSent = true;
            }

            const action = evaluate({ resultPresent, ready: ready || paused, dead, elapsedMs, idleMs, restarts, promptingMs }, cfg);
            if (action.action === 'wait') continue;
            outcome = action;
        }

        log(`watchdog: ${outcome.action} (${outcome.reason})`);
        if (opts.blocked) opts.blocked.close(`worker が終わった（${outcome.action}）`);
        term.killSession(opts.session);
        if (outcome.action === 'collect') {
            // 結果ファイルは呼び出し側が読む。
            return { ok: true, action: 'collect', reason: outcome.reason };
        }
        if (outcome.action === 'hitl') {
            // 対話プロンプトで人間入力待ちになった（hitl モード）→ daemon 側で HITL にする。
            return { ok: false, action: 'hitl', reason: outcome.reason };
        }
        if (outcome.action === 'fail') {
            return { ok: false, action: 'fail', reason: outcome.reason };
        }
        if (outcome.action === 'outside') {
            return { ok: false, action: 'outside', reason: outcome.reason, outside: readOutsideFile(outsideFile) };
        }
        if (outcome.action === 'stopped') return STOPPED;
        // restart
        restarts += 1;
        void sent;
    }
}

module.exports = {
    runPhase, launch, capture, hasSession, listSessions, killSession, sendLine, BUSY_RE, PROMPT_RE,
    configureRunner, getTerminal, getTerminalSettings, shutdownTerminal,
};
