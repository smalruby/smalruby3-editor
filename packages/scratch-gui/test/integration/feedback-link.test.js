import path from 'path';
import SeleniumHelper from '../helpers/selenium-helper';

const { clickXpath, findByXpath, getDriver, loadUri } = new SeleniumHelper();

const uri = path.resolve(__dirname, '../../build/index.html');

let driver;

describe('Feedback link', () => {
    beforeAll(async () => {
        driver = await getDriver();
    });

    afterAll(async () => {
        await driver.quit();
    });

    // The link moved from above the code to the "?" menu (textbook layout).
    test('Feedback is in the "?" menu', async () => {
        await loadUri(uri);
        await clickXpath('//*[@data-testid="menu-bar-about"]');
        const el = await findByXpath('//*[@data-testid="menu-bar-help-feedback"]');
        expect(await el.isDisplayed()).toBe(true);
    });

    test('Feedback asks before it opens the form, and "Cancel" opens nothing', async () => {
        await loadUri(uri);
        await clickXpath('//*[@data-testid="menu-bar-about"]');
        await clickXpath('//*[@data-testid="menu-bar-help-feedback"]');
        await findByXpath('//*[@data-testid="confirm-dialog"]');
        await clickXpath('//*[@data-testid="confirm-dialog-cancel"]');
        await driver.wait(
            async () =>
                (await driver.executeScript(`return document.querySelector('[data-testid="confirm-dialog"]')`)) ===
                null,
            5000,
            'The dialog did not close',
        );
        expect(await driver.getAllWindowHandles()).toHaveLength(1);
    });
});
