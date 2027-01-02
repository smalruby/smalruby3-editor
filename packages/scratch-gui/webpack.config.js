const path = require('path');
const webpack = require('webpack');
const fs = require('fs');

// Load environment variables from monorepo root
require('dotenv').config({path: path.resolve(__dirname, '../../.env')});

// Plugins
const CopyWebpackPlugin = require('copy-webpack-plugin');
const HtmlWebpackPlugin = require('html-webpack-plugin');
const TerserPlugin = require('terser-webpack-plugin');
const WebpackPwaManifest = require('webpack-pwa-manifest');

const ScratchWebpackConfigBuilder = require('scratch-webpack-configuration');

// const STATIC_PATH = process.env.STATIC_PATH || '/static';

const commonHtmlWebpackPluginOptions = {
    // Google Tag Manager ID
    // Looks like 'GTM-XXXXXXX'
    gtm_id: process.env.GTM_ID || '',

    // Google Tag Manager env & auth info for alterative GTM environments
    // Looks like '&gtm_auth=0123456789abcdefghijklm&gtm_preview=env-00&gtm_cookies_win=x'
    // Taken from the middle of: GTM -> Admin -> Environments -> (environment) -> Get Snippet
    // Blank for production
    gtm_env_auth: process.env.GTM_ENV_AUTH || ''
};

// === Smalruby: Start of self-hosted Monaco Editor (#1171) ===
// Monaco 本体 (`min/vs`) を CDN ではなく自前で配信する。
// 配信パスに monaco-editor の版を含める (#1318)。版を含めないと、Monaco の更新直後に
// runtime cache (StaleWhileRevalidate) やブラウザの HTTP キャッシュに残った旧版の
// `editor.main.js` を新しい gui.js が読み、旧版のハッシュ付きチャンクを要求して 404 になる・
// バンドルした日本語 NLS（添字で引く配列）と本体の版がずれる、といった不整合が起きる。
// 版ごとに URL が変われば旧版のエントリには当たらない（旧エントリは maxEntries で追い出される）。
// monaco-editor の exports は `./*` を `esm/vs` へ写すので `require('monaco-editor/package.json')`
// では読めない。CopyWebpackPlugin と同じ実ファイルのパスから読む。
const MONACO_EDITOR_VERSION = JSON.parse(
    fs.readFileSync(path.resolve(__dirname, '../../node_modules/monaco-editor/package.json'), 'utf8')
).version;
// クライアント (`src/lib/monaco-i18n-helper.js`) へは DefinePlugin の
// `process.env.MONACO_VS_SUBPATH` で渡すので、パスの定義はここだけにある。
const MONACO_VS_DEST = `static/monaco/${MONACO_EDITOR_VERSION}/vs`;

// === Smalruby: End of self-hosted Monaco Editor (#1171) ===

// === Smalruby: Start of lazy tutorial images ===
// The upstream tutorials bring back ~1,400 step images and thumbnails (about 50 MB).
// Emit them under static/assets/decks/ as files (never inlined into gui.js), so that the first
// visit does not download them: the browser fetches them only when a tutorial is opened.
const decksImagesDir = path.resolve(__dirname, 'src/lib/libraries/decks');
// === Smalruby: End of lazy tutorial images ===

const cssModuleExceptions = [
    /\.raw\.css$/, // Allow for overriding CSS classes from libraries
    /[\\/]driver\.js[\\/].*\.css$/ // driver.js CSS
];

