import path from 'path';
import SeleniumHelper from '../helpers/selenium-helper';

const seleniumHelper = new SeleniumHelper();
const { clickText, clickXpath, findByXpath, getDriver, loadUri } = seleniumHelper;

const uri = path.resolve(__dirname, '../../build/index.html');

let driver;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const existsByTestId = (testId) =>
    driver.executeScript(`return document.querySelector('[data-testid="${testId}"]') !== null`);

const clickByTestId = (testId) => driver.executeScript(`document.querySelector('[data-testid="${testId}"]').click()`);

const categoryNames = () =>
    driver.executeScript(
        `const toolbox = document.querySelector('.blocklyToolbox');` +
            `if (!toolbox) return [];` +
            `return Array.from(toolbox.querySelectorAll('.blocklyToolboxCategory')).map(e => e.textContent.trim());`,
    );

const hasCategory = (names, name) => names.some((n) => n.includes(name));
const expectCategories = (names, shown, hidden) => {
    shown.forEach((name) => expect(hasCategory(names, name)).toBe(true));
    hidden.forEach((name) => expect(hasCategory(names, name)).toBe(false));
};

const activateSmalrubotS1Extension = async () => {
    await clickXpath('//button[@title="Add Extension"]');
    await clickText('ArtecRobo');
    await sleep(1000);
    // 接続のモーダルを閉じる
    try {
        const closeButton = await findByXpath(
            '//div[contains(@class, "modal_header-item")]//*[contains(@class, "close-button")]',
        );
        await closeButton.click();
    } catch (_) {
        // 出ていなければよい
    }
    await sleep(500);
};

// メニューの 2 択（つないで動かす／書きこんで動かす）から選ぶ (#2868)
const chooseMode = async (studuino) => {
    const testId = studuino ? 'menu-smalrubot-s1-mode-studuino' : 'menu-smalrubot-s1-mode-normal';
    await driver.wait(() => existsByTestId('menu-smalrubot-s1'), 5000, 'ArtecRobo menu is not shown');
    await clickByTestId('menu-smalrubot-s1');
    await driver.wait(() => existsByTestId(testId), 5000, 'The way to run is not shown');
    expect(await existsByTestId('menu-smalrubot-s1-flash-firmware')).toBe(false);
    await clickByTestId(testId);
    await sleep(1000);
};

