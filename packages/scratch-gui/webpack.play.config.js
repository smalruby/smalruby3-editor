// スマホのページ（`/play/`）のビルド。エディタ（gui.js）とは別に作り、エディタの中身と大きさを変えない。
// 決まりの正は docs/play/README.md。
const fs = require('fs');
const path = require('path');
const webpack = require('webpack');
const HtmlWebpackPlugin = require('html-webpack-plugin');
const ScratchWebpackConfigBuilder = require('scratch-webpack-configuration');
const { PLACEHOLDER, injectGtm } = require('../../school/src/gtm.cjs');
const { PlaySizeLimitPlugin } = require('./scripts/play-size-limit.cjs');

const PLAY_DIR = path.resolve(__dirname, 'src/play');

// メッシュの拡張機能が読む設定（値の意味は webpack.config.js と同じ）。
// 足りないと、プレビューでもスマホだけが本番のメッシュにつながる（phone-mesh.test.js が見張る）
const MESH_SETTINGS = [
    'MESH_GRAPHQL_ENDPOINT',
    'MESH_API_KEY',
    'MESH_AWS_REGION',
    'MESH_DATA_UPDATE_INTERVAL_MS',
    'MESH_EVENT_BATCH_INTERVAL_MS',
    'MESH_PERIODIC_DATA_SYNC_INTERVAL_MS',
    'MESH_NETWORK_FILTER',
    'MESH_BOOST',
];

/**
 * VM が同期で読む拡張機能を、このページだけ extension-stub.js に差しかえる（理由は src/play/extension-registry.js）。
 * @returns {object} webpack の plugin。
 */
const lazyExtensionsPlugin = () =>
    new webpack.NormalModuleReplacementPlugin(/^\.\.\/extensions\//, (resource) => {
        if (!/[\\/]extension-support$/.test(resource.context)) return;
        const folder = resource.request.replace(/^\.\.\/extensions\//, '').replace(/\/index\.js$/, '');
        resource.request = `${path.join(PLAY_DIR, 'extension-stub.js')}?${folder}`;
    });

/**
 * @param {object} options - エディタの webpack.config.js から渡すもの。
 * @param {string} options.outputPath - `build/` か `dist/`（エディタと同じ）。
 * @param {boolean} options.hashed - ファイルの名前にハッシュを付けるか（本番の `dist/`）。
 * @returns {object} webpack の設定。
 */
module.exports = ({ outputPath, hashed }) => {
    const builder = new ScratchWebpackConfigBuilder({
        rootPath: __dirname,
        enableReact: true,
        enableTs: true,
        shouldSplitChunks: false,
    })
        .setTarget('browserslist')
        .merge({
            name: 'play',
            entry: { play: './src/play/index.jsx' },
            devtool: hashed ? false : 'cheap-module-source-map',
            output: {
                path: outputPath,
                publicPath: '',
                filename: hashed ? '[name].[contenthash].js' : '[name].js',
                assetModuleFilename: 'static/assets/[name].[hash][ext][query]',
                // エディタと同じフォルダに出すので、掃除しない
                clean: false,
            },
            resolve: {
                symlinks: false,
                alias: {
                    'smalruby-extensions': path.resolve(
                        __dirname,
                        '../../node_modules/@smalruby/scratch-vm/src/extensions',
                    ),
                },
                fallback: {
                    Buffer: require.resolve('buffer/'),
                    stream: require.resolve('stream-browserify'),
                    process: require.resolve('process/browser'),
                    wasi: false,
                    fs: false,
                    path: false,
                    util: false,
                },
            },
        })
        .addModuleRule({
            test: /\.mjs$/,
            include: /node_modules/,
            type: 'javascript/auto',
            resolve: { fullySpecified: false },
        })
        .addModuleRule({
            test: /scratch-l10n[\\/]locales[\\/]editor-msgs\.js$/,
            loader: require.resolve('./scripts/play-l10n-loader.cjs'),
        })
        .addModuleRule({ test: /\.wasm$/, type: 'asset/resource' })
        .addModuleRule({
            test: /\.(svg|png|wav|mp3|gif|jpg)$/,
            resourceQuery: /^$/,
            type: 'asset',
        })
        .addPlugin(new webpack.ProvidePlugin({ process: 'process/browser' }))
        .addPlugin(lazyExtensionsPlugin())
        .addPlugin(
            new webpack.DefinePlugin({
                'process.env.DEBUG': Boolean(process.env.DEBUG),
                'process.env.CLASSROOM_API_ENDPOINT': JSON.stringify(process.env.CLASSROOM_API_ENDPOINT || ''),
                'process.env.SCRATCH_API_PROXY_ENDPOINT': JSON.stringify(
                    process.env.SCRATCH_API_PROXY_ENDPOINT || 'https://api.smalruby.app',
                ),
                ...Object.fromEntries(
                    MESH_SETTINGS.map((name) => [`process.env.${name}`, JSON.stringify(process.env[name] || '')]),
                ),
            }),
        )
        .addPlugin(
            new HtmlWebpackPlugin({
                template: 'src/play/index.ejs',
                filename: 'play/index.html',
                chunks: ['play'],
                // 圧縮（minify）は埋めこんだスクリプトの順番と中身を変えうるので、かけない
                minify: false,
                pageSetup: fs.readFileSync(path.join(PLAY_DIR, 'page-setup.js'), 'utf8'),
                gtm: injectGtm(PLACEHOLDER, process.env),
            }),
        );
    if (process.env.NODE_ENV === 'production') builder.addPlugin(new PlaySizeLimitPlugin());
    return builder.get();
};
