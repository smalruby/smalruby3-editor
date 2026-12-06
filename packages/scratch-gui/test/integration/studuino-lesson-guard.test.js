// 計測と制御のコース（通常モード専用）と Studuino モードを重ねない（#3094・docs/studuino-mode/README.md）
import path from 'path';
import { until } from 'selenium-webdriver';
import { FILE_MENU_XPATH } from '../helpers/menu-xpaths';
import SeleniumHelper from '../helpers/selenium-helper';

const seleniumHelper = new SeleniumHelper();
const { clickText, clickXpath, findByText, findByXpath, getDriver, getLogs, loadUri } = seleniumHelper;

const uri = path.resolve(__dirname, '../../build/index.html');

// 計測と制御のコースのチャレンジ（1-2。1-1 ははじめて開くと「先にじゅんびチェックをする？」を聞くので避ける）
const CONTROL_CHALLENGE = 'ctrl-l1-blink';

let driver;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const existsByTestId = (testId) =>
    driver.executeScript(`return document.querySelector('[data-testid="${testId}"]') !== null`);

const clickByTestId = (testId) => driver.executeScript(`document.querySelector('[data-testid="${testId}"]').click()`);

const waitFor = (testId, message) => driver.wait(() => existsByTestId(testId), 10000, message);
const waitForGone = (testId, message) => driver.wait(async () => !(await existsByTestId(testId)), 10000, message);

const guardKind = () =>
    driver.executeScript(
        `const d = document.querySelector('[data-testid="studuino-lesson-guard-dialog"]');` +
            `return d ? d.getAttribute('data-kind') : null;`,
    );

const modeChip = () =>
    driver.executeScript(
        `const c = document.querySelector('[data-testid="menu-smalrubot-s1-mode-chip"]');` +
            `return c ? c.textContent.trim() : null;`,
    );