const baseConfig = new ScratchWebpackConfigBuilder(
    {
        rootPath: path.resolve(__dirname),
        enableReact: true,
        enableTs: true,
        shouldSplitChunks: false,
        cssModuleExceptions
    })
    .setTarget('browserslist')
    .merge({
        output: {
            assetModuleFilename: 'static/assets/[name].[hash][ext][query]',
            library: {
                name: 'GUI',
                type: 'umd2'
            },
            // Do not clean the JS files before building as we have two outputs to the same
            // dist directory (the regular and the standalone version)
            clean: false
        },
        resolve: {
            fallback: {
                Buffer: require.resolve('buffer/'),
                stream: require.resolve('stream-browserify'),
                process: require.resolve('process/browser'),
                // Node.js built-ins used by prism-parser.js and @tensorflow-models/speech-commands
                // Provide false fallback so webpack doesn't try to polyfill them for browser
                wasi: false,
                fs: false,
                path: false,
                util: false
            },
            alias: {},
            symlinks: false
        }
    })
    .addPlugin(new webpack.ProvidePlugin({
        process: 'process/browser'
    }))
    .addModuleRule({
        test: /\.mjs$/,
        include: /node_modules/,
        type: 'javascript/auto',
        resolve: {
            fullySpecified: false
        }
    })
    .addModuleRule({
        test: /\.wasm$/,
        exclude: /prism\.wasm$/,
        type: 'asset/resource'
    })
    .addModuleRule({
        // Embed prism.wasm as Base64 data URL so it works with file:// protocol
        // (used in integration tests). fetch() and XHR are blocked by CORS when
        // the page is loaded via file://.
        test: /prism\.wasm$/,
        type: 'asset/inline'
    })
    .addModuleRule({
        test: /\.(svg|png|wav|mp3|gif|jpg)$/,
        resourceQuery: /^$/, // reject any query string
        type: 'asset' // let webpack decide on the best type of asset
    })
    // === Smalruby: Start of lazy tutorial images ===
    .addModuleRule({
        test: /\.(png|gif|jpg)$/,
        include: decksImagesDir,
        resourceQuery: /^$/,
        type: 'asset/resource',
        generator: {
            filename: 'static/assets/decks/[name].[hash][ext][query]'
        }
    })
    // === Smalruby: End of lazy tutorial images ===
    .addPlugin(new webpack.DefinePlugin({
        'process.env.DEBUG': Boolean(process.env.DEBUG),
        'process.env.GA_ID': `"${process.env.GA_ID || 'UA-000000-01'}"`,
        'process.env.GTM_ENV_AUTH': `"${process.env.GTM_ENV_AUTH || ''}"`,
        'process.env.GTM_ID': process.env.GTM_ID ? `"${process.env.GTM_ID}"` : null,
        'process.env.GOOGLE_CLIENT_ID': `"${process.env.GOOGLE_CLIENT_ID || ''}"`,
        'process.env.GOOGLE_API_KEY': `"${process.env.GOOGLE_API_KEY || ''}"`,
        'process.env.MESH_GRAPHQL_ENDPOINT': `"${process.env.MESH_GRAPHQL_ENDPOINT || ''}"`,
        'process.env.MESH_API_KEY': `"${process.env.MESH_API_KEY || ''}"`,
        'process.env.MESH_AWS_REGION': `"${process.env.MESH_AWS_REGION || ''}"`,
        'process.env.MESH_DATA_UPDATE_INTERVAL_MS': `"${process.env.MESH_DATA_UPDATE_INTERVAL_MS || ''}"`,
        'process.env.MESH_EVENT_BATCH_INTERVAL_MS': `"${process.env.MESH_EVENT_BATCH_INTERVAL_MS || ''}"`,
        'process.env.MESH_PERIODIC_DATA_SYNC_INTERVAL_MS': `"${process.env.MESH_PERIODIC_DATA_SYNC_INTERVAL_MS || ''}"`,
        'process.env.MESH_NETWORK_FILTER': `"${process.env.MESH_NETWORK_FILTER || ''}"`,
        'process.env.RUBYTEE_RELAY_ENDPOINT': `"${process.env.RUBYTEE_RELAY_ENDPOINT || ''}"`,
        // === Smalruby: Start of scratch api proxy endpoint ===
        'process.env.SCRATCH_API_PROXY_ENDPOINT': `"${process.env.SCRATCH_API_PROXY_ENDPOINT || 'https://api.smalruby.app'}"`,
        // === Smalruby: End of scratch api proxy endpoint ===
        // === Smalruby: Start of class hours ===
        // When the welcome balloon stays hidden (src/lib/class-hours.js). Empty uses the
        // default, weekdays 8:00-17:00 JST.
        'process.env.CLASS_HOURS': `"${process.env.CLASS_HOURS || ''}"`,
        // === Smalruby: End of class hours ===
        // === Smalruby: Start of Japanese tab lock ===
        // How long the Japanese tab cannot be pressed after a command the Japanese cannot write
        // (src/lib/japanese-tab-lock.js). Empty uses the default, 35 minutes.
        'process.env.JAPANESE_TAB_LOCK_MINUTES': `"${process.env.JAPANESE_TAB_LOCK_MINUTES || ''}"`,
        // === Smalruby: End of Japanese tab lock ===
        // === Smalruby: Start of mesh boost ===
        // `off` turns the mesh boost mode off (scratch-vm/src/extensions/scratch3_mesh_v2/boost.js).
        // Empty or any other value leaves it on.
        'process.env.MESH_BOOST': `"${process.env.MESH_BOOST || ''}"`,
        // === Smalruby: End of mesh boost ===
        // === Smalruby: Start of next lesson days ===
        // How many days after its lesson the next lesson is offered on the teacher's stream
        // (src/lib/classroom-today-assignment.js). Empty uses the default, 5 days.
        'process.env.NEXT_LESSON_DAYS': `"${process.env.NEXT_LESSON_DAYS || ''}"`,
        // === Smalruby: End of next lesson days ===
        // === Smalruby: Start of classroom API ===
        'process.env.CLASSROOM_API_ENDPOINT': `"${process.env.CLASSROOM_API_ENDPOINT || ''}"`,
        'process.env.CLASSROOM_REFRESH_INTERVAL_MS': `"${process.env.CLASSROOM_REFRESH_INTERVAL_MS || '30000'}"`,
        'process.env.CLASSROOM_TEACHER_KICK_POLL_INTERVAL_MS': `"${process.env.CLASSROOM_TEACHER_KICK_POLL_INTERVAL_MS || '10000'}"`,
        'process.env.MICROSOFT_CLIENT_ID': `"${process.env.MICROSOFT_CLIENT_ID || ''}"`,
        // === Smalruby: End of classroom API ===
        // === Smalruby: Start of studuino compile API ===
        'process.env.STUDUINO_COMPILE_ENDPOINT': `"${process.env.STUDUINO_COMPILE_ENDPOINT || ''}"`,
        // === Smalruby: End of studuino compile API ===
        // === Smalruby: Start of bug report API ===
        'process.env.BUG_REPORT_API_ENDPOINT': `"${process.env.BUG_REPORT_API_ENDPOINT || ''}"`,
        // === Smalruby: End of bug report API ===
        'process.env.MAX_USER_MESSAGE_LENGTH': `"${process.env.MAX_USER_MESSAGE_LENGTH || '250'}"`,
        'process.env.MIN_USER_MESSAGE_LENGTH': `"${process.env.MIN_USER_MESSAGE_LENGTH || '10'}"`,
        // === Smalruby: Start of self-hosted Monaco Editor (#1171) ===
        // 環境変数ではなくビルド時に monaco-editor の版から決まる値 (#1318)。CI への設定は不要。
        'process.env.MONACO_VS_SUBPATH': JSON.stringify(MONACO_VS_DEST)
        // === Smalruby: End of self-hosted Monaco Editor (#1171) ===
    }))
    .addPlugin(new CopyWebpackPlugin({
        patterns: [
            // scratch-blocks v2 (Blockly v12) re-exports some media (e.g.
            // `disconnect.mp3`) from the underlying `blockly/media` folder
            // rather than re-shipping them in `scratch-blocks/media`. Copy
            // those first so that the scratch-blocks-specific assets below
            // overwrite anything they need to customise.
            {
                from: '../../node_modules/blockly/media',
                to: 'static/blocks-media/default',
                noErrorOnMissing: true
            },
            {
                from: '../../node_modules/blockly/media',
                to: 'static/blocks-media/high-contrast',
                noErrorOnMissing: true
            },
            {
                from: '../../node_modules/scratch-blocks/media',
                to: 'static/blocks-media/default',
                force: true
            },
            {
                from: '../../node_modules/scratch-blocks/media',
                to: 'static/blocks-media/high-contrast',
                force: true
            },
            {
                // overwrite some of the default block media with high-contrast versions
                // this entry must come after copying scratch-blocks/media into the high-contrast directory
                from: 'src/lib/settings/color-mode/high-contrast/blocks-media',
                to: 'static/blocks-media/high-contrast',
                force: true
            },
            {
                context: '../../node_modules/@smalruby/scratch-vm/dist/web',
                from: 'extension-worker.{js,js.map}',
                noErrorOnMissing: true
            },
            {
                context: '../../node_modules/scratch-storage/dist/web',
                from: 'chunks/fetch-worker.*.{js,js.map}',
                noErrorOnMissing: true
            },
            {
                context: '../../node_modules/scratch-storage/dist/web',
                from: 'chunks/vendors-*.{js,js.map}',
                noErrorOnMissing: true
            },
            {
                from: '../../node_modules/@mediapipe/face_detection',
                to: 'chunks/mediapipe/face_detection'
            },
            // === Smalruby: Start of self-hosted Monaco Editor (#1171) ===
            {
                from: '../../node_modules/monaco-editor/min/vs',
                to: MONACO_VS_DEST,
                // 既に minify 済みなので minimizer に通さない (ビルド時間の無駄を避ける)
                info: {minimized: true}
            }
            // === Smalruby: End of self-hosted Monaco Editor (#1171) ===
        ]
    }));

