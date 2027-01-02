'use strict';
/**
 * settings.js — worker（子 claude）の起動設定。
 *
 * フェーズごと・開発者ごとに model / effort / 追加許可ディレクトリを変えられるようにする。
 * デフォルト（DEFAULT_SETTINGS）はベストを目指した推奨構成で、開発者は
 * `~/.config/autopilot/settings.json`（または env `AUTOPILOT_SETTINGS` のパス）で上書きする。
 * リポジトリ共通の上書きは `tools/autopilot/settings.json`（任意・コミット可）に置ける。
 *
 * マージ順（後勝ち）: DEFAULT_SETTINGS ← repo settings.json ← 開発者 settings.json
 *
 * daemon は起動時に「プロンプト一式 + 解決済み settings」を tmpdir へスナップショットし、
 * run 中に checkout のブランチが切り替わってもプロンプト/設定が変わらないようにする
 * （{@link snapshotRunAssets}）。
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const { PROMPT_DIR, DEFAULT_USAGE_PAUSE_THRESHOLDS } = require('./phases');
const { DEFAULT_SCHEDULER_LIMITS } = require('./scheduler');
const { DEFAULT_KEEP_DELIVERED_DAYS } = require('./answer-draft');
const { DEFAULT_TALK_LIMITS } = require('./talk');
const { memorySettings } = require('./worker-memory');
const { claudeMdExcludes, ruleGuideFile, writeRuleGuides } = require('./worker-rules');

/**
 * 既定の worker 設定。model はフェーズの性質に合わせた推奨値
 * （実装・レビュー系は opus、分類・対話系は sonnet）。effort は既定では指定しない
 * （指定すると `--effort` フラグになる。古い Claude Code では未対応のため opt-in）。
 */
