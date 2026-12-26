import path from 'path';
import RubyHelper from '../helpers/ruby-helper';
import SeleniumHelper from '../helpers/selenium-helper';

const seleniumHelper = new SeleniumHelper();
const { clickText, findByXpath, getDriver, loadUri } = seleniumHelper;
const rubyHelper = new RubyHelper(seleniumHelper);
const { fillInRubyProgram } = rubyHelper;

const v2Uri = `${path.resolve(__dirname, '../../build/index.html')}?ruby_version=2`;
const v1Uri = `${path.resolve(__dirname, '../../build/index.html')}?ruby_version=1`;

const V1_CODE = 'self.when(:flag_clicked) do\\n  move(10)\\nend';
const V2_CODE = 'self.when_flag_clicked do\\n  move(10)\\nend';

const byTestId = (testId) => `//*[@data-testid="${testId}"]`;

let driver;

const isAsked = () =>
    driver.executeScript(`return document.querySelector('[data-testid="confirm-dialog"]') !== null`);

const isTabSelected = (name) =>
    driver.executeScript(
        `return document.querySelector('[role="tab"][aria-selected="true"]').textContent.trim() === '${name}'`,
    );

describe('v1 code detection prompt', () => {
    beforeAll(async () => {
        driver = await getDriver();
    });

    afterAll(async () => {
        await driver.quit();
    });

    test('v2 mode + v1 code shows confirm dialog', async () => {
        await loadUri(v2Uri);
        await clickText('Ruby', '*[@role="tab"]');
        await fillInRubyProgram(V1_CODE);

        await clickText('Code', '*[@role="tab"]');

        // The confirm dialog should appear; "Switch to v1" stays on the Ruby tab
        const dialog = await findByXpath(byTestId('confirm-dialog'));
        expect(await dialog.getText()).toContain('v1');
        await (await findByXpath(byTestId('confirm-dialog-confirm'))).click();
        await driver.sleep(1000);
        expect(await isAsked()).toBe(false);
        expect(await isTabSelected('Ruby')).toBe(true);
    });

    test('v1 mode + v1 code does NOT show confirm dialog', async () => {
        await loadUri(v1Uri);
        await clickText('Ruby', '*[@role="tab"]');
        await fillInRubyProgram(V1_CODE);

        await clickText('Code', '*[@role="tab"]');

        // No confirm dialog should appear; the code tab should become active
        await driver.sleep(1000);
        expect(await isAsked()).toBe(false);
    });

    test('v2 mode + v2 code does NOT show confirm dialog', async () => {
        await loadUri(v2Uri);
        await clickText('Ruby', '*[@role="tab"]');
        await fillInRubyProgram(V2_CODE);

        await clickText('Code', '*[@role="tab"]');

        // No confirm dialog should appear
        await driver.sleep(1000);
        expect(await isAsked()).toBe(false);
    });

    test('after "Keep as is", confirm is NOT shown again', async () => {
        await loadUri(v2Uri);
        await clickText('Ruby', '*[@role="tab"]');
        await fillInRubyProgram(V1_CODE);

        // First: click Code tab to trigger confirm, then dismiss it
        await clickText('Code', '*[@role="tab"]');
        await (await findByXpath(byTestId('confirm-dialog-cancel'))).click();
        // The code is converted and the Code tab the user chose opens
        await driver.wait(() => isTabSelected('Code'), 10000, 'The Code tab did not open');
        await clickText('Ruby', '*[@role="tab"]');

        // Now enter v1 code again and switch to Code
        await fillInRubyProgram(V1_CODE);
        await clickText('Code', '*[@role="tab"]');

        // No confirm should appear this time (dismissed flag is on)
        await driver.sleep(1000);
        expect(await isAsked()).toBe(false);
    });
});
