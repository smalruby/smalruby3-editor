// === Smalruby: This file is Smalruby-specific (統合テストの chromium にプロキシを渡す) ===

/**
 * 環境変数のプロキシを、chromium の起動の引数にする。
 *
 * devcontainer は外へ出られないネットワークにあり、出口は名前で絞るプロキシだけ
 * （`.devcontainer/compose.yml`）。chromium は HTTPS_PROXY を読まないので、引数で渡す。
 * localhost（dev server・ビルドの成果物）はプロキシを通さない。
 * CI ではプロキシが無いので、何も足さない。
 * @param {object} env - 環境変数（process.env）
 * @returns {string[]} chromium の引数
 */
const chromeProxyArgs = (env) => {
    const server = env.HTTPS_PROXY || env.https_proxy || env.HTTP_PROXY || env.http_proxy;
    if (!server) return [];
    const bypass = env.NO_PROXY || env.no_proxy || 'localhost,127.0.0.1';
    return [`--proxy-server=${server}`, `--proxy-bypass-list=${bypass}`];
};

export { chromeProxyArgs };
