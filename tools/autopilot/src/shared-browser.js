'use strict';
/**
 * 画面の確かめのブラウザを、コンテナ全体で 1 つにして使い回す判断（純粋関数・#5575）。
 *
 * worker が確かめのたびに chromium を起動し、エディタを何枚も同時に開くと、1 つの作業で 5 GB を超えることがある。
 * 重いのはブラウザの数より、同時に開いているエディタの枚数（1 枚で約 400 MB・何もしなくても 0.2〜0.4 コア）なので、
 * 使い回しと合わせて、同時に使う人数と枚数に上限を付ける。
 * I/O（番人・ポート・ブラウザの起動）は `shared-browser-io.js`、Playwright への仕込みは `shared-browser-hook.js`。
 */

const DEFAULT_LIMITS = Object.freeze({
    /** 同時に使えるスクリプトの数 */
    maxSessions: 3,
    /** 1 つの作業（Issue）が同時に使えるスクリプトの数。1 つの作業が並べて、ほかの作業を止めないようにする */
    sessionsPerOwner: 2,
    /** コンテナ全体で同時に開ける画面の数（6 枚で負荷が 1 コアあたり 2 を超え、新しい作業が始まらなくなる） */
    maxPages: 5,
    /** 1 つのスクリプトが同時に開ける画面の数（先生と生徒 2 人まで） */
    pagesPerSession: 3,
});

/** 使い回しのブラウザで受けてよい起動の引数（付けても、ほかの人の確かめが変わらないもの） */
const SHAREABLE_ARGS = new Set([
    '--enable-unsafe-swiftshader', '--mute-audio', '--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu',
]);

/**
 * この起動を、使い回しのブラウザに替えてよいか。
 * @param {object|undefined} options `chromium.launch` の引数
 * @param {object} env
 * @returns {boolean}
 */
function isShareableLaunch(options, env) {
    const o = options || {};
    if ((env || {}).AUTOPILOT_SHARED_BROWSER === 'off') return false;
    if (o.headless === false || o.channel || o.executablePath || o.slowMo || o.devtools) return false;
    return (o.args || []).every((a) => SHAREABLE_ARGS.has(a));
}

/**
 * worker の環境に、使い回しの仕込みを足す。自作のスクリプトにも効くよう、NODE_OPTIONS で読みこませる。
 * @param {object} env
 * @param {string} hookFile 仕込みのファイル（絶対パス・空白を含まない）
 * @returns {object}
 */
function withSharedBrowserHook(env, hookFile) {
    const now = (env && env.NODE_OPTIONS) || '';
    const add = `--require ${hookFile}`;
    if (now.includes(add)) return { ...env };
    return { ...env, NODE_OPTIONS: now ? `${now} ${add}` : add };
}

/**
 * 人数と枚数の上限。通せるかを答え、空いたら次に通すものを先に来た順で返す。
 * @param {object} [limits] {@link DEFAULT_LIMITS} の形
 * @returns {object} requestSession（`{owner, proc}` は作業とプロセス）/ requestPage（通せれば true・待つなら false）、
 *   releasePage / end（次に通したもの）、force（待ちすぎたものを上限を超えて通す）、holdsPage、status
 */
function createLimiter(limits = {}) {
    const L = { ...DEFAULT_LIMITS, ...limits };
    const people = new Map(); // 使っている人 → { pages: 開いている枚数, owner, proc }
    let queue = [];
    const total = () => [...people.values()].reduce((a, p) => a + p.pages, 0);
    const scripts = (filter = () => true) => new Set([...people.values()].filter(filter).map((p) => p.proc)).size;
    // 1 本のスクリプトが 2 つめのブラウザを開くとき（先生と生徒など）は待たせない。1 つめを持ったまま待つと進めなくなる
    const fits = ({ id, kind, owner, proc }) => (kind === 'session'
        ? scripts((p) => p.proc === proc) > 0
            || (scripts() < L.maxSessions && scripts((p) => p.owner === owner) < L.sessionsPerOwner)
        : people.has(id) && people.get(id).pages < L.pagesPerSession && total() < L.maxPages);
    const take = ({ id, kind, owner, proc }) => {
        if (kind === 'session') people.set(id, { pages: 0, owner, proc });
        else if (people.has(id)) people.get(id).pages += 1;
    };
    const request = (item) => {
        if (fits(item)) { take(item); return true; }
        queue.push(item);
        return false;
    };
    // 自分の上限で待っている人が先頭にいても、後ろの通せる人を先に通す
    const advance = () => {
        const passed = [];
        for (let i = 0; i < queue.length;) {
            if (fits(queue[i])) {
                const [item] = queue.splice(i, 1);
                take(item);
                passed.push({ id: item.id, kind: item.kind });
            } else i += 1;
        }
        return passed;
    };
    return {
        requestSession: (id, { owner = id, proc = id } = {}) => request({ id, kind: 'session', owner, proc }),
        requestPage: (id) => request({ id, kind: 'page' }),
        releasePage(id) {
            const p = people.get(id);
            if (p && p.pages > 0) p.pages -= 1;
            return advance();
        },
        end(id) {
            people.delete(id);
            queue = queue.filter((q) => q.id !== id);
            return advance();
        },
        force(id, kind) {
            const i = queue.findIndex((q) => q.id === id && q.kind === kind);
            if (i < 0) return false;
            take(queue.splice(i, 1)[0]);
            return true;
        },
        /** この人のスクリプトが、もう画面を開いているか */
        holdsPage(id) {
            const me = people.get(id);
            return !!me && [...people.values()].some((p) => p.proc === me.proc && p.pages > 0);
        },
        status: () => ({ sessions: people.size, pages: total(), waiting: queue.length }),
    };
}

module.exports = { DEFAULT_LIMITS, isShareableLaunch, withSharedBrowserHook, createLimiter };
