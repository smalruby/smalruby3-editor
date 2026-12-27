/**
 * Integration tests for block palette features.
 * Consolidated from palette-toggle.test.js and only-blocks-filter.test.js
 * to reduce cold-start overhead.
 */
import path from 'path';
import SeleniumHelper from '../helpers/selenium-helper';

const {
    clickBlocksCategory,
    clickText,
    clickXpath,
    findByText,
    findByXpath,
    getDriver,
    getLogs,
    loadUri,
    scope,
    textExists,
} = new SeleniumHelper();

const uri = path.resolve(__dirname, '../../build/index.html');
// Folding the palette shows only with the handy features on (textbook layout).
// The URL turns them on for the screen without writing them to localStorage.
const handyUri = `${uri}?features=handy`;

let driver;

describe('Block palette', () => {
    beforeAll(async () => {
        driver = await getDriver();
    });

    afterAll(async () => {
        await driver.quit();
    });

    describe('Palette toggle', () => {
        test('◀ button is visible when palette is open', async () => {
            await loadUri(handyUri);
            await clickText('Code');
            await findByXpath('//button[@title="ブロックパレットを隠す"]');
            const logs = await getLogs();
            expect(logs).toEqual([]);
        });

        test('clicking ◀ hides the palette and shows ▶', async () => {
            await loadUri(handyUri);
            await clickText('Code');
            await clickXpath('//button[@title="ブロックパレットを隠す"]');
            await findByXpath('//button[@title="ブロックパレットを表示する"]');
            const toolboxVisible = await driver.executeScript(
                'const el = document.querySelector(".blocklyToolbox"); return el ? el.style.display !== "none" : true;',
            );
            expect(toolboxVisible).toBe(false);
            const extensionButtonVisible = await driver.executeScript(
                'const el = document.querySelector(\'[class*="extension-button_extension-button-container"]\'); return el ? el.style.display !== "none" : false;',
            );
            expect(extensionButtonVisible).toBe(false);
            const logs = await getLogs();
            expect(logs).toEqual([]);
        });

        test('clicking ▶ shows the palette again', async () => {
            await loadUri(handyUri);
            await clickText('Code');
            await clickXpath('//button[@title="ブロックパレットを隠す"]');
            await findByXpath('//button[@title="ブロックパレットを表示する"]');
            await clickXpath('//button[@title="ブロックパレットを表示する"]');
            await findByXpath('//button[@title="ブロックパレットを隠す"]');
            const toolboxVisible = await driver.executeScript(
                'const el = document.querySelector(".blocklyToolbox"); return el ? el.style.display !== "none" : true;',
            );
            expect(toolboxVisible).toBe(true);
            const logs = await getLogs();
            expect(logs).toEqual([]);
        });

        test('palette toggle works after switching sprite', async () => {
            await loadUri(handyUri);
            await clickText('Code');
            await clickXpath('//button[@title="ブロックパレットを隠す"]');
            await findByXpath('//button[@title="ブロックパレットを表示する"]');
            await clickText('Backdrops');
            await clickText('Code');
            await findByXpath('//button[@title="ブロックパレットを表示する"]');
            await clickXpath('//button[@title="ブロックパレットを表示する"]');
            await findByXpath('//button[@title="ブロックパレットを隠す"]');
            const logs = await getLogs();
            expect(logs).toEqual([]);
        });
    });

    describe('Handy features (textbook layout)', () => {
        test('?features=handy shows the palette toggle without remembering it on the device', async () => {
            await loadUri(uri);
            await driver.executeScript("localStorage.removeItem('smalruby:handyFeatures')");
            await loadUri(handyUri);
            await clickText('Code');
            await findByXpath('//button[@title="ブロックパレットを隠す"]');
            expect(await driver.executeScript("return localStorage.getItem('smalruby:handyFeatures')")).toBeNull();
            expect(await getLogs()).toEqual([]);
        });

        test('the settings menu shows and hides the palette toggle and the camera', async () => {
            await driver.executeScript("localStorage.removeItem('smalruby:handyFeatures')");
            await loadUri(uri);
            await clickText('Code');
            const count = (testId) =>
                driver.executeScript(`return document.querySelectorAll('[data-testid="${testId}"]').length`);
            expect(await count('palette-toggle-button')).toBe(0);

            await clickXpath('//div[@data-testid="settings-menu"]');
            await clickXpath('//*[@data-testid="settings-handy-features"]');
            await findByXpath('//button[@title="ブロックパレットを隠す"]');
            expect(await count('palette-toggle-button')).toBe(1);

            // The menu closes 100ms after an item is pressed (containers/menu.jsx). Pressing the
            // settings button before that leaves the menu closed, so wait until it is gone.
            await driver.wait(async () => (await count('settings-handy-features')) === 0, 5000);
            await clickXpath('//div[@data-testid="settings-menu"]');
            await clickXpath('//*[@data-testid="settings-handy-features"]');
            await driver.wait(async () => (await count('palette-toggle-button')) === 0, 5000);
            expect(await getLogs()).toEqual([]);
        });
    });

    describe('only_blocks URL parameter filtering', () => {
        test('Shows all blocks when only_blocks parameter is not specified', async () => {
            await loadUri(uri);
            await clickText('Code');

            await clickBlocksCategory('Operators');
            await findByText('join', scope.blocksTab);

            const logs = await getLogs();
            expect(logs).toEqual([]);
        });

        test('Shows only motion blocks when only_blocks=motion_', async () => {
            const testUri = `${uri}?only_blocks=motion_`;
            await loadUri(testUri);
            await clickText('Code');

            await clickBlocksCategory('Motion');
            await findByText('10', scope.blocksTab);

            expect(await textExists('Variables', scope.blocksTab)).toBeTruthy();
            expect(await textExists('My Blocks', scope.blocksTab)).toBeTruthy();

            const logs = await getLogs();
            expect(logs).toEqual([]);
        });

        test('Variables category is always visible regardless of filter', async () => {
            const testUri = `${uri}?only_blocks=motion_`;
            await loadUri(testUri);
            await clickText('Code');

            await clickBlocksCategory('Variables');
            await findByText('my\u00A0variable', scope.blocksTab);

            const logs = await getLogs();
            expect(logs).toEqual([]);
        });
    });
});
