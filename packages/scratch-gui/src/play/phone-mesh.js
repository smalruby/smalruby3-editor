const EXTENSION_ID = 'meshV2';
const CHANGED_EVENT = 'MESH_V2_ONE_TIME_CHANGED';
/** つながるのを待つ時間。すぎたら、つながないまま作品を動かす。 */
const CONNECT_TIMEOUT_MS = 10 * 1000;

/**
 * 作品がメッシュのブロックを使っているか（古いメッシュも）。
 * 生徒の画面（containers/use-play-mesh.js）と同じく、ブロックだけを見る。
 * @param {object} project - `project.json` の中身。
 * @returns {boolean} 使っていれば true。
 */
const usesMesh = (project) =>
    (project.targets || []).some((target) =>
        Object.values(target.blocks || {}).some(({ opcode }) => /^mesh(V2)?_/.test(opcode || '')),
    );

/**
 * 作った生徒の端末とのメッシュ。接続のしくみは docs/mesh-v2/one-time-connection.md、決まりは docs/play/README.md。
 * 自動でつなぐのは、［はじめる］のときの 1 回だけ。切れたあとは、押されるまで探さない（通信の量を増やさない）。
 * @param {object} runtime - VM の runtime。メッシュの拡張機能を読み終えていること。
 * @param {string} domain - この QR コードだけのドメイン。どこにも保存しない。
 * @param {function(): Promise<boolean>} isShareGone - この QR コードが、もう使えないと分かれば true。生徒が QR コードを
 *   出し直すとドメインが変わり、ここでは会えない。グループが無いときだけ聞く。
 * @returns {{connect: Function, getState: Function, subscribe: Function}} `getState` は `connecting`（つないでいる）・
 *   `connected`・`lost`（切れた）・`notYet`（生徒がまだつないでいない）・
 *   `newCode`（グループが無く、この QR コードももう使えない）・`failed`（つながらなかった）。
 */
const createPhoneMesh = (runtime, domain, isShareGone) => {
    const extension = runtime.peripheralExtensions[EXTENSION_ID];
    const listeners = new Set();
    let state = 'failed';
    const change = (next) => {
        state = next;
        listeners.forEach((listener) => listener());
    };
    runtime.on(CHANGED_EVENT, () => {
        if (state === 'connected' && extension.getOneTimeStatus().state !== 'connected') change('lost');
    });
    const connect = async () => {
        if (state === 'connecting' || state === 'connected') return;
        change('connecting');
        // 通信が全部止まっていると、通信の部品はずっと送り直し、返事が来ない
        let joining = true;
        let timer;
        const timeUp = new Promise((resolve) => {
            timer = setTimeout(() => {
                if (joining) extension.disconnect();
                resolve(false);
            }, CONNECT_TIMEOUT_MS);
        });
        const { result } = await extension.joinOneTimeGroup(domain);
        joining = false;
        const needsNewCode = result === 'noGroup' && (await Promise.race([isShareGone(), timeUp]));
        clearTimeout(timer);
        if (needsNewCode) change('newCode');
        else change({ connected: 'connected', noGroup: 'notYet' }[result] || 'failed');
    };
    return {
        connect,
        getState: () => state,
        subscribe: (listener) => {
            listeners.add(listener);
            return () => listeners.delete(listener);
        },
    };
};

export { CONNECT_TIMEOUT_MS, createPhoneMesh, usesMesh };
