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
    /** コンテナ全体で同時に開ける画面の数（1 枚 400 MB として 2.4 GB） */
    maxPages: 6,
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
 * @returns {object} requestSession / requestPage（通せれば true・待つなら false）、releasePage / end（次に通したもの）、
 *   force（待ちすぎたものを上限を超えて通す）、status
 */
function createLimiter(limits = {}) {
    const L = { ...DEFAULT_LIMITS, ...limits };
    const pages = new Map(); // 使っている人 → 開いている枚数
    let queue = [];
    const total = () => [...pages.values()].reduce((a, n) => a + n, 0);
    const fits = ({ id, kind }) => (kind === 'session'
        ? pages.size < L.maxSessions
        : pages.has(id) && pages.get(id) < L.pagesPerSession && total() < L.maxPages);
    const take = ({ id, kind }) => pages.set(id, kind === 'session' ? 0 : (pages.get(id) || 0) + 1);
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
                passed.push(item);
            } else i += 1;
        }
        return passed;
    };
    return {
        requestSession: (id) => request({ id, kind: 'session' }),
        requestPage: (id) => request({ id, kind: 'page' }),
        releasePage(id) {
            if (pages.get(id) > 0) pages.set(id, pages.get(id) - 1);
            return advance();
        },
        end(id) {
            pages.delete(id);
            queue = queue.filter((q) => q.id !== id);
            return advance();
        },
        force(id, kind) {
            const i = queue.findIndex((q) => q.id === id && q.kind === kind);
            if (i < 0) return false;
            take(queue.splice(i, 1)[0]);
            return true;
        },
        status: () => ({ sessions: pages.size, pages: total(), waiting: queue.length }),
    };
}

module.exports = { DEFAULT_LIMITS, isShareableLaunch, withSharedBrowserHook, createLimiter };