const DEFAULT_SETTINGS = {
    /** claude 実行ファイル（PATH 解決） */
    claudeCommand: 'claude',
    /**
     * worker の permission モード。**`auto`**（AI classifier が allow/deny を自動判定）を採用する。
     * root では `bypassPermissions`（= `--dangerously-skip-permissions`）が使えず（かつ参考にした
     * ガイドラインでも避ける）、`acceptEdits` は skill/未許可操作で確認プロンプトを出して worker を停止させていた。
     * `auto` は通常の開発操作を自動許可・危険操作を自動拒否し、**対話プロンプトを基本出さない**。
     * それでも判断を要して稀にプロンプトが出た場合は runner が検知して即 HITL に落とす
     * （`runner.js` の PROMPT_RE + watchdog `tPromptMs`）。
     */
    permissionMode: 'auto',
    /**
     * `--allowedTools` / `permissions.allow` は **`auto` モードでは機能しない**（classifier が
     * 判定を握るため）。`acceptEdits` 等にフォールバックしたときのために定義だけ残すが、
     * buildClaudeCommand は `auto` のとき出力しない。
     */
    allowedTools: ['Bash', 'Edit', 'Read', 'Glob', 'Grep', 'WebFetch'],
    permissionAllow: ['Bash', 'Edit', 'Write', 'Read', 'Glob', 'Grep', 'WebFetch'],
    /**
     * worker に読み書きを許可する追加ディレクトリ（`--add-dir`）。
     * 例: 参照リポジトリ群を許可するなら `"~/ghq"`。`~` はホームに展開される。
     */
    addDirs: [],
    /**
     * worker の起動時に読み込むもの（要求のたびに送るので、要らないものを外す。docs/autopilot/prompts.md）。
     * - rules: 'phase' = フェーズに要る決まりだけ（worker-rules.js）、'all' = 全部
     * - skills: スキルの一覧を読み込むか（手順書は Read で読むので、worker はスキルを使わない）
     * - connectors: claude.ai のコネクター（Google Drive など）をつなぐか。worker は公開リポジトリの文を読んで動くので、
     *   人間の Drive などに届かせない。artifact の道具はコネクターではないので、切っても使える
     */
    workerContext: { rules: 'phase', skills: false, connectors: false },
    /**
     * モニターの「EPIC の流れ」で、設計を待つ EPIC を並べる GitHub Projects のビューの番号（URL の /views/<番号>・#6029）。
     * 手で並べるビューを指す（GitHub の API は、列でのソートを返さない）。null なら並びを読まない。
     */
    designView: null,
    /**
     * 「AI が確かめ中・直し中・設計中・答えを読んでいます」が何分新しくならなければ、止まっているかもしれないとして人間の番に出すか
     * （#6030・EPIC #5985 の D21）。
     */
    turnStaleMinutes: 120,
    /** ホストの AI が引き取ったあと、何分動きが無ければ、止まっているかもしれないとして人間の番に出すか（既定 24 時間・#6032・D32） */
    hostStaleMinutes: 1440,
    /** 話したことを AI が読み終わるめやすの分と、同時に読む数（#6130・talk.js の talkLimits）。部分指定は既定とマージされる */
    talk: { ...DEFAULT_TALK_LIMITS },
    /**
     * 席を離れているときの知らせ（#6122・EPIC #6007 の J1〜J3・J10）。
     * - idleMinutes: モニターを何分さわっていなければ、スマホに知らせるか / gatherMinutes: 続けて来た番を 1 つにまとめる分
     * - lateAnswerHours: 先の答えのあとに GitHub に書いた答えへ、何時間のあいだ返事をするか
     * - login: 知らせる相手（GitHub の名前）。null なら daemon の担当（--assignee）
     */
    away: { idleMinutes: 5, gatherMinutes: 10, lateAnswerHours: 24, login: null },
    /**
     * フェーズごとの上書き。`default` は全フェーズの共通既定。
     * 各値: { model: string|null, effort: string|null, args: string[] }
     */
    phases: {
        default: { model: null, effort: null, args: [] },
        triage: { model: 'sonnet' },
        understand: { model: 'opus' },
        decompose: { model: 'opus' },
        discuss: { model: 'sonnet' },
        implement: { model: 'opus' },
        review: { model: 'opus' },
        'address-review': { model: 'opus' },
        verify: { model: 'sonnet' },
        'resolve-conflict': { model: 'opus' },
        'release-check': { model: 'opus' },
        // 現在地の artifact を作る job（#2388。Issue に属さない・モニタのボタンからだけ起動）
        'current-status': { model: 'opus' },
        // 確認ページの答えをファイルに写すだけの job（#5614。Issue のフェーズではない）
        'release-answer': { model: 'sonnet' },
        // 人間が話したことの行き先を見分ける、読むだけの job（#6130。Issue のフェーズではない）。迷う境目が多いので opus
        'talk-sort': { model: 'opus' },
        'talk-propose': { model: 'opus' },
        // モニターから頼む EPIC の設計（#6126）
        design: { model: 'opus' },
        // その検証の場面だけを書く、会話を知らない別の worker（#6131）
        'design-scenes': { model: 'opus' },
        // 学びを PR にする前の見直し（#4488。Issue のフェーズではない・モニタのボタンからだけ起動）。全体像を読んで考え直すので opus
        'learnings-review': { model: 'opus' },
    },
    /**
     * 1 回の run の時間（分）。`maxMinutes` を超えると runner が worker を止め、`softMinutes` で
     * 「まとめに入れ」（checkpoint）信号を送る。softMinutes を省くと maxMinutes − 8 分。
     * 解釈と不正値の扱いは phases.js の watchdogFromSettings。部分指定は既定とマージされる。
     */
    watchdog: { maxMinutes: 60, softMinutes: 52 },
    /**
     * Claude 使用量による自動 pause の閾値（%・#1193）。セッション（直近 5 時間）/ 週間（7 日）
     * のどちらかが閾値以上になったら新規ディスパッチを止める（pausedBy='usage'）。
     * 100 より大きい値にするとその枠では止めない。部分指定は既定とマージされる。
     */
    usagePause: {
        sessionPercent: DEFAULT_USAGE_PAUSE_THRESHOLDS.session,
        weeklyPercent: DEFAULT_USAGE_PAUSE_THRESHOLDS.weekly,
    },
    /**
     * 並列の計画（EPIC #2384）。全体・重いものの上限と、空きメモリ・CPU の閾値。
     * 解釈と不正値の扱いは scheduler.js の resolveSchedulerLimits。部分指定は既定とマージされる。
     * モニターから一時的に変えた値は再起動で消える（ずっと変えるならここを書く）。
     */
    scheduler: { ...DEFAULT_SCHEDULER_LIMITS },
    /** 届いた答えの番号を覚えておく日数（同じ答えを 2 度届けない・#6129）。解釈は answer-draft.js の keepDeliveredMs */
    answers: { keepDeliveredDays: DEFAULT_KEEP_DELIVERED_DAYS },
};

