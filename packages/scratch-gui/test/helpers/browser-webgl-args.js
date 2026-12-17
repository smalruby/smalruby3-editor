// === Smalruby: This file is Smalruby-specific (統合テストの chromium で WebGL を使えるようにする) ===

/**
 * WebGL をいつも使えるようにする chromium の起動の引数。
 *
 * CI の runner には GPU が無く、WebGL は SwiftShader（ソフトウェア描画）に頼る。
 * 新しい Chrome は SwiftShader への自動の切り替えを止める方向にあり、引数を付けないと
 * WebGL が使えないことがある。そのときは `Renderer.isSupported()` が false になり、
 * WebGL の案内の画面（webgl-modal）がクリックをふさいで、shard ごと 50 件以上落ちる。
 *
 * - headless: GPU を当てにせず SwiftShader を使う（`--use-angle=swiftshader`）。
 * - headful（`USE_HEADLESS=no`。手元で画面を見るとき）: 本物の GPU を使い、
 *   切り替えだけを許す。
 * @param {object} options - 起動のしかた
 * @param {boolean} options.headless - headless で起動するか
 * @returns {string[]} chromium の引数
 */
const chromeWebglArgs = ({ headless }) => {
    const args = [];
    if (headless) args.push('--use-angle=swiftshader');
    args.push('--enable-unsafe-swiftshader');
    return args;
};

/**
 * ブラウザの中で WebGL の状態を調べるスクリプト（`driver.executeScript` に渡す）。
 * WebGL の案内の画面が開いているかと、WebGL の文脈が作れるか・描画の名前を返す。
 */
const WEBGL_PROBE_SCRIPT = `
    const overlay = document.querySelector('[class*="webgl-modal_modal-overlay"]');
    if (!overlay) return null;
    const canvas = document.createElement('canvas');
    const gl2 = canvas.getContext('webgl2');
    const gl = gl2 || document.createElement('canvas').getContext('webgl');
    let renderer = null;
    if (gl) {
        const info = gl.getExtension('WEBGL_debug_renderer_info');
        renderer = info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
    }
    return {webgl: !!gl, webgl2: !!gl2, renderer: renderer};
`;

/**
 * WebGL の案内の画面が出ていたときに投げる、原因の分かるメッセージ。
 * @param {?object} probe - `WEBGL_PROBE_SCRIPT` の結果
 * @param {string} uri - 開いたページ
 * @returns {string} メッセージ
 */
const webglUnavailableMessage = (probe, uri) =>
    [
        'WebGL is not available in the test Chrome: the webgl-modal (WebGL notice) is open and blocks clicks.',
        'Check the SwiftShader arguments in test/helpers/browser-webgl-args.js (chromeWebglArgs).',
        `uri: ${uri}`,
        `WebGL probe: ${JSON.stringify(probe)}`,
    ].join('\n');

export { chromeWebglArgs, WEBGL_PROBE_SCRIPT, webglUnavailableMessage };