describe('Studuino mode', () => {
    beforeAll(async () => {
        driver = await getDriver();
    });

    afterAll(async () => {
        await driver.quit();
    });

    test('entering the mode narrows the palette and leaving it restores the palette', async () => {
        await loadUri(uri);
        await activateSmalrubotS1Extension();

        expectCategories(await categoryNames(), ['Motion', 'Looks', 'Sound', 'My Blocks'], []);

        await chooseMode(true);
        // 入った直後に入出力の設定を 1 回開く
        await driver.wait(() => existsByTestId('studuino-port-settings-modal'), 5000, 'Port settings did not open');
        await clickByTestId('studuino-port-settings-assign');
        await driver.wait(
            async () => !(await existsByTestId('studuino-port-settings-modal')),
            5000,
            'Port settings did not close',
        );
        await driver.wait(
            async () => !hasCategory(await categoryNames(), 'Motion'),
            5000,
            'The palette was not narrowed in the Studuino mode',
        );
        expectCategories(
            await categoryNames(),
            // ブロック定義（My Blocks）は Studuino モードでも使える（#3210）
            ['ArtecRobo', 'Events', 'Control', 'Sensing', 'Operators', 'Variables', 'My Blocks'],
            ['Motion', 'Looks', 'Sound', 'Pen'],
        );
        // いまの使い方の札（メニューバー）と、旗・停止の右の書きこみのボタン（#3097）
        const textOf = (testId) =>
            driver.executeScript(`return document.querySelector('[data-testid="${testId}"]').textContent`);
        expect(await textOf('menu-smalrubot-s1-mode-chip')).toBe('Write and run');
        expect(await textOf('studuino-write-button')).toBe('Write to Studuino');

        await chooseMode(false);
        await driver.wait(
            async () => hasCategory(await categoryNames(), 'Motion'),
            5000,
            'The palette was not restored after leaving the Studuino mode',
        );
        expectCategories(await categoryNames(), ['Looks', 'Sound', 'My Blocks'], []);
        expect(await textOf('menu-smalrubot-s1-mode-chip')).toBe('Run while connected');
        expect(await existsByTestId('studuino-write-button')).toBe(false);
    });

    test('the port settings keep the assigned parts', async () => {
        await loadUri(uri);
        await activateSmalrubotS1Extension();
        const openFromMenu = async (message) => {
            await driver.wait(() => existsByTestId('menu-smalrubot-s1'), 5000, 'ArtecRobo menu is not shown');
            await clickByTestId('menu-smalrubot-s1');
            await driver.wait(
                () => existsByTestId('menu-smalrubot-s1-port-settings'),
                5000,
                'Port settings item missing',
            );
            await clickByTestId('menu-smalrubot-s1-port-settings');
            await driver.wait(() => existsByTestId('studuino-port-settings-modal'), 5000, message);
        };
        const closed = () =>
            driver.wait(
                async () => !(await existsByTestId('studuino-port-settings-modal')),
                5000,
                'Port settings did not close',
            );

        // 通常モードは確かめるだけ（#2867）
        await openFromMenu('Port settings did not open');
        expect(await existsByTestId('studuino-port-settings-assign')).toBe(false);
        expect(await existsByTestId('studuino-port-settings-readonly-note')).toBe(true);
        await clickByTestId('studuino-port-settings-close');
        await closed();

        // Studuino モードでは、ポートを押して写真のタイルで選び、［決定］で反映する
        await chooseMode(true);
        await driver.wait(() => existsByTestId('studuino-port-settings-modal'), 5000, 'Port settings did not open');
        await clickByTestId('studuino-port-settings-port-d9');
        await driver.wait(() => existsByTestId('studuino-port-settings-part-servo_motor'), 5000, 'Tiles missing');
        await clickByTestId('studuino-port-settings-part-servo_motor');
        await clickByTestId('studuino-port-settings-assign');
        await closed();

        await openFromMenu('Port settings did not reopen');
        const part = await driver.executeScript(
            `return document.querySelector('[data-testid="studuino-port-settings-port-d9"]').dataset.part`,
        );
        expect(part).toBe('servo_motor');
        // 本文は不透明（青いオーバーレイが透けない）
        const background = await driver.executeScript(
            `return getComputedStyle(document.querySelector('[data-testid="studuino-port-settings-modal"]')).backgroundColor`,
        );
        expect(background).toBe('rgb(255, 255, 255)');
    });
    test('a block that can not be used keeps the mode and the dialog can show it (#2214)', async () => {
        await loadUri(`${uri}?no_beforeunload=1`);
        await activateSmalrubotS1Extension();
        // 旗の下に見た目のブロック（Studuino モードでは使えない）を置く（旗の下だけを検査する・S8）
        await driver.executeScript(`
            const blocks = window.smalruby.vm.editingTarget.blocks;
            blocks.createBlock({
                id: 'studuino-unusable-flag', opcode: 'event_whenflagclicked', next: 'studuino-unusable-test',
                parent: null, inputs: {}, fields: {}, topLevel: true, shadow: false, x: 0, y: 0,
            });
            blocks.createBlock({
                id: 'studuino-unusable-test', opcode: 'looks_nextcostume', next: null, parent: 'studuino-unusable-flag',
                inputs: {}, fields: {}, topLevel: false, shadow: false,
            });
        `);
        await chooseMode(true);
        await driver.wait(() => existsByTestId('studuino-mode-switch-dialog'), 5000, 'Switch dialog did not open');
        const text = await driver.executeScript(
            `return document.querySelector('[data-testid="studuino-mode-switch-dialog"]').textContent`,
        );
        expect(text).toContain('1 blocks can not be used');
        // 本文は不透明
        const background = await driver.executeScript(
            `return getComputedStyle(document.querySelector('[data-testid="studuino-mode-switch-dialog"]')).backgroundColor`,
        );
        expect(background).toBe('rgb(255, 255, 255)');
        // やめる → モードは変わらない（パレットはそのまま）
        await clickByTestId('studuino-mode-switch-dialog-cancel');
        await sleep(500);
        expect(await existsByTestId('studuino-mode-switch-dialog')).toBe(false);
        expect(hasCategory(await categoryNames(), 'Motion')).toBe(true);
    });
    test('the green flag tries on the practice board; the button next to it opens the write modal (#3097)', async () => {
        await loadUri(`${uri}?no_beforeunload=1`);
        await activateSmalrubotS1Extension();
        await chooseMode(true);
        await driver.wait(() => existsByTestId('studuino-port-settings-modal'), 5000, 'Port settings did not open');
        await clickByTestId('studuino-port-settings-assign');
        await driver.wait(
            async () => !(await existsByTestId('studuino-port-settings-modal')),
            5000,
            'Port settings did not close',
        );
        await driver.executeScript(`
            window.smalruby.vm.editingTarget.blocks.createBlock({
                id: 'studuino-write-flag', opcode: 'event_whenflagclicked', next: null, parent: null,
                inputs: {}, fields: {}, topLevel: true, shadow: false, x: 0, y: 0,
            });
        `);
        // 緑の旗は練習用の基板で試すだけ（書きこみのモーダルは開かない）。
        // ほかの表示（メニューなど）が旗に重なってもクリックが届くよう、JS で押す
        await driver.executeScript(`document.querySelector('img[title="Go"]').click()`);
        await sleep(500);
        expect(await existsByTestId('studuino-write-modal')).toBe(false);
        await driver.executeScript(`document.querySelector('img[title="Stop"]').click()`);
        // 書きこみは旗・停止の右のボタンで始める
        await driver.executeScript(`document.querySelector('[data-testid="studuino-write-button"]').click()`);
        await driver.wait(() => existsByTestId('studuino-write-modal'), 5000, 'Write modal did not open');
        // 検査は通る（CI のビルドには API の場所が無いので、hex を作るところで止まる）
        await driver.wait(
            () =>
                driver.executeScript(
                    `return document.querySelector('[data-testid="studuino-write-step-check"]').dataset.status === 'done'`,
                ),
            5000,
            'The check step did not finish',
        );
        const background = await driver.executeScript(
            `return getComputedStyle(document.querySelector('[data-testid="studuino-write-modal"]')).backgroundColor`,
        );
        expect(background).toBe('rgb(255, 255, 255)');
        expect(await existsByTestId('studuino-write-license')).toBe(true);
        // hex を作っている途中は［中断する］なので、出ていれば止めて［閉じる］にもどす（#3089）。
        // API の場所があるビルド（手元の .env）でも、hex ができるのを待たずに済む
        if (await existsByTestId('studuino-write-abort')) await clickByTestId('studuino-write-abort');
        await driver.wait(() => existsByTestId('studuino-write-close'), 5000, 'The close button did not come back');
        await clickByTestId('studuino-write-close');
        await sleep(300);
        expect(await existsByTestId('studuino-write-modal')).toBe(false);
    });

    test('two green flag scripts: the write modal lists the unused script and a click colors it (#2353)', async () => {
        await loadUri(`${uri}?no_beforeunload=1`);
        await activateSmalrubotS1Extension();
        await chooseMode(true);
        await driver.wait(() => existsByTestId('studuino-port-settings-modal'), 5000, 'Port settings did not open');
        await clickByTestId('studuino-port-settings-assign');
        await driver.wait(
            async () => !(await existsByTestId('studuino-port-settings-modal')),
            5000,
            'Port settings did not close',
        );
        await driver.executeScript(`
            const blocks = window.smalruby.vm.editingTarget.blocks;
            ['studuino-flag-a', 'studuino-flag-b'].forEach((id, i) => blocks.createBlock({
                id, opcode: 'event_whenflagclicked', next: null, parent: null,
                inputs: {}, fields: {}, topLevel: true, shadow: false, x: 0, y: i * 200,
            }));
            window.smalruby.vm.emitWorkspaceUpdate();
        `);
        await sleep(500);
        await driver.executeScript(`document.querySelector('[data-testid="studuino-write-button"]').click()`);
        await driver.wait(() => existsByTestId('studuino-write-notices'), 5000, 'Notices did not show');
        const notices = await driver.executeScript(
            `return [...document.querySelectorAll('[data-testid^="studuino-write-notice-"]')]` +
                `.map((e) => e.dataset.reason)`,
        );
        expect(notices).toEqual(['used_flag', 'unused_flag']);
        await clickByTestId('studuino-write-notice-1');
        await sleep(500);
        expect(await existsByTestId('studuino-write-modal')).toBe(false);
        const colored = await driver.executeScript(
            `return [...document.querySelectorAll('.studuinoNoticeBlock')].map((e) => e.getAttribute('data-id'))`,
        );
        expect(colored).toEqual(['studuino-flag-b']);
    });

    // docs/design-system/code-tab.md「Studuino モードの右の列」の下の札: 列が狭いステージの小・中でも、
    // 「ステージは隠れています」まで読める（「…」で切らずに折り返す・#4061）
    test('the words of the strip under the practice board are not cut with the small and middle stage (#4061)', async () => {
        await loadUri(`${uri}?no_beforeunload=1`);
        await activateSmalrubotS1Extension();
        await chooseMode(true);
        await driver.wait(() => existsByTestId('studuino-port-settings-modal'), 5000, 'Port settings did not open');
        await clickByTestId('studuino-port-settings-assign');
        await driver.wait(
            () => existsByTestId('studuino-right-column-board'),
            5000,
            'The board is not in the column',
        );

        // 札の文が切れていないか・何行か（リンクはいつも 1 行）・札が窓と列からはみ出していないか。
        // エディタの高さは 600px より小さくならない（枠を除いた窓の中が低いときは、下がスクロールの先になる）
        const measureStrip = () =>
            driver.executeScript(`
                const strip = document.querySelector('[data-testid="studuino-right-column-strip"]');
                const words = strip.querySelector('span');
                const link = strip.querySelector('button');
                const box = strip.getBoundingClientRect();
                return {
                    cut: words.scrollWidth > words.clientWidth,
                    lines: Math.round(words.offsetHeight / link.offsetHeight),
                    inWindow: box.right <= window.innerWidth && box.bottom <= Math.max(window.innerHeight, 600) + 1,
                    inStrip: strip.scrollWidth <= strip.clientWidth,
                };
            `);
        const fits = { cut: false, inWindow: true, inStrip: true };
        const names = ['Sprite1', 'A sprite with a very long name that does not fit in the column at all'];
        for (const name of names) {
            await driver.executeScript(
                `const { vm } = window.smalruby; vm.renameSprite(vm.editingTarget.id, arguments[0]);`,
                name,
            );
            for (const rect of [
                { width: 1280, height: 800 },
                { width: 1300, height: 600 },
            ]) {
                await driver.manage().window().setRect(rect);
                for (const size of ['Switch to small stage', 'Switch to middle stage']) {
                    await clickXpath(`//*[@title="${size}"]`);
                    await sleep(500);
                    const where = `${name}, ${rect.width}x${rect.height}, ${size}`;
                    const { lines, ...board } = await measureStrip();
                    expect({ where, ...board }).toEqual({ where, ...fits });
                    expect(lines).toBeLessThanOrEqual(2);

                    // 戻る札（ステージとスプライトを出しているあいだ）も同じ
                    await clickByTestId('studuino-right-column-show-targets');
                    await driver.wait(
                        () => existsByTestId('studuino-right-column-show-board'),
                        5000,
                        'The strip back to the board did not show',
                    );
                    await sleep(300);
                    const back = await measureStrip();
                    delete back.lines;
                    expect({ where: `${where}, back`, ...back }).toEqual({ where: `${where}, back`, ...fits });
                    await clickByTestId('studuino-right-column-show-board');
                    await driver.wait(
                        () => existsByTestId('studuino-right-column-board'),
                        5000,
                        'The board did not come back',
                    );
                }
            }
        }
    });

    // 戻る札の文とリンクに、スプライトの欄・ステージの欄がかぶさらない (#5018)。ステージの大では情報の欄が 2 段で、
    // 列が低いと一覧が札にはみ出していた。重なりは配置で決まるので、文とリンクの上の点に何があるかを見る
    describe('the strip back to the board is not covered (#5018)', () => {
        const SIZES = ['small', 'middle', 'large'];
        const VIEWPORTS = [
            [1300, 600],
            [1280, 600],
            [1280, 800],
        ];

        // 窓の中（枠を除く）をこの大きさにする
        const setViewport = async (width, height) => {
            await driver.manage().window().setRect({ width, height });
            const [extraWidth, extraHeight] = await driver.executeScript(
                `return [window.outerWidth - window.innerWidth, window.outerHeight - window.innerHeight];`,
            );
            await driver
                .manage()
                .window()
                .setRect({ width: width + extraWidth, height: height + extraHeight });
            await driver.wait(
                () =>
                    driver.executeScript(
                        `return window.innerWidth === ${width} && window.innerHeight === ${height};`,
                    ),
                5000,
                `The viewport did not become ${width}x${height}`,
            );
        };

        // ボタンの title は言語で変わるので、並び（小・中・大）で押す
        const chooseStageSize = async (size) => {
            await driver.executeScript(
                `document.querySelectorAll('[class*="stage-header_stage-size-toggle-group"] button')[arguments[0]].click();`,
                SIZES.indexOf(size),
            );
            await sleep(400);
        };

        const showStageInStuduinoMode = async (query) => {
            await loadUri(`${uri}?no_beforeunload=1${query}`);
            await driver.executeScript(
                `return window.smalruby.vm.extensionManager.loadExtensionURL('smalrubotS1').then(() => true);`,
            );
            await chooseMode(true);
            await driver.wait(
                () => existsByTestId('studuino-port-settings-modal'),
                5000,
                'Port settings did not open',
            );
            await clickByTestId('studuino-port-settings-assign');
            await driver.wait(
                () => existsByTestId('studuino-right-column-show-targets'),
                5000,
                'The strip under the board did not show',
            );
            await clickByTestId('studuino-right-column-show-targets');
            await driver.wait(
                () => existsByTestId('studuino-right-column-show-board'),
                5000,
                'The strip back to the board did not show',
            );
        };

        // 札の文とリンクの上の点のうち、ほかのものがかぶさっている点（窓の外も）
        const coveredPoints = () =>
            driver.executeScript(`
                const strip = document.querySelector('[data-testid="studuino-right-column-strip"]');
                const covered = [];
                for (const element of [strip.querySelector('span'), strip.querySelector('button')]) {
                    const box = element.getBoundingClientRect();
                    for (let i = 0; i <= 10; i++) {
                        for (const row of [0.1, 0.5, 0.9]) {
                            const x = box.left + 1 + ((box.width - 2) * i) / 10;
                            const y = box.top + box.height * row;
                            const top = document.elementFromPoint(x, y);
                            if (!top || !element.contains(top)) {
                                covered.push(element.tagName + ' ' + i * 10 + '% ' + (top ? top.className : 'outside'));
                            }
                        }
                    }
                }
                return covered;
            `);

        // 情報の欄と一覧の包みがスクロールするか（一覧だけのスクロールは含まない）
        const wholePaneScrolls = () =>
            driver.executeScript(`
                const pane = document.querySelector('[class*="sprite-selector_info-and-list"]');
                return pane.scrollHeight > pane.clientHeight;
            `);

        test.each([
            ['Japanese', '&locale=ja'],
            ['Hiragana', '&locale=ja-Hira'],
            ['English', '&locale=en'],
        ])(
            'nothing covers its words and its link (%s)',
            async (_language, query) => {
                await showStageInStuduinoMode(query);
                for (const [width, height] of VIEWPORTS) {
                    await setViewport(width, height);
                    for (const size of SIZES) {
                        await chooseStageSize(size);
                        const where = `${width}x${height}, ${size}`;
                        expect({ where, covered: await coveredPoints() }).toEqual({ where, covered: [] });
                        // 小・中では情報の欄と 1 段の一覧が入るので、余分なスクロールバーを出さない（大の低い列だけ）
                        if (size !== 'large') {
                            expect({ where, scrolls: await wholePaneScrolls() }).toEqual({ where, scrolls: false });
                        }
                    }
                }
            },
            60000,
        );

        test('all the sprites can be reached by scrolling, above the strip', async () => {
            await showStageInStuduinoMode('&locale=en');
            await driver.executeScript(`
                const { vm } = window.smalruby;
                const id = vm.editingTarget.id;
                return (async () => {
                    for (let i = 0; i < 14; i++) await vm.duplicateSprite(id);
                    return true;
                })();
            `);
            await sleep(500);
            for (const [width, height] of VIEWPORTS) {
                await setViewport(width, height);
                for (const size of SIZES) {
                    await chooseStageSize(size);
                    // 最後のスプライトまでスクロールすると、札の上に出て、押せる。真ん中ではなく左上を見る:
                    // 右下には、どの画面でも「スプライトを選ぶ」の丸いボタンが重なる（upstream のまま）
                    const last = await driver.executeScript(`
                        const items = document.querySelectorAll('[class*="sprite-selector_sprite-wrapper"]');
                        const item = items[items.length - 1];
                        item.scrollIntoView({ block: 'nearest' });
                        const box = item.getBoundingClientRect();
                        const strip = document.querySelector('[data-testid="studuino-right-column-strip"]');
                        const x = box.left + box.width / 5;
                        const y = box.top + box.height / 5;
                        return {
                            sprites: items.length,
                            aboveStrip: box.bottom <= strip.getBoundingClientRect().top,
                            onTop: item.contains(document.elementFromPoint(x, y)),
                        };
                    `);
                    const where = `${width}x${height}, ${size}`;
                    expect({ where, ...last }).toEqual({ where, sprites: 15, aboveStrip: true, onTop: true });
                    expect({ where, covered: await coveredPoints() }).toEqual({ where, covered: [] });
                }
            }
        }, 60000);
    });
});