/**
 * settings の `usagePause` から usage pause の閾値 { session, weekly }（%）を解決する（純粋関数）。
 * 数値でない値は既定（{@link DEFAULT_USAGE_PAUSE_THRESHOLDS}）に戻す（設定ミスで止まらなく
 * なるより既定で守る方が安全）。
 * @param {object} [settings] マージ済み設定
 * @returns {{session:number, weekly:number}}
 */
function resolveUsagePauseThresholds(settings) {
    const u = (settings && settings.usagePause) || {};
    const num = (v, d) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
    return {
        session: num(u.sessionPercent, DEFAULT_USAGE_PAUSE_THRESHOLDS.session),
        weekly: num(u.weeklyPercent, DEFAULT_USAGE_PAUSE_THRESHOLDS.weekly),
    };
}

/** 開発者ごとの設定ファイルの既定パス */
function userSettingsPath(env = process.env, homedir = os.homedir()) {
    if (env.AUTOPILOT_SETTINGS) return env.AUTOPILOT_SETTINGS;
    return path.join(env.XDG_CONFIG_HOME || path.join(homedir, '.config'), 'autopilot', 'settings.json');
}

/**
 * 設定を deep merge する（純粋関数）。`phases` はフェーズ単位で shallow merge、
 * 配列（allowedTools / permissionAllow / addDirs / args）は置き換え。base は破壊しない。
 * @param {object} base
 * @param {object} override
 * @returns {object}
 */
function mergeSettings(base, override) {
    const out = { ...base, ...(override || {}) };
    out.phases = { ...(base.phases || {}) };
    for (const [phase, cfg] of Object.entries((override && override.phases) || {})) {
        out.phases[phase] = { ...(out.phases[phase] || {}), ...(cfg || {}) };
    }
    if (base.workerContext || (override && override.workerContext)) {
        out.workerContext = { ...(base.workerContext || {}), ...((override && override.workerContext) || {}) };
    }
    if (base.watchdog || (override && override.watchdog)) {
        out.watchdog = { ...(base.watchdog || {}), ...((override && override.watchdog) || {}) };
    }
    if (base.scheduler || (override && override.scheduler)) {
        out.scheduler = { ...(base.scheduler || {}), ...((override && override.scheduler) || {}) };
    }
    if (base.answers || (override && override.answers)) {
        out.answers = { ...(base.answers || {}), ...((override && override.answers) || {}) };
    }
    if (base.talk || (override && override.talk)) {
        out.talk = { ...(base.talk || {}), ...((override && override.talk) || {}) };
    }
    if (base.usagePause || (override && override.usagePause)) {
        out.usagePause = { ...(base.usagePause || {}), ...((override && override.usagePause) || {}) };
    }
    return out;
}

/**
 * 設定ファイル群を読み込んでマージ済み設定を返す。
 * ファイルが無いのは正常（既定を使う）。壊れた JSON は warn してスキップする
 * （設定ミスで daemon が起動不能になるより、既定で動き続ける方が無人運用に向く）。
 * @param {object} [opts] { repoRoot, env, homedir, log }
 * @returns {object} マージ済み設定
 */
function loadSettings(opts = {}) {
    const log = opts.log || (() => {});
    const repoRoot = opts.repoRoot || path.resolve(__dirname, '..', '..', '..');
    const candidates = [
        path.join(repoRoot, 'tools', 'autopilot', 'settings.json'),
        userSettingsPath(opts.env || process.env, opts.homedir || os.homedir()),
    ];
    let settings = DEFAULT_SETTINGS;
    for (const file of candidates) {
        if (!fs.existsSync(file)) continue;
        try {
            settings = mergeSettings(settings, JSON.parse(fs.readFileSync(file, 'utf8')));
            log(`settings loaded: ${file}`);
        } catch (e) {
            log(`settings skipped (${file}): ${e.message}`);
        }
    }
    return settings;
}