if (!process.env.CI) {
    baseConfig.addPlugin(new webpack.ProgressPlugin());
}

// build the shipping library in `dist/`
const distConfig = baseConfig.clone()
    .merge({
        entry: {
            'scratch-gui': path.join(__dirname, 'src/index.ts')
        },
        output: {
            // We need the public path to be relative, because of scratch-desktop and scratch-android
            // - if the publicPath is static here (defaults to `/`), they are unable to load their assets,
            // which depend on a relative path resolution.
            // (e.g. `/tmp/*path-to-packaged-dist*/static/assets` in scratch-desktop)
            publicPath: 'auto',
            path: path.resolve(__dirname, 'dist')
        }
    })
    .addExternals(['react', 'react-dom', 'redux', 'react-redux'])
    .addPlugin(
        new CopyWebpackPlugin({
            patterns: [
                {
                    from: 'src/lib/libraries/*.json',
                    // === Smalruby: Start of copy-webpack-plugin 14 (#1320) ===
                    // `flatten` was removed in copy-webpack-plugin 7; name the output file instead.
                    to: 'libraries/[name][ext]'
                    // === Smalruby: End of copy-webpack-plugin 14 (#1320) ===
                }
            ]
        })
    );

// build the shipping library in `dist/` bundled with react, react-dom, redux, etc.
const distStandaloneConfig = baseConfig.clone()
    .merge({
        entry: {
            'scratch-gui-standalone': path.join(__dirname, 'src/index-standalone.tsx')
        },
        output: {
            path: path.resolve(__dirname, 'dist')
        }
    });

