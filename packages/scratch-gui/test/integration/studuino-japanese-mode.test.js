// 日本語モードでは Studuino モード（書きこんで動かす）を使わない（#3084・docs/studuino-mode/README.md）。
// 日本語タブは日本語の表示のときだけ出るので、locale=ja で開く。
import path from 'path';
import RubyHelper from '../helpers/ruby-helper';
import SeleniumHelper from '../helpers/selenium-helper';

const seleniumHelper = new SeleniumHelper();
const { clickText, getDriver, loadUri } = seleniumHelper;
const { fillInRubyProgram, getErrors } = new RubyHelper(seleniumHelper);

const uri = path.resolve(__dirname, '../../build/index.html');

let driver;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const existsByTestId = (testId) =>
    driver.executeScript(`return document.querySelector('[data-testid="${testId}"]') !== null`);

const clickByTestId = (testId) => driver.executeScript(`document.querySelector('[data-testid="${testId}"]').click()`);

const japaneseTabAttr = (name) =>
    driver.executeScript(`return document.querySelector('[data-testid="gui-tab-japanese"]').getAttribute('${name}')`);

// コードタブはタブの並びの最初
const codeTabSelected = () =>
    driver.executeScript(
        `const tab = document.querySelector('[data-testid="gui-tab-japanese"]').parentElement` +
            `.querySelector('[role="tab"]'); return tab.getAttribute('aria-selected') === 'true';`,
    );

const waitForJapaneseTab = () =>
    driver.wait(
        async () =>
            (await japaneseTabAttr('aria-selected')) === 'true' &&
            (await driver.executeScript('return Boolean(window.smalruby && window.smalruby.vm)')),
        10000,
        'The Japanese tab was not opened',
    );

const waitForCodeTab = (message) => driver.wait(codeTabSelected, 10000, message);

const categoryNames = () =>
    driver.executeScript(
        `const toolbox = document.querySelector('.blocklyToolbox');` +
            `if (!toolbox) return [];` +
            `return Array.from(toolbox.querySelectorAll('.blocklyToolboxCategory')).map(e => e.textContent.trim());`,
    );

// コードタブで拡張機能「アーテックロボ」を足す（日本語タブの拡張機能のボタンは日本語モードをやめるため）
const addArtecRobo = async () => {
    await clickByTestId('extension-button');
    await clickText('アーテックロボ');
    await sleep(1000);
    // 接続のモーダルを閉じる
    await driver.executeScript(
        `const b = document.querySelector('[class*="modal_header-item"] [class*="close-button"]'); if (b) b.click();`,
    );
    await sleep(500);
    await driver.wait(() => existsByTestId('menu-smalrubot-s1'), 5000, 'ArtecRobo menu is not shown');
};

const chooseMode = async (studuino) => {
    const testId = studuino ? 'menu-smalrubot-s1-mode-studuino' : 'menu-smalrubot-s1-mode-normal';
    await clickByTestId('menu-smalrubot-s1');
    await driver.wait(() => existsByTestId(testId), 5000, 'The way to run is not shown');
    await clickByTestId(testId);
    await sleep(1000);
};

const closePortSettings = async () => {
    await driver.wait(() => existsByTestId('studuino-port-settings-modal'), 5000, 'Port settings did not open');
    await clickByTestId('studuino-port-settings-assign');
    await driver.wait(
        async () => !(await existsByTestId('studuino-port-settings-modal')),
        5000,
        'Port settings did not close',
    );
};

const getEditorValue = () => driver.executeScript('return window.monacoEditor && window.monacoEditor.getValue()');

const isJapaneseErrorAlertShown = () =>
    driver.executeScript(
        "return document.body.innerText.includes('日本語のプログラムに読めない行があります。印のある行を直してください！')",
    );

// ArtecRobo is an extension the Japanese cannot write: adding it keeps the Japanese tab from being
// pressed for a while (lib/japanese-tab-lock.js), in the tests after it too. These tests are of the
// Studuino mode, not of that lock (`japanese_tab_lock_minutes=0`).
const START_URI = `${uri}?locale=ja&no_beforeunload=1&japanese_tab_lock_minutes=0`;