/**
 * フェーズの実効設定（default とフェーズ個別のマージ）を返す（純粋関数）。
 * @param {object} settings マージ済み設定
 * @param {string} phase フェーズ名
 * @returns {{model: string|null, effort: string|null, args: string[]}}
 */
function phaseSettings(settings, phase) {
    const phases = (settings && settings.phases) || {};
    return { model: null, effort: null, args: [], ...(phases.default || {}), ...(phases[phase] || {}) };
}

/** shell に安全に渡せるよう単一引数を quote する（純粋関数） */
function shellQuote(arg) {
    const s = String(arg);
    if (/^[\w@%+=:,.\/-]+$/.test(s)) return s;
    return `'${s.replace(/'/g, "'\\''")}'`;
}

/** `~/` 始まりをホームディレクトリに展開する（純粋関数） */
function expandHome(p, homedir = os.homedir()) {
    if (p === '~') return homedir;
    if (p && p.startsWith('~/')) return path.join(homedir, p.slice(2));
    return p;
}

/**
 * worker（子 claude）の起動コマンド文字列を組み立てる（純粋関数）。
 * @param {object} settings マージ済み設定
 * @param {string} phase フェーズ名（model/effort のフェーズ上書きを引く）
 * @param {object} [opts] { extraDirs: string[], homedir, usageStatusline, snapshotDir, deny: string[] }（deny は足す拒否の規則。snapshotDir は決まりの案内の置き場。
 *   無ければ決まりを外さない）。`readOnly` = { mcpConfig, mcpTools, deny } を渡すと、ファイルを読む道具と渡した MCP の道具しか
 *   使えない形で起こす（コマンドを動かす・書く道具が無い。許していないものは、聞かずに断る。設定では緩められない）
 * @returns {string} tmux で起動するコマンド文字列
 */
function buildClaudeCommand(settings, phase, opts = {}) {
    const s = settings || DEFAULT_SETTINGS;
    const ph = phaseSettings(s, phase);
    const homedir = opts.homedir || os.homedir();
    const parts = [s.claudeCommand || 'claude'];
    const readOnly = opts.readOnly || null;
    if (readOnly) {
        const files = ['Read', 'Grep', 'Glob'];
        parts.push('--permission-mode', 'dontAsk', '--restricted', '--strict-mcp-config', '--mcp-config', readOnly.mcpConfig,
            '--tools', files.join(','), '--allowedTools', [...files, ...readOnly.mcpTools].join(','),
            // --strict-mcp-config でも、組みこみの artifact の道具（公開できる）は残る
            '--disallowedTools', 'mcp__claude-artifacts');
    } else if (s.permissionMode) parts.push('--permission-mode', s.permissionMode);
    // allowlist は auto モードでは機能しない（classifier が判定する）。auto 以外のときだけ出力。
    const allowlistApplies = !readOnly && s.permissionMode !== 'auto';
    if (allowlistApplies && Array.isArray(s.allowedTools) && s.allowedTools.length) {
        parts.push('--allowedTools', ...s.allowedTools);
    }
    for (const dir of [...(s.addDirs || []), ...(opts.extraDirs || [])]) {
        parts.push('--add-dir', expandHome(dir, homedir));
    }
    if (ph.model) parts.push('--model', ph.model);
    if (ph.effort) parts.push('--effort', ph.effort);
    const context = s.workerContext || {};
    if (context.skills === false) parts.push('--disable-slash-commands');
    const guide = context.rules === 'phase' ? ruleGuideFile(opts.snapshotDir, phase) : null;
    if (guide) parts.push('--append-system-prompt-file', guide);
    // worker の `--settings` を1オブジェクトに集約する（JSON は shellQuote でまとめて single-quote される）。
    // 人間のメモリに触れさせない設定は、いつも入れる（設定では緩められない）。
    const settingsObj = memorySettings(homedir);
    // この worker にだけ見せない所（設計の場面を書く worker・#6131）
    settingsObj.permissions.deny.push(...(opts.deny || []));
    // 許可プロンプトで停止しないための事前許可（Issue #893）。root では bypassPermissions が
    // 使えないため allowlist 方式で代替する。Workflow/Skill は含めない（トークン浪費防止）。
    if (allowlistApplies && Array.isArray(s.permissionAllow) && s.permissionAllow.length) {
        settingsObj.permissions.allow = [...s.permissionAllow];
    }
    if (readOnly) settingsObj.permissions.deny.push(...readOnly.deny);
    // Claude 使用率の抽出（Issue #879）: worker の status line に usage-statusline.sh を仕込み、
    // rate_limits を usage ファイルへ書き出させる。script/file は **絶対パス**を渡すこと
    // （パスを誤ると daemon が値を読めない）。
    if (opts.usageStatusline && opts.usageStatusline.script && opts.usageStatusline.file) {
        const { script, file } = opts.usageStatusline;
        settingsObj.statusLine = { type: 'command', command: `bash ${script} ${file}` };
    }
    if (guide) settingsObj.claudeMdExcludes = claudeMdExcludes(phase);
    if (context.connectors === false) settingsObj.disableClaudeAiConnectors = true;
    parts.push('--settings', JSON.stringify(settingsObj));
    parts.push(...(ph.args || []));
    return parts.map(shellQuote).join(' ');
}