// === Smalruby: Start of Japanese and English editor pages ===
const {EDITOR_PAGES, editorSearchHead} = require('./scripts/editor-head.cjs');
const editorHtmlPlugin = lang => new HtmlWebpackPlugin({
    ...commonHtmlWebpackPluginOptions,
    chunks: ['gui'],
    template: 'src/playground/index.ejs',
    filename: EDITOR_PAGES[lang].filename,
    title: EDITOR_PAGES[lang].title,
    editorPage: EDITOR_PAGES[lang],
    editorSearchHead: editorSearchHead(lang),
    originTrials: JSON.parse(fs.readFileSync('origin-trials.json'))
});
// === Smalruby: End of Japanese and English editor pages ===

// build the examples and debugging tools in `build/`
const buildConfig = baseConfig.clone()
    .enableDevServer(process.env.PORT || 8601)
    .merge({
        entry: {
            gui: './src/playground/index.jsx',
            // === Smalruby: Start of Microsoft auth redirect ===
            'auth-redirect': './src/playground/auth-redirect.js'
            // === Smalruby: End of Microsoft auth redirect ===
            // Removed unused entry points to reduce build time:
            // guistandalone: './src/playground/standalone.jsx',
            // blocksonly: './src/playground/blocks-only.jsx',
            // compatibilitytesting: './src/playground/compatibility-testing.jsx',
            // player: './src/playground/player.jsx'
        },
        output: {
            path: path.resolve(__dirname, 'build'),

            // This output is loaded using a file:// scheme from the local file system.
            // Having `publicPath: '/'` (the default) means the `gui.js` file in `build/index.html`
            // would be looked for at the root of the filesystem, which is incorrect.
            // Hence, we're resetting the public path to be relative.
            // PUBLIC_PATH can be set for GitHub Pages subdirectory deployments (e.g. /smalruby3-editor/).
            publicPath: process.env.PUBLIC_PATH || ''
        }
    })
    // === Smalruby: Start of Japanese and English editor pages ===
    // `/`（日本語）と `/en/`（英語）の 2 つのページ。中身は同じエディターで、検索に見せる題名・説明・
    // hreflang・構造化データだけが違う（scripts/editor-head.cjs・docs/seo/README.md）。
    .addPlugin(editorHtmlPlugin('ja'))
    .addPlugin(editorHtmlPlugin('en'))
    // === Smalruby: End of Japanese and English editor pages ===
    // Removed unused HTML files to reduce build time:
    // .addPlugin(new HtmlWebpackPlugin({
    //     ...commonHtmlWebpackPluginOptions,
    //     chunks: ['guistandalone'],
    //     filename: 'standalone.html',
    //     template: 'src/playground/index.ejs',
    //     title: 'Smalruby: Standalone Mode',
    //     originTrials: JSON.parse(fs.readFileSync('origin-trials.json'))
    // }))
    // .addPlugin(new HtmlWebpackPlugin({
    //     ...commonHtmlWebpackPluginOptions,
    //     chunks: ['blocksonly'],
    //     filename: 'blocks-only.html',
    //     template: 'src/playground/index.ejs',
    //     title: 'Smalruby: Blocks Only Example',
    //     originTrials: JSON.parse(fs.readFileSync('origin-trials.json'))
    // }))
    // .addPlugin(new HtmlWebpackPlugin({
    //     ...commonHtmlWebpackPluginOptions,
    //     chunks: ['compatibilitytesting'],
    //     filename: 'compatibility-testing.html',
    //     template: 'src/playground/index.ejs',
    //     title: 'Smalruby: Compatibility Testing',
    //     originTrials: JSON.parse(fs.readFileSync('origin-trials.json'))
    // }))
    // .addPlugin(new HtmlWebpackPlugin({
    //     ...commonHtmlWebpackPluginOptions,
    //     chunks: ['player'],
    //     filename: 'player.html',
    //     template: 'src/playground/index.ejs',
    //     title: 'Smalruby: Player Example',
    //     originTrials: JSON.parse(fs.readFileSync('origin-trials.json'))
    // }))
    .addPlugin(new CopyWebpackPlugin({
        patterns: [
            {
                from: 'static',
                to: 'static'
            },
            // === Smalruby: Start of standard icon paths (#2514) ===
            // Browsers and iPadOS ask for these fixed paths whatever the HTML says. Serve the
            // existing Smalruby icons there instead of 404.
            {
                from: 'static/favicon.ico',
                to: 'favicon.ico'
            },
            ...[
                'apple-touch-icon.png',
                'apple-touch-icon-precomposed.png',
                'apple-touch-icon-152x152.png',
                'apple-touch-icon-152x152-precomposed.png'
            ].map(name => ({
                from: 'static/pwa-icon.png',
                to: name
            })),
            // === Smalruby: End of standard icon paths (#2514) ===
            {
                from: 'legal',
                to: '.',
                globOptions: { dot: true }
            },
            {
                from: 'pages',
                to: '.',
                globOptions: { dot: true },
                // === Smalruby: Start of GTM in static pages ===
                // The static pages for search (about.html etc., scripts/seo/pages.json) hold the place of GTM;
                // put GTM of this build in (school/src/gtm.cjs), so that the visits from search are counted.
                transform: (content, absoluteFrom) => (
                    absoluteFrom.endsWith('.html') ?
                        require('../../school/src/gtm.cjs').injectGtm(content.toString(), process.env) :
                        content
                )
                // === Smalruby: End of GTM in static pages ===
            },
            {
                from: 'extensions/**',
                to: 'static',
                context: 'src/examples'
            },
            // === Smalruby: Start of standard assignments ===
            // Publish the repository's assignments/ at smalruby.app/assignments/ (CC0 materials).
            // assignments/src/ holds the sources of the PDFs and is not published.
            // The units whose name has no school year are copied once more under the name with it
            // (chat → assignments/chat-2026/), so that both URLs open the same contents.
            ...[
                { context: '', to: 'assignments' },
                ...require('../../assignments/src/editions.cjs').aliasFolders()
                    .map(({ unit, alias }) => ({ context: unit, to: `assignments/${alias}` }))
            ].map(({ context, to }) => ({
                from: '**/*',
                context: path.resolve(__dirname, '../../assignments', context),
                to,
                globOptions: { ignore: ['**/README.md', 'src/**'] },
                // GTM of this build (GTM_ID, only on develop) into every page (school/src/gtm.cjs), so that the
                // visits from search are counted (docs/seo/README.md).
                transform: (content, absoluteFrom) => (
                    absoluteFrom.endsWith('.html') ?
                        require('../../school/src/gtm.cjs').injectGtm(content.toString(), process.env) :
                        content
                )
            })),
            // === Smalruby: End of standard assignments ===
            // === Smalruby: Start of school pages ===
            // Publish the repository's school/ at smalruby.app/school/ (the pages for schools).
            // school/src/ holds the build script and is not published.
            // The OAuth client ids of this build go into the setup page (school/src/client-ids.cjs), and
            // GTM of this build (GTM_ID, only on develop) into every page (school/src/gtm.cjs).
            {
                from: '**/*',
                context: path.resolve(__dirname, '../../school'),
                to: 'school',
                globOptions: { ignore: ['**/README.md', 'src/**'] },
                transform: (content, absoluteFrom) => (
                    absoluteFrom.endsWith('.html') ?
                        require('../../school/src/gtm.cjs').injectGtm(
                            require('../../school/src/client-ids.cjs').injectClientIds(content.toString(), process.env),
                            process.env
                        ) :
                        content
                )
            },
            // === Smalruby: End of school pages ===
            // === Smalruby: Start of guide pages ===
            // Publish the repository's guide/ at smalruby.app/guide/ (the guides for teachers and learners,
            // built from docs/ by guide/src/build.mjs). guide/src/ holds the build script and is not published.
            // GTM of this build (GTM_ID, only on develop) goes into every page (school/src/gtm.cjs).
            {
                from: '**/*',
                context: path.resolve(__dirname, '../../guide'),
                to: 'guide',
                globOptions: { ignore: ['**/README.md', 'src/**'] },
                transform: (content, absoluteFrom) => (
                    absoluteFrom.endsWith('.html') ?
                        require('../../school/src/gtm.cjs').injectGtm(content.toString(), process.env) :
                        content
                )
            }
            // === Smalruby: End of guide pages ===
        ]
    }));

