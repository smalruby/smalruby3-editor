/**
 * 紹介のページ（pages/about.html）が、いちばん狭いスマホの幅（320px）でも横にはみ出さないことを確かめる。
 * 幅は実際のレイアウトで決まるので、ブラウザで測る。ビルドに左右されないよう、原本の HTML をそのまま開く。
 */
import path from 'path';
import SeleniumHelper from '../helpers/selenium-helper';

const { getDriver } = new SeleniumHelper();

const uri = `file://${path.resolve(__dirname, '../../pages/about.html')}`;

let driver;

// ウィンドウの最小の幅より狭くできるよう、画面の大きさを DevTools で上書きする
const openAtWidth = async (width) => {
    await driver.sendDevToolsCommand('Emulation.setDeviceMetricsOverride', {
        width,
        height: 800,
        deviceScaleFactor: 1,
        mobile: false,
    });
    // スマホのスクロールバーは幅を取らない（取る形だと、中身の幅が 15px 狭くなる）
    await driver.sendDevToolsCommand('Emulation.setScrollbarsHidden', { hidden: true });
    await driver.get(uri);
    // 出てくる途中の位置（transform）を測らないよう、動きを止めて最後の形にする
    await driver.executeScript(`
        const style = document.createElement('style');
        style.textContent = '* { animation: none !important; transition: none !important; }' +
            '.reveal, .block-animate, .ruby-line { opacity: 1 !important; transform: none !important; }';
        document.head.appendChild(style);
    `);
};

const measure = () =>
    driver.executeScript(`
        const right = (el) => el.getBoundingClientRect().right;
        const container = document.querySelector('#features .container');
        const contentRight = right(container) - parseFloat(getComputedStyle(container).paddingRight);
        const rubyCode = document.getElementById('rubyCode');
        const blocks = document.getElementById('blocksContainer');
        const outside = (selector, limit) =>
            Array.from(document.querySelectorAll(selector)).filter((el) => right(el) > limit + 0.5).length;
        return {
            innerWidth: window.innerWidth,
            pageWidth: document.documentElement.scrollWidth,
            cardsOutside: outside('.feature-card', contentRight),
            panelsOutside: outside('.demo-panel', contentRight),
            blocksOutside: outside('#blocksContainer .scratch-block', right(blocks)),
            rubyCodeHidden: rubyCode.scrollWidth - rubyCode.clientWidth,
        };
    `);

// カードの絵（object-fit: cover）の、左右の切れて見えない幅（px）と、絵の箱の高さ
const measureCardImages = () =>
    driver.executeScript(`
        return Array.from(document.querySelectorAll('.feature-card-img')).map((img) => {
            // clientHeight は整数に丸められ、幅にすると 1px ずれるので、小数のまま測る
            const box = img.getBoundingClientRect();
            const imageHeight = box.height - parseFloat(getComputedStyle(img).borderBottomWidth);
            const scale = Math.max(box.width / img.naturalWidth, imageHeight / img.naturalHeight);
            return {
                loaded: img.naturalWidth > 0,
                hiddenWidth: Math.round(img.naturalWidth * scale - box.width),
                height: box.height,
            };
        });
    `);

describe('about.html on narrow screens', () => {
    beforeAll(async () => {
        driver = await getDriver();
    });

    afterAll(async () => {
        await driver.quit();
    });

    // 359 / 360 は、見本を詰める指定の境目
    test.each([320, 340, 359, 360, 375])(
        'fits the screen without cutting the cards or the demo at %ipx',
        async (width) => {
            await openAtWidth(width);
            expect(await measure()).toEqual({
                innerWidth: width,
                pageWidth: width,
                cardsOutside: 0,
                panelsOutside: 0,
                blocksOutside: 0,
                rubyCodeHidden: 0,
            });
        },
    );

    // 320px では余白の詰めだけでも収まるので、1 列の幅の指定（minmax(0, 1fr)）はもっと狭い幅で見張る。
    // 等幅フォントが広い端末などでコードの行が入らないときも、枠の中のスクロールにとどめ、列を広げない
    test('keeps the demo panels inside the column when the code line does not fit', async () => {
        await openAtWidth(280);
        expect(await measure()).toMatchObject({ innerWidth: 280, pageWidth: 280, panelsOutside: 0 });
    });

    test.each([280, 320, 340, 359])('shows the card images without cutting their sides at %ipx', async (width) => {
        await openAtWidth(width);
        const images = await measureCardImages();
        expect(images).toHaveLength(3);
        images.forEach((image) => expect(image).toMatchObject({ loaded: true, hiddenWidth: 0 }));
    });

    // 場所を取っておかないと、絵が届いたときに下の文が大きくずれる
    test('keeps the space of a card image while it is loading at 320px', async () => {
        await openAtWidth(320);
        const heights = await driver.executeScript(`
            return Array.from(document.querySelectorAll('.feature-card-img')).map((img) => {
                // 読み込みはこのスクリプトが終わるまで済まないので、読み込み中の高さが測れる。
                // cloneNode は使わない（写した src の絵がキャッシュにあると、src を替えても前の絵が残る）
                const loading = new Image();
                loading.className = img.className;
                loading.alt = img.alt;
                loading.src = img.src + '?loading';
                img.after(loading);
                const result = {
                    naturalWidth: loading.naturalWidth,
                    difference: Math.abs(loading.getBoundingClientRect().height - img.getBoundingClientRect().height),
                };
                loading.remove();
                return result;
            });
        `);
        expect(heights).toHaveLength(3);
        heights.forEach(({ naturalWidth, difference }) => {
            expect(naturalWidth).toBe(0);
            expect(difference).toBeLessThan(3);
        });
    });

    // 絵の高さを比に合わせるのは 360px より狭い画面だけ
    test.each([360, 375])('keeps the fixed height of the card images at %ipx', async (width) => {
        await openAtWidth(width);
        const images = await measureCardImages();
        expect(images).toHaveLength(3);
        images.forEach((image) => expect(image).toEqual({ loaded: true, hiddenWidth: 0, height: 180 }));
    });
});
