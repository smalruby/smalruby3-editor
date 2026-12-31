/* eslint-disable import-x/no-unresolved -- `smalruby-extensions` は webpack.play.config.js の別名 */
import registry from './extension-registry.js';

/**
 * 拡張機能の id と、本体（別のファイル。使う作品のときだけ取る）。
 * id の正は scratch-vm の extension-support/（extension-manager.js・smalruby-extensions.js）。
 * そろっているかは test/unit/play/extension-chunks.test.js が確かめる。
 * `smalruby-extensions` は webpack.play.config.js の別名（`scratch-vm/src/extensions`）。
 */
const EXTENSION_CHUNKS = {
    pen: {
        folder: 'scratch3_pen',
        load: () =>
            import(/* webpackChunkName: "play-ext-scratch3_pen" */ 'smalruby-extensions/scratch3_pen/index.js'),
    },
    wedo2: {
        folder: 'scratch3_wedo2',
        load: () =>
            import(/* webpackChunkName: "play-ext-scratch3_wedo2" */ 'smalruby-extensions/scratch3_wedo2/index.js'),
    },
    music: {
        folder: 'scratch3_music',
        load: () =>
            import(/* webpackChunkName: "play-ext-scratch3_music" */ 'smalruby-extensions/scratch3_music/index.js'),
    },
    microbit: {
        folder: 'scratch3_microbit',
        load: () =>
            import(
                /* webpackChunkName: "play-ext-scratch3_microbit" */ 'smalruby-extensions/scratch3_microbit/index.js'
            ),
    },
    text2speech: {
        folder: 'scratch3_text2speech',
        load: () =>
            import(
                /* webpackChunkName: "play-ext-scratch3_text2speech" */ 'smalruby-extensions/scratch3_text2speech/index.js'
            ),
    },
    translate: {
        folder: 'scratch3_translate',
        load: () =>
            import(
                /* webpackChunkName: "play-ext-scratch3_translate" */ 'smalruby-extensions/scratch3_translate/index.js'
            ),
    },
    videoSensing: {
        folder: 'scratch3_video_sensing',
        load: () =>
            import(
                /* webpackChunkName: "play-ext-scratch3_video_sensing" */ 'smalruby-extensions/scratch3_video_sensing/index.js'
            ),
    },
    ev3: {
        folder: 'scratch3_ev3',
        load: () =>
            import(/* webpackChunkName: "play-ext-scratch3_ev3" */ 'smalruby-extensions/scratch3_ev3/index.js'),
    },
    makeymakey: {
        folder: 'scratch3_makeymakey',
        load: () =>
            import(
                /* webpackChunkName: "play-ext-scratch3_makeymakey" */ 'smalruby-extensions/scratch3_makeymakey/index.js'
            ),
    },
    boost: {
        folder: 'scratch3_boost',
        load: () =>
            import(/* webpackChunkName: "play-ext-scratch3_boost" */ 'smalruby-extensions/scratch3_boost/index.js'),
    },
    gdxfor: {
        folder: 'scratch3_gdx_for',
        load: () =>
            import(
                /* webpackChunkName: "play-ext-scratch3_gdx_for" */ 'smalruby-extensions/scratch3_gdx_for/index.js'
            ),
    },
    faceSensing: {
        folder: 'scratch3_face_sensing',
        load: () =>
            import(
                /* webpackChunkName: "play-ext-scratch3_face_sensing" */ 'smalruby-extensions/scratch3_face_sensing/index.js'
            ),
    },
    meshV2: {
        folder: 'scratch3_mesh_v2',
        load: () =>
            import(
                /* webpackChunkName: "play-ext-scratch3_mesh_v2" */ 'smalruby-extensions/scratch3_mesh_v2/index.js'
            ),
    },
    smalrubotS1: {
        folder: 'scratch3_smalrubot_s1',
        load: () =>
            import(
                /* webpackChunkName: "play-ext-scratch3_smalrubot_s1" */ 'smalruby-extensions/scratch3_smalrubot_s1/index.js'
            ),
    },
    microbitMore: {
        folder: 'microbitMore',
        load: () =>
            import(/* webpackChunkName: "play-ext-microbitMore" */ 'smalruby-extensions/microbitMore/index.js'),
    },
    koshien: {
        folder: 'koshien',
        load: () => import(/* webpackChunkName: "play-ext-koshien" */ 'smalruby-extensions/koshien/index.js'),
    },
    tm2scratch: {
        folder: 'scratch3_tm2scratch',
        load: () =>
            import(
                /* webpackChunkName: "play-ext-scratch3_tm2scratch" */ 'smalruby-extensions/scratch3_tm2scratch/index.js'
            ),
    },
    g2s: {
        folder: 'scratch3_g2s',
        load: () =>
            import(/* webpackChunkName: "play-ext-scratch3_g2s" */ 'smalruby-extensions/scratch3_g2s/index.js'),
    },
    smalrubyRuby: {
        folder: 'smalruby_ruby',
        load: () =>
            import(/* webpackChunkName: "play-ext-smalruby_ruby" */ 'smalruby-extensions/smalruby_ruby/index.js'),
    },
    smalrubyConsole: {
        folder: 'smalruby_console',
        load: () =>
            import(
                /* webpackChunkName: "play-ext-smalruby_console" */ 'smalruby-extensions/smalruby_console/index.js'
            ),
    },
};

/**
 * 作品が使う拡張機能の id（まだ何も読まずに、project.json だけで見る）。
 * VM は `extensions` ではなくブロックの opcode の頭から拡張機能を決めるので、両方を見る。
 * @param {object} project - `project.json` の中身。
 * @returns {string[]} このページが知っている id。
 */
const extensionIdsOf = (project) => {
    const ids = new Set(Array.isArray(project.extensions) ? project.extensions : []);
    const addOpcode = (opcode) => {
        if (typeof opcode === 'string') ids.add(opcode.split('_')[0]);
    };
    for (const target of project.targets || []) {
        for (const block of Object.values(target.blocks || {})) addOpcode(block && block.opcode);
    }
    for (const monitor of project.monitors || []) addOpcode(monitor && monitor.opcode);
    // 古いメッシュの作品は、VM が読むときに新しいメッシュへ直す
    if (ids.has('mesh')) ids.add('meshV2');
    return [...ids].filter((id) => Object.prototype.hasOwnProperty.call(EXTENSION_CHUNKS, id));
};

/**
 * 作品が使う拡張機能の本体を取って、VM が読めるようにする。
 * @param {string[]} ids - 拡張機能の id。
 * @param {object} [chunks] - id と本体の表（テストで差しかえる）。
 * @returns {Promise} 全部取り終えたら終わる。
 */
const loadExtensionChunks = (ids, chunks = EXTENSION_CHUNKS) =>
    Promise.all(
        ids.map(async (id) => {
            const { folder, load } = chunks[id];
            const module = await load();
            // `require` が返すはずだった値にする。CommonJS の本体は、import() では `default` に入る。
            // `blockClass` を書き出すもの（microbitMore・g2s）は、VM が `blockClass` を読むので、そのまま渡す。
            registry.register(folder, module.blockClass ? module : module.default || module);
        }),
    );

export { EXTENSION_CHUNKS, extensionIdsOf, loadExtensionChunks };