// === Smalruby: Start of PWA install (#2182) ===
// PWA としてインストール（ホーム画面に追加）できるように、Web App Manifest だけを出す。
// service worker（Workbox の GenerateSW と precache）は出さない。いまの Chrome / Edge は
// fetch ハンドラを持つ service worker が無くても、メニューからインストールできる。
// オフラインで使う仕組みは、CloudFront からの配信に合う形で改めて設計する。
// 以前の smalruby3-gui が登録した service worker を外すため、`pages/service-worker.js`
// （自分を登録解除してキャッシュを消すだけのもの）をサイトの直下へ出す。
const pwaManifestPlugin = () => new WebpackPwaManifest({
    publicPath: './',
    name: 'Smalruby',
    short_name: 'Smalruby',
    description: 'GraphicaL User Interface for creating and running Smalruby 3.0 projects',
    // インストールの要件 (name / icons 192・512 / start_url / display)。display と start_url は
    // webpack-pwa-manifest の既定と同じだが、要件なので明示する。
    display: 'standalone',
    start_url: '.',
    background_color: '#ffffff',
    // ホーム画面に追加された PWA を「横向き」で起動させる (issue #572 Phase 2-I)。
    // スマホのコスチューム/サウンドエディタは upstream の min-width 制約で
    // 縦持ちでは見切れるため、横画面前提で運用する。デスクトップやタブレットの
    // PWA インストール時もこのヒントが入るが、デスクトップブラウザは
    // orientation ヒントを無視するので影響なし。タブレットはサポートしている
    // 場合のみ landscape で起動する。
    orientation: 'landscape',
    crossorigin: 'use-credentials',
    inject: true,
    ios: {
        'apple-mobile-web-app-title': 'Smalruby',
        'apple-mobile-web-app-status-bar-style': 'default'
    },
    icons: [
        {
            src: path.resolve('static/pwa-icon.png'),
            sizes: [96, 128, 192, 256, 384, 512] // multiple sizes
        },
        {
            // iPad / iPhone の「ホーム画面に追加」で使う apple-touch-icon（180x180）も出す。
            src: path.resolve('static/pwa-icon.png'),
            sizes: [180],
            ios: true
        }
    ]
});
// === Smalruby: End of PWA install (#2182) ===

