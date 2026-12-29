'use strict';
/**
 * 手元の dev server（scratch-gui の webpack）をコンテナ全体で 1 つまでにする判断（純粋関数・#5567）。
 *
 * webpack の dev server は 1 つで 2〜3 GB を使う。2 つの作業が同時に動かすと 8 GB のコンテナの空きが 1 GB ほどまで減り、
 * ほかの worker を始められない。画面の確かめは CI のブランチのプレビューで行い、手元の dev server は例外にする。
 * I/O（番人のプロセス・ポート・/proc）は `dev-server-io.js`。
 */

/** dev server を動かしてよい時間の上限（分）。確かめの 1 回ぶん。過ぎたら番人が止める */
const MAX_MINUTES = 15;
const DEFAULT_PORT = 8601;
/** これより空きが少ないときは起動しない（webpack の 2〜3 GB と、残りの worker の分） */
const MIN_MEM_MB = 3072;

const USAGE = `dev-server — 手元の dev server を、コンテナ全体で 1 つだけ・最長 ${MAX_MINUTES} 分で動かす

  tools/autopilot/bin/dev-server start [--port ${DEFAULT_PORT}] [--minutes ${MAX_MINUTES}]
  tools/autopilot/bin/dev-server stop      自分の作業場のものだけを止める
  tools/autopilot/bin/dev-server status    だれが使っているかと残りの時間

画面の確かめは、先に CI のプレビューで行う（tools/autopilot/bin/preview-status --pr <PR> --wait 20）。
終了コード: 0 = 使える / 3 = ほかが使っている・メモリが足りない（プレビューで確かめる） / 1 = 失敗
`;

/**
 * 引数を読む。
 * @param {string[]} argv
 * @returns {{command: string, port: number, minutes: number}}
 */
function parseDevServerArgs(argv) {
    const [command, ...rest] = argv || [];
    if (!['start', 'stop', 'status'].includes(command)) throw new Error('start・stop・status のどれかを指定する');
    const out = { command, port: DEFAULT_PORT, minutes: MAX_MINUTES };
    for (let i = 0; i < rest.length; i += 2) {
        const n = Number(rest[i + 1]);
        if (rest[i] === '--port') {
            if (!Number.isInteger(n) || n < 1024 || n > 65535) throw new Error('--port は 1024〜65535 の数');
            out.port = n;
        } else if (rest[i] === '--minutes') {
            if (!(n > 0 && n <= MAX_MINUTES)) throw new Error(`--minutes は 0 より大きく ${MAX_MINUTES} まで`);
            out.minutes = n;
        } else throw new Error(`知らない引数: ${rest[i]}`);
    }
    return out;
}

/**
 * webpack の dev server の本体か。`npm start` や、コマンドの文に名前が出るだけのシェルは数えない
 * （メモリを使うのは本体だけ。後片付けで広く拾う `isDevServerCommand` とは役目が違う）。
 * @param {string|null} cmd 引数を空白でつないだコマンドライン
 * @returns {boolean}
 */
function isWebpackServerProcess(cmd) {
    // webpack-cli は自分のコマンド行を `webpack` だけに書きかえる
    return /^\s*(?:webpack\s*$|(?:\S*\/)?(?:node\s+)?\S*webpack(?:\.js)?\s+serve\b)/.test(String(cmd || ''));
}

/**
 * dir が worktree かその中か（`issue-1` と `issue-10` を取りちがえない）。
 * @param {string} dir
 * @param {string} worktree
 * @returns {boolean}
 */
function isInside(dir, worktree) {
    const d = String(dir || '').replace(/ \(deleted\)$/, '');
    return d === worktree || d.startsWith(`${worktree}/`);
}

const PREVIEW_HINT = '手元で待たずに、CI のプレビューで確かめる'
    + '（push → tools/autopilot/bin/preview-status --pr <PR> --wait 20 → pw-check か on-preview.mjs）。';

/**
 * 持ち主と残りの時間の 1 行。
 * @param {{worktree: string, port: number, expiresAt: number}} holder
 * @param {number} now ms
 * @returns {string}
 */
function describeHolder(holder, now) {
    const left = Math.max(0, Math.ceil((holder.expiresAt - now) / 60000));
    return `${holder.worktree} が dev server を使っている（ポート ${holder.port}・あと ${left} 分で止まる）`;
}

/**
 * dev server を始めてよいかを決める。
 * @param {object} facts
 * @param {object|null} facts.holder 番人の答え（いなければ null）
 * @param {{pid: number, cwd: string, cmd: string}[]} facts.procs
 * @param {string} facts.worktree 自分の作業場
 * @param {number} facts.now ms
 * @param {number|null} facts.memAvailableMb 分からなければ null
 * @returns {{action: 'start'|'reuse'|'refuse', text: string, stopPids: number[]}}
 *   stopPids は、起動の前に止める自分の作業場の残り。ほかの作業場・人間のものは入れない
 */
function planDevServerStart({ holder, procs, worktree, now, memAvailableMb }) {
    if (holder) {
        const text = describeHolder(holder, now);
        if (holder.worktree === worktree) return { action: 'reuse', text, stopPids: [] };
        return { action: 'refuse', text: `${text}。${PREVIEW_HINT}`, stopPids: [] };
    }
    const servers = (procs || []).filter((p) => isWebpackServerProcess(p.cmd));
    const other = servers.find((p) => !isInside(p.cwd, worktree));
    if (other) {
        return { action: 'refuse', text: `${other.cwd} で webpack が動いている（PID ${other.pid}）。ほかのものなので止めない。${PREVIEW_HINT}`, stopPids: [] };
    }
    const stopPids = servers.map((p) => p.pid);
    // 自分の残りを止める分は空くので、そのときは見ない
    if (!stopPids.length && typeof memAvailableMb === 'number' && memAvailableMb < MIN_MEM_MB) {
        return { action: 'refuse', text: `空きメモリが ${Math.round(memAvailableMb)} MB で、dev server に足りない（${MIN_MEM_MB} MB 要る）。${PREVIEW_HINT}`, stopPids: [] };
    }
    return { action: 'start', text: '', stopPids };
}

module.exports = {
    MAX_MINUTES, DEFAULT_PORT, MIN_MEM_MB, USAGE,
    parseDevServerArgs, isWebpackServerProcess, describeHolder, planDevServerStart,
};
