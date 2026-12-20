import path from 'path';
import SeleniumHelper from '../helpers/selenium-helper';

const seleniumHelper = new SeleniumHelper();
const { getDriver, getLogs, loadUri } = seleniumHelper;

const uri = path.resolve(__dirname, '../../build/index.html');

// Start in the usual mode whatever the test before left
const START_URI = `${uri}?locale=ja&rubyMode=ruby`;

const isTabSelected = (d, testId) =>
    d.executeScript(
        `return document.querySelector('[data-testid="${testId}"]')?.getAttribute('aria-selected') === 'true'`,
    );

const clickByTestId = (d, testId) => d.executeScript(`document.querySelector('[data-testid="${testId}"]').click()`);

const hasTestId = (d, testId) =>
    d.executeScript(`return Boolean(document.querySelector('[data-testid="${testId}"]'))`);

// The Japanese tab cannot be pressed for a while after a command the Japanese cannot write
// (lib/japanese-tab-lock.js): as if one was used a minute ago.
const markUnusableAMinuteAgo = (d) =>
    d.executeScript(`
        localStorage.removeItem('smalruby:japaneseUsableAt');
        localStorage.setItem('smalruby:japaneseUnusableAt', String(Date.now() - 60 * 1000));
    `);

const clearTimes = (d) =>
    d.executeScript(`
        localStorage.removeItem('smalruby:japaneseUsableAt');
        localStorage.removeItem('smalruby:japaneseUnusableAt');
    `);

describe('Japanese tab lock', () => {
    let driver;

    beforeAll(async () => {
        driver = await getDriver();
    });

    afterAll(async () => {
        if (driver) {
            await clearTimes(driver);
            await driver.quit();
        }
    });

    test('shows the notice instead of the Japanese tab, and switches with "switch anyway"', async () => {
        await loadUri(START_URI);
        await markUnusableAMinuteAgo(driver);

        await clickByTestId(driver, 'gui-tab-japanese');
        await driver.wait(
            () => hasTestId(driver, 'japanese-tab-locked-alert'),
            5000,
            'the notice of the locked Japanese tab did not show',
        );
        expect(await isTabSelected(driver, 'gui-tab-japanese')).toBe(false);

        await clickByTestId(driver, 'japanese-tab-locked-switch-button');
        await driver.wait(
            () => isTabSelected(driver, 'gui-tab-japanese'),
            10000,
            'the Japanese tab did not open with "switch anyway"',
        );
        expect(await hasTestId(driver, 'japanese-tab-locked-alert')).toBe(false);
        const usableAt = await driver.executeScript(`return localStorage.getItem('smalruby:japaneseUsableAt')`);
        expect(Number(usableAt)).toBeGreaterThan(0);

        const logs = await getLogs();
        expect(logs).toEqual([]);
    });

    test('the URL param japanese_tab_lock_minutes=0 keeps the tab usable', async () => {
        await loadUri(`${START_URI}&japanese_tab_lock_minutes=0`);
        await markUnusableAMinuteAgo(driver);

        await clickByTestId(driver, 'gui-tab-japanese');
        await driver.wait(
            () => isTabSelected(driver, 'gui-tab-japanese'),
            10000,
            'the Japanese tab did not open with a lock of 0 minutes',
        );
        expect(await hasTestId(driver, 'japanese-tab-locked-alert')).toBe(false);
    });
});