const buildWithPwaConfig = buildConfig.clone()
    // === Smalruby: Start of PWA install (#2182) ===
    .addPlugin(pwaManifestPlugin());
// === Smalruby: End of PWA install (#2182) ===

// build the production website in `dist/` with HTML, PWA, and optimized assets
const distWithHtmlConfig = buildConfig.clone()
    .merge({
        devtool: false, // Disable source maps for production
        output: {
            // Add contenthash for cache busting, except auth-redirect which is
            // referenced by a static HTML file (pages/auth-redirect.html) with a
            // fixed <script src="auth-redirect.js"> tag.
            filename: (pathData) =>
                pathData.chunk.name === 'auth-redirect'
                    ? '[name].js'
                    : '[name].[contenthash].js',
            path: path.resolve(__dirname, 'dist'),
            clean: false
        },
        optimization: {
            minimize: true,
            minimizer: [
                new TerserPlugin({
                    minify: TerserPlugin.esbuildMinify
                })
            ]
        }
    })
    // === Smalruby: Start of PWA install (#2182) ===
    .addPlugin(pwaManifestPlugin());
// === Smalruby: End of PWA install (#2182) ===

// Skip building `dist/` unless explicitly requested
// It roughly doubles build time and isn't needed for `scratch-gui` development
// If you need non-production `dist/` for local dev, such as for `scratch-www` work, you can run something like:
// `BUILD_MODE=dist npm run build`
const buildDist = process.env.NODE_ENV === 'production' || process.env.BUILD_MODE === 'dist';