const startChallenge = async (id) => {
    // レッスンモードのコンテナが入口を出すまで待つ
    await driver.wait(
        () => driver.executeScript('return Boolean(window.smalruby && window.smalruby.startChallenge)'),
        10000,
        'window.smalruby.startChallenge is not ready',
    );
    await driver.executeScript(`window.smalruby.startChallenge('${id}')`);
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

const chooseMode = async (studuino) => {
    const testId = studuino ? 'menu-smalrubot-s1-mode-studuino' : 'menu-smalrubot-s1-mode-normal';
    await waitFor('menu-smalrubot-s1', 'ArtecRobo menu is not shown');
    await clickByTestId('menu-smalrubot-s1');
    await waitFor(testId, 'The way to run is not shown');
    await clickByTestId(testId);
    await sleep(1000);
};

const closePortSettings = async () => {
    await waitFor('studuino-port-settings-modal', 'Port settings did not open');
    await clickByTestId('studuino-port-settings-assign');
    await waitForGone('studuino-port-settings-modal', 'Port settings did not close');
};

describe('The control course and the Studuino mode (#3094)', () => {
    beforeAll(async () => {
        driver = await getDriver();
    });

    afterAll(async () => {
        await driver.quit();
    });

    test('during the control course, "Write and run" tells why and can end the lesson first', async () => {
        await loadUri(`${uri}?no_beforeunload=1`);
        await startChallenge(CONTROL_CHALLENGE);
        await waitFor('lesson-task-bar', 'The challenge did not open');
        // チャレンジの setup がアーテックロボを読みこむ
        await waitFor('menu-smalrubot-s1', 'ArtecRobo menu is not shown');

        // 選ぶと切り替えずに理由を出す。やめるとレッスンが続き、つないで動かすのまま
        await chooseMode(true);
        await waitFor('studuino-lesson-guard-dialog', 'The guard was not shown');
        expect(await guardKind()).toBe('enter');
        await clickByTestId('studuino-lesson-guard-cancel');
        await waitForGone('studuino-lesson-guard-dialog', 'The guard did not close');
        expect(await existsByTestId('lesson-task-bar')).toBe(true);
        expect(await existsByTestId('studuino-port-settings-modal')).toBe(false);
        expect(await modeChip()).toBe('Run while connected');

        // レッスンをおえて切り替える
        await chooseMode(true);
        await waitFor('studuino-lesson-guard-dialog', 'The guard was not shown again');
        await clickByTestId('studuino-lesson-guard-confirm');
        await waitForGone('lesson-task-bar', 'The lesson did not end');
        await closePortSettings();
        expect(await modeChip()).toBe('Write and run');

        expect(await getLogs()).toEqual([]);
    });

    test('in the Studuino mode, starting the control course asks to go back to the normal mode', async () => {
        await loadUri(`${uri}?no_beforeunload=1`);
        await activateSmalrubotS1Extension();
        await chooseMode(true);
        await closePortSettings();
        expect(await modeChip()).toBe('Write and run');

        // やめると始まらない
        await startChallenge(CONTROL_CHALLENGE);
        await waitFor('studuino-lesson-guard-dialog', 'The guard was not shown');
        expect(await guardKind()).toBe('start');
        await clickByTestId('studuino-lesson-guard-cancel');
        await waitForGone('studuino-lesson-guard-dialog', 'The guard did not close');
        await sleep(1000);
        expect(await existsByTestId('lesson-task-bar')).toBe(false);
        expect(await modeChip()).toBe('Write and run');

        // もどすと始まる。この作品は、拡張機能を足して「書きこんで動かす」にしたので変更ありになっている。
        // そのため、ふだんどおり「置きかえますか」を聞く（動かし方を変えただけのときに聞かないことは unit テストで見る）
        await startChallenge(CONTROL_CHALLENGE);
        await waitFor('studuino-lesson-guard-dialog', 'The guard was not shown again');
        await clickByTestId('studuino-lesson-guard-confirm');
        await driver.wait(until.alertIsPresent(), 10000, 'Replacing the project was not asked');
        await driver.switchTo().alert().accept();
        await waitFor('lesson-task-bar', 'The challenge did not open');
        await waitFor('menu-smalrubot-s1', 'ArtecRobo menu is not shown');
        expect(await modeChip()).toBe('Run while connected');

        expect(await getLogs()).toEqual([]);
    });

    test('during the control course, loading a "Write and run" project from the computer asks first (#3111)', async () => {
        const studuinoProject = path.resolve(__dirname, '../fixtures/studuino-mode-project.sb3');
        const acceptReplaceIfAsked = async () => {
            try {
                await driver.wait(until.alertIsPresent(), 2000);
                await driver.switchTo().alert().accept();
            } catch (_) {
                // 変更が無ければ聞かれない
            }
        };
        // 「作品を置きかえますか」は、レッスンの確かめより前に聞く
        const chooseFile = async () => {
            await clickXpath(FILE_MENU_XPATH);
            await clickText('Load from your computer');
            const input = await findByXpath('//input[@accept=".sb,.sb2,.sb3"]');
            await input.sendKeys(studuinoProject);
            await acceptReplaceIfAsked();
        };

        await loadUri(`${uri}?no_beforeunload=1`);
        await startChallenge(CONTROL_CHALLENGE);
        await waitFor('lesson-task-bar', 'The challenge did not open');

        // やめると読みこまず、レッスンが続く
        await chooseFile();
        await waitFor('studuino-lesson-guard-dialog', 'The guard was not shown');
        expect(await guardKind()).toBe('load');
        await clickByTestId('studuino-lesson-guard-cancel');
        await waitForGone('studuino-lesson-guard-dialog', 'The guard did not close');
        await sleep(1000);
        expect(await existsByTestId('lesson-task-bar')).toBe(true);
        expect(await driver.executeScript("return document.body.innerText.includes('project1-sprite')")).toBe(false);

        // レッスンをおえて開く
        await chooseFile();
        await waitFor('studuino-lesson-guard-dialog', 'The guard was not shown again');
        await clickByTestId('studuino-lesson-guard-confirm');
        await waitForGone('lesson-task-bar', 'The lesson did not end');
        await findByText('project1-sprite');

        expect(await getLogs()).toEqual([]);
    });
});
