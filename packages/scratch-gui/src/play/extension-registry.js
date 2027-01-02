/*
 * Smalruby のスマホのページ（`/play/`）だけの、拡張機能の置き場。
 *
 * VM の extension-manager は拡張機能を同期の `require` で読む。このままだと、使わない拡張機能（機械学習・
 * 楽器の音など）も最初の JS に入る。このページのビルド（webpack.play.config.js）は、その `require` の先を
 * extension-stub.js に差しかえる。作品が使う拡張機能の本体は、作品を読む前に extension-chunks.js が取り、
 * ここに入れる。エディタのビルドには関わらない。
 */
const modules = new Map();

module.exports = {
    /**
     * 読み終えた拡張機能の本体を入れる。
     * @param {string} folder - `scratch-vm/src/extensions/` の中のフォルダの名前。
     * @param {object} extension - `require` が返すはずだった値。
     */
    register(folder, extension) {
        modules.set(folder, extension);
    },
    /**
     * @param {string} folder - `scratch-vm/src/extensions/` の中のフォルダの名前。
     * @returns {object} 拡張機能の本体。
     */
    get(folder) {
        if (!modules.has(folder)) throw new Error(`The extension was not loaded before the project: ${folder}`);
        return modules.get(folder);
    },
};