let config;
switch (process.env.BUILD_TYPE) {
case 'dist': config = distConfig.get(); break;
case 'dist-standalone': config = distStandaloneConfig.get(); break;
case 'dist-html': {
    config = distWithHtmlConfig.get();
    // In production (dist-html), prism.wasm is served over HTTPS so fetch() is available.
    // Use asset/resource to emit a separate file (better caching, smaller bundle, streaming compile).
    // The file:// fallback (asset/inline + atob) is only needed for integration tests.
    const wasmRule = config.module.rules.find(r => r.test && r.test.toString() === '/prism\\.wasm$/');
    if (wasmRule) {
        wasmRule.type = 'asset/resource';
    }
    break;
}
default: config = buildWithPwaConfig.get(); break;
}

const finalConfig = buildDist ? config : buildConfig.get();

// Override devServer headers to allow Google Picker API to work
// Must be done after .get() to ensure it's not overridden by ScratchWebpackConfigBuilder
if (!buildDist && finalConfig.devServer) {
    finalConfig.devServer.headers = {
        ...finalConfig.devServer.headers,
        'Cross-Origin-Opener-Policy': 'unsafe-none',
        'Cross-Origin-Embedder-Policy': 'unsafe-none'
    };
}

// === Smalruby: Start of phone play page ===
// `/play/`（QR コードか合言葉で開いた作品を動かすスマホのページ・docs/play/README.md）を、エディタと同じフォルダに出す。
// 別のビルドにして、エディタの gui.js の中身と大きさを変えない。ライブラリのビルド（dist・dist-standalone）には出さない。
if (['dist', 'dist-standalone'].includes(process.env.BUILD_TYPE) && buildDist) {
    module.exports = finalConfig;
} else {
    const playConfig = require('./webpack.play.config.js')({
        outputPath: finalConfig.output.path,
        hashed: buildDist && process.env.BUILD_TYPE === 'dist-html'
    });
    module.exports = [finalConfig, playConfig];
    // 1 つずつ作り、メモリの山を重ねない
    module.exports.parallelism = 1;
}
// === Smalruby: End of phone play page ===