/**
 * run 資産の写しを置く親のディレクトリ（純粋関数）。既定はリポジトリの `tmp/`（git の外）。
 * OS の tmpdir（`/tmp`）に置くと、Claude Code は `--add-dir` で足した初めての場所ごとに
 * 「信用するか」の確認を起動直後に出し（既定の答えは No）、worker に送った指示が飲みこまれて
 * run が `command not accepted` で失敗する。リポジトリの下なら、信用済みの checkout に含まれて確認が出ない。
 * @param {string} repoRoot
 * @param {string} [tmpdir] 明示の置き場（テスト用）
 * @returns {string}
 */
function runAssetsParentDir(repoRoot, tmpdir) {
    return tmpdir || path.join(repoRoot, 'tmp');
}

/**
 * run 資産（フェーズプロンプト一式 + 解決済み settings）をリポジトリの `tmp/` へスナップショットする。
 * daemon 起動中に checkout のブランチが切り替わってもプロンプト/設定が変わらないための隔離。
 * worker はスナップショットの絶対パスを Read する（daemon が `--add-dir` で許可を渡す）。
 * @param {object} [opts] { repoRoot, settings, tmpdir }
 * @returns {{dir: string, promptDir: string}} スナップショットの場所
 */
function snapshotRunAssets(opts = {}) {
    const repoRoot = opts.repoRoot || path.resolve(__dirname, '..', '..', '..');
    const parent = runAssetsParentDir(repoRoot, opts.tmpdir);
    fs.mkdirSync(parent, { recursive: true });
    const dir = fs.mkdtempSync(path.join(parent, 'autopilot-run-'));
    const promptDir = path.join(dir, 'prompts');
    fs.cpSync(path.join(repoRoot, PROMPT_DIR), promptDir, { recursive: true });
    writeRuleGuides(dir);
    if (opts.settings) {
        fs.writeFileSync(path.join(dir, 'settings.resolved.json'), JSON.stringify(opts.settings, null, 2));
    }
    // 現在地などのテンプレート（#2388）もプロンプトと同じくブランチ切り替えから隔離する
    const templates = path.join(repoRoot, 'tools', 'autopilot', 'templates');
    if (fs.existsSync(templates)) fs.cpSync(templates, path.join(dir, 'templates'), { recursive: true });
    return { dir, promptDir };
}

module.exports = {
    DEFAULT_SETTINGS,
    userSettingsPath,
    mergeSettings,
    resolveUsagePauseThresholds,
    loadSettings,
    phaseSettings,
    shellQuote,
    expandHome,
    buildClaudeCommand,
    runAssetsParentDir,
    snapshotRunAssets,
};
