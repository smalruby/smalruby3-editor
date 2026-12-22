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
});
