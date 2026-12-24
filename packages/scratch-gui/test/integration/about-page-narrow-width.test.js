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
});
