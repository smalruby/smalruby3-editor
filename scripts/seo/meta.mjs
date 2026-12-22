// 検索とリンクの共有のための head の tag（OGP・Twitter のカード）を作る。
// smalruby.app の静的なページ（標準課題・学校で導入する）の生成スクリプトが使う。決まりの正は docs/seo/README.md。
// jest からも読むので import.meta を使わない。

export const SITE_NAME = 'スモウルビー';
// 共有のときの画像。about.html と同じもの（packages/scratch-gui/pages/assets/ から smalruby.app/assets/ に出る）
export const DEFAULT_IMAGE = 'https://smalruby.app/assets/hatti-greeting.png';

const esc = (s) =>
    String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/**
 * OGP と Twitter のカードの meta を作る（canonical と description はページの側で出す）。
 * @param {object} page - ページ。
 * @param {string} page.title - 共有のときの題名（`| スモウルビー` などのサイト名は付けない）。
 * @param {string} page.description - 共有のときの説明。
 * @param {string} page.url - ページの URL（canonical と同じ）。
 * @param {string} [page.type] - `website` か `article`。
 * @param {string} [page.image] - 画像の URL。
 * @returns {string} head に入れる HTML（1 行に 1 つ）。
 */
export const seoMeta = ({ title, description, url, type = 'website', image = DEFAULT_IMAGE }) =>
    [
        ['property', 'og:title', title],
        ['property', 'og:description', description],
        ['property', 'og:type', type],
        ['property', 'og:url', url],
        ['property', 'og:image', image],
        ['property', 'og:site_name', SITE_NAME],
        ['property', 'og:locale', 'ja_JP'],
        ['name', 'twitter:card', 'summary'],
    ]
        .map(([attr, key, value]) => `<meta ${attr}="${key}" content="${esc(value)}">`)
        .join('\n');