describe('Studuino mode and the Japanese mode (#3084)', () => {
    beforeAll(async () => {
        driver = await getDriver();
    });

    afterAll(async () => {
        await driver.quit();
    });

    test('the normal mode keeps the Japanese tab; "Write and run" leaves it for the Code tab', async () => {
        await loadUri(START_URI);
        await addArtecRobo();

        // 通常モード（つないで動かす）では日本語タブを使える
        await clickByTestId('gui-tab-japanese');
        await waitForJapaneseTab();
        expect(await japaneseTabAttr('aria-disabled')).not.toBe('true');
        expect(await existsByTestId('menu-smalrubot-s1')).toBe(true);

        // 日本語タブで「書きこんで動かす」を選ぶと、知らせてコードタブへ移る
        await chooseMode(true);
        await driver.wait(() => existsByTestId('studuino-japanese-alert'), 5000, 'The alert was not shown');
        await waitForCodeTab('The Code tab was not opened');
        await closePortSettings();

        // Studuino モードの間は日本語タブを押せず、理由が分かる
        expect(await japaneseTabAttr('aria-disabled')).toBe('true');
        expect(await japaneseTabAttr('title')).toContain('書きこんで動かす');
        await clickByTestId('gui-tab-japanese');
        await sleep(500);
        expect(await codeTabSelected()).toBe(true);

        // パレットにコンソールは出ない（基板には画面が無い）
        await driver.wait(
            async () => (await categoryNames()).some((n) => n.includes('アーテックロボ')),
            5000,
            'The palette was not narrowed',
        );
        expect((await categoryNames()).some((n) => n.includes('コンソール'))).toBe(false);
    });

    test('opening a project in the Studuino mode from the Japanese tab leaves it for the Code tab', async () => {
        await loadUri(START_URI);
        await addArtecRobo();
        await chooseMode(true);
        await closePortSettings();
        // Studuino モードの作品を覚えて（window.smalruby はルビータブを開くと出る）、通常モードに戻して日本語タブを開く
        await clickByTestId('gui-tab-ruby');
        await driver.wait(
            () => driver.executeScript('return Boolean(window.smalruby && window.smalruby.vm)'),
            10000,
            'The Ruby tab was not opened',
        );
        await driver.executeScript(`window.__studuinoProject = window.smalruby.vm.toJSON();`);
        await chooseMode(false);
        await clickByTestId('gui-tab-japanese');
        await waitForJapaneseTab();

        await driver.executeScript(`window.smalruby.vm.loadProject(window.__studuinoProject);`);
        await driver.wait(() => existsByTestId('studuino-japanese-alert'), 10000, 'The alert was not shown');
        await waitForCodeTab('The Code tab was not opened');
        expect(await japaneseTabAttr('aria-disabled')).toBe('true');
    });

    // 読めない行のある日本語は、コードタブを選んだときと同じく日本語タブに残す（黙って捨てない・#2546）
    test('Japanese with a line that cannot be read stays in the Japanese tab until it is fixed', async () => {
        const withError = 'a = 1\nb = ☆ + 2\n';
        await loadUri(START_URI);
        await addArtecRobo();
        await clickByTestId('gui-tab-japanese');
        await waitForJapaneseTab();
        await driver.wait(
            () =>
                driver.executeScript(
                    "return window.monacoEditor && window.monacoEditor.getModel().getLanguageId() === 'dncl'",
                ),
            10000,
            'The editor is not in Japanese',
        );
        await fillInRubyProgram('a = 1\n');
        await fillInRubyProgram(withError);
        await driver.wait(
            async () => (await getErrors()).some((e) => e.line === 2),
            10000,
            'The line that cannot be read was not marked',
        );

        await chooseMode(true);
        await driver.wait(() => existsByTestId('studuino-japanese-alert'), 5000, 'The alert was not shown');
        await closePortSettings();
        expect(await japaneseTabAttr('aria-selected')).toBe('true');
        expect(await getEditorValue()).toBe(withError);
        expect(await isJapaneseErrorAlertShown()).toBe(true);

        // 直してからコードタブを選べば移れる
        await fillInRubyProgram('a = 1\nb = 3 + 2\n');
        await driver.executeScript(`document.querySelector('[role="tab"]').click()`);
        await waitForCodeTab('The Code tab was not opened after the line was fixed');
    });
});
