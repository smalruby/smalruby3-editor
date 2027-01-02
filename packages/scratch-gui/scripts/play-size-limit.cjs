// スマホのページ（`/play/`）が、最初に受け取る量の見張り。上限をこえたら、ビルドを落とす。
// CI のビルドはどれも本番の形（NODE_ENV=production）で webpack を動かすので、workflow を変えずに見張れる。
// 決まりの正は docs/play/README.md の「大きさ」。
const zlib = require('zlib');

/** 上限（バイト）。いまのエディタ（約 6MB）の半分（EPIC #5707 の A10）。 */
const PLAY_SIZE_LIMIT = 3000000;

/** ［はじめる］が出て、ふつうの作品が動くまでに要る chunk。訳は、大きいほうの 1 つだけを数える。 */
const NEEDED = ['play', 'play-player'];
const LANGUAGES = ['play-ja', 'play-en'];

/**
 * 最初に受け取る JS。
 * @param {{[name: string]: string[]}} groups - chunk の名前と、そのファイル。
 * @param {{[file: string]: number}} sizes - 圧縮したあとの大きさ。
 * @returns {string[]} ファイル（重なりなし）。
 */
const firstLoadFiles = (groups, sizes) => {
    const filesOf = (name) => {
        if (!groups[name]) throw new Error(`The play page has no chunk named ${name}`);
        return groups[name].filter((file) => file.endsWith('.js'));
    };
    const total = (name) => filesOf(name).reduce((sum, file) => sum + sizes[file], 0);
    const needed = NEEDED.map((name) => filesOf(name));
    const [language] = [...LANGUAGES].sort((a, b) => total(b) - total(a));
    return [...new Set([...needed.flat(), ...filesOf(language)])];
};

/**
 * @param {{[file: string]: number}} sizes - 最初に受け取るファイルの、圧縮したあとの大きさ。
 * @returns {?string} 上限をこえたときの知らせ。
 */
const sizeError = (sizes) => {
    const total = Object.values(sizes).reduce((sum, size) => sum + size, 0);
    if (total <= PLAY_SIZE_LIMIT) return null;
    const mb = (size) => `${(size / 1000000).toFixed(2)} MB`;
    const largest = Object.entries(sizes)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 5)
        .map(([file, size]) => `  ${mb(size)} ${file}`);
    return [
        `スマホのページ（/play/）が最初に受け取る量が ${mb(total)} で、上限の ${mb(PLAY_SIZE_LIMIT)} をこえた。`,
        '増やしたものを、使う作品のときだけ読む形にする（docs/play/README.md の「大きさ」）。',
        ...largest,
    ].join('\n');
};

// CloudFront が配るときの圧縮（brotli の 5）に合わせる
const compressedSize = (data) =>
    zlib.brotliCompressSync(data, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 5 } }).length;

/** 大きさを測って知らせ、上限をこえたらビルドを落とす webpack の plugin。 */
class PlaySizeLimitPlugin {
    apply(compiler) {
        compiler.hooks.afterEmit.tapPromise('PlaySizeLimitPlugin', async (compilation) => {
            const groups = {};
            for (const [name, group] of compilation.namedChunkGroups) groups[name] = group.getFiles();
            const names = [...NEEDED, ...LANGUAGES].flatMap((name) => groups[name] || []);
            const sizes = {};
            for (const file of new Set(names.filter((name) => name.endsWith('.js')))) {
                const data = await compiler.outputFileSystem.promises.readFile(`${compiler.outputPath}/${file}`);
                sizes[file] = compressedSize(data);
            }
            const first = Object.fromEntries(firstLoadFiles(groups, sizes).map((file) => [file, sizes[file]]));
            const total = Object.values(first).reduce((sum, size) => sum + size, 0);
            console.info(`play: ${total} bytes (brotli) at first, limit ${PLAY_SIZE_LIMIT}`);
            const message = sizeError(first);
            if (message) throw new Error(message);
        });
    }
}

module.exports = { PLAY_SIZE_LIMIT, PlaySizeLimitPlugin, firstLoadFiles, sizeError };
